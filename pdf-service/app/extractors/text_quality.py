"""Text quality assessment for determining if OCR is needed"""

import logging
import re
from typing import Dict, List, Any
from dataclasses import dataclass

logger = logging.getLogger(__name__)


@dataclass
class TextQualityMetrics:
    """Text quality assessment metrics"""
    char_count: int
    word_count: int
    line_count: int
    avg_word_length: float
    special_char_ratio: float
    whitespace_ratio: float
    digit_ratio: float
    uppercase_ratio: float
    readable_word_ratio: float
    quality_score: float
    needs_ocr: bool
    confidence: float


class TextQualityAssessor:
    """
    Assess text quality to determine if OCR is needed.
    
    Analyzes extracted text for:
    - Character distribution
    - Word readability
    - Special character frequency
    - Text structure
    """
    
    # Thresholds for quality assessment
    MIN_QUALITY_SCORE = 0.6  # Below this, OCR is recommended
    MIN_READABLE_RATIO = 0.7  # Minimum ratio of readable words
    MAX_SPECIAL_CHAR_RATIO = 0.3  # Maximum ratio of special characters
    
    def __init__(self):
        """Initialize the text quality assessor"""
        self.logger = logger
        
        # Common English words for readability check (basic set)
        self.common_words = {
            "the", "be", "to", "of", "and", "a", "in", "that", "have", "i",
            "it", "for", "not", "on", "with", "he", "as", "you", "do", "at",
            "this", "but", "his", "by", "from", "they", "we", "say", "her", "she",
            "or", "an", "will", "my", "one", "all", "would", "there", "their",
            "what", "so", "up", "out", "if", "about", "who", "get", "which", "go"
        }
    
    def assess_text_quality(self, text: str, page_data: Dict[str, Any] = None) -> TextQualityMetrics:
        """
        Assess the quality of extracted text.
        
        Args:
            text: Extracted text to assess
            page_data: Optional page data with additional context
            
        Returns:
            TextQualityMetrics with assessment results
        """
        if not text or len(text.strip()) == 0:
            return TextQualityMetrics(
                char_count=0,
                word_count=0,
                line_count=0,
                avg_word_length=0.0,
                special_char_ratio=1.0,
                whitespace_ratio=1.0,
                digit_ratio=0.0,
                uppercase_ratio=0.0,
                readable_word_ratio=0.0,
                quality_score=0.0,
                needs_ocr=True,
                confidence=1.0
            )
        
        # Calculate basic metrics
        char_count = len(text)
        lines = text.split('\n')
        line_count = len(lines)
        
        # Extract words
        words = re.findall(r'\b\w+\b', text.lower())
        word_count = len(words)
        
        # Calculate character distribution
        alpha_count = sum(1 for c in text if c.isalpha())
        digit_count = sum(1 for c in text if c.isdigit())
        whitespace_count = sum(1 for c in text if c.isspace())
        special_count = char_count - alpha_count - digit_count - whitespace_count
        uppercase_count = sum(1 for c in text if c.isupper())
        
        # Calculate ratios
        special_char_ratio = special_count / char_count if char_count > 0 else 0
        whitespace_ratio = whitespace_count / char_count if char_count > 0 else 0
        digit_ratio = digit_count / char_count if char_count > 0 else 0
        uppercase_ratio = uppercase_count / alpha_count if alpha_count > 0 else 0
        
        # Calculate average word length
        avg_word_length = sum(len(w) for w in words) / word_count if word_count > 0 else 0
        
        # Calculate readable word ratio
        readable_word_ratio = self._calculate_readable_ratio(words)
        
        # Calculate overall quality score
        quality_score = self._calculate_quality_score(
            special_char_ratio=special_char_ratio,
            readable_word_ratio=readable_word_ratio,
            avg_word_length=avg_word_length,
            whitespace_ratio=whitespace_ratio,
            char_count=char_count
        )
        
        # Determine if OCR is needed
        needs_ocr, confidence = self._determine_ocr_need(
            quality_score=quality_score,
            readable_word_ratio=readable_word_ratio,
            special_char_ratio=special_char_ratio,
            char_count=char_count
        )
        
        metrics = TextQualityMetrics(
            char_count=char_count,
            word_count=word_count,
            line_count=line_count,
            avg_word_length=avg_word_length,
            special_char_ratio=special_char_ratio,
            whitespace_ratio=whitespace_ratio,
            digit_ratio=digit_ratio,
            uppercase_ratio=uppercase_ratio,
            readable_word_ratio=readable_word_ratio,
            quality_score=quality_score,
            needs_ocr=needs_ocr,
            confidence=confidence
        )
        
        self.logger.debug(
            f"Text quality: score={quality_score:.2f}, "
            f"readable={readable_word_ratio:.2f}, "
            f"needs_ocr={needs_ocr}"
        )
        
        return metrics
    
    def _calculate_readable_ratio(self, words: List[str]) -> float:
        """
        Calculate ratio of readable/valid words.
        
        Args:
            words: List of words to check
            
        Returns:
            Ratio of readable words (0.0 to 1.0)
        """
        if not words:
            return 0.0
        
        readable_count = 0
        
        for word in words:
            # Check if word is readable
            if self._is_readable_word(word):
                readable_count += 1
        
        return readable_count / len(words)
    
    def _is_readable_word(self, word: str) -> bool:
        """
        Check if a word appears readable.
        
        Args:
            word: Word to check
            
        Returns:
            True if word appears readable
        """
        # Empty or very short
        if len(word) < 2:
            return False
        
        # Check if it's a common word
        if word.lower() in self.common_words:
            return True
        
        # Check character composition
        alpha_count = sum(1 for c in word if c.isalpha())
        alpha_ratio = alpha_count / len(word)
        
        # Word should be mostly alphabetic
        if alpha_ratio < 0.7:
            return False
        
        # Check for reasonable vowel distribution
        vowels = set('aeiouAEIOU')
        vowel_count = sum(1 for c in word if c in vowels)
        vowel_ratio = vowel_count / len(word)
        
        # Most readable words have 20-60% vowels
        if vowel_ratio < 0.1 or vowel_ratio > 0.8:
            return False
        
        # Check for excessive repeated characters (e.g., "aaaa")
        if self._has_excessive_repeats(word):
            return False
        
        return True
    
    def _has_excessive_repeats(self, word: str, max_repeats: int = 3) -> bool:
        """
        Check if word has excessive repeated characters.
        
        Args:
            word: Word to check
            max_repeats: Maximum allowed consecutive repeats
            
        Returns:
            True if excessive repeats found
        """
        if len(word) < max_repeats:
            return False
        
        for i in range(len(word) - max_repeats):
            if len(set(word[i:i+max_repeats+1])) == 1:
                return True
        
        return False
    
    def _calculate_quality_score(
        self,
        special_char_ratio: float,
        readable_word_ratio: float,
        avg_word_length: float,
        whitespace_ratio: float,
        char_count: int
    ) -> float:
        """
        Calculate overall text quality score.
        
        Args:
            special_char_ratio: Ratio of special characters
            readable_word_ratio: Ratio of readable words
            avg_word_length: Average word length
            whitespace_ratio: Ratio of whitespace
            char_count: Total character count
            
        Returns:
            Quality score (0.0 to 1.0)
        """
        score = 0.0
        
        # Readable word ratio is most important (50% weight)
        score += readable_word_ratio * 0.5
        
        # Low special character ratio is good (20% weight)
        special_score = max(0, 1.0 - (special_char_ratio / self.MAX_SPECIAL_CHAR_RATIO))
        score += special_score * 0.2
        
        # Reasonable average word length (15% weight)
        # Optimal range: 4-8 characters
        if 4 <= avg_word_length <= 8:
            word_length_score = 1.0
        elif avg_word_length < 4:
            word_length_score = avg_word_length / 4
        else:
            word_length_score = max(0, 1.0 - (avg_word_length - 8) / 10)
        score += word_length_score * 0.15
        
        # Reasonable whitespace ratio (10% weight)
        # Optimal range: 15-25%
        if 0.15 <= whitespace_ratio <= 0.25:
            whitespace_score = 1.0
        elif whitespace_ratio < 0.15:
            whitespace_score = whitespace_ratio / 0.15
        else:
            whitespace_score = max(0, 1.0 - (whitespace_ratio - 0.25) / 0.25)
        score += whitespace_score * 0.10
        
        # Sufficient text length (5% weight)
        length_score = min(1.0, char_count / 100)
        score += length_score * 0.05
        
        return min(1.0, max(0.0, score))
    
    def _determine_ocr_need(
        self,
        quality_score: float,
        readable_word_ratio: float,
        special_char_ratio: float,
        char_count: int
    ) -> tuple[bool, float]:
        """
        Determine if OCR is needed based on quality metrics.
        
        Args:
            quality_score: Overall quality score
            readable_word_ratio: Ratio of readable words
            special_char_ratio: Ratio of special characters
            char_count: Total character count
            
        Returns:
            Tuple of (needs_ocr, confidence)
        """
        # Very little text extracted - likely scanned
        if char_count < 50:
            return True, 0.95
        
        # Low quality score
        if quality_score < self.MIN_QUALITY_SCORE:
            confidence = 0.7 + (self.MIN_QUALITY_SCORE - quality_score) * 0.5
            return True, min(0.95, confidence)
        
        # Low readable word ratio
        if readable_word_ratio < self.MIN_READABLE_RATIO:
            confidence = 0.7 + (self.MIN_READABLE_RATIO - readable_word_ratio) * 0.5
            return True, min(0.95, confidence)
        
        # High special character ratio
        if special_char_ratio > self.MAX_SPECIAL_CHAR_RATIO:
            confidence = 0.6 + (special_char_ratio - self.MAX_SPECIAL_CHAR_RATIO) * 0.5
            return True, min(0.90, confidence)
        
        # Text quality is good
        confidence = quality_score * 0.9
        return False, confidence
    
    def assess_page_quality(self, page_data: Dict[str, Any]) -> TextQualityMetrics:
        """
        Assess quality of a page's extracted text.
        
        Args:
            page_data: Page data dictionary from PyMuPDF extraction
            
        Returns:
            TextQualityMetrics for the page
        """
        text = page_data.get("full_text", "") or page_data.get("raw_text", "")
        return self.assess_text_quality(text, page_data)
    
    def assess_document_quality(self, pages_data: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Assess quality of entire document.
        
        Args:
            pages_data: List of page data dictionaries
            
        Returns:
            Dictionary with document-level quality assessment
        """
        if not pages_data:
            return {
                "overall_quality_score": 0.0,
                "needs_ocr": True,
                "confidence": 1.0,
                "pages_needing_ocr": [],
                "total_pages": 0
            }
        
        page_metrics = []
        pages_needing_ocr = []
        
        for page_data in pages_data:
            metrics = self.assess_page_quality(page_data)
            page_metrics.append(metrics)
            
            if metrics.needs_ocr:
                pages_needing_ocr.append(page_data["page_number"])
        
        # Calculate overall metrics
        avg_quality_score = sum(m.quality_score for m in page_metrics) / len(page_metrics)
        avg_readable_ratio = sum(m.readable_word_ratio for m in page_metrics) / len(page_metrics)
        
        # Document needs OCR if more than 30% of pages need it
        ocr_ratio = len(pages_needing_ocr) / len(pages_data)
        needs_ocr = ocr_ratio > 0.3
        
        # Calculate confidence
        confidence = avg_quality_score if not needs_ocr else (1.0 - avg_quality_score)
        
        return {
            "overall_quality_score": avg_quality_score,
            "average_readable_ratio": avg_readable_ratio,
            "needs_ocr": needs_ocr,
            "confidence": confidence,
            "pages_needing_ocr": pages_needing_ocr,
            "total_pages": len(pages_data),
            "ocr_page_ratio": ocr_ratio
        }
