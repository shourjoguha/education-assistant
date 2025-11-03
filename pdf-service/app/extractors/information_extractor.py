"""Structured information extraction from documents"""

import logging
import re
from typing import List, Dict, Optional, Tuple, Any
from dataclasses import dataclass, field
from enum import Enum
from PIL import Image

from app.extractors.document_understanding import (
    DocumentUnderstandingModel,
    ExtractedEntity
)

logger = logging.getLogger(__name__)


class EntityType(str, Enum):
    """Types of entities to extract"""
    CONCEPT = "concept"
    DEFINITION = "definition"
    THEOREM = "theorem"
    FORMULA = "formula"
    ALGORITHM = "algorithm"
    EXAMPLE = "example"
    EXERCISE = "exercise"
    REFERENCE = "reference"
    CITATION = "citation"
    AUTHOR = "author"
    DATE = "date"
    KEYWORD = "keyword"
    TERM = "term"


@dataclass
class KeyValuePair:
    """Extracted key-value pair"""
    key: str
    value: str
    confidence: float = 1.0
    bbox: Optional[Tuple[int, int, int, int]] = None
    page: Optional[int] = None
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass
class Citation:
    """Extracted citation or reference"""
    citation_text: str
    citation_type: str  # inline, footnote, bibliography
    authors: List[str] = field(default_factory=list)
    title: Optional[str] = None
    year: Optional[str] = None
    venue: Optional[str] = None
    doi: Optional[str] = None
    url: Optional[str] = None
    page: Optional[int] = None
    confidence: float = 1.0
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass
class MathEquation:
    """Extracted mathematical equation"""
    equation_text: str
    equation_type: str  # inline, display, numbered
    latex: Optional[str] = None
    variables: List[str] = field(default_factory=list)
    bbox: Optional[Tuple[int, int, int, int]] = None
    page: Optional[int] = None
    confidence: float = 1.0
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass
class CodeBlock:
    """Extracted code block"""
    code: str
    language: Optional[str] = None
    line_numbers: bool = False
    bbox: Optional[Tuple[int, int, int, int]] = None
    page: Optional[int] = None
    confidence: float = 1.0
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass
class EducationalEntity:
    """Extracted educational entity"""
    entity_type: EntityType
    text: str
    context: Optional[str] = None
    related_entities: List[str] = field(default_factory=list)
    bbox: Optional[Tuple[int, int, int, int]] = None
    page: Optional[int] = None
    confidence: float = 1.0
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass
class ExtractedInformation:
    """Complete extracted information from document"""
    key_value_pairs: List[KeyValuePair] = field(default_factory=list)
    citations: List[Citation] = field(default_factory=list)
    equations: List[MathEquation] = field(default_factory=list)
    code_blocks: List[CodeBlock] = field(default_factory=list)
    educational_entities: List[EducationalEntity] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)


