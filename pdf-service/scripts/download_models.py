#!/usr/bin/env python3
"""Script to pre-download ML models"""

import sys
import logging
from pathlib import Path

# Add parent directory to path
sys.path.insert(0, str(Path(__file__).parent.parent))

from app.config import settings
from app.logging_config import setup_logging
from sentence_transformers import SentenceTransformer

setup_logging("INFO")
logger = logging.getLogger(__name__)


def download_embedding_model():
    """Download embedding model"""
    logger.info(f"Downloading embedding model: {settings.embedding_model}")
    
    try:
        model = SentenceTransformer(
            settings.embedding_model,
            cache_folder=str(settings.model_cache_dir)
        )
        logger.info(f"Successfully downloaded embedding model")
        logger.info(f"Model dimension: {model.get_sentence_embedding_dimension()}")
        return True
    except Exception as e:
        logger.error(f"Failed to download embedding model: {str(e)}")
        return False


def download_document_model():
    """Download document understanding model"""
    if not settings.document_model:
        logger.info("No document model configured, skipping")
        return True
    
    logger.info(f"Downloading document model: {settings.document_model}")
    
    try:
        from transformers import AutoModel, AutoTokenizer
        
        # Download model
        model = AutoModel.from_pretrained(
            settings.document_model,
            cache_dir=str(settings.model_cache_dir)
        )
        
        # Download tokenizer
        tokenizer = AutoTokenizer.from_pretrained(
            settings.document_model,
            cache_dir=str(settings.model_cache_dir)
        )
        
        logger.info(f"Successfully downloaded document model")
        return True
    except Exception as e:
        logger.error(f"Failed to download document model: {str(e)}")
        return False


def main():
    """Main function"""
    logger.info("Starting model download...")
    logger.info(f"Model cache directory: {settings.model_cache_dir}")
    
    # Ensure cache directory exists
    settings.model_cache_dir.mkdir(parents=True, exist_ok=True)
    
    success = True
    
    # Download embedding model
    if not download_embedding_model():
        success = False
    
    # Download document model
    if not download_document_model():
        success = False
    
    if success:
        logger.info("All models downloaded successfully!")
        return 0
    else:
        logger.error("Some models failed to download")
        return 1


if __name__ == "__main__":
    sys.exit(main())
