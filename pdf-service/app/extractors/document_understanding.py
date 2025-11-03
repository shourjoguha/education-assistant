"""Document understanding using LayoutLMv3 or Donut models"""

import logging
from typing import Dict, List, Optional, Tuple, Any
from pathlib import Path
from PIL import Image
import torch
from transformers import (
    LayoutLMv3Processor,
    LayoutLMv3ForTokenClassification,
    VisionEncoderDecoderModel,
    DonutProcessor,
    AutoProcessor,
    AutoModelForTokenClassification
)
import numpy as np
from dataclasses import dataclass
from enum import Enum

from app.config import settings

logger = logging.getLogger(__name__)


class DocumentModelType(str, Enum):
    """Supported document understanding models"""
    LAYOUTLMV3 = "layoutlmv3"
    DONUT = "donut"
    NONE = "none"


@dataclass
class DocumentLayout:
    """Document layout information"""
    page_number: int
    sections: List[Dict[str, Any]]
    reading_order: List[int]
    visual_elements: List[Dict[str, Any]]
    bounding_boxes: List[Dict[str, Any]]
    confidence: float


@dataclass
class ExtractedEntity:
    """Extracted entity from document"""
    entity_type: str
    text: str
    confidence: float
    bbox: Optional[Tuple[int, int, int, int]] = None
    page: Optional[int] = None


class DocumentUnderstandingModel:
    """Base class for document understanding models"""
    
    def __init__(self, model_name: str, device: str = "cpu"):
        self.model_name = model_name
        self.device = device
        self.model = None
        self.processor = None
        self.model_type = self._detect_model_type(model_name)
        
    def _detect_model_type(self, model_name: str) -> DocumentModelType:
        """Detect model type from name"""
        model_name_lower = model_name.lower()
        if "layoutlm" in model_name_lower:
            return DocumentModelType.LAYOUTLMV3
        elif "donut" in model_name_lower:
            return DocumentModelType.DONUT
        else:
            return DocumentModelType.NONE
    
    def load(self) -> None:
        """Load model and processor"""
        raise NotImplementedError
    
    def analyze_layout(
        self,
        image: Image.Image,
        text: Optional[str] = None,
        boxes: Optional[List[Tuple[int, int, int, int]]] = None
    ) -> DocumentLayout:
        """Analyze document layout"""
        raise NotImplementedError
    
    def extract_entities(
        self,
        image: Image.Image,
        text: Optional[str] = None
    ) -> List[ExtractedEntity]:
        """Extract entities from document"""
        raise NotImplementedError
    
    def unload(self) -> None:
        """Unload model from memory"""
        if self.model is not None:
            del self.model
            self.model = None
        if self.processor is not None:
            del self.processor
            self.processor = None
        
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        elif torch.backends.mps.is_available():
            torch.mps.empty_cache()