class InformationExtractor:
    """Extract structured information from documents"""
    
    def __init__(self, model: Optional[DocumentUnderstandingModel] = None):
        self.model = model
        
        # Compile regex patterns
        self._compile_patterns()
    
    def _compile_patterns(self):
        """Compile regex patterns for extraction"""
        # Citation patterns
        self.citation_patterns = [
            # Author (Year) format
            re.compile(r'\b([A-Z][a-z]+(?:\s+et\s+al\.?)?)\s*\((\d{4})\)'),
            # [Number] format
            re.compile(r'\[(\d+)\]'),
            # (Author, Year) format
            re.compile(r'\(([A-Z][a-z]+(?:\s+et\s+al\.?)?),\s*(\d{4})\)'),
        ]
        
        # Equation patterns
        self.equation_patterns = [
            # LaTeX-style equations
            re.compile(r'\$\$(.+?)\$\$', re.DOTALL),
            re.compile(r'\$(.+?)\$'),
            # Common math symbols
            re.compile(r'[∫∑∏√∂∇∆≈≠≤≥±×÷]'),
        ]
        
        # Code block patterns
        self.code_patterns = [
            # Markdown code blocks
            re.compile(r'```(\w+)?\n(.*?)```', re.DOTALL),
            # Indented code
            re.compile(r'(?:^|\n)((?:    |\t).+(?:\n(?:    |\t).+)*)', re.MULTILINE),
        ]
        
        # Educational entity patterns
        self.definition_patterns = [
            re.compile(r'(?:Definition|Def\.?)\s*\d*[:\.]?\s*(.+?)(?:\.|$)', re.IGNORECASE),
            re.compile(r'(?:is|are)\s+defined\s+as\s+(.+?)(?:\.|$)', re.IGNORECASE),
        ]
        
        self.theorem_patterns = [
            re.compile(r'(?:Theorem|Lemma|Corollary|Proposition)\s*\d*[:\.]?\s*(.+?)(?:\.|$)', re.IGNORECASE),
        ]
        
        self.example_patterns = [
            re.compile(r'(?:Example|Ex\.?)\s*\d*[:\.]?\s*(.+?)(?:\.|$)', re.IGNORECASE),
        ]
    
    def extract_all(
        self,
        text: str,
        image: Optional[Image.Image] = None,
        page_number: int = 0
    ) -> ExtractedInformation:
        """Extract all structured information"""
        logger.info(f"Extracting structured information from page {page_number}")
        
        extracted = ExtractedInformation()
        
        # Extract different types of information
        extracted.key_value_pairs = self.extract_key_value_pairs(text, page_number)
        extracted.citations = self.extract_citations(text, page_number)
        extracted.equations = self.extract_equations(text, page_number)
        extracted.code_blocks = self.extract_code_blocks(text, page_number)
        extracted.educational_entities = self.extract_educational_entities(text, page_number)
        
        # Use model for enhanced extraction if available
        if self.model and image:
            model_entities = self.model.extract_entities(image, text)
            extracted.educational_entities.extend(
                self._convert_model_entities(model_entities, page_number)
            )
        
        # Add metadata
        extracted.metadata = {
            "page": page_number,
            "num_key_value_pairs": len(extracted.key_value_pairs),
            "num_citations": len(extracted.citations),
            "num_equations": len(extracted.equations),
            "num_code_blocks": len(extracted.code_blocks),
            "num_entities": len(extracted.educational_entities)
        }
        
        return extracted
    
    def extract_key_value_pairs(
        self,
        text: str,
        page_number: int = 0
    ) -> List[KeyValuePair]:
        """Extract key-value pairs from text"""
        pairs = []
        
        # Pattern: "Key: Value" or "Key = Value"
        kv_pattern = re.compile(r'([A-Z][A-Za-z\s]+?):\s*(.+?)(?:\n|$)', re.MULTILINE)
        
        for match in kv_pattern.finditer(text):
            key = match.group(1).strip()
            value = match.group(2).strip()
            
            # Filter out likely false positives
            if len(key) > 50 or len(value) > 500:
                continue
            
            pairs.append(KeyValuePair(
                key=key,
                value=value,
                confidence=0.8,
                page=page_number
            ))
        
        return pairs
    
    def extract_citations(
        self,
        text: str,
        page_number: int = 0
    ) -> List[Citation]:
        """Extract citations and references"""
        citations = []
        
        # Extract inline citations
        for pattern in self.citation_patterns:
            for match in pattern.finditer(text):
                citation_text = match.group(0)
                
                # Parse citation details
                authors = []
                year = None
                
                if len(match.groups()) >= 2:
                    authors = [match.group(1)]
                    year = match.group(2) if len(match.groups()) >= 2 else None
                
                citations.append(Citation(
                    citation_text=citation_text,
                    citation_type="inline",
                    authors=authors,
                    year=year,
                    page=page_number,
                    confidence=0.7
                ))
        
        # Extract bibliography entries
        bib_pattern = re.compile(
            r'(?:^|\n)([A-Z][A-Za-z\s,\.]+?)\s*\((\d{4})\)\.\s*(.+?)\.(?:\s+(.+?)\.)?',
            re.MULTILINE
        )
        
        for match in bib_pattern.finditer(text):
            authors_str = match.group(1)
            year = match.group(2)
            title = match.group(3)
            venue = match.group(4) if len(match.groups()) >= 4 else None
            
            # Parse authors
            authors = [a.strip() for a in authors_str.split(',')]
            
            citations.append(Citation(
                citation_text=match.group(0),
                citation_type="bibliography",
                authors=authors,
                title=title,
                year=year,
                venue=venue,
                page=page_number,
                confidence=0.8
            ))
        
        return citations
    
    def extract_equations(
        self,
        text: str,
        page_number: int = 0
    ) -> List[MathEquation]:
        """Extract mathematical equations"""
        equations = []
        
        # Extract LaTeX equations
        for pattern in self.equation_patterns[:2]:  # LaTeX patterns
            for match in pattern.finditer(text):
                equation_text = match.group(1) if len(match.groups()) > 0 else match.group(0)
                equation_type = "display" if "$$" in match.group(0) else "inline"
                
                # Extract variables (single letters)
                variables = list(set(re.findall(r'\b([a-zA-Z])\b', equation_text)))
                
                equations.append(MathEquation(
                    equation_text=equation_text,
                    equation_type=equation_type,
                    latex=equation_text,
                    variables=variables,
                    page=page_number,
                    confidence=0.9
                ))
        
        # Detect equations by math symbols
        lines = text.split('\n')
        for line in lines:
            if self.equation_patterns[2].search(line):  # Math symbols pattern
                # Check if not already extracted
                if not any(eq.equation_text in line for eq in equations):
                    equations.append(MathEquation(
                        equation_text=line.strip(),
                        equation_type="inline",
                        page=page_number,
                        confidence=0.6
                    ))
        
        return equations
    
    def extract_code_blocks(
        self,
        text: str,
        page_number: int = 0
    ) -> List[CodeBlock]:
        """Extract code blocks"""
        code_blocks = []
        
        # Extract markdown code blocks
        for match in self.code_patterns[0].finditer(text):
            language = match.group(1) if match.group(1) else None
            code = match.group(2).strip()
            
            code_blocks.append(CodeBlock(
                code=code,
                language=language,
                page=page_number,
                confidence=0.95
            ))
        
        # Extract indented code blocks
        for match in self.code_patterns[1].finditer(text):
            code = match.group(1).strip()
            
            # Remove indentation
            lines = code.split('\n')
            min_indent = min(len(line) - len(line.lstrip()) for line in lines if line.strip())
            code = '\n'.join(line[min_indent:] for line in lines)
            
            # Check if not already extracted
            if not any(cb.code == code for cb in code_blocks):
                code_blocks.append(CodeBlock(
                    code=code,
                    page=page_number,
                    confidence=0.7
                ))
        
        return code_blocks
    
    def extract_educational_entities(
        self,
        text: str,
        page_number: int = 0
    ) -> List[EducationalEntity]:
        """Extract educational entities (concepts, definitions, etc.)"""
        entities = []
        
        # Extract definitions
        for pattern in self.definition_patterns:
            for match in pattern.finditer(text):
                definition_text = match.group(1).strip() if len(match.groups()) > 0 else match.group(0)
                
                entities.append(EducationalEntity(
                    entity_type=EntityType.DEFINITION,
                    text=definition_text,
                    context=match.group(0),
                    page=page_number,
                    confidence=0.8
                ))
        
        # Extract theorems
        for pattern in self.theorem_patterns:
            for match in pattern.finditer(text):
                theorem_text = match.group(1).strip() if len(match.groups()) > 0 else match.group(0)
                
                entities.append(EducationalEntity(
                    entity_type=EntityType.THEOREM,
                    text=theorem_text,
                    context=match.group(0),
                    page=page_number,
                    confidence=0.85
                ))
        
        # Extract examples
        for pattern in self.example_patterns:
            for match in pattern.finditer(text):
                example_text = match.group(1).strip() if len(match.groups()) > 0 else match.group(0)
                
                entities.append(EducationalEntity(
                    entity_type=EntityType.EXAMPLE,
                    text=example_text,
                    context=match.group(0),
                    page=page_number,
                    confidence=0.75
                ))
        
        # Extract concepts (capitalized terms)
        concept_pattern = re.compile(r'\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,3})\b')
        seen_concepts = set()
        
        for match in concept_pattern.finditer(text):
            concept = match.group(1)
            
            # Filter common words and duplicates
            if concept not in seen_concepts and len(concept) > 3:
                # Check if it's a likely concept (appears multiple times or in definition context)
                if text.count(concept) >= 2 or any(p.search(text) for p in self.definition_patterns):
                    entities.append(EducationalEntity(
                        entity_type=EntityType.CONCEPT,
                        text=concept,
                        page=page_number,
                        confidence=0.6
                    ))
                    seen_concepts.add(concept)
        
        return entities
    
    def _convert_model_entities(
        self,
        model_entities: List[ExtractedEntity],
        page_number: int
    ) -> List[EducationalEntity]:
        """Convert model entities to educational entities"""
        entities = []
        
        for model_entity in model_entities:
            # Map model entity type to educational entity type
            entity_type = self._map_entity_type(model_entity.entity_type)
            
            entities.append(EducationalEntity(
                entity_type=entity_type,
                text=model_entity.text,
                bbox=model_entity.bbox,
                page=page_number,
                confidence=model_entity.confidence,
                metadata={"source": "model"}
            ))
        
        return entities
    
    def _map_entity_type(self, model_type: str) -> EntityType:
        """Map model entity type to EntityType enum"""
        type_mapping = {
            "concept": EntityType.CONCEPT,
            "definition": EntityType.DEFINITION,
            "theorem": EntityType.THEOREM,
            "formula": EntityType.FORMULA,
            "algorithm": EntityType.ALGORITHM,
            "example": EntityType.EXAMPLE,
            "reference": EntityType.REFERENCE,
            "citation": EntityType.CITATION,
        }
        
        return type_mapping.get(model_type.lower(), EntityType.TERM)
    
    def filter_by_confidence(
        self,
        extracted: ExtractedInformation,
        min_confidence: float = 0.7
    ) -> ExtractedInformation:
        """Filter extracted information by confidence threshold"""
        filtered = ExtractedInformation()
        
        filtered.key_value_pairs = [
            kv for kv in extracted.key_value_pairs
            if kv.confidence >= min_confidence
        ]
        
        filtered.citations = [
            c for c in extracted.citations
            if c.confidence >= min_confidence
        ]
        
        filtered.equations = [
            eq for eq in extracted.equations
            if eq.confidence >= min_confidence
        ]
        
        filtered.code_blocks = [
            cb for cb in extracted.code_blocks
            if cb.confidence >= min_confidence
        ]
        
        filtered.educational_entities = [
            e for e in extracted.educational_entities
            if e.confidence >= min_confidence
        ]
        
        filtered.metadata = extracted.metadata.copy()
        filtered.metadata["filtered"] = True
        filtered.metadata["min_confidence"] = min_confidence
        
        return filtered


def extract_structured_information(
    text: str,
    image: Optional[Image.Image] = None,
    model: Optional[DocumentUnderstandingModel] = None,
    page_number: int = 0,
    min_confidence: float = 0.0
) -> ExtractedInformation:
    """Convenience function to extract structured information"""
    extractor = InformationExtractor(model)
    extracted = extractor.extract_all(text, image, page_number)
    
    if min_confidence > 0:
        extracted = extractor.filter_by_confidence(extracted, min_confidence)
    
    return extracted
