"""
Evaluate different sentence transformer models for educational content.

This script tests various embedding models on sample educational content
to determine the best balance of quality, speed, and resource usage on M3 MacBook Pro.
"""

import time
import psutil
import torch
from sentence_transformers import SentenceTransformer
from typing import List, Dict, Tuple
import numpy as np
from pathlib import Path


# Sample educational content for testing
SAMPLE_TEXTS = [
    "Machine learning is a subset of artificial intelligence that focuses on algorithms that learn from data.",
    "Neural networks are computing systems inspired by biological neural networks in animal brains.",
    "Deep learning uses multiple layers of neural networks to progressively extract higher-level features.",
    "Supervised learning involves training a model on labeled data to make predictions.",
    "Unsupervised learning finds patterns in data without predefined labels or categories.",
    "Reinforcement learning trains agents to make decisions by rewarding desired behaviors.",
    "Natural language processing enables computers to understand and generate human language.",
    "Computer vision allows machines to interpret and understand visual information from images.",
    "The backpropagation algorithm is used to train neural networks by computing gradients.",
    "Overfitting occurs when a model learns training data too well and fails to generalize.",
]

# Models to evaluate
MODELS_TO_TEST = [
    "sentence-transformers/all-MiniLM-L6-v2",      # Fast, 384 dimensions
    "sentence-transformers/all-mpnet-base-v2",     # High quality, 768 dimensions
    "sentence-transformers/multi-qa-mpnet-base-dot-v1",  # Optimized for Q&A
]


def get_memory_usage() -> float:
    """Get current memory usage in MB"""
    process = psutil.Process()
    return process.memory_info().rss / 1024 / 1024


def evaluate_model(model_name: str) -> Dict:
    """Evaluate a single embedding model"""
    print(f"\n{'='*60}")
    print(f"Evaluating: {model_name}")
    print(f"{'='*60}")
    
    results = {
        "model_name": model_name,
        "load_time": 0,
        "inference_time": 0,
        "memory_usage": 0,
        "embedding_dim": 0,
        "device": "cpu",
        "quality_score": 0,
    }
    
    # Measure loading time and memory
    mem_before = get_memory_usage()
    start_time = time.time()
    
    try:
        # Load model with MPS support for M3
        device = "mps" if torch.backends.mps.is_available() else "cpu"
        model = SentenceTransformer(model_name, device=device)
        
        load_time = time.time() - start_time
        mem_after = get_memory_usage()
        
        results["load_time"] = load_time
        results["memory_usage"] = mem_after - mem_before
        results["device"] = device
        results["embedding_dim"] = model.get_sentence_embedding_dimension()
        
        print(f"✓ Model loaded in {load_time:.2f}s")
        print(f"✓ Memory usage: {results['memory_usage']:.2f} MB")
        print(f"✓ Embedding dimension: {results['embedding_dim']}")
        print(f"✓ Device: {device}")
        
        # Measure inference time
        start_time = time.time()
        embeddings = model.encode(SAMPLE_TEXTS, show_progress_bar=False)
        inference_time = time.time() - start_time
        
        results["inference_time"] = inference_time
        avg_time_per_text = inference_time / len(SAMPLE_TEXTS)
        
        print(f"✓ Inference time: {inference_time:.3f}s ({avg_time_per_text*1000:.1f}ms per text)")
        
        # Evaluate quality through semantic similarity
        quality_score = evaluate_semantic_quality(embeddings)
        results["quality_score"] = quality_score
        
        print(f"✓ Quality score: {quality_score:.3f}")
        
        # Test batch processing
        batch_sizes = [1, 5, 10, 20]
        print(f"\nBatch processing performance:")
        for batch_size in batch_sizes:
            batch_texts = SAMPLE_TEXTS[:batch_size]
            start = time.time()
            model.encode(batch_texts, show_progress_bar=False)
            batch_time = time.time() - start
            per_text = batch_time / batch_size * 1000
            print(f"  Batch size {batch_size:2d}: {batch_time:.3f}s ({per_text:.1f}ms per text)")
        
    except Exception as e:
        print(f"✗ Error evaluating model: {e}")
        results["error"] = str(e)
    
    return results


