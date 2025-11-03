"""Tests for structured information extraction"""

import pytest
from PIL import Image

from app.extractors.information_extractor import (
    InformationExtractor,
    KeyValuePair,
    Citation,
    MathEquation,
    CodeBlock,
    EducationalEntity,
    EntityType,
    ExtractedInformation,
    extract_structured_information
)


class TestKeyValuePairExtraction:
    """Test key-value pair extraction"""
    
    def test_extract_simple_key_value(self):
        """Test extracting simple key-value pairs"""
        extractor = InformationExtractor()
        
        text = """
        Title: Machine Learning Basics
        Author: John Doe
        Date: 2024-01-15
        """
        
        pairs = extractor.extract_key_value_pairs(text)
        
        assert len(pairs) >= 3
        
        # Check for expected keys
        keys = [p.key for p in pairs]
        assert "Title" in keys
        assert "Author" in keys
        assert "Date" in keys
    
    def test_key_value_confidence(self):
        """Test key-value pair confidence scores"""
        extractor = InformationExtractor()
        
        text = "Name: Test"
        pairs = extractor.extract_key_value_pairs(text)
        
        assert len(pairs) > 0
        assert all(0 <= p.confidence <= 1 for p in pairs)


class TestCitationExtraction:
    """Test citation extraction"""
    
    def test_extract_inline_citation_author_year(self):
        """Test extracting inline citations (Author Year)"""
        extractor = InformationExtractor()
        
        text = "According to Smith (2020), machine learning is important."
        citations = extractor.extract_citations(text)
        
        assert len(citations) > 0
        assert any("Smith" in c.authors for c in citations)
        assert any(c.year == "2020" for c in citations)
    
    def test_extract_numbered_citation(self):
        """Test extracting numbered citations"""
        extractor = InformationExtractor()
        
        text = "This is a fact [1] that needs citation."
        citations = extractor.extract_citations(text)
        
        assert len(citations) > 0
        assert any("[1]" in c.citation_text for c in citations)
    
    def test_extract_bibliography_entry(self):
        """Test extracting bibliography entries"""
        extractor = InformationExtractor()
        
        text = """
        Smith, J. (2020). Machine Learning Fundamentals. Journal of AI.
        """
        
        citations = extractor.extract_citations(text)
        
        assert len(citations) > 0
        bib_citations = [c for c in citations if c.citation_type == "bibliography"]
        assert len(bib_citations) > 0


class TestEquationExtraction:
    """Test equation extraction"""
    
    def test_extract_latex_display_equation(self):
        """Test extracting LaTeX display equations"""
        extractor = InformationExtractor()
        
        text = "The formula is: $$E = mc^2$$"
        equations = extractor.extract_equations(text)
        
        assert len(equations) > 0
        assert any("E = mc^2" in eq.equation_text for eq in equations)
        assert any(eq.equation_type == "display" for eq in equations)
    
    def test_extract_latex_inline_equation(self):
        """Test extracting LaTeX inline equations"""
        extractor = InformationExtractor()
        
        text = "The value of $x + y = z$ is important."
        equations = extractor.extract_equations(text)
        
        assert len(equations) > 0
        assert any("x + y = z" in eq.equation_text for eq in equations)
        assert any(eq.equation_type == "inline" for eq in equations)
    
    def test_extract_equation_variables(self):
        """Test extracting variables from equations"""
        extractor = InformationExtractor()
        
        text = "$$a + b = c$$"
        equations = extractor.extract_equations(text)
        
        assert len(equations) > 0
        eq = equations[0]
        assert "a" in eq.variables or "b" in eq.variables or "c" in eq.variables
    
    def test_detect_math_symbols(self):
        """Test detecting equations by math symbols"""
        extractor = InformationExtractor()
        
        text = "The integral ∫ f(x) dx is important."
        equations = extractor.extract_equations(text)
        
        assert len(equations) > 0


