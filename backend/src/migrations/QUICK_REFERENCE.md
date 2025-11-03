# Database Schema Quick Reference - Task 13

## New Tables Overview

### Document Structure
| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `document_sections` | Hierarchical document structure | section_title, section_level, parent_section_id, reading_order |
| `document_processing_log` | Processing stage tracking | processing_stage, status, duration_ms, error_message |

### Table Extraction
| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `document_tables` | Extracted tables | table_data (JSONB), row_count, column_count, quality_score |
| `document_table_cells` | Cell-level data | row_index, column_index, cell_value, cell_type |

### Image Management
| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `document_images` | Image metadata | image_hash, width, height, quality_score, ocr_text |
| `image_processing_log` | Image processing tracking | processing_stage, status, duration_ms |
| `image_chunk_relationships` | Image-text links | image_id, chunk_id, relationship_type |

### Entity Recognition
| Table | Purpose | Key Columns |
|-------|---------|-------------|
| `document_entities` | Concepts and terms | entity_text, entity_type, entity_category, importance_score |
| `document_citations` | References | authors (JSONB), title, publication_year, doi |
| `document_equations` | Math content | latex_code, mathml_code, variables (JSONB) |
| `document_layout` | Page layout | layout_type, column_count, text_regions (JSONB) |
| `entity_relationships` | Entity connections | source_entity_id, target_entity_id, relationship_type |

## Enhanced Columns

### documents table
```sql
-- Extraction metadata
extraction_method VARCHAR(50)      -- pymupdf, pdfplumber, ocr
has_ocr BOOLEAN
ocr_language VARCHAR(10)

-- Statistics
page_count INTEGER
word_count INTEGER

-- Content flags
has_tables BOOLEAN
has_images BOOLEAN
has_equations BOOLEAN

-- Classification
document_type VARCHAR(50)          -- academic, textbook, presentation
quality_score FLOAT

-- Performance
processing_time_ms INTEGER
python_service_version VARCHAR(20)
```

### document_chunks table
```sql
-- Multiple embedding dimensions
embedding_384 vector(384)
embedding_768 vector(768)
embedding vector(1536)              -- Original OpenAI
embedding_model VARCHAR(100)
embedding_version INTEGER

-- Structure metadata
section_title VARCHAR(500)
section_level INTEGER
is_heading BOOLEAN
is_table BOOLEAN
is_code BOOLEAN
is_equation BOOLEAN
reading_order INTEGER

-- OCR tracking
extraction_method VARCHAR(50)       -- text, ocr, hybrid
ocr_confidence FLOAT
text_quality_score FLOAT
requires_ocr BOOLEAN
```

## Common Queries

### Find documents with tables
```sql
SELECT d.id, d.file_name, COUNT(dt.id) as table_count
FROM documents d
JOIN document_tables dt ON d.id = dt.document_id
WHERE d.has_tables = TRUE
GROUP BY d.id, d.file_name;
```

### Search tables by content
```sql
SELECT * FROM search_tables('machine learning', 123);
-- Returns: table_id, document_id, page_number, relevance
```

### Find images with OCR text
```sql
SELECT di.id, di.file_name, di.ocr_text, di.ocr_confidence
FROM document_images di
WHERE di.has_text = TRUE
  AND di.ocr_confidence > 0.8
ORDER BY di.quality_score DESC;
```

### Search entities
```sql
SELECT * FROM search_entities('neural network');
-- Returns: entity_id, entity_text, entity_type, document_id, relevance
```

### Get document structure
```sql
SELECT 
    ds.section_level,
    ds.section_title,
    ds.page_start,
    ds.page_end,
    ds.word_count
FROM document_sections ds
WHERE ds.document_id = 123
ORDER BY ds.reading_order;
```

### Find citations by author
```sql
SELECT * FROM find_documents_by_citation_author('Smith');
-- Returns: document_id, citation_count
```

### Vector similarity search (multiple dimensions)
```sql
-- Using 384-dim embeddings
SELECT dc.id, dc.content, 
       1 - (dc.embedding_384 <=> $1::vector(384)) as similarity
FROM document_chunks dc
WHERE dc.embedding_384 IS NOT NULL
ORDER BY dc.embedding_384 <=> $1::vector(384)
LIMIT 10;

-- Using 768-dim embeddings
SELECT dc.id, dc.content,
       1 - (dc.embedding_768 <=> $1::vector(768)) as similarity
FROM document_chunks dc
WHERE dc.embedding_768 IS NOT NULL
ORDER BY dc.embedding_768 <=> $1::vector(768)
LIMIT 10;
```

### Get entity co-occurrences
```sql
SELECT * FROM get_entity_cooccurrences(456);
-- Returns: related_entity_id, related_entity_text, cooccurrence_count
```