def evaluate_semantic_quality(embeddings: np.ndarray) -> float:
    """
    Evaluate embedding quality by checking semantic similarity.
    
    Related concepts should have higher similarity than unrelated ones.
    """
    # Normalize embeddings
    embeddings = embeddings / np.linalg.norm(embeddings, axis=1, keepdims=True)
    
    # Compute similarity matrix
    similarity_matrix = np.dot(embeddings, embeddings.T)
    
    # Define related pairs (indices of semantically similar texts)
    related_pairs = [
        (0, 1),  # ML and neural networks
        (1, 2),  # Neural networks and deep learning
        (3, 4),  # Supervised and unsupervised learning
        (6, 7),  # NLP and computer vision (both AI applications)
    ]
    
    # Define unrelated pairs
    unrelated_pairs = [
        (0, 9),  # ML and overfitting
        (1, 5),  # Neural networks and reinforcement learning
        (3, 7),  # Supervised learning and computer vision
    ]
    
    # Calculate average similarity for related and unrelated pairs
    related_scores = [similarity_matrix[i, j] for i, j in related_pairs]
    unrelated_scores = [similarity_matrix[i, j] for i, j in unrelated_pairs]
    
    avg_related = np.mean(related_scores)
    avg_unrelated = np.mean(unrelated_scores)
    
    # Quality score: difference between related and unrelated similarities
    # Higher is better (related concepts should be more similar)
    quality_score = avg_related - avg_unrelated
    
    return quality_score


def print_comparison_table(results: List[Dict]):
    """Print comparison table of all models"""
    print(f"\n{'='*80}")
    print("MODEL COMPARISON SUMMARY")
    print(f"{'='*80}\n")
    
    # Print header
    print(f"{'Model':<45} {'Load(s)':<10} {'Infer(s)':<10} {'Mem(MB)':<10} {'Dim':<6} {'Quality':<8}")
    print(f"{'-'*80}")
    
    # Print results
    for result in results:
        if "error" not in result:
            model_short = result["model_name"].split("/")[-1][:40]
            print(f"{model_short:<45} "
                  f"{result['load_time']:<10.2f} "
                  f"{result['inference_time']:<10.3f} "
                  f"{result['memory_usage']:<10.1f} "
                  f"{result['embedding_dim']:<6} "
                  f"{result['quality_score']:<8.3f}")
    
    print(f"\n{'='*80}")


def recommend_model(results: List[Dict]) -> str:
    """Recommend the best model based on evaluation results"""
    print("\nRECOMMENDATION:")
    print("-" * 80)
    
    valid_results = [r for r in results if "error" not in r]
    
    if not valid_results:
        return "No valid results to make recommendation"
    
    # Score each model (normalized 0-1 for each metric)
    scores = []
    for result in valid_results:
        # Lower is better for load time, inference time, memory
        # Higher is better for quality
        load_score = 1 - (result["load_time"] / max(r["load_time"] for r in valid_results))
        infer_score = 1 - (result["inference_time"] / max(r["inference_time"] for r in valid_results))
        mem_score = 1 - (result["memory_usage"] / max(r["memory_usage"] for r in valid_results))
        quality_score = result["quality_score"] / max(r["quality_score"] for r in valid_results)
        
        # Weighted average (quality is most important, then speed, then memory)
        total_score = (quality_score * 0.4 + infer_score * 0.3 + 
                      load_score * 0.15 + mem_score * 0.15)
        
        scores.append({
            "model": result["model_name"],
            "total_score": total_score,
            "quality": quality_score,
            "speed": infer_score,
        })
    
    # Sort by total score
    scores.sort(key=lambda x: x["total_score"], reverse=True)
    
    best = scores[0]
    print(f"\n✓ Recommended model: {best['model']}")
    print(f"  Overall score: {best['total_score']:.3f}")
    print(f"  Quality: {best['quality']:.3f} | Speed: {best['speed']:.3f}")
    
    print("\nUse case recommendations:")
    print("  • For best quality: all-mpnet-base-v2 (768 dimensions)")
    print("  • For best speed: all-MiniLM-L6-v2 (384 dimensions)")
    print("  • For Q&A tasks: multi-qa-mpnet-base-dot-v1")
    
    return best["model"]


def main():
    """Main evaluation function"""
    print("="*80)
    print("SENTENCE TRANSFORMER MODEL EVALUATION")
    print("Educational Content Embedding Quality Assessment")
    print("="*80)
    
    # Check for MPS availability
    if torch.backends.mps.is_available():
        print("\n✓ Apple Silicon (MPS) acceleration available")
    else:
        print("\n⚠ MPS not available, using CPU")
    
    print(f"\nEvaluating {len(MODELS_TO_TEST)} models on {len(SAMPLE_TEXTS)} sample texts...")
    
    # Evaluate all models
    results = []
    for model_name in MODELS_TO_TEST:
        result = evaluate_model(model_name)
        results.append(result)
        
        # Small delay between models
        time.sleep(1)
    
    # Print comparison
    print_comparison_table(results)
    
    # Make recommendation
    recommend_model(results)
    
    print("\n" + "="*80)
    print("Evaluation complete!")
    print("="*80)


if __name__ == "__main__":
    main()