class TestCodeBlockExtraction:
    """Test code block extraction"""
    
    def test_extract_markdown_code_block(self):
        """Test extracting markdown code blocks"""
        extractor = InformationExtractor()
        
        text = """
        Here is some code:
        ```python
        def hello():
            print("Hello, World!")
        ```
        """
        
        code_blocks = extractor.extract_code_blocks(text)
        
        assert len(code_blocks) > 0
        assert code_blocks[0].language == "python"
        assert "def hello" in code_blocks[0].code
    
    def test_extract_code_block_without_language(self):
        """Test extracting code blocks without language specification"""
        extractor = InformationExtractor()
        
        text = """
        ```
        x = 10
        y = 20
        ```
        """
        
        code_blocks = extractor.extract_code_blocks(text)
        
        assert len(code_blocks) > 0
        assert "x = 10" in code_blocks[0].code
    
    def test_extract_indented_code(self):
        """Test extracting indented code blocks"""
        extractor = InformationExtractor()
        
        text = """
        Example code:
        
            def test():
                return True
        """
        
        code_blocks = extractor.extract_code_blocks(text)
        
        assert len(code_blocks) > 0


class TestEducationalEntityExtraction:
    """Test educational entity extraction"""
    
    def test_extract_definition(self):
        """Test extracting definitions"""
        extractor = InformationExtractor()
        
        text = "Definition: Machine learning is a subset of artificial intelligence."
        entities = extractor.extract_educational_entities(text)
        
        definitions = [e for e in entities if e.entity_type == EntityType.DEFINITION]
        assert len(definitions) > 0
    
    def test_extract_theorem(self):
        """Test extracting theorems"""
        extractor = InformationExtractor()
        
        text = "Theorem 1: For all x in R, x^2 >= 0."
        entities = extractor.extract_educational_entities(text)
        
        theorems = [e for e in entities if e.entity_type == EntityType.THEOREM]
        assert len(theorems) > 0
    
    def test_extract_example(self):
        """Test extracting examples"""
        extractor = InformationExtractor()
        
        text = "Example: Consider the case where x = 5."
        entities = extractor.extract_educational_entities(text)
        
        examples = [e for e in entities if e.entity_type == EntityType.EXAMPLE]
        assert len(examples) > 0
    
    def test_extract_concepts(self):
        """Test extracting concepts"""
        extractor = InformationExtractor()
        
        text = """
        Machine Learning is important. Machine Learning helps us solve problems.
        Deep Learning is a subset of Machine Learning.
        """
        
        entities = extractor.extract_educational_entities(text)
        
        concepts = [e for e in entities if e.entity_type == EntityType.CONCEPT]
        assert len(concepts) > 0
        
        concept_texts = [c.text for c in concepts]
        assert "Machine Learning" in concept_texts or "Deep Learning" in concept_texts


class TestInformationExtractor:
    """Test complete information extractor"""
    
    def test_extract_all(self):
        """Test extracting all information types"""
        extractor = InformationExtractor()
        
        text = """
        Title: Machine Learning
        Author: John Doe
        
        Definition: Machine learning is a method of data analysis.
        
        According to Smith (2020), this is important.
        
        The formula is: $$y = mx + b$$
        
        ```python
        def train_model():
            pass
        ```
        
        Example: Consider x = 5.
        """
        
        extracted = extractor.extract_all(text, page_number=1)
        
        assert isinstance(extracted, ExtractedInformation)
        assert len(extracted.key_value_pairs) > 0
        assert len(extracted.citations) > 0
        assert len(extracted.equations) > 0
        assert len(extracted.code_blocks) > 0
        assert len(extracted.educational_entities) > 0
        
        # Check metadata
        assert extracted.metadata["page"] == 1
        assert "num_key_value_pairs" in extracted.metadata
    
    def test_filter_by_confidence(self):
        """Test filtering by confidence threshold"""
        extractor = InformationExtractor()
        
        text = "Title: Test\nAuthor: John"
        extracted = extractor.extract_all(text)
        
        # Filter with high threshold
        filtered = extractor.filter_by_confidence(extracted, min_confidence=0.9)
        
        # Should have fewer or equal items
        assert len(filtered.key_value_pairs) <= len(extracted.key_value_pairs)
        
        # All remaining items should meet threshold
        assert all(kv.confidence >= 0.9 for kv in filtered.key_value_pairs)


