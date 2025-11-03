# Document Understanding Model Selection Guide

## Overview

This guide helps you select and configure the optimal document understanding model for your PDF processing needs on M3 MacBook Pro.

## Supported Models

### 1. LayoutLMv3 (Recommended)

**Model**: `microsoft/layoutlmv3-base`

**Pros**:
- Excellent balance of speed and accuracy
- Optimized for document layout understanding
- Handles text, layout, and visual information
- Good performance on M3 with MPS acceleration
- Smaller model size (~500MB)

**Cons**:
- Requires OCR preprocessing for scanned documents
- Limited to 512 tokens per inference

**Best For**:
- Academic papers and textbooks
- Structured documents with clear layouts
- Documents with mixed text and visual elements
- Real-time or near-real-time processing

**Performance on M3**:
- Load time: ~5-10 seconds
- Inference: ~1-2 seconds per page
- Memory: ~1-2 GB

### 2. Donut

**Model**: `naver-clova-ix/donut-base`

**Pros**:
- End-to-end model (no OCR needed)
- Generates structured output directly
- Good for forms and structured documents

**Cons**:
- Slower inference time
- Larger model size (~1GB)
- Higher memory requirements
- Less flexible for general document understanding

**Best For**:
- Forms and structured documents
- Documents requiring structured JSON output
- Batch processing (not real-time)

**Performance on M3**:
- Load time: ~10-20 seconds
- Inference: ~3-5 seconds per page
- Memory: ~2-4 GB

### 3. None (Fallback)

**Configuration**: Set `DOCUMENT_MODEL=none`

**When to Use**:
- Resource-constrained environments
- Simple text extraction only
- No need for layout understanding
- Maximum processing speed required

## Configuration

### Environment Variables

```bash
# Enable/disable document understanding
DOCUMENT_MODEL=microsoft/layoutlmv3-base  # or 'none' to disable

# Enable GPU acceleration (MPS on M3)
ENABLE_GPU=true

# Model cache directory
MODEL_CACHE_DIR=./models

# Memory limits
MAX_MEMORY_MB=4096
```

### Model Quantization

For memory efficiency, models can be quantized:

```python
# FP16 (half precision) - 50% memory reduction
model = LayoutLMv3Model(model_name, device="mps")
model.model.half()  # Convert to FP16

# INT8 quantization - 75% memory reduction (CPU only)
# Requires additional setup
```

## Evaluation Process

### Step 1: Run Model Evaluation

```bash
cd pdf-service
python scripts/evaluate_models.py \
  --pdf "document repo/design-patterns-en.pdf" \
  --pages 5 \
  --output evaluation_results.json
```

### Step 2: Review Results

The evaluation script will test:
- Model loading time
- Memory usage
- Inference speed per page
- Overall quality (if ground truth available)

### Step 3: Select Model

Based on your requirements:

**For Speed**: Choose the model with lowest inference time
**For Accuracy**: Choose LayoutLMv3 (best balance)
**For Memory**: Choose smaller model or disable (none)
**For Batch Processing**: Any model works, prioritize accuracy

## Recommended Configurations

### Development (M3 MacBook Pro)

```bash
DOCUMENT_MODEL=microsoft/layoutlmv3-base
ENABLE_GPU=true
MAX_MEMORY_MB=4096
MAX_BATCH_SIZE=5
```

### Production (High Volume)

```bash
DOCUMENT_MODEL=microsoft/layoutlmv3-base
ENABLE_GPU=true
MAX_MEMORY_MB=8192
MAX_BATCH_SIZE=10
MAX_WORKERS=4
```

### Resource-Constrained

```bash
DOCUMENT_MODEL=none
ENABLE_GPU=false
MAX_MEMORY_MB=2048
MAX_BATCH_SIZE=3
```

## Model Capabilities Comparison

| Feature | LayoutLMv3 | Donut | None |
|---------|-----------|-------|------|
| Layout Detection | ✓✓✓ | ✓✓ | ✗ |
| Reading Order | ✓✓✓ | ✓✓ | ✗ |
| Visual Elements | ✓✓ | ✓ | ✗ |
| Entity Extraction | ✓✓✓ | ✓✓ | ✗ |
| Table Understanding | ✓✓ | ✓✓✓ | ✗ |
| Form Extraction | ✓✓ | ✓✓✓ | ✗ |
| Speed | ✓✓✓ | ✓✓ | ✓✓✓ |
| Memory Efficiency | ✓✓✓ | ✓✓ | ✓✓✓ |

## Troubleshooting

### Model Download Issues

If models fail to download:

```bash
# Pre-download models
python -c "from transformers import LayoutLMv3Processor; LayoutLMv3Processor.from_pretrained('microsoft/layoutlmv3-base')"
```

### Memory Issues

If you encounter OOM errors:

1. Reduce batch size: `MAX_BATCH_SIZE=1`
2. Disable GPU: `ENABLE_GPU=false`
3. Use model quantization
4. Switch to `DOCUMENT_MODEL=none`

### Slow Performance

If processing is too slow:

1. Enable GPU: `ENABLE_GPU=true`
2. Reduce model complexity
3. Process fewer pages at once
4. Use batch processing for large documents

## Next Steps

After selecting your model:

1. Update `.env` file with chosen configuration
2. Test with sample documents
3. Monitor resource usage
4. Adjust batch sizes and memory limits
5. Proceed to task 11.2 for model optimization

## References

- [LayoutLMv3 Paper](https://arxiv.org/abs/2204.08387)
- [Donut Paper](https://arxiv.org/abs/2111.15664)
- [Hugging Face Transformers](https://huggingface.co/docs/transformers)
