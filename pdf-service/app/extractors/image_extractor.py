"""Image extraction and processing from PDFs"""

import logging
from typing import Dict, List, Optional, Any, Tuple
from pathlib import Path
import hashlib
import io

try:
    import fitz  # PyMuPDF
    from PIL import Image
    import numpy as np
except ImportError as e:
    logging.warning(f"Image extraction dependencies not fully installed: {e}")

from app.exceptions import ProcessingException, FileException

logger = logging.getLogger(__name__)


class ImageExtractor:
    """
    Extract and process images from PDF documents.
    
    Features:
    - Extract embedded images with metadata
    - Image quality assessment and filtering
    - Format conversion and optimization
    - Caption and context extraction
    - Proper naming and organization
    """
    
    # Image quality thresholds
    MIN_IMAGE_WIDTH = 50  # Minimum width in pixels
    MIN_IMAGE_HEIGHT = 50  # Minimum height in pixels
    MIN_IMAGE_SIZE = 2500  # Minimum total pixels (width * height)
    MAX_IMAGE_SIZE_MB = 10  # Maximum image size in MB
    
    # Supported output formats
    SUPPORTED_FORMATS = ["PNG", "JPEG", "WEBP"]
    DEFAULT_FORMAT = "PNG"
    
    def __init__(
        self,
        output_dir: Optional[Path] = None,
        min_quality: float = 0.5,
        extract_thumbnails: bool = False
    ):
        """
        Initialize the image extractor.
        
        Args:
            output_dir: Directory to save extracted images
            min_quality: Minimum quality score (0.0 to 1.0)
            extract_thumbnails: Whether to extract thumbnail images
        """
        self.logger = logger
        self.output_dir = output_dir or Path("./extracted_images")
        self.min_quality = min_quality
        self.extract_thumbnails = extract_thumbnails
        
        # Create output directory
        self.output_dir.mkdir(parents=True, exist_ok=True)
    
    def extract_images_from_pdf(
        self,
        pdf_path: Path,
        page_numbers: Optional[List[int]] = None,
        save_images: bool = True
    ) -> List[Dict[str, Any]]:
        """
        Extract all images from PDF.
        
        Args:
            pdf_path: Path to the PDF file
            page_numbers: Optional list of specific pages to process (0-indexed)
            save_images: Whether to save images to disk
            
        Returns:
            List of image dictionaries with data and metadata
            
        Raises:
            FileException: If file cannot be opened
            ProcessingException: If image extraction fails
        """
        try:
            if not pdf_path.exists():
                raise FileException(
                    f"PDF file not found: {pdf_path}",
                    {"path": str(pdf_path)}
                )
            
            all_images = []
            
            with fitz.open(pdf_path) as doc:
                # Determine which pages to process
                if page_numbers is None:
                    pages_to_process = range(len(doc))
                else:
                    pages_to_process = [p for p in page_numbers if p < len(doc)]
                
                for page_num in pages_to_process:
                    page = doc[page_num]
                    page_images = self._extract_images_from_page(
                        doc, page, page_num, pdf_path.stem, save_images
                    )
                    all_images.extend(page_images)
                    
                    # Log progress for large documents
                    if (page_num + 1) % 10 == 0:
                        self.logger.debug(
                            f"Processed {page_num + 1} pages, "
                            f"found {len(all_images)} images so far"
                        )
            
            self.logger.info(f"Extracted {len(all_images)} images from PDF")
            return all_images
            
        except FileException:
            raise
        except Exception as e:
            self.logger.error(f"Image extraction failed: {str(e)}", exc_info=True)
            raise ProcessingException(
                f"Failed to extract images: {str(e)}",
                {"path": str(pdf_path)}
            )
    
    def _extract_images_from_page(
        self,
        doc: fitz.Document,
        page: fitz.Page,
        page_num: int,
        doc_name: str,
        save_images: bool
    ) -> List[Dict[str, Any]]:
        """
        Extract images from a single page.
        
        Args:
            doc: PyMuPDF document object
            page: PyMuPDF page object
            page_num: Page number (0-indexed)
            doc_name: Document name for file naming
            save_images: Whether to save images to disk
            
        Returns:
            List of image dictionaries
        """
        images = []
        
        # Get list of images on page
        image_list = page.get_images()
        
        for img_index, img in enumerate(image_list):
            try:
                xref = img[0]
                
                # Skip if already processed (same image used multiple times)
                if any(i.get("xref") == xref for i in images):
                    continue
                
                # Extract image data
                image_data = self._extract_image_data(doc, page, xref, page_num, img_index)
                
                if not image_data:
                    continue
                
                # Assess image quality
                quality_score = self._assess_image_quality(image_data)
                
                # Skip low-quality images
                if quality_score < self.min_quality:
                    self.logger.debug(
                        f"Skipping low-quality image on page {page_num}: "
                        f"quality={quality_score:.2f}"
                    )
                    continue
                
                # Extract caption and context
                caption = self._extract_image_caption(page, image_data["bbox"])
                context = self._extract_image_context(page, image_data["bbox"])
                
                # Generate image ID and filename
                image_id = self._generate_image_id(doc_name, page_num, img_index, xref)
                filename = f"{image_id}.{image_data['format'].lower()}"
                
                # Save image if requested
                file_path = None
                if save_images:
                    file_path = self._save_image(
                        image_data["image_bytes"],
                        filename,
                        image_data["format"]
                    )
                
                # Create image dictionary
                image_dict = {
                    "image_id": image_id,
                    "page_number": page_num,
                    "image_index": img_index,
                    "xref": xref,
                    "position": image_data["position"],
                    "bbox": image_data["bbox"],
                    "width": image_data["width"],
                    "height": image_data["height"],
                    "format": image_data["format"],
                    "colorspace": image_data["colorspace"],
                    "bpc": image_data["bpc"],
                    "size_bytes": image_data["size_bytes"],
                    "quality_score": quality_score,
                    "caption": caption,
                    "context": context,
                    "file_path": str(file_path) if file_path else None,
                    "hash": image_data["hash"]
                }
                
                images.append(image_dict)
                
                self.logger.debug(
                    f"Extracted image {image_id}: "
                    f"{image_data['width']}x{image_data['height']}, "
                    f"quality={quality_score:.2f}"
                )
                
            except Exception as e:
                self.logger.warning(
                    f"Failed to extract image {img_index} on page {page_num}: {str(e)}"
                )
                continue
        
        return images
    
    def _extract_image_data(
        self,
        doc: fitz.Document,
        page: fitz.Page,
        xref: int,
        page_num: int,
        img_index: int
    ) -> Optional[Dict[str, Any]]:
        """
        Extract image data and metadata.
        
        Args:
            doc: PyMuPDF document object
            page: PyMuPDF page object
            xref: Image cross-reference number
            page_num: Page number
            img_index: Image index on page
            
        Returns:
            Dictionary with image data or None if extraction fails
        """
        try:
            # Extract base image
            base_image = doc.extract_image(xref)
            
            if not base_image:
                return None
            
            # Get image properties
            width = base_image.get("width", 0)
            height = base_image.get("height", 0)
            
            # Skip tiny images
            if width < self.MIN_IMAGE_WIDTH or height < self.MIN_IMAGE_HEIGHT:
                return None
            
            if width * height < self.MIN_IMAGE_SIZE:
                return None
            
            # Get image bytes
            image_bytes = base_image.get("image", b"")
            size_bytes = len(image_bytes)
            
            # Skip huge images
            if size_bytes > self.MAX_IMAGE_SIZE_MB * 1024 * 1024:
                self.logger.warning(
                    f"Skipping large image: {size_bytes / 1024 / 1024:.1f} MB"
                )
                return None
            
            # Get image format
            ext = base_image.get("ext", "png")
            format_name = ext.upper()
            
            # Get bounding box on page
            bbox = self._get_image_bbox(page, xref)
            
            # Normalize position
            page_width = page.rect.width
            page_height = page.rect.height
            
            if bbox:
                normalized_pos = {
                    "x0": bbox[0] / page_width,
                    "y0": bbox[1] / page_height,
                    "x1": bbox[2] / page_width,
                    "y1": bbox[3] / page_height,
                    "width": (bbox[2] - bbox[0]) / page_width,
                    "height": (bbox[3] - bbox[1]) / page_height
                }
            else:
                normalized_pos = None
                bbox = None
            
            # Calculate image hash
            image_hash = hashlib.md5(image_bytes).hexdigest()
            
            return {
                "image_bytes": image_bytes,
                "width": width,
                "height": height,
                "format": format_name,
                "colorspace": base_image.get("colorspace", "unknown"),
                "bpc": base_image.get("bpc", 8),
                "size_bytes": size_bytes,
                "position": normalized_pos,
                "bbox": bbox,
                "hash": image_hash
            }
            
        except Exception as e:
            self.logger.debug(f"Failed to extract image data: {str(e)}")
            return None
    
    def _get_image_bbox(self, page: fitz.Page, xref: int) -> Optional[Tuple[float, float, float, float]]:
        """
        Get bounding box of image on page.
        
        Args:
            page: PyMuPDF page object
            xref: Image cross-reference number
            
        Returns:
            Tuple of (x0, y0, x1, y1) or None
        """
        try:
            # Get all image instances on page
            image_instances = page.get_image_rects(xref)
            
            if image_instances:
                # Use first instance
                rect = image_instances[0]
                return (rect.x0, rect.y0, rect.x1, rect.y1)
            
            return None
            
        except Exception as e:
            self.logger.debug(f"Failed to get image bbox: {str(e)}")
            return None
    
    def _assess_image_quality(self, image_data: Dict[str, Any]) -> float:
        """
        Assess image quality.
        
        Args:
            image_data: Image data dictionary
            
        Returns:
            Quality score (0.0 to 1.0)
        """
        score = 0.0
        
        # Factor 1: Resolution (40%)
        width = image_data["width"]
        height = image_data["height"]
        pixels = width * height
        
        if pixels >= 1000000:  # 1MP+
            resolution_score = 1.0
        elif pixels >= 250000:  # 250K+
            resolution_score = 0.8
        elif pixels >= 100000:  # 100K+
            resolution_score = 0.6
        else:
            resolution_score = pixels / 100000
        
        score += resolution_score * 0.4
        
        # Factor 2: Aspect ratio (20%)
        # Reasonable aspect ratios are better
        aspect_ratio = max(width, height) / min(width, height)
        if aspect_ratio <= 3:
            aspect_score = 1.0
        elif aspect_ratio <= 5:
            aspect_score = 0.7
        else:
            aspect_score = 0.5
        
        score += aspect_score * 0.2
        
        # Factor 3: Color depth (20%)
        bpc = image_data.get("bpc", 8)
        if bpc >= 8:
            color_score = 1.0
        elif bpc >= 4:
            color_score = 0.7
        else:
            color_score = 0.5
        
        score += color_score * 0.2
        
        # Factor 4: File size reasonableness (20%)
        # Not too small (likely icon), not too large
        size_kb = image_data["size_bytes"] / 1024
        if 10 <= size_kb <= 5000:
            size_score = 1.0
        elif size_kb < 10:
            size_score = size_kb / 10
        else:
            size_score = max(0.5, 1.0 - (size_kb - 5000) / 10000)
        
        score += size_score * 0.2
        
        return min(1.0, max(0.0, score))
    
    def _extract_image_caption(
        self,
        page: fitz.Page,
        bbox: Optional[Tuple[float, float, float, float]]
    ) -> Optional[str]:
        """
        Extract caption text near image.
        
        Args:
            page: PyMuPDF page object
            bbox: Image bounding box
            
        Returns:
            Caption text or None
        """
        if not bbox:
            return None
        
        try:
            # Look for text below image (typical caption location)
            x0, y0, x1, y1 = bbox
            
            # Define search area (below image)
            search_rect = fitz.Rect(x0, y1, x1, y1 + 50)  # 50 points below
            
            # Extract text in search area
            caption_text = page.get_textbox(search_rect)
            
            if caption_text and caption_text.strip():
                # Clean caption
                caption = caption_text.strip()
                
                # Check if it looks like a caption (starts with Figure, Fig., etc.)
                caption_keywords = ["figure", "fig.", "fig ", "image", "photo", "diagram"]
                if any(caption.lower().startswith(kw) for kw in caption_keywords):
                    return caption
                
                # Return if it's short enough to be a caption
                if len(caption) < 200:
                    return caption
            
            return None
            
        except Exception as e:
            self.logger.debug(f"Failed to extract caption: {str(e)}")
            return None
    
    def _extract_image_context(
        self,
        page: fitz.Page,
        bbox: Optional[Tuple[float, float, float, float]],
        context_size: int = 200
    ) -> Optional[str]:
        """
        Extract surrounding text context for image.
        
        Args:
            page: PyMuPDF page object
            bbox: Image bounding box
            context_size: Number of characters of context
            
        Returns:
            Context text or None
        """
        if not bbox:
            return None
        
        try:
            # Get all text on page
            page_text = page.get_text()
            
            if not page_text:
                return None
            
            # Get text blocks
            blocks = page.get_text("blocks")
            
            # Find blocks near image
            x0, y0, x1, y1 = bbox
            image_center_y = (y0 + y1) / 2
            
            nearby_blocks = []
            for block in blocks:
                if len(block) < 5:
                    continue
                
                bx0, by0, bx1, by1, text = block[:5]
                block_center_y = (by0 + by1) / 2
                
                # Check if block is near image (within 100 points)
                if abs(block_center_y - image_center_y) < 100:
                    nearby_blocks.append((abs(block_center_y - image_center_y), text))
            
            if not nearby_blocks:
                return None
            
            # Sort by distance and combine
            nearby_blocks.sort(key=lambda x: x[0])
            context_parts = [text.strip() for _, text in nearby_blocks[:3]]
            context = " ".join(context_parts)
            
            # Limit length
            if len(context) > context_size:
                context = context[:context_size] + "..."
            
            return context if context.strip() else None
            
        except Exception as e:
            self.logger.debug(f"Failed to extract context: {str(e)}")
            return None
    
    def _generate_image_id(
        self,
        doc_name: str,
        page_num: int,
        img_index: int,
        xref: int
    ) -> str:
        """
        Generate unique image ID.
        
        Args:
            doc_name: Document name
            page_num: Page number
            img_index: Image index on page
            xref: Image cross-reference
            
        Returns:
            Unique image ID
        """
        return f"{doc_name}_p{page_num}_i{img_index}_x{xref}"
    
    def _save_image(
        self,
        image_bytes: bytes,
        filename: str,
        format_name: str
    ) -> Optional[Path]:
        """
        Save image to disk.
        
        Args:
            image_bytes: Image data
            filename: Output filename
            format_name: Image format
            
        Returns:
            Path to saved file or None
        """
        try:
            output_path = self.output_dir / filename
            
            # Load image
            image = Image.open(io.BytesIO(image_bytes))
            
            # Convert format if needed
            if format_name.upper() not in self.SUPPORTED_FORMATS:
                format_name = self.DEFAULT_FORMAT
                output_path = output_path.with_suffix(f".{format_name.lower()}")
            
            # Save image
            image.save(output_path, format=format_name)
            
            self.logger.debug(f"Saved image: {output_path}")
            return output_path
            
        except Exception as e:
            self.logger.error(f"Failed to save image {filename}: {str(e)}")
            return None
    
    def optimize_image(
        self,
        image_path: Path,
        max_width: int = 1920,
        max_height: int = 1920,
        quality: int = 85
    ) -> Optional[Path]:
        """
        Optimize image (resize and compress).
        
        Args:
            image_path: Path to image file
            max_width: Maximum width
            max_height: Maximum height
            quality: JPEG quality (1-100)
            
        Returns:
            Path to optimized image or None
        """
        try:
            image = Image.open(image_path)
            
            # Resize if needed
            if image.width > max_width or image.height > max_height:
                image.thumbnail((max_width, max_height), Image.Resampling.LANCZOS)
            
            # Save optimized
            optimized_path = image_path.with_stem(f"{image_path.stem}_optimized")
            
            if image.format == "JPEG":
                image.save(optimized_path, "JPEG", quality=quality, optimize=True)
            else:
                image.save(optimized_path, "PNG", optimize=True)
            
            self.logger.debug(f"Optimized image: {optimized_path}")
            return optimized_path
            
        except Exception as e:
            self.logger.error(f"Failed to optimize image: {str(e)}")
            return None
    
    def get_image_statistics(self, images: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Calculate statistics for extracted images.
        
        Args:
            images: List of image dictionaries
            
        Returns:
            Dictionary with image statistics
        """
        if not images:
            return {
                "total_images": 0,
                "total_size_mb": 0.0,
                "avg_quality_score": 0.0,
                "avg_width": 0,
                "avg_height": 0,
                "formats": {},
                "pages_with_images": 0
            }
        
        total_size = sum(img["size_bytes"] for img in images)
        avg_quality = sum(img["quality_score"] for img in images) / len(images)
        avg_width = sum(img["width"] for img in images) / len(images)
        avg_height = sum(img["height"] for img in images) / len(images)
        
        # Count formats
        formats = {}
        for img in images:
            fmt = img["format"]
            formats[fmt] = formats.get(fmt, 0) + 1
        
        # Count pages with images
        pages_with_images = len(set(img["page_number"] for img in images))
        
        return {
            "total_images": len(images),
            "total_size_mb": total_size / 1024 / 1024,
            "avg_quality_score": avg_quality,
            "avg_width": int(avg_width),
            "avg_height": int(avg_height),
            "formats": formats,
            "pages_with_images": pages_with_images,
            "images_with_captions": sum(1 for img in images if img.get("caption"))
        }