class TestConvenienceFunction:
    """Test convenience function"""
    
    def test_extract_structured_information(self):
        """Test convenience function"""
        text = "Title: Test Document"
        
        extracted = extract_structured_information(text, page_number=0)
        
        assert isinstance(extracted, ExtractedInformation)
        assert len(extracted.key_value_pairs) > 0
    
    def test_extract_with_confidence_filter(self):
        """Test extraction with confidence filtering"""
        text = "Title: Test"
        
        extracted = extract_structured_information(
            text,
            page_number=0,
            min_confidence=0.8
        )
        
        assert isinstance(extracted, ExtractedInformation)
        assert all(kv.confidence >= 0.8 for kv in extracted.key_value_pairs)


class TestDataStructures:
    """Test data structure creation"""
    
    def test_key_value_pair_creation(self):
        """Test creating KeyValuePair"""
        kv = KeyValuePair(
            key="Title",
            value="Test",
            confidence=0.9,
            page=1
        )
        
        assert kv.key == "Title"
        assert kv.value == "Test"
        assert kv.confidence == 0.9
        assert kv.page == 1
    
    def test_citation_creation(self):
        """Test creating Citation"""
        citation = Citation(
            citation_text="Smith (2020)",
            citation_type="inline",
            authors=["Smith"],
            year="2020",
            confidence=0.8
        )
        
        assert citation.citation_text == "Smith (2020)"
        assert "Smith" in citation.authors
        assert citation.year == "2020"
    
    def test_math_equation_creation(self):
        """Test creating MathEquation"""
        eq = MathEquation(
            equation_text="E = mc^2",
            equation_type="display",
            latex="E = mc^2",
            variables=["E", "m", "c"],
            confidence=0.95
        )
        
        assert eq.equation_text == "E = mc^2"
        assert eq.equation_type == "display"
        assert "E" in eq.variables
    
    def test_code_block_creation(self):
        """Test creating CodeBlock"""
        code = CodeBlock(
            code="print('hello')",
            language="python",
            confidence=0.9
        )
        
        assert code.code == "print('hello')"
        assert code.language == "python"
    
    def test_educational_entity_creation(self):
        """Test creating EducationalEntity"""
        entity = EducationalEntity(
            entity_type=EntityType.CONCEPT,
            text="Machine Learning",
            context="ML is important",
            confidence=0.85
        )
        
        assert entity.entity_type == EntityType.CONCEPT
        assert entity.text == "Machine Learning"
        assert entity.context == "ML is important"


@pytest.mark.integration
class TestInformationExtractorIntegration:
    """Integration tests"""
    
    def test_full_document_extraction(self):
        """Test extracting from a complete document"""
        extractor = InformationExtractor()
        
        text = """
        Title: Introduction to Machine Learning
        Author: Dr. Jane Smith
        Date: 2024-01-15
        
        1. Introduction
        
        Definition: Machine learning is a method of data analysis that automates
        analytical model building.
        
        According to Mitchell (1997), machine learning is the study of computer
        algorithms that improve automatically through experience.
        
        Theorem 1: For any learning algorithm A, there exists a dataset D such
        that A performs better than random guessing.
        
        The fundamental equation is:
        $$P(h|D) = \\frac{P(D|h)P(h)}{P(D)}$$
        
        Example: Consider a simple linear regression problem where we want to
        predict house prices based on size.
        
        ```python
        import numpy as np
        
        def linear_regression(X, y):
            return np.linalg.lstsq(X, y)[0]
        ```
        
        References:
        Mitchell, T. (1997). Machine Learning. McGraw Hill.
        """
        
        extracted = extractor.extract_all(text, page_number=1)
        
        # Verify all types extracted
        assert len(extracted.key_value_pairs) >= 3
        assert len(extracted.citations) >= 2
        assert len(extracted.equations) >= 1
        assert len(extracted.code_blocks) >= 1
        assert len(extracted.educational_entities) >= 3
        
        # Verify specific extractions
        keys = [kv.key for kv in extracted.key_value_pairs]
        assert "Title" in keys
        assert "Author" in keys
        
        entity_types = [e.entity_type for e in extracted.educational_entities]
        assert EntityType.DEFINITION in entity_types
        assert EntityType.THEOREM in entity_types
        assert EntityType.EXAMPLE in entity_types


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