class LayoutLMv3Model(DocumentUnderstandingModel):
    """LayoutLMv3 document understanding model"""
    
    def __init__(self, model_name: str = "microsoft/layoutlmv3-base", device: str = "cpu"):
        super().__init__(model_name, device)
        self.label_map = {}
    
    def load(self) -> None:
        """Load LayoutLMv3 model and processor"""
        try:
            logger.info(f"Loading LayoutLMv3 model: {self.model_name}")
            
            # Load processor
            self.processor = LayoutLMv3Processor.from_pretrained(
                self.model_name,
                cache_dir=str(settings.model_cache_dir),
                apply_ocr=False  # We handle OCR separately
            )
            
            # Load model
            self.model = LayoutLMv3ForTokenClassification.from_pretrained(
                self.model_name,
                cache_dir=str(settings.model_cache_dir)
            )
            
            # Move to device
            self.model.to(self.device)
            self.model.eval()
            
            # Setup label map
            self.label_map = self.model.config.id2label
            
            logger.info(f"LayoutLMv3 model loaded successfully on {self.device}")
            
        except Exception as e:
            logger.error(f"Failed to load LayoutLMv3 model: {str(e)}")
            raise
    
    def analyze_layout(
        self,
        image: Image.Image,
        text: Optional[str] = None,
        boxes: Optional[List[Tuple[int, int, int, int]]] = None
    ) -> DocumentLayout:
        """Analyze document layout using LayoutLMv3"""
        if self.model is None:
            self.load()
        
        try:
            # Prepare inputs
            if text and boxes:
                # Use provided text and boxes
                words = text.split()
                encoding = self.processor(
                    image,
                    words,
                    boxes=boxes,
                    return_tensors="pt",
                    truncation=True,
                    padding="max_length",
                    max_length=512
                )
            else:
                # Use OCR from processor
                encoding = self.processor(
                    image,
                    return_tensors="pt",
                    truncation=True,
                    padding="max_length",
                    max_length=512
                )
            
            # Move to device
            encoding = {k: v.to(self.device) for k, v in encoding.items()}
            
            # Run inference
            with torch.no_grad():
                outputs = self.model(**encoding)
                predictions = outputs.logits.argmax(-1).squeeze().tolist()
            
            # Process predictions
            sections = self._extract_sections(predictions, encoding)
            reading_order = self._determine_reading_order(sections)
            visual_elements = self._identify_visual_elements(sections)
            bounding_boxes = self._extract_bounding_boxes(encoding)
            
            # Calculate confidence
            confidence = self._calculate_confidence(outputs.logits)
            
            return DocumentLayout(
                page_number=0,
                sections=sections,
                reading_order=reading_order,
                visual_elements=visual_elements,
                bounding_boxes=bounding_boxes,
                confidence=confidence
            )
            
        except Exception as e:
            logger.error(f"Layout analysis failed: {str(e)}")
            raise
    
    def extract_entities(
        self,
        image: Image.Image,
        text: Optional[str] = None
    ) -> List[ExtractedEntity]:
        """Extract entities using LayoutLMv3"""
        if self.model is None:
            self.load()
        
        try:
            # Prepare inputs
            encoding = self.processor(
                image,
                text,
                return_tensors="pt",
                truncation=True,
                padding="max_length",
                max_length=512
            )
            
            # Move to device
            encoding = {k: v.to(self.device) for k, v in encoding.items()}
            
            # Run inference
            with torch.no_grad():
                outputs = self.model(**encoding)
                predictions = outputs.logits.argmax(-1).squeeze().tolist()
                probabilities = torch.softmax(outputs.logits, dim=-1).squeeze()
            
            # Extract entities
            entities = []
            current_entity = None
            
            for idx, (pred, prob) in enumerate(zip(predictions, probabilities)):
                label = self.label_map.get(pred, "O")
                confidence = prob[pred].item()
                
                if label.startswith("B-"):
                    # Begin new entity
                    if current_entity:
                        entities.append(current_entity)
                    
                    entity_type = label[2:]
                    current_entity = ExtractedEntity(
                        entity_type=entity_type,
                        text="",
                        confidence=confidence
                    )
                elif label.startswith("I-") and current_entity:
                    # Continue entity
                    current_entity.confidence = (current_entity.confidence + confidence) / 2
                elif label == "O" and current_entity:
                    # End entity
                    entities.append(current_entity)
                    current_entity = None
            
            # Add last entity
            if current_entity:
                entities.append(current_entity)
            
            return entities
            
        except Exception as e:
            logger.error(f"Entity extraction failed: {str(e)}")
            raise
    
    def _extract_sections(
        self,
        predictions: List[int],
        encoding: Dict[str, torch.Tensor]
    ) -> List[Dict[str, Any]]:
        """Extract document sections from predictions"""
        sections = []
        current_section = None
        
        for idx, pred in enumerate(predictions):
            label = self.label_map.get(pred, "O")
            
            if label in ["title", "heading", "section_header"]:
                if current_section:
                    sections.append(current_section)
                current_section = {
                    "type": label,
                    "start_idx": idx,
                    "tokens": []
                }
            elif current_section:
                current_section["tokens"].append(idx)
        
        if current_section:
            sections.append(current_section)
        
        return sections
    
    def _determine_reading_order(
        self,
        sections: List[Dict[str, Any]]
    ) -> List[int]:
        """Determine reading order of sections"""
        # Simple top-to-bottom, left-to-right ordering
        # In a real implementation, this would use spatial information
        return list(range(len(sections)))
    
    def _identify_visual_elements(
        self,
        sections: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        """Identify visual elements like figures and tables"""
        visual_elements = []
        
        for idx, section in enumerate(sections):
            if section.get("type") in ["figure", "table", "chart"]:
                visual_elements.append({
                    "type": section["type"],
                    "section_idx": idx,
                    "bbox": section.get("bbox")
                })
        
        return visual_elements
    
    def _extract_bounding_boxes(
        self,
        encoding: Dict[str, torch.Tensor]
    ) -> List[Dict[str, Any]]:
        """Extract bounding boxes from encoding"""
        boxes = []
        
        if "bbox" in encoding:
            bbox_tensor = encoding["bbox"].squeeze()
            for idx, bbox in enumerate(bbox_tensor):
                boxes.append({
                    "token_idx": idx,
                    "bbox": bbox.tolist()
                })
        
        return boxes
    
    def _calculate_confidence(self, logits: torch.Tensor) -> float:
        """Calculate overall confidence score"""
        probabilities = torch.softmax(logits, dim=-1)
        max_probs = probabilities.max(dim=-1).values
        return max_probs.mean().item()


class DonutModel(DocumentUnderstandingModel):
    """Donut document understanding model"""
    
    def __init__(self, model_name: str = "naver-clova-ix/donut-base", device: str = "cpu"):
        super().__init__(model_name, device)
    
    def load(self) -> None:
        """Load Donut model and processor"""
        try:
            logger.info(f"Loading Donut model: {self.model_name}")
            
            # Load processor
            self.processor = DonutProcessor.from_pretrained(
                self.model_name,
                cache_dir=str(settings.model_cache_dir)
            )
            
            # Load model
            self.model = VisionEncoderDecoderModel.from_pretrained(
                self.model_name,
                cache_dir=str(settings.model_cache_dir)
            )
            
            # Move to device
            self.model.to(self.device)
            self.model.eval()
            
            logger.info(f"Donut model loaded successfully on {self.device}")
            
        except Exception as e:
            logger.error(f"Failed to load Donut model: {str(e)}")
            raise
    
    def analyze_layout(
        self,
        image: Image.Image,
        text: Optional[str] = None,
        boxes: Optional[List[Tuple[int, int, int, int]]] = None
    ) -> DocumentLayout:
        """Analyze document layout using Donut"""
        if self.model is None:
            self.load()
        
        try:
            # Donut uses a different approach - it generates structured output
            # This is a simplified implementation
            pixel_values = self.processor(image, return_tensors="pt").pixel_values
            pixel_values = pixel_values.to(self.device)
            
            # Generate output
            with torch.no_grad():
                outputs = self.model.generate(
                    pixel_values,
                    max_length=512,
                    num_beams=1,
                    return_dict_in_generate=True
                )
            
            # Decode output
            sequence = self.processor.batch_decode(outputs.sequences)[0]
            
            # Parse structured output (simplified)
            sections = self._parse_donut_output(sequence)
            
            return DocumentLayout(
                page_number=0,
                sections=sections,
                reading_order=list(range(len(sections))),
                visual_elements=[],
                bounding_boxes=[],
                confidence=0.8  # Placeholder
            )
            
        except Exception as e:
            logger.error(f"Donut layout analysis failed: {str(e)}")
            raise
    
    def extract_entities(
        self,
        image: Image.Image,
        text: Optional[str] = None
    ) -> List[ExtractedEntity]:
        """Extract entities using Donut"""
        # Donut extracts entities through its generative approach
        # This would need task-specific prompting
        logger.warning("Donut entity extraction not fully implemented")
        return []
    
    def _parse_donut_output(self, sequence: str) -> List[Dict[str, Any]]:
        """Parse Donut's structured output"""
        # This is a simplified parser
        # Real implementation would parse JSON-like structure
        sections = []
        
        # Basic parsing logic
        if sequence:
            sections.append({
                "type": "content",
                "text": sequence,
                "confidence": 0.8
            })
        
        return sections


def create_document_model(
    model_name: Optional[str] = None,
    device: Optional[str] = None
) -> Optional[DocumentUnderstandingModel]:
    """Factory function to create document understanding model"""
    
    if model_name is None:
        model_name = settings.document_model
    
    if model_name is None or model_name.lower() == "none":
        logger.info("No document understanding model configured")
        return None
    
    if device is None:
        if settings.enable_gpu:
            if torch.cuda.is_available():
                device = "cuda"
            elif torch.backends.mps.is_available():
                device = "mps"
            else:
                device = "cpu"
        else:
            device = "cpu"
    
    logger.info(f"Creating document model: {model_name} on {device}")
    
    # Detect model type and create appropriate instance
    model_name_lower = model_name.lower()
    
    if "layoutlm" in model_name_lower:
        return LayoutLMv3Model(model_name, device)
    elif "donut" in model_name_lower:
        return DonutModel(model_name, device)
    else:
        logger.warning(f"Unknown model type: {model_name}, defaulting to LayoutLMv3")
        return LayoutLMv3Model(model_name, device)
