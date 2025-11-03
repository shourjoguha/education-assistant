"""Tesseract OCR-based text extraction for scanned PDFs"""

import logging
from typing import Dict, List, Optional, Any, Tuple
from pathlib import Path
import tempfile

try:
    from pdf2image import convert_from_path
    from PIL import Image, ImageEnhance, ImageFilter
    import pytesseract
    import numpy as np
    import cv2
except ImportError as e:
    logging.warning(f"OCR dependencies not fully installed: {e}")

from app.exceptions import ProcessingException, FileException
from app.extractors.text_quality import TextQualityMetrics

logger = logging.getLogger(__name__)


class OCRExtractor:
    """
    Tesseract OCR-based text extraction for scanned or low-quality PDFs.
    
    Features:
    - Automatic detection of pages needing OCR
    - Image preprocessing (deskew, denoise, contrast enhancement)
    - Multi-language support
    - Confidence scoring
    - Merging with existing text extraction
    """
    
    # OCR configuration
    DEFAULT_OCR_CONFIG = {
        "lang": "eng",
        "psm": 3,  # Page segmentation mode: 3 = Fully automatic
        "oem": 3,  # OCR Engine Mode: 3 = Default (LSTM)
    }
    
    # Image preprocessing settings
    PREPROCESS_SETTINGS = {
        "dpi": 300,  # DPI for PDF to image conversion
        "enhance_contrast": True,
        "denoise": True,
        "deskew": True,
        "binarize": True,
    }
    
    def __init__(
        self,
        ocr_config: Optional[Dict] = None,
        preprocess_settings: Optional[Dict] = None
    ):
        """
        Initialize the OCR extractor.
        
        Args:
            ocr_config: Optional custom OCR configuration
            preprocess_settings: Optional custom preprocessing settings
        """
        self.logger = logger
        self.ocr_config = ocr_config or self.DEFAULT_OCR_CONFIG.copy()
        self.preprocess_settings = preprocess_settings or self.PREPROCESS_SETTINGS.copy()
        
        # Build tesseract config string
        self.tesseract_config = self._build_tesseract_config()
    
    def _build_tesseract_config(self) -> str:
        """
        Build tesseract configuration string.
        
        Returns:
            Configuration string for pytesseract
        """
        config_parts = []
        
        if "psm" in self.ocr_config:
            config_parts.append(f"--psm {self.ocr_config['psm']}")
        
        if "oem" in self.ocr_config:
            config_parts.append(f"--oem {self.ocr_config['oem']}")
        
        return " ".join(config_parts)
    
    def extract_text_with_ocr(
        self,
        pdf_path: Path,
        page_numbers: Optional[List[int]] = None,
        quality_metrics: Optional[List[TextQualityMetrics]] = None
    ) -> List[Dict[str, Any]]:
        """
        Extract text using OCR for specified pages.
        
        Args:
            pdf_path: Path to the PDF file
            page_numbers: Optional list of specific pages to OCR (0-indexed)
            quality_metrics: Optional quality metrics to determine which pages need OCR
            
        Returns:
            List of page data dictionaries with OCR text
            
        Raises:
            ProcessingException: If OCR extraction fails
        """
        try:
            if not pdf_path.exists():
                raise FileException(
                    f"PDF file not found: {pdf_path}",
                    {"path": str(pdf_path)}
                )
            
            # Determine which pages to OCR
            if page_numbers is None and quality_metrics is not None:
                page_numbers = [
                    i for i, metrics in enumerate(quality_metrics)
                    if metrics.needs_ocr
                ]
            
            if page_numbers is None:
                # OCR all pages if not specified
                page_numbers = None  # Will be handled by convert_from_path
            
            self.logger.info(
                f"Starting OCR extraction for "
                f"{len(page_numbers) if page_numbers else 'all'} pages"
            )
            
            # Convert PDF pages to images
            images = self._pdf_to_images(pdf_path, page_numbers)
            
            # Process each image with OCR
            ocr_results = []
            for idx, (page_num, image) in enumerate(images):
                try:
                    page_result = self._ocr_image(image, page_num)
                    ocr_results.append(page_result)
                    
                    # Log progress
                    if (idx + 1) % 5 == 0:
                        self.logger.debug(f"OCR processed {idx + 1} pages")
                        
                except Exception as e:
                    self.logger.error(
                        f"OCR failed for page {page_num}: {str(e)}",
                        exc_info=True
                    )
                    # Add empty result for failed page
                    ocr_results.append({
                        "page_number": page_num,
                        "text": "",
                        "confidence": 0.0,
                        "error": str(e)
                    })
            
            self.logger.info(f"OCR extraction complete: {len(ocr_results)} pages")
            return ocr_results
            
        except FileException:
            raise
        except Exception as e:
            self.logger.error(f"OCR extraction failed: {str(e)}", exc_info=True)
            raise ProcessingException(
                f"Failed to extract text with OCR: {str(e)}",
                {"path": str(pdf_path)}
            )
    
    def _pdf_to_images(
        self,
        pdf_path: Path,
        page_numbers: Optional[List[int]] = None
    ) -> List[Tuple[int, Image.Image]]:
        """
        Convert PDF pages to images.
        
        Args:
            pdf_path: Path to the PDF file
            page_numbers: Optional list of specific pages (0-indexed)
            
        Returns:
            List of tuples (page_number, image)
        """
        try:
            dpi = self.preprocess_settings.get("dpi", 300)
            
            # Convert specific pages or all pages
            if page_numbers:
                # pdf2image uses 1-indexed pages
                first_page = min(page_numbers) + 1
                last_page = max(page_numbers) + 1
                
                images = convert_from_path(
                    pdf_path,
                    dpi=dpi,
                    first_page=first_page,
                    last_page=last_page
                )
                
                # Map images to their page numbers
                page_image_pairs = [
                    (page_num, images[i])
                    for i, page_num in enumerate(range(first_page - 1, last_page))
                    if page_num in page_numbers
                ]
            else:
                # Convert all pages
                images = convert_from_path(pdf_path, dpi=dpi)
                page_image_pairs = list(enumerate(images))
            
            self.logger.debug(f"Converted {len(page_image_pairs)} pages to images")
            return page_image_pairs
            
        except Exception as e:
            self.logger.error(f"PDF to image conversion failed: {str(e)}")
            raise ProcessingException(
                f"Failed to convert PDF to images: {str(e)}",
                {"path": str(pdf_path)}
            )
    
    def _ocr_image(self, image: Image.Image, page_num: int) -> Dict[str, Any]:
        """
        Perform OCR on a single image.
        
        Args:
            image: PIL Image object
            page_num: Page number (0-indexed)
            
        Returns:
            Dictionary with OCR results
        """
        try:
            # Preprocess image
            processed_image = self._preprocess_image(image)
            
            # Get OCR language
            lang = self.ocr_config.get("lang", "eng")
            
            # Perform OCR with detailed data
            ocr_data = pytesseract.image_to_data(
                processed_image,
                lang=lang,
                config=self.tesseract_config,
                output_type=pytesseract.Output.DICT
            )
            
            # Extract text
            text = pytesseract.image_to_string(
                processed_image,
                lang=lang,
                config=self.tesseract_config
            )
            
            # Calculate average confidence
            confidences = [
                int(conf) for conf in ocr_data.get("conf", [])
                if conf != "-1"  # -1 means no confidence
            ]
            avg_confidence = sum(confidences) / len(confidences) if confidences else 0.0
            
            # Extract word-level data
            words_data = self._extract_word_data(ocr_data, image.size)
            
            return {
                "page_number": page_num,
                "text": text.strip(),
                "confidence": avg_confidence / 100.0,  # Normalize to 0-1
                "word_count": len([w for w in words_data if w["text"].strip()]),
                "words": words_data,
                "image_size": image.size,
                "ocr_engine": "tesseract",
                "language": lang
            }
            
        except Exception as e:
            self.logger.error(f"OCR processing failed for page {page_num}: {str(e)}")
            raise
    
    def _preprocess_image(self, image: Image.Image) -> Image.Image:
        """
        Preprocess image to improve OCR accuracy.
        
        Args:
            image: PIL Image object
            
        Returns:
            Preprocessed PIL Image
        """
        try:
            # Convert to RGB if necessary
            if image.mode != "RGB":
                image = image.convert("RGB")
            
            # Convert to numpy array for OpenCV processing
            img_array = np.array(image)
            
            # Convert to grayscale
            gray = cv2.cvtColor(img_array, cv2.COLOR_RGB2GRAY)
            
            # Denoise
            if self.preprocess_settings.get("denoise", True):
                gray = cv2.fastNlMeansDenoising(gray, None, 10, 7, 21)
            
            # Deskew
            if self.preprocess_settings.get("deskew", True):
                gray = self._deskew_image(gray)
            
            # Enhance contrast
            if self.preprocess_settings.get("enhance_contrast", True):
                gray = cv2.equalizeHist(gray)
            
            # Binarize (convert to black and white)
            if self.preprocess_settings.get("binarize", True):
                _, gray = cv2.threshold(
                    gray, 0, 255,
                    cv2.THRESH_BINARY + cv2.THRESH_OTSU
                )
            
            # Convert back to PIL Image
            processed_image = Image.fromarray(gray)
            
            return processed_image
            
        except Exception as e:
            self.logger.warning(f"Image preprocessing failed: {str(e)}, using original")
            return image
    
    def _deskew_image(self, image: np.ndarray) -> np.ndarray:
        """
        Deskew (straighten) an image.
        
        Args:
            image: Grayscale image as numpy array
            
        Returns:
            Deskewed image
        """
        try:
            # Detect edges
            edges = cv2.Canny(image, 50, 150, apertureSize=3)
            
            # Detect lines using Hough transform
            lines = cv2.HoughLines(edges, 1, np.pi / 180, 200)
            
            if lines is None or len(lines) == 0:
                return image
            
            # Calculate average angle
            angles = []
            for line in lines[:20]:  # Use first 20 lines
                rho, theta = line[0]
                angle = (theta * 180 / np.pi) - 90
                angles.append(angle)
            
            if not angles:
                return image
            
            median_angle = np.median(angles)
            
            # Only deskew if angle is significant (> 0.5 degrees)
            if abs(median_angle) < 0.5:
                return image
            
            # Rotate image
            (h, w) = image.shape[:2]
            center = (w // 2, h // 2)
            M = cv2.getRotationMatrix2D(center, median_angle, 1.0)
            rotated = cv2.warpAffine(
                image, M, (w, h),
                flags=cv2.INTER_CUBIC,
                borderMode=cv2.BORDER_REPLICATE
            )
            
            self.logger.debug(f"Deskewed image by {median_angle:.2f} degrees")
            return rotated
            
        except Exception as e:
            self.logger.debug(f"Deskewing failed: {str(e)}, using original")
            return image
    
    def _extract_word_data(
        self,
        ocr_data: Dict,
        image_size: Tuple[int, int]
    ) -> List[Dict[str, Any]]:
        """
        Extract word-level data from OCR results.
        
        Args:
            ocr_data: OCR data dictionary from pytesseract
            image_size: Original image size (width, height)
            
        Returns:
            List of word dictionaries with position and confidence
        """
        words = []
        
        width, height = image_size
        
        for i in range(len(ocr_data.get("text", []))):
            text = ocr_data["text"][i]
            conf = ocr_data["conf"][i]
            
            # Skip empty text or low confidence
            if not text.strip() or conf == "-1":
                continue
            
            # Get bounding box
            x = ocr_data["left"][i]
            y = ocr_data["top"][i]
            w = ocr_data["width"][i]
            h = ocr_data["height"][i]
            
            # Normalize position
            normalized_pos = {
                "x0": x / width,
                "y0": y / height,
                "x1": (x + w) / width,
                "y1": (y + h) / height,
                "width": w / width,
                "height": h / height
            }
            
            words.append({
                "text": text,
                "confidence": int(conf) / 100.0,
                "position": normalized_pos
            })
        
        return words
    
    def merge_ocr_with_extracted_text(
        self,
        extracted_pages: List[Dict[str, Any]],
        ocr_pages: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        """
        Merge OCR results with existing text extraction.
        
        Args:
            extracted_pages: Pages from PyMuPDF extraction
            ocr_pages: Pages from OCR extraction
            
        Returns:
            Merged page data
        """
        # Create mapping of page numbers to OCR results
        ocr_map = {page["page_number"]: page for page in ocr_pages}
        
        merged_pages = []
        
        for page_data in extracted_pages:
            page_num = page_data["page_number"]
            
            # Check if OCR was performed for this page
            if page_num in ocr_map:
                ocr_data = ocr_map[page_num]
                
                # Merge text (prefer OCR if original was poor quality)
                if ocr_data.get("confidence", 0) > 0.5:
                    page_data["full_text"] = ocr_data["text"]
                    page_data["ocr_used"] = True
                    page_data["ocr_confidence"] = ocr_data["confidence"]
                else:
                    # Keep original text if OCR confidence is low
                    page_data["ocr_used"] = False
                    page_data["ocr_confidence"] = ocr_data["confidence"]
                    page_data["ocr_text_fallback"] = ocr_data["text"]
            else:
                page_data["ocr_used"] = False
            
            merged_pages.append(page_data)
        
        return merged_pages
    
    def detect_language(self, image: Image.Image) -> str:
        """
        Detect language of text in image.
        
        Args:
            image: PIL Image object
            
        Returns:
            Language code (e.g., 'eng', 'spa', 'fra')
        """
        try:
            # Use tesseract's language detection
            osd = pytesseract.image_to_osd(image)
            
            # Parse OSD output for script
            for line in osd.split("\n"):
                if "Script:" in line:
                    script = line.split(":")[1].strip()
                    # Map script to language (simplified)
                    if script == "Latin":
                        return "eng"  # Default to English for Latin script
            
            return "eng"  # Default
            
        except Exception as e:
            self.logger.debug(f"Language detection failed: {str(e)}")
            return "eng"
    
    def get_ocr_statistics(self, ocr_results: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Calculate statistics for OCR results.
        
        Args:
            ocr_results: List of OCR result dictionaries
            
        Returns:
            Dictionary with OCR statistics
        """
        if not ocr_results:
            return {
                "total_pages": 0,
                "avg_confidence": 0.0,
                "total_words": 0,
                "pages_with_errors": 0,
                "low_confidence_pages": 0
            }
        
        total_confidence = sum(r.get("confidence", 0) for r in ocr_results)
        total_words = sum(r.get("word_count", 0) for r in ocr_results)
        pages_with_errors = sum(1 for r in ocr_results if "error" in r)
        low_confidence_pages = sum(
            1 for r in ocr_results
            if r.get("confidence", 0) < 0.7
        )
        
        return {
            "total_pages": len(ocr_results),
            "avg_confidence": total_confidence / len(ocr_results),
            "total_words": total_words,
            "pages_with_errors": pages_with_errors,
            "low_confidence_pages": low_confidence_pages,
            "success_rate": (len(ocr_results) - pages_with_errors) / len(ocr_results)
        }
