"""Script to evaluate and benchmark document understanding models"""

import sys
import time
import logging
from pathlib import Path
from typing import Dict, List, Tuple
import json
from PIL import Image
import psutil
import os

# Add parent directory to path
sys.path.insert(0, str(Path(__file__).parent.parent))

from app.extractors.document_understanding import (
    LayoutLMv3Model,
    DonutModel,
    DocumentModelType,
    create_document_model
)
from app.extractors.pymupdf_extractor import PyMuPDFExtractor
from app.config import settings

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


class ModelEvaluator:
    """Evaluate document understanding models"""
    
    def __init__(self, test_pdf_path: str):
        self.test_pdf_path = Path(test_pdf_path)
        self.results = {}
        
        if not self.test_pdf_path.exists():
            raise FileNotFoundError(f"Test PDF not found: {test_pdf_path}")
    
    def evaluate_model(
        self,
        model_name: str,
        model_class: type,
        num_pages: int = 3
    ) -> Dict:
        """Evaluate a single model"""
        logger.info(f"\n{'='*60}")
        logger.info(f"Evaluating: {model_name}")
        logger.info(f"{'='*60}")
        
        results = {
            "model_name": model_name,
            "model_class": model_class.__name__,
            "status": "pending",
            "metrics": {}
        }
        
        try:
            # Get device
            device = self._get_device()
            logger.info(f"Using device: {device}")
            
            # Extract pages as images
            logger.info("Extracting PDF pages...")
            extractor = PyMuPDFExtractor()
            doc_info = extractor.extract_text(str(self.test_pdf_path))
            
            # Get first few pages as images
            images = []
            for page_num in range(min(num_pages, len(doc_info.pages))):
                # Convert page to image (simplified - would use pdf2image in real implementation)
                logger.info(f"Processing page {page_num + 1}")
                # For now, we'll skip actual image conversion
                # images.append(page_image)
            
            # Initialize model
            logger.info(f"Loading model: {model_name}")
            start_load = time.time()
            
            model = model_class(model_name, device)
            model.load()
            
            load_time = time.time() - start_load
            logger.info(f"Model loaded in {load_time:.2f}s")
            
            # Get memory usage
            process = psutil.Process(os.getpid())
            memory_mb = process.memory_info().rss / 1024 / 1024
            
            results["metrics"]["load_time_seconds"] = load_time
            results["metrics"]["memory_mb"] = memory_mb
            results["metrics"]["device"] = device
            
            # Test inference (if we had images)
            if images:
                logger.info("Running inference tests...")
                inference_times = []
                
                for idx, image in enumerate(images):
                    start_inference = time.time()
                    
                    try:
                        layout = model.analyze_layout(image)
                        inference_time = time.time() - start_inference
                        inference_times.append(inference_time)
                        
                        logger.info(f"Page {idx + 1}: {inference_time:.2f}s, "
                                  f"confidence: {layout.confidence:.3f}")
                        
                    except Exception as e:
                        logger.error(f"Inference failed on page {idx + 1}: {str(e)}")
                
                if inference_times:
                    results["metrics"]["avg_inference_time"] = sum(inference_times) / len(inference_times)
                    results["metrics"]["total_inference_time"] = sum(inference_times)
            else:
                logger.warning("No images available for inference testing")
                results["metrics"]["avg_inference_time"] = None
                results["metrics"]["total_inference_time"] = None
            
            # Unload model
            model.unload()
            
            results["status"] = "success"
            logger.info(f"✓ Evaluation completed successfully")
            
        except Exception as e:
            logger.error(f"✗ Evaluation failed: {str(e)}", exc_info=True)
            results["status"] = "failed"
            results["error"] = str(e)
        
        return results
    
    def compare_models(self) -> Dict:
        """Compare multiple document understanding models"""
        logger.info("\n" + "="*60)
        logger.info("DOCUMENT UNDERSTANDING MODEL EVALUATION")
        logger.info("="*60)
        logger.info(f"Test PDF: {self.test_pdf_path}")
        logger.info(f"System: M3 MacBook Pro")
        logger.info("")
        
        models_to_test = [
            ("microsoft/layoutlmv3-base", LayoutLMv3Model),
            # Donut models are typically larger and slower
            # ("naver-clova-ix/donut-base", DonutModel),
        ]
        
        comparison_results = {
            "test_pdf": str(self.test_pdf_path),
            "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
            "system_info": self._get_system_info(),
            "models": []
        }
        
        for model_name, model_class in models_to_test:
            try:
                result = self.evaluate_model(model_name, model_class)
                comparison_results["models"].append(result)
            except Exception as e:
                logger.error(f"Failed to evaluate {model_name}: {str(e)}")
                comparison_results["models"].append({
                    "model_name": model_name,
                    "status": "failed",
                    "error": str(e)
                })
        
        # Generate recommendation
        recommendation = self._generate_recommendation(comparison_results["models"])
        comparison_results["recommendation"] = recommendation
        
        return comparison_results
    
    def _get_device(self) -> str:
        """Get best available device"""
        import torch
        
        if settings.enable_gpu:
            if torch.cuda.is_available():
                return "cuda"
            elif torch.backends.mps.is_available():
                return "mps"
        return "cpu"
    
    def _get_system_info(self) -> Dict:
        """Get system information"""
        import platform
        
        return {
            "platform": platform.platform(),
            "processor": platform.processor(),
            "python_version": platform.python_version(),
            "cpu_count": psutil.cpu_count(),
            "total_memory_gb": psutil.virtual_memory().total / (1024**3),
            "gpu_enabled": settings.enable_gpu
        }
    
    def _generate_recommendation(self, model_results: List[Dict]) -> Dict:
        """Generate model recommendation based on results"""
        successful_models = [m for m in model_results if m["status"] == "success"]
        
        if not successful_models:
            return {
                "recommended_model": None,
                "reason": "No models evaluated successfully",
                "fallback": "Use basic PDF extraction without document understanding"
            }
        
        # Score models based on speed and memory
        scored_models = []
        for model in successful_models:
            metrics = model.get("metrics", {})
            
            # Calculate score (lower is better)
            load_time = metrics.get("load_time_seconds", float('inf'))
            memory = metrics.get("memory_mb", float('inf'))
            inference_time = metrics.get("avg_inference_time", float('inf'))
            
            # Weighted score
            score = (
                load_time * 0.2 +  # Load time is less important
                memory / 1000 * 0.3 +  # Memory usage
                (inference_time or 0) * 0.5  # Inference speed is most important
            )
            
            scored_models.append({
                "model": model["model_name"],
                "score": score,
                "metrics": metrics
            })
        
        # Sort by score
        scored_models.sort(key=lambda x: x["score"])
        
        best_model = scored_models[0]
        
        return {
            "recommended_model": best_model["model"],
            "reason": f"Best balance of speed and memory usage (score: {best_model['score']:.2f})",
            "metrics": best_model["metrics"],
            "alternatives": [m["model"] for m in scored_models[1:]]
        }
    
    def save_results(self, results: Dict, output_path: str = "model_evaluation_results.json"):
        """Save evaluation results to file"""
        output_file = Path(output_path)
        
        with open(output_file, 'w') as f:
            json.dump(results, f, indent=2)
        
        logger.info(f"\nResults saved to: {output_file}")
    
    def print_summary(self, results: Dict):
        """Print evaluation summary"""
        logger.info("\n" + "="*60)
        logger.info("EVALUATION SUMMARY")
        logger.info("="*60)
        
        for model in results["models"]:
            logger.info(f"\nModel: {model['model_name']}")
            logger.info(f"Status: {model['status']}")
            
            if model['status'] == 'success':
                metrics = model.get('metrics', {})
                logger.info(f"  Load Time: {metrics.get('load_time_seconds', 'N/A'):.2f}s")
                logger.info(f"  Memory: {metrics.get('memory_mb', 'N/A'):.0f} MB")
                logger.info(f"  Device: {metrics.get('device', 'N/A')}")
                
                if metrics.get('avg_inference_time'):
                    logger.info(f"  Avg Inference: {metrics['avg_inference_time']:.2f}s/page")
            else:
                logger.info(f"  Error: {model.get('error', 'Unknown')}")
        
        logger.info("\n" + "-"*60)
        logger.info("RECOMMENDATION")
        logger.info("-"*60)
        
        rec = results["recommendation"]
        logger.info(f"Recommended Model: {rec['recommended_model']}")
        logger.info(f"Reason: {rec['reason']}")
        
        if rec.get('alternatives'):
            logger.info(f"Alternatives: {', '.join(rec['alternatives'])}")


def main():
    """Main evaluation function"""
    import argparse
    
    parser = argparse.ArgumentParser(description="Evaluate document understanding models")
    parser.add_argument(
        "--pdf",
        type=str,
        default="document repo/design-patterns-en.pdf",
        help="Path to test PDF file"
    )
    parser.add_argument(
        "--output",
        type=str,
        default="model_evaluation_results.json",
        help="Output file for results"
    )
    parser.add_argument(
        "--pages",
        type=int,
        default=3,
        help="Number of pages to test"
    )
    
    args = parser.parse_args()
    
    try:
        evaluator = ModelEvaluator(args.pdf)
        results = evaluator.compare_models()
        
        evaluator.print_summary(results)
        evaluator.save_results(results, args.output)
        
        logger.info("\n✓ Evaluation complete!")
        
    except Exception as e:
        logger.error(f"Evaluation failed: {str(e)}", exc_info=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