### Find equations in document
```sql
SELECT 
    de.equation_number,
    de.latex_code,
    de.description,
    de.page_number
FROM document_equations de
WHERE de.document_id = 123
ORDER BY de.page_number, de.id;
```

### Get page layout information
```sql
SELECT 
    dl.page_number,
    dl.layout_type,
    dl.column_count,
    dl.text_regions,
    dl.reading_order
FROM document_layout dl
WHERE dl.document_id = 123
ORDER BY dl.page_number;
```

## Helper Functions

### Table Operations
- `table_data_to_text(table_data JSONB)` → TEXT
- `get_table_dimensions(table_data JSONB)` → (rows INT, cols INT)
- `search_tables(search_query TEXT, doc_id INT)` → TABLE

### Image Operations
- `get_image_storage_path(doc_id INT, img_id INT, format VARCHAR)` → VARCHAR
- `get_image_aspect_ratio(width INT, height INT)` → FLOAT
- `search_images_by_text(search_query TEXT, doc_id INT)` → TABLE
- `find_similar_images(query_embedding vector(512), threshold FLOAT, max_results INT)` → TABLE

### Entity Operations
- `search_entities(search_query TEXT, doc_id INT)` → TABLE
- `get_entity_cooccurrences(entity_id INT)` → TABLE
- `find_documents_by_citation_author(author_name TEXT)` → TABLE

## Index Usage Tips

### Vector Indexes
```sql
-- Use appropriate embedding dimension
SET enable_seqscan = off;  -- Force index usage for testing

-- Check index usage
EXPLAIN ANALYZE
SELECT * FROM document_chunks
ORDER BY embedding_384 <=> $1::vector(384)
LIMIT 10;
```

### Full-Text Search
```sql
-- Use to_tsvector and plainto_tsquery
SELECT * FROM document_tables
WHERE to_tsvector('english', table_text) @@ plainto_tsquery('english', 'search term');

-- Check index usage
EXPLAIN ANALYZE
SELECT * FROM document_entities
WHERE to_tsvector('english', entity_text) @@ plainto_tsquery('english', 'concept');
```

### JSONB Queries
```sql
-- Containment queries use GIN index
SELECT * FROM document_citations
WHERE authors @> '["Smith"]'::jsonb;

-- Path queries
SELECT * FROM document_tables
WHERE table_data @> '[{"cell": "value"}]'::jsonb;
```

## Migration Commands

```bash
# Show status
node backend/src/migrations/run-migrations.js --status

# Run migrations
node backend/src/migrations/run-migrations.js

# Dry run
node backend/src/migrations/run-migrations.js --dry-run

# Validate
node backend/src/migrations/run-migrations.js --validate

# Rollback
node backend/src/migrations/run-migrations.js --rollback 008_entity_structure_schema
```

## Performance Tips

1. **Use appropriate embedding dimension**:
   - 384: Fast, good for general similarity
   - 768: Balanced quality and speed
   - 1536: Highest quality, slower

2. **Batch operations**:
   - Use COPY for bulk inserts
   - Use transactions for multiple operations
   - Use prepared statements

3. **Index maintenance**:
   - VACUUM regularly
   - ANALYZE after bulk operations
   - REINDEX if needed

4. **Query optimization**:
   - Use EXPLAIN ANALYZE
   - Add indexes for common queries
   - Use partial indexes for filtered queries

## Storage Estimates

| Table | Rows (1000 docs) | Size Estimate |
|-------|------------------|---------------|
| documents | 1,000 | ~1 MB |
| document_chunks | 100,000 | ~500 MB (with embeddings) |
| document_sections | 10,000 | ~5 MB |
| document_tables | 5,000 | ~50 MB |
| document_images | 20,000 | ~100 MB (metadata only) |
| document_entities | 50,000 | ~50 MB |
| document_citations | 10,000 | ~20 MB |
| document_equations | 5,000 | ~10 MB |
| document_layout | 10,000 | ~20 MB |

**Total**: ~750 MB for 1,000 documents (excluding image files)

## Troubleshooting

### Issue: Vector index not being used
```sql
-- Check if index exists
SELECT indexname FROM pg_indexes WHERE tablename = 'document_chunks';

-- Force index usage for testing
SET enable_seqscan = off;
```

### Issue: Slow JSONB queries
```sql
-- Add GIN index
CREATE INDEX idx_custom ON table_name USING gin(jsonb_column);

-- Use jsonb_path_ops for containment
CREATE INDEX idx_custom ON table_name USING gin(jsonb_column jsonb_path_ops);
```

### Issue: Full-text search not working
```sql
-- Check tsvector
SELECT to_tsvector('english', 'text to search');

-- Rebuild index
REINDEX INDEX idx_table_text_search;
```

## Next Steps

After running these migrations, update:
1. Repository classes to use new columns
2. Service layer to populate new tables
3. API endpoints to expose new features
4. Frontend to display new data

See Task 14 for Node.js integration details.
