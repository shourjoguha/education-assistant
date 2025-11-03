"""Manual test script for PyMuPDF extraction"""

import sys
from pathlib import Path
import fitz  # PyMuPDF

# Add app to path
sys.path.insert(0, str(Path(__file__).parent))

from app.extractors.pymupdf_extractor import PyMuPDFExtractor
from app.extractors.text_quality import TextQualityAssessor


def create_test_pdf():
    """Create a simple test PDF"""
    test_path = Path("test_sample.pdf")
    
    # Create PDF with PyMuPDF
    doc = fitz.open()
    page = doc.new_page()
    
    # Add some text
    text = """This is a test PDF document.
It has multiple lines of text.
And some content for testing extraction.

This document is used to verify that PyMuPDF extraction works correctly.
It should extract text with position information and metadata."""
    
    page.insert_text((50, 50), text, fontsize=12)
    
    # Add metadata
    doc.set_metadata({
        "title": "Test Document",
        "author": "Test Author",
        "subject": "Testing PyMuPDF Extraction",
        "creator": "Manual Test Script"
    })
    
    doc.save(test_path)
    doc.close()
    
    return test_path


def test_extraction():
    """Test the extraction functionality"""
    print("=" * 60)
    print("Testing PyMuPDF Extraction")
    print("=" * 60)
    
    # Create test PDF
    print("\n1. Creating test PDF...")
    test_pdf = create_test_pdf()
    print(f"   Created: {test_pdf}")
    
    # Initialize extractor
    print("\n2. Initializing extractor...")
    extractor = PyMuPDFExtractor()
    print("   ✓ Extractor initialized")
    
    # Extract metadata
    print("\n3. Extracting metadata...")
    try:
        metadata = extractor.extract_metadata(test_pdf)
        print(f"   Title: {metadata.title}")
        print(f"   Author: {metadata.author}")
        print(f"   Subject: {metadata.subject}")
        print(f"   Pages: {metadata.page_count}")
        print(f"   File size: {metadata.file_size} bytes")
        print("   ✓ Metadata extraction successful")
    except Exception as e:
        print(f"   ✗ Metadata extraction failed: {e}")
        return False
    
    # Extract text with positions
    print("\n4. Extracting text with positions...")
    try:
        pages_data = extractor.extract_text_with_positions(test_pdf)
        print(f"   Extracted {len(pages_data)} pages")
        
        for page_data in pages_data:
            print(f"\n   Page {page_data['page_number']}:")
            print(f"     - Dimensions: {page_data['dimensions']['width']:.1f} x {page_data['dimensions']['height']:.1f}")
            print(f"     - Text blocks: {page_data['block_count']}")
            print(f"     - Characters: {page_data['char_count']}")
            print(f"     - Fonts: {len(page_data['fonts'])}")
            
            if page_data['text_blocks']:
                first_block = page_data['text_blocks'][0]
                print(f"     - First block text: {first_block['text'][:50]}...")
        
        print("   ✓ Text extraction successful")
    except Exception as e:
        print(f"   ✗ Text extraction failed: {e}")
        import traceback
        traceback.print_exc()
        return False
    
    # Extract simple text
    print("\n5. Extracting simple text...")
    try:
        simple_text = extractor.extract_text_simple(test_pdf)
        print(f"   Extracted {len(simple_text)} characters")
        print(f"   Preview: {simple_text[:100]}...")
        print("   ✓ Simple text extraction successful")
    except Exception as e:
        print(f"   ✗ Simple text extraction failed: {e}")
        return False
    
    # Test quality assessment
    print("\n6. Assessing text quality...")
    try:
        assessor = TextQualityAssessor()
        
        # Assess first page
        page_metrics = assessor.assess_page_quality(pages_data[0])
        print(f"   Quality score: {page_metrics.quality_score:.2f}")
        print(f"   Readable ratio: {page_metrics.readable_word_ratio:.2f}")
        print(f"   Word count: {page_metrics.word_count}")
        print(f"   Needs OCR: {page_metrics.needs_ocr}")
        print(f"   Confidence: {page_metrics.confidence:.2f}")
        
        # Assess document
        doc_quality = assessor.assess_document_quality(pages_data)
        print(f"\n   Document quality:")
        print(f"     - Overall score: {doc_quality['overall_quality_score']:.2f}")
        print(f"     - Needs OCR: {doc_quality['needs_ocr']}")
        print(f"     - Pages needing OCR: {len(doc_quality['pages_needing_ocr'])}/{doc_quality['total_pages']}")
        
        print("   ✓ Quality assessment successful")
    except Exception as e:
        print(f"   ✗ Quality assessment failed: {e}")
        import traceback
        traceback.print_exc()
        return False
    
    # Test document hash
    print("\n7. Calculating document hash...")
    try:
        doc_hash = extractor.get_document_hash(test_pdf)
        print(f"   Hash: {doc_hash}")
        print("   ✓ Hash calculation successful")
    except Exception as e:
        print(f"   ✗ Hash calculation failed: {e}")
        return False
    
    # Cleanup
    print("\n8. Cleaning up...")
    test_pdf.unlink()
    print("   ✓ Test file removed")
    
    print("\n" + "=" * 60)
    print("✓ All tests passed successfully!")
    print("=" * 60)
    
    return True


if __name__ == "__main__":
    try:
        success = test_extraction()
        sys.exit(0 if success else 1)
    except Exception as e:
        print(f"\n✗ Test failed with error: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)
