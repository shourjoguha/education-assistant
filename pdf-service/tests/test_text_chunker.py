"""Tests for text chunking"""

import pytest
from app.extractors.text_chunker import TextChunker, TextChunk, ChunkType


@pytest.fixture
def chunker():
    """Create text chunker instance"""
    return TextChunker(
        chunk_size=100,
        chunk_overlap=20,
        min_chunk_size=30,
        max_chunk_size=200
    )


class TestTextChunker:
    """Test text chunking functionality"""
    
    def test_initialization(self, chunker):
        """Test chunker initialization"""
        assert chunker.chunk_size == 100
        assert chunker.chunk_overlap == 20
        assert chunker.min_chunk_size == 30
        assert chunker.max_chunk_size == 200
        assert chunker.respect_sentence_boundary is True
    
    def test_empty_text(self, chunker):
        """Test chunking empty text"""
        chunks = chunker.chunk_text("")
        assert len(chunks) == 0
        
        chunks = chunker.chunk_text("   ")
        assert len(chunks) == 0
    
    def test_short_text(self, chunker):
        """Test chunking text shorter than chunk size"""
        text = "This is a short text."
        chunks = chunker.chunk_text(text)
        
        assert len(chunks) == 1
        assert chunks[0].text == text
        assert chunks[0].chunk_type == ChunkType.TEXT
    
    def test_long_text_sentence_boundary(self, chunker):
        """Test chunking respects sentence boundaries"""
        text = (
            "This is the first sentence. "
            "This is the second sentence. "
            "This is the third sentence. "
            "This is the fourth sentence. "
            "This is the fifth sentence."
        )
        
        chunks = chunker.chunk_text(text)
        
        assert len(chunks) > 1
        # Each chunk should end with sentence boundary
        for chunk in chunks[:-1]:
            assert chunk.text.rstrip().endswith('.')
    
    def test_chunk_overlap(self, chunker):
        """Test that chunks have proper overlap"""
        text = " ".join([f"Sentence {i}." for i in range(20)])
        chunks = chunker.chunk_text(text)
        
        assert len(chunks) > 1
        
        # Check overlap between consecutive chunks
        for i in range(len(chunks) - 1):
            chunk1_end = chunks[i].text[-20:]
            chunk2_start = chunks[i + 1].text[:20]
            # Should have some overlap
            assert len(chunk1_end) > 0 and len(chunk2_start) > 0
    
    def test_code_block_preservation(self, chunker):
        """Test that code blocks are preserved as single chunks"""
        text = (
            "Here is some text before code. "
            "```python\n"
            "def hello():\n"
            "    print('Hello, World!')\n"
            "```\n"
            "And some text after code."
        )
        
        chunks = chunker.chunk_text(text)
        
        # Should have code chunk
        code_chunks = [c for c in chunks if c.chunk_type == ChunkType.CODE]
        assert len(code_chunks) > 0
        assert "def hello()" in code_chunks[0].text
    
    def test_equation_preservation(self, chunker):
        """Test that equations are preserved"""
        text = (
            "The equation is $$E = mc^2$$ which shows "
            "the relationship between energy and mass."
        )
        
        chunks = chunker.chunk_text(text)
        
        # Should have equation chunk
        eq_chunks = [c for c in chunks if c.chunk_type == ChunkType.EQUATION]
        assert len(eq_chunks) > 0
        assert "E = mc^2" in eq_chunks[0].text
    
    def test_inline_code(self, chunker):
        """Test inline code handling"""
        text = "Use the `print()` function to output text."
        chunks = chunker.chunk_text(text)
        
        # Inline code should be detected
        code_chunks = [c for c in chunks if c.chunk_type == ChunkType.CODE]
        assert len(code_chunks) > 0
    
    def test_chunk_metadata(self, chunker):
        """Test chunk metadata"""
        text = "Test text for metadata."
        chunks = chunker.chunk_text(text, page_number=5, section="Introduction")
        
        assert len(chunks) > 0
        assert chunks[0].page_number == 5
        assert chunks[0].section == "Introduction"
    
    def test_chunk_positions(self, chunker):
        """Test chunk position tracking"""
        text = "First sentence. Second sentence. Third sentence."
        chunks = chunker.chunk_text(text)
        
        for chunk in chunks:
            assert chunk.start_pos >= 0
            assert chunk.end_pos > chunk.start_pos
            assert chunk.end_pos <= len(text)
    
    def test_fixed_size_chunking(self):
        """Test fixed-size chunking without sentence boundary"""
        chunker = TextChunker(
            chunk_size=50,
            chunk_overlap=10,
            respect_sentence_boundary=False
        )
        
        text = "a" * 200  # Long text without sentence boundaries
        chunks = chunker.chunk_text(text)
        
        assert len(chunks) > 1
        # Chunks should be approximately chunk_size
        for chunk in chunks[:-1]:
            assert abs(len(chunk) - 50) < 10
    
    def test_merge_small_chunks(self, chunker):
        """Test merging of small chunks"""
        # Create some small chunks
        chunks = [
            TextChunk("Small", ChunkType.TEXT, 0, 5),
            TextChunk("Also small", ChunkType.TEXT, 5, 15),
            TextChunk("This is a longer chunk that should not be merged", ChunkType.TEXT, 15, 64),
        ]
        
        merged = chunker.merge_small_chunks(chunks)
        
        # First two should be merged
        assert len(merged) < len(chunks)
        assert "Small Also small" in merged[0].text
    
    def test_chunk_by_structure(self, chunker):
        """Test structure-based chunking"""
        structure = [
            {
                "type": "heading",
                "text": "Introduction",
                "start_pos": 0,
                "end_pos": 12,
                "section": "intro"
            },
            {
                "type": "paragraph",
                "text": "This is a paragraph with some content.",
                "start_pos": 13,
                "end_pos": 52,
                "section": "intro"
            }
        ]
        
        chunks = chunker.chunk_by_structure("", structure, page_number=1)
        
        assert len(chunks) >= 2
        # First chunk should be heading
        heading_chunks = [c for c in chunks if c.chunk_type == ChunkType.HEADING]
        assert len(heading_chunks) > 0
        assert "Introduction" in heading_chunks[0].text
    
    def test_chunk_stats(self, chunker):
        """Test chunk statistics"""
        text = " ".join([f"Sentence {i}." for i in range(20)])
        chunks = chunker.chunk_text(text)
        
        stats = chunker.get_chunk_stats(chunks)
        
        assert stats["total_chunks"] == len(chunks)
        assert stats["avg_size"] > 0
        assert stats["min_size"] > 0
        assert stats["max_size"] >= stats["min_size"]
        assert "text" in stats["type_distribution"]
    
    def test_empty_chunk_stats(self, chunker):
        """Test stats for empty chunk list"""
        stats = chunker.get_chunk_stats([])
        
        assert stats["total_chunks"] == 0
        assert stats["avg_size"] == 0
    
    def test_chunk_to_dict(self):
        """Test chunk serialization"""
        chunk = TextChunk(
            text="Test text",
            chunk_type=ChunkType.TEXT,
            start_pos=0,
            end_pos=9,
            page_number=1,
            section="intro",
            metadata={"key": "value"}
        )
        
        chunk_dict = chunk.to_dict()
        
        assert chunk_dict["text"] == "Test text"
        assert chunk_dict["type"] == "text"
        assert chunk_dict["page_number"] == 1
        assert chunk_dict["section"] == "intro"
        assert chunk_dict["metadata"]["key"] == "value"
    
    def test_very_long_sentence(self, chunker):
        """Test handling of sentences longer than max_chunk_size"""
        # Create a very long sentence
        long_sentence = "This is a very long sentence. " * 20
        
        chunks = chunker.chunk_text(long_sentence)
        
        # Should split long sentence
        assert len(chunks) > 1
        # No chunk should exceed max_chunk_size significantly
        for chunk in chunks:
            assert len(chunk) <= chunker.max_chunk_size + 50  # Allow some tolerance
    
    def test_multiple_code_blocks(self, chunker):
        """Test multiple code blocks in text"""
        text = (
            "First paragraph. "
            "```python\ncode1()\n```\n"
            "Middle paragraph. "
            "```python\ncode2()\n```\n"
            "Last paragraph."
        )
        
        chunks = chunker.chunk_text(text)
        
        code_chunks = [c for c in chunks if c.chunk_type == ChunkType.CODE]
        assert len(code_chunks) == 2
    
    def test_mixed_special_content(self, chunker):
        """Test text with mixed special content"""
        text = (
            "Introduction text. "
            "```python\ncode()\n```\n"
            "Some math: $$x^2 + y^2 = z^2$$\n"
            "Conclusion text."
        )
        
        chunks = chunker.chunk_text(text)
        
        # Should have different chunk types
        types = set(c.chunk_type for c in chunks)
        assert ChunkType.CODE in types
        assert ChunkType.EQUATION in types
        assert ChunkType.TEXT in types
    
    def test_chunk_size_limits(self):
        """Test chunk size constraints"""
        chunker = TextChunker(
            chunk_size=100,
            min_chunk_size=50,
            max_chunk_size=150
        )
        
        text = " ".join([f"Word{i}" for i in range(100)])
        chunks = chunker.chunk_text(text)
        
        for chunk in chunks:
            # Most chunks should respect size limits
            if chunk.chunk_type == ChunkType.TEXT:
                assert len(chunk) >= chunker.min_chunk_size or chunk == chunks[-1]
    
    def test_sentence_splitting(self, chunker):
        """Test sentence splitting"""
        text = "First sentence. Second sentence! Third sentence? Fourth sentence."
        sentences = chunker._split_sentences(text)
        
        assert len(sentences) == 4
        assert "First sentence" in sentences[0]
        assert "Second sentence" in sentences[1]
    
    def test_special_characters_in_text(self, chunker):
        """Test handling of special characters"""
        text = "Text with émojis 😀 and spëcial çharacters. More text here."
        chunks = chunker.chunk_text(text)
        
        assert len(chunks) > 0
        assert "émojis" in chunks[0].text or "émojis" in chunks[1].text if len(chunks) > 1 else True
    
    def test_newlines_and_whitespace(self, chunker):
        """Test handling of newlines and whitespace"""
        text = "First paragraph.\n\nSecond paragraph.\n\nThird paragraph."
        chunks = chunker.chunk_text(text)
        
        assert len(chunks) > 0
        # Should handle newlines gracefully
        for chunk in chunks:
            assert len(chunk.text.strip()) > 0


@pytest.mark.parametrize("chunk_size,overlap", [
    (100, 20),
    (200, 50),
    (500, 100),
])
def test_different_sizes(chunk_size, overlap):
    """Test different chunk sizes and overlaps"""
    chunker = TextChunker(chunk_size=chunk_size, chunk_overlap=overlap)
    
    text = " ".join([f"Sentence {i}." for i in range(50)])
    chunks = chunker.chunk_text(text)
    
    assert len(chunks) > 0
    # Average chunk size should be close to target
    avg_size = sum(len(c) for c in chunks) / len(chunks)
    assert abs(avg_size - chunk_size) < chunk_size * 0.5  # Within 50%


def test_chunk_type_mapping(chunker):
    """Test element type to chunk type mapping"""
    assert chunker._map_element_type("heading") == ChunkType.HEADING
    assert chunker._map_element_type("table") == ChunkType.TABLE
    assert chunker._map_element_type("code") == ChunkType.CODE
    assert chunker._map_element_type("paragraph") == ChunkType.TEXT
