"""
Intelligent text chunking for optimal embedding generation.

This module provides semantic chunking strategies that respect document structure,
sentence boundaries, and special content types.
"""

import logging
import re
from typing import List, Dict, Optional, Tuple
from dataclasses import dataclass
from enum import Enum

logger = logging.getLogger(__name__)


class ChunkType(Enum):
    """Types of content chunks"""
    TEXT = "text"
    TABLE = "table"
    CODE = "code"
    EQUATION = "equation"
    LIST = "list"
    HEADING = "heading"


@dataclass
class TextChunk:
    """Represents a chunk of text with metadata"""
    text: str
    chunk_type: ChunkType
    start_pos: int
    end_pos: int
    page_number: Optional[int] = None
    section: Optional[str] = None
    metadata: Optional[Dict] = None
    
    def __len__(self):
        return len(self.text)
    
    def to_dict(self) -> Dict:
        """Convert chunk to dictionary"""
        return {
            "text": self.text,
            "type": self.chunk_type.value,
            "start_pos": self.start_pos,
            "end_pos": self.end_pos,
            "page_number": self.page_number,
            "section": self.section,
            "metadata": self.metadata or {}
        }


class TextChunker:
    """
    Intelligent text chunking with semantic awareness.
    
    Supports multiple chunking strategies:
    - Fixed size with overlap
    - Sentence-based chunking
    - Semantic chunking based on document structure
    - Special handling for tables, code, equations
    """
    
    def __init__(
        self,
        chunk_size: int = 512,
        chunk_overlap: int = 50,
        min_chunk_size: int = 100,
        max_chunk_size: int = 1000,
        respect_sentence_boundary: bool = True
    ):
        """
        Initialize text chunker.
        
        Args:
            chunk_size: Target chunk size in characters
            chunk_overlap: Overlap between chunks in characters
            min_chunk_size: Minimum chunk size (smaller chunks are merged)
            max_chunk_size: Maximum chunk size (larger chunks are split)
            respect_sentence_boundary: Whether to split at sentence boundaries
        """
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap
        self.min_chunk_size = min_chunk_size
        self.max_chunk_size = max_chunk_size
        self.respect_sentence_boundary = respect_sentence_boundary
        
        # Sentence boundary patterns
        self.sentence_endings = re.compile(r'[.!?]+[\s\n]+')
        
        # Special content patterns
        self.code_pattern = re.compile(r'```[\s\S]*?```|`[^`]+`')
        self.equation_pattern = re.compile(r'\$\$[\s\S]*?\$\$|\$[^$]+\$')
        self.heading_pattern = re.compile(r'^#{1,6}\s+.+$', re.MULTILINE)
        self.list_pattern = re.compile(r'^[\s]*[-*+•]\s+.+$', re.MULTILINE)
        
        logger.info(f"TextChunker initialized: size={chunk_size}, overlap={chunk_overlap}")
    
    def chunk_text(
        self,
        text: str,
        page_number: Optional[int] = None,
        section: Optional[str] = None
    ) -> List[TextChunk]:
        """
        Chunk text using intelligent strategy.
        
        Args:
            text: Input text to chunk
            page_number: Optional page number for metadata
            section: Optional section name for metadata
            
        Returns:
            List of TextChunk objects
        """
        if not text or not text.strip():
            return []
        
        # Detect and extract special content
        special_chunks = self._extract_special_content(text)
        
        # If we have special content, chunk around it
        if special_chunks:
            return self._chunk_with_special_content(
                text, special_chunks, page_number, section
            )
        
        # Otherwise, use standard chunking
        return self._chunk_standard(text, page_number, section)
    
    def _extract_special_content(self, text: str) -> List[Tuple[int, int, ChunkType]]:
        """
        Extract positions of special content (code, equations, etc.)
        
        Returns:
            List of (start, end, type) tuples
        """
        special_content = []
        
        # Find code blocks
        for match in self.code_pattern.finditer(text):
            special_content.append((match.start(), match.end(), ChunkType.CODE))
        
        # Find equations
        for match in self.equation_pattern.finditer(text):
            special_content.append((match.start(), match.end(), ChunkType.EQUATION))
        
        # Sort by position
        special_content.sort(key=lambda x: x[0])
        
        return special_content
    
    def _chunk_with_special_content(
        self,
        text: str,
        special_chunks: List[Tuple[int, int, ChunkType]],
        page_number: Optional[int],
        section: Optional[str]
    ) -> List[TextChunk]:
        """Chunk text while preserving special content"""
        chunks = []
        current_pos = 0
        
        for start, end, chunk_type in special_chunks:
            # Chunk text before special content
            if start > current_pos:
                text_before = text[current_pos:start]
                chunks.extend(self._chunk_standard(text_before, page_number, section))
            
            # Add special content as single chunk
            special_text = text[start:end]
            chunks.append(TextChunk(
                text=special_text,
                chunk_type=chunk_type,
                start_pos=start,
                end_pos=end,
                page_number=page_number,
                section=section
            ))
            
            current_pos = end
        
        # Chunk remaining text
        if current_pos < len(text):
            remaining = text[current_pos:]
            chunks.extend(self._chunk_standard(remaining, page_number, section))
        
        return chunks
    
    def _chunk_standard(
        self,
        text: str,
        page_number: Optional[int],
        section: Optional[str]
    ) -> List[TextChunk]:
        """Standard text chunking with overlap"""
        if not text or not text.strip():
            return []
        
        chunks = []
        
        if self.respect_sentence_boundary:
            # Split into sentences first
            sentences = self._split_sentences(text)
            chunks = self._chunk_by_sentences(sentences, page_number, section)
        else:
            # Simple fixed-size chunking
            chunks = self._chunk_fixed_size(text, page_number, section)
        
        return chunks
    
    def _split_sentences(self, text: str) -> List[str]:
        """Split text into sentences"""
        # Split on sentence boundaries
        sentences = self.sentence_endings.split(text)
        
        # Clean up and filter empty sentences
        sentences = [s.strip() for s in sentences if s.strip()]
        
        return sentences
    
    def _chunk_by_sentences(
        self,
        sentences: List[str],
        page_number: Optional[int],
        section: Optional[str]
    ) -> List[TextChunk]:
        """Chunk text by combining sentences up to chunk size"""
        chunks = []
        current_chunk = []
        current_size = 0
        start_pos = 0
        
        for sentence in sentences:
            sentence_len = len(sentence)
            
            # If single sentence exceeds max size, split it
            if sentence_len > self.max_chunk_size:
                # Save current chunk if exists
                if current_chunk:
                    chunk_text = " ".join(current_chunk)
                    chunks.append(TextChunk(
                        text=chunk_text,
                        chunk_type=ChunkType.TEXT,
                        start_pos=start_pos,
                        end_pos=start_pos + len(chunk_text),
                        page_number=page_number,
                        section=section
                    ))
                    current_chunk = []
                    current_size = 0
                
                # Split long sentence
                sub_chunks = self._chunk_fixed_size(sentence, page_number, section)
                chunks.extend(sub_chunks)
                start_pos += sentence_len
                continue
            
            # Check if adding sentence exceeds chunk size
            if current_size + sentence_len > self.chunk_size and current_chunk:
                # Save current chunk
                chunk_text = " ".join(current_chunk)
                chunks.append(TextChunk(
                    text=chunk_text,
                    chunk_type=ChunkType.TEXT,
                    start_pos=start_pos,
                    end_pos=start_pos + len(chunk_text),
                    page_number=page_number,
                    section=section
                ))
                
                # Start new chunk with overlap
                overlap_text = self._get_overlap_text(current_chunk)
                current_chunk = [overlap_text, sentence] if overlap_text else [sentence]
                current_size = len(overlap_text) + sentence_len if overlap_text else sentence_len
                start_pos += len(chunk_text) - len(overlap_text)
            else:
                # Add sentence to current chunk
                current_chunk.append(sentence)
                current_size += sentence_len
        
        # Add final chunk
        if current_chunk:
            chunk_text = " ".join(current_chunk)
            if len(chunk_text) >= self.min_chunk_size:
                chunks.append(TextChunk(
                    text=chunk_text,
                    chunk_type=ChunkType.TEXT,
                    start_pos=start_pos,
                    end_pos=start_pos + len(chunk_text),
                    page_number=page_number,
                    section=section
                ))
            elif chunks:
                # Merge small final chunk with previous
                chunks[-1].text += " " + chunk_text
                chunks[-1].end_pos += len(chunk_text) + 1
        
        return chunks
    
    def _chunk_fixed_size(
        self,
        text: str,
        page_number: Optional[int],
        section: Optional[str]
    ) -> List[TextChunk]:
        """Simple fixed-size chunking with overlap"""
        chunks = []
        start = 0
        text_len = len(text)
        
        while start < text_len:
            end = min(start + self.chunk_size, text_len)
            chunk_text = text[start:end]
            
            if len(chunk_text.strip()) >= self.min_chunk_size:
                chunks.append(TextChunk(
                    text=chunk_text,
                    chunk_type=ChunkType.TEXT,
                    start_pos=start,
                    end_pos=end,
                    page_number=page_number,
                    section=section
                ))
            
            # Move start position with overlap
            start = end - self.chunk_overlap
            
            # Prevent infinite loop
            if start >= end:
                break
        
        return chunks
    
    def _get_overlap_text(self, sentences: List[str]) -> str:
        """Get overlap text from previous chunk"""
        if not sentences:
            return ""
        
        # Take last few sentences that fit in overlap size
        overlap_text = ""
        for sentence in reversed(sentences):
            if len(overlap_text) + len(sentence) <= self.chunk_overlap:
                overlap_text = sentence + " " + overlap_text
            else:
                break
        
        return overlap_text.strip()
    
    def chunk_by_structure(
        self,
        text: str,
        structure: List[Dict],
        page_number: Optional[int] = None
    ) -> List[TextChunk]:
        """
        Chunk text based on document structure.
        
        Args:
            text: Full document text
            structure: List of structure elements from DocumentStructureAnalyzer
            page_number: Optional page number
            
        Returns:
            List of TextChunk objects
        """
        chunks = []
        
        for element in structure:
            element_type = element.get("type", "paragraph")
            element_text = element.get("text", "")
            start_pos = element.get("start_pos", 0)
            end_pos = element.get("end_pos", len(element_text))
            section = element.get("section")
            
            # Map element type to chunk type
            chunk_type = self._map_element_type(element_type)
            
            # For headings and short elements, keep as single chunk
            if chunk_type == ChunkType.HEADING or len(element_text) < self.chunk_size:
                chunks.append(TextChunk(
                    text=element_text,
                    chunk_type=chunk_type,
                    start_pos=start_pos,
                    end_pos=end_pos,
                    page_number=page_number,
                    section=section,
                    metadata={"element_type": element_type}
                ))
            else:
                # Chunk long elements
                sub_chunks = self.chunk_text(element_text, page_number, section)
                for chunk in sub_chunks:
                    chunk.metadata = {"element_type": element_type}
                chunks.extend(sub_chunks)
        
        return chunks
    
    def _map_element_type(self, element_type: str) -> ChunkType:
        """Map document element type to chunk type"""
        type_mapping = {
            "heading": ChunkType.HEADING,
            "title": ChunkType.HEADING,
            "list": ChunkType.LIST,
            "table": ChunkType.TABLE,
            "code": ChunkType.CODE,
            "equation": ChunkType.EQUATION,
        }
        return type_mapping.get(element_type.lower(), ChunkType.TEXT)
    
    def merge_small_chunks(self, chunks: List[TextChunk]) -> List[TextChunk]:
        """Merge chunks that are too small"""
        if not chunks:
            return []
        
        merged = []
        current = chunks[0]
        
        for next_chunk in chunks[1:]:
            # If current chunk is too small and same type, merge with next
            if (len(current) < self.min_chunk_size and 
                current.chunk_type == next_chunk.chunk_type):
                current.text += " " + next_chunk.text
                current.end_pos = next_chunk.end_pos
            else:
                merged.append(current)
                current = next_chunk
        
        # Add last chunk
        merged.append(current)
        
        return merged
    
    def get_chunk_stats(self, chunks: List[TextChunk]) -> Dict:
        """Get statistics about chunks"""
        if not chunks:
            return {
                "total_chunks": 0,
                "avg_size": 0,
                "min_size": 0,
                "max_size": 0,
                "type_distribution": {}
            }
        
        sizes = [len(chunk) for chunk in chunks]
        type_counts = {}
        for chunk in chunks:
            type_name = chunk.chunk_type.value
            type_counts[type_name] = type_counts.get(type_name, 0) + 1
        
        return {
            "total_chunks": len(chunks),
            "avg_size": sum(sizes) / len(sizes),
            "min_size": min(sizes),
            "max_size": max(sizes),
            "type_distribution": type_counts
        }
