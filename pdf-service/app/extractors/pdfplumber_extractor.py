"""pdfplumber-based table extraction"""

import pdfplumber
import logging
from typing import Dict, List, Optional, Any, Tuple
from pathlib import Path
import json

from app.exceptions import ProcessingException, FileException

logger = logging.getLogger(__name__)


class PDFPlumberExtractor:
    """
    High-quality table extraction using pdfplumber.
    
    Features:
    - Table detection across all pages
    - Row/column structure preservation
    - Merged cell handling
    - Table quality scoring
    - JSON format conversion
    """
    
    # Table detection settings
    DEFAULT_TABLE_SETTINGS = {
        "vertical_strategy": "lines",
        "horizontal_strategy": "lines",
        "explicit_vertical_lines": [],
        "explicit_horizontal_lines": [],
        "snap_tolerance": 3,
        "join_tolerance": 3,
        "edge_min_length": 3,
        "min_words_vertical": 3,
        "min_words_horizontal": 1,
        "intersection_tolerance": 3,
        "text_tolerance": 3,
        "text_x_tolerance": 3,
        "text_y_tolerance": 3,
    }
    
    def __init__(self, table_settings: Optional[Dict] = None):
        """
        Initialize the pdfplumber extractor.
        
        Args:
            table_settings: Optional custom table detection settings
        """
        self.logger = logger
        self.table_settings = table_settings or self.DEFAULT_TABLE_SETTINGS.copy()
    
    def extract_tables_from_pdf(
        self,
        pdf_path: Path,
        page_numbers: Optional[List[int]] = None
    ) -> List[Dict[str, Any]]:
        """
        Extract all tables from PDF.
        
        Args:
            pdf_path: Path to the PDF file
            page_numbers: Optional list of specific pages to process (0-indexed)
            
        Returns:
            List of table dictionaries with data and metadata
            
        Raises:
            FileException: If file cannot be opened
            ProcessingException: If table extraction fails
        """
        try:
            if not pdf_path.exists():
                raise FileException(
                    f"PDF file not found: {pdf_path}",
                    {"path": str(pdf_path)}
                )
            
            all_tables = []
            
            with pdfplumber.open(pdf_path) as pdf:
                # Determine which pages to process
                if page_numbers is None:
                    pages_to_process = range(len(pdf.pages))
                else:
                    pages_to_process = [p for p in page_numbers if p < len(pdf.pages)]
                
                for page_num in pages_to_process:
                    page = pdf.pages[page_num]
                    page_tables = self._extract_tables_from_page(page, page_num)
                    all_tables.extend(page_tables)
                    
                    # Log progress for large documents
                    if (page_num + 1) % 10 == 0:
                        self.logger.debug(
                            f"Processed {page_num + 1} pages, "
                            f"found {len(all_tables)} tables so far"
                        )
            
            self.logger.info(f"Extracted {len(all_tables)} tables from PDF")
            return all_tables
            
        except FileException:
            raise
        except Exception as e:
            self.logger.error(f"Table extraction failed: {str(e)}", exc_info=True)
            raise ProcessingException(
                f"Failed to extract tables: {str(e)}",
                {"path": str(pdf_path)}
            )
    
    def _extract_tables_from_page(
        self,
        page: pdfplumber.page.Page,
        page_num: int
    ) -> List[Dict[str, Any]]:
        """
        Extract tables from a single page.
        
        Args:
            page: pdfplumber page object
            page_num: Page number (0-indexed)
            
        Returns:
            List of table dictionaries
        """
        tables = []
        
        # Find tables using pdfplumber
        page_tables = page.find_tables(table_settings=self.table_settings)
        
        for table_index, table in enumerate(page_tables):
            try:
                # Extract table data
                table_data = table.extract()
                
                if not table_data or len(table_data) == 0:
                    continue
                
                # Get table bounding box
                bbox = table.bbox
                page_width = page.width
                page_height = page.height
                
                # Normalize position
                normalized_position = {
                    "x0": bbox[0] / page_width,
                    "y0": bbox[1] / page_height,
                    "x1": bbox[2] / page_width,
                    "y1": bbox[3] / page_height,
                    "width": (bbox[2] - bbox[0]) / page_width,
                    "height": (bbox[3] - bbox[1]) / page_height
                }
                
                # Process table data
                processed_table = self._process_table_data(table_data)
                
                # Calculate quality score
                quality_score = self._calculate_table_quality(
                    processed_table["rows"],
                    processed_table["headers"]
                )
                
                # Create table dictionary
                table_dict = {
                    "table_id": f"page{page_num}_table{table_index}",
                    "page_number": page_num,
                    "table_index": table_index,
                    "position": normalized_position,
                    "rows": processed_table["rows"],
                    "headers": processed_table["headers"],
                    "row_count": len(processed_table["rows"]),
                    "column_count": processed_table["column_count"],
                    "quality_score": quality_score,
                    "has_headers": processed_table["has_headers"],
                    "cell_count": sum(len(row) for row in processed_table["rows"])
                }
                
                tables.append(table_dict)
                
                self.logger.debug(
                    f"Extracted table {table_dict['table_id']}: "
                    f"{table_dict['row_count']}x{table_dict['column_count']}, "
                    f"quality={quality_score:.2f}"
                )
                
            except Exception as e:
                self.logger.warning(
                    f"Failed to process table {table_index} on page {page_num}: {str(e)}"
                )
                continue
        
        return tables
    
    def _process_table_data(self, table_data: List[List[Any]]) -> Dict[str, Any]:
        """
        Process raw table data into structured format.
        
        Args:
            table_data: Raw table data from pdfplumber
            
        Returns:
            Dictionary with processed table information
        """
        if not table_data:
            return {
                "rows": [],
                "headers": None,
                "column_count": 0,
                "has_headers": False
            }
        
        # Clean and normalize cells
        cleaned_data = []
        for row in table_data:
            cleaned_row = [
                self._clean_cell_value(cell) for cell in row
            ]
            cleaned_data.append(cleaned_row)
        
        # Determine column count
        column_count = max(len(row) for row in cleaned_data) if cleaned_data else 0
        
        # Detect headers (first row if it looks like headers)
        has_headers = self._detect_headers(cleaned_data)
        
        if has_headers and len(cleaned_data) > 0:
            headers = cleaned_data[0]
            rows = cleaned_data[1:]
        else:
            headers = None
            rows = cleaned_data
        
        # Ensure all rows have same column count (pad with empty strings)
        normalized_rows = []
        for row in rows:
            if len(row) < column_count:
                row = row + [""] * (column_count - len(row))
            elif len(row) > column_count:
                row = row[:column_count]
            normalized_rows.append(row)
        
        return {
            "rows": normalized_rows,
            "headers": headers,
            "column_count": column_count,
            "has_headers": has_headers
        }
    
    def _clean_cell_value(self, cell: Any) -> str:
        """
        Clean and normalize cell value.
        
        Args:
            cell: Raw cell value
            
        Returns:
            Cleaned string value
        """
        if cell is None:
            return ""
        
        # Convert to string
        cell_str = str(cell).strip()
        
        # Remove excessive whitespace
        cell_str = " ".join(cell_str.split())
        
        # Handle newlines
        cell_str = cell_str.replace("\n", " ")
        
        return cell_str
    
    def _detect_headers(self, table_data: List[List[str]]) -> bool:
        """
        Detect if first row is likely a header row.
        
        Args:
            table_data: Cleaned table data
            
        Returns:
            True if first row appears to be headers
        """
        if not table_data or len(table_data) < 2:
            return False
        
        first_row = table_data[0]
        second_row = table_data[1]
        
        # Check if first row has content
        if not any(cell.strip() for cell in first_row):
            return False
        
        # Heuristics for header detection:
        # 1. First row cells are shorter on average
        # 2. First row has more unique values
        # 3. First row has different formatting (would need font info)
        
        first_row_avg_len = sum(len(cell) for cell in first_row) / len(first_row)
        second_row_avg_len = sum(len(cell) for cell in second_row) / len(second_row)
        
        # Headers are typically shorter and more concise
        if first_row_avg_len < second_row_avg_len * 0.7:
            return True
        
        # Check for common header patterns
        header_keywords = {
            "name", "date", "id", "type", "value", "amount", "total",
            "description", "status", "category", "number", "code"
        }
        
        first_row_lower = [cell.lower() for cell in first_row]
        has_header_keywords = any(
            any(keyword in cell for keyword in header_keywords)
            for cell in first_row_lower
        )
        
        if has_header_keywords:
            return True
        
        # Default: assume first row is headers if it's different enough
        return first_row_avg_len < 30  # Short cells likely headers
    
    def _calculate_table_quality(
        self,
        rows: List[List[str]],
        headers: Optional[List[str]]
    ) -> float:
        """
        Calculate quality score for extracted table.
        
        Args:
            rows: Table rows
            headers: Table headers (if any)
            
        Returns:
            Quality score (0.0 to 1.0)
        """
        if not rows:
            return 0.0
        
        score = 0.0
        
        # Factor 1: Completeness (30%)
        # Fewer empty cells = higher quality
        total_cells = sum(len(row) for row in rows)
        empty_cells = sum(1 for row in rows for cell in row if not cell.strip())
        completeness = 1.0 - (empty_cells / total_cells) if total_cells > 0 else 0.0
        score += completeness * 0.3
        
        # Factor 2: Consistency (25%)
        # All rows have same column count
        if rows:
            column_counts = [len(row) for row in rows]
            consistency = 1.0 if len(set(column_counts)) == 1 else 0.5
            score += consistency * 0.25
        
        # Factor 3: Has headers (20%)
        if headers:
            score += 0.2
        
        # Factor 4: Reasonable size (15%)
        # Not too small, not too large
        row_count = len(rows)
        if 2 <= row_count <= 100:
            size_score = 1.0
        elif row_count < 2:
            size_score = row_count / 2
        else:
            size_score = max(0.5, 1.0 - (row_count - 100) / 200)
        score += size_score * 0.15
        
        # Factor 5: Content quality (10%)
        # Cells have reasonable content
        avg_cell_length = sum(len(cell) for row in rows for cell in row) / total_cells if total_cells > 0 else 0
        if 1 <= avg_cell_length <= 50:
            content_score = 1.0
        elif avg_cell_length < 1:
            content_score = 0.0
        else:
            content_score = max(0.5, 1.0 - (avg_cell_length - 50) / 100)
        score += content_score * 0.10
        
        return min(1.0, max(0.0, score))
    
    def convert_table_to_json(self, table_dict: Dict[str, Any]) -> str:
        """
        Convert table dictionary to JSON string.
        
        Args:
            table_dict: Table dictionary
            
        Returns:
            JSON string representation
        """
        try:
            return json.dumps(table_dict, indent=2, ensure_ascii=False)
        except Exception as e:
            self.logger.error(f"Failed to convert table to JSON: {str(e)}")
            return "{}"
    
    def convert_table_to_markdown(self, table_dict: Dict[str, Any]) -> str:
        """
        Convert table to Markdown format.
        
        Args:
            table_dict: Table dictionary
            
        Returns:
            Markdown table string
        """
        try:
            rows = table_dict["rows"]
            headers = table_dict.get("headers")
            
            if not rows:
                return ""
            
            lines = []
            
            # Add headers if present
            if headers:
                lines.append("| " + " | ".join(headers) + " |")
                lines.append("| " + " | ".join(["---"] * len(headers)) + " |")
            
            # Add rows
            for row in rows:
                lines.append("| " + " | ".join(row) + " |")
            
            return "\n".join(lines)
            
        except Exception as e:
            self.logger.error(f"Failed to convert table to Markdown: {str(e)}")
            return ""
    
    def convert_table_to_csv(self, table_dict: Dict[str, Any]) -> str:
        """
        Convert table to CSV format.
        
        Args:
            table_dict: Table dictionary
            
        Returns:
            CSV string
        """
        try:
            import csv
            from io import StringIO
            
            output = StringIO()
            writer = csv.writer(output)
            
            # Write headers if present
            headers = table_dict.get("headers")
            if headers:
                writer.writerow(headers)
            
            # Write rows
            rows = table_dict["rows"]
            for row in rows:
                writer.writerow(row)
            
            return output.getvalue()
            
        except Exception as e:
            self.logger.error(f"Failed to convert table to CSV: {str(e)}")
            return ""
    
    def extract_table_text(self, table_dict: Dict[str, Any]) -> str:
        """
        Extract all text from table as plain text.
        
        Args:
            table_dict: Table dictionary
            
        Returns:
            Plain text representation
        """
        try:
            text_parts = []
            
            # Add headers
            headers = table_dict.get("headers")
            if headers:
                text_parts.append(" | ".join(headers))
                text_parts.append("-" * 50)
            
            # Add rows
            rows = table_dict["rows"]
            for row in rows:
                text_parts.append(" | ".join(row))
            
            return "\n".join(text_parts)
            
        except Exception as e:
            self.logger.error(f"Failed to extract table text: {str(e)}")
            return ""
    
    def get_table_statistics(self, tables: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Calculate statistics for extracted tables.
        
        Args:
            tables: List of table dictionaries
            
        Returns:
            Dictionary with table statistics
        """
        if not tables:
            return {
                "total_tables": 0,
                "total_rows": 0,
                "total_cells": 0,
                "avg_quality_score": 0.0,
                "tables_with_headers": 0,
                "avg_rows_per_table": 0.0,
                "avg_columns_per_table": 0.0
            }
        
        total_rows = sum(t["row_count"] for t in tables)
        total_cells = sum(t["cell_count"] for t in tables)
        avg_quality = sum(t["quality_score"] for t in tables) / len(tables)
        tables_with_headers = sum(1 for t in tables if t["has_headers"])
        avg_rows = total_rows / len(tables)
        avg_columns = sum(t["column_count"] for t in tables) / len(tables)
        
        return {
            "total_tables": len(tables),
            "total_rows": total_rows,
            "total_cells": total_cells,
            "avg_quality_score": avg_quality,
            "tables_with_headers": tables_with_headers,
            "avg_rows_per_table": avg_rows,
            "avg_columns_per_table": avg_columns,
            "pages_with_tables": len(set(t["page_number"] for t in tables))
        }
