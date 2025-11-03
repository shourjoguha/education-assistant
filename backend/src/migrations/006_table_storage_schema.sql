-- Migration 006: Table Storage Schema
-- Task 13.2: Implement table storage for extracted PDF tables

-- ============================================================================
-- PART 1: Create document_tables table for extracted tables
-- ============================================================================

CREATE TABLE IF NOT EXISTS document_tables (
    id SERIAL PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    table_index INTEGER NOT NULL, -- Sequential index within document
    page_number INTEGER NOT NULL,
    
    -- Table data stored in structured JSONB format
    table_data JSONB NOT NULL, -- Array of rows, each row is array of cells
    headers JSONB, -- Array of header row(s) if detected
    
    -- Table metadata
    row_count INTEGER NOT NULL,
    column_count INTEGER NOT NULL,
    has_header BOOLEAN DEFAULT FALSE,
    has_merged_cells BOOLEAN DEFAULT FALSE,
    
    -- Position information
    bbox JSONB, -- Bounding box: {x, y, width, height, x1, y1}
    position_on_page VARCHAR(20), -- top, middle, bottom, full
    
    -- Quality metrics
    quality_score FLOAT, -- 0-1 score for table extraction quality
    confidence_score FLOAT, -- 0-1 confidence in table detection
    extraction_method VARCHAR(50) DEFAULT 'pdfplumber', -- pdfplumber, camelot, layout_model
    
    -- Searchable text conversion
    table_text TEXT, -- Flattened text representation for full-text search
    table_markdown TEXT, -- Markdown representation of table
    table_html TEXT, -- HTML representation of table
    
    -- Context information
    caption TEXT, -- Table caption if detected
    preceding_text TEXT, -- Text before table (for context)
    following_text TEXT, -- Text after table (for context)
    
    -- Metadata and timestamps
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    -- Constraints
    UNIQUE(document_id, table_index),
    CONSTRAINT valid_dimensions CHECK (row_count > 0 AND column_count > 0),
    CONSTRAINT valid_quality CHECK (quality_score IS NULL OR (quality_score >= 0 AND quality_score <= 1)),
    CONSTRAINT valid_confidence CHECK (confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 1))
);

-- ============================================================================
-- PART 2: Create indexes for table search and retrieval
-- ============================================================================

-- Basic lookup indexes
CREATE INDEX IF NOT EXISTS idx_tables_document ON document_tables(document_id);
CREATE INDEX IF NOT EXISTS idx_tables_page ON document_tables(page_number);
CREATE INDEX IF NOT EXISTS idx_tables_document_page ON document_tables(document_id, page_number);

-- Quality and method indexes
CREATE INDEX IF NOT EXISTS idx_tables_quality ON document_tables(quality_score) WHERE quality_score IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tables_extraction_method ON document_tables(extraction_method);

-- Dimension indexes for filtering
CREATE INDEX IF NOT EXISTS idx_tables_dimensions ON document_tables(row_count, column_count);
CREATE INDEX IF NOT EXISTS idx_tables_has_header ON document_tables(has_header) WHERE has_header = TRUE;

-- Full-text search index on table_text
CREATE INDEX IF NOT EXISTS idx_tables_text_search ON document_tables USING gin(to_tsvector('english', table_text));

-- JSONB indexes for table_data queries
CREATE INDEX IF NOT EXISTS idx_tables_data ON document_tables USING gin(table_data);
CREATE INDEX IF NOT EXISTS idx_tables_headers ON document_tables USING gin(headers);
CREATE INDEX IF NOT EXISTS idx_tables_metadata ON document_tables USING gin(metadata);

-- ============================================================================
-- PART 3: Create table cells table for granular cell-level access (optional)
-- ============================================================================

CREATE TABLE IF NOT EXISTS document_table_cells (
    id SERIAL PRIMARY KEY,
    table_id INTEGER NOT NULL REFERENCES document_tables(id) ON DELETE CASCADE,
    row_index INTEGER NOT NULL,
    column_index INTEGER NOT NULL,
    cell_value TEXT,
    cell_type VARCHAR(20) DEFAULT 'text', -- text, number, date, empty, merged
    is_header BOOLEAN DEFAULT FALSE,
    is_merged BOOLEAN DEFAULT FALSE,
    merge_span_rows INTEGER DEFAULT 1,
    merge_span_cols INTEGER DEFAULT 1,
    formatting JSONB, -- bold, italic, alignment, etc.
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    UNIQUE(table_id, row_index, column_index),
    CONSTRAINT valid_position CHECK (row_index >= 0 AND column_index >= 0),
    CONSTRAINT valid_span CHECK (merge_span_rows > 0 AND merge_span_cols > 0)
);

-- Indexes for cell-level queries
CREATE INDEX IF NOT EXISTS idx_table_cells_table ON document_table_cells(table_id);
CREATE INDEX IF NOT EXISTS idx_table_cells_position ON document_table_cells(table_id, row_index, column_index);
CREATE INDEX IF NOT EXISTS idx_table_cells_type ON document_table_cells(cell_type);
CREATE INDEX IF NOT EXISTS idx_table_cells_header ON document_table_cells(is_header) WHERE is_header = TRUE;

-- Full-text search on cell values
CREATE INDEX IF NOT EXISTS idx_table_cells_value_search ON document_table_cells USING gin(to_tsvector('english', cell_value));

-- ============================================================================
-- PART 4: Create helper functions for table operations
-- ============================================================================

-- Function to convert table_data JSONB to text for searching
CREATE OR REPLACE FUNCTION table_data_to_text(table_data JSONB)
RETURNS TEXT AS $$
DECLARE
    result TEXT := '';
    row_data JSONB;
    cell_value TEXT;
BEGIN
    FOR row_data IN SELECT * FROM jsonb_array_elements(table_data)
    LOOP
        FOR cell_value IN SELECT * FROM jsonb_array_elements_text(row_data)
        LOOP
            result := result || ' ' || COALESCE(cell_value, '');
        END LOOP;
        result := result || E'\n';
    END LOOP;
    RETURN trim(result);
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Function to get table dimensions from JSONB data
CREATE OR REPLACE FUNCTION get_table_dimensions(table_data JSONB)
RETURNS TABLE(rows INTEGER, cols INTEGER) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        jsonb_array_length(table_data) as rows,
        CASE 
            WHEN jsonb_array_length(table_data) > 0 
            THEN jsonb_array_length(table_data->0)
            ELSE 0
        END as cols;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Function to search tables by content
CREATE OR REPLACE FUNCTION search_tables(search_query TEXT, doc_id INTEGER DEFAULT NULL)
RETURNS TABLE(
    table_id INTEGER,
    document_id INTEGER,
    page_number INTEGER,
    relevance FLOAT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        dt.id,
        dt.document_id,
        dt.page_number,
        ts_rank(to_tsvector('english', dt.table_text), plainto_tsquery('english', search_query)) as relevance
    FROM document_tables dt
    WHERE 
        to_tsvector('english', dt.table_text) @@ plainto_tsquery('english', search_query)
        AND (doc_id IS NULL OR dt.document_id = doc_id)
    ORDER BY relevance DESC;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- PART 5: Add triggers for automatic updates
-- ============================================================================

-- Trigger to automatically update table_text when table_data changes
CREATE OR REPLACE FUNCTION update_table_text()
RETURNS TRIGGER AS $$
BEGIN
    NEW.table_text := table_data_to_text(NEW.table_data);
    NEW.updated_at := CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_table_text
    BEFORE INSERT OR UPDATE OF table_data ON document_tables
    FOR EACH ROW
    EXECUTE FUNCTION update_table_text();

-- ============================================================================
-- PART 6: Add helpful comments
-- ============================================================================

COMMENT ON TABLE document_tables IS 'Stores extracted tables from PDF documents with structured data and metadata';
COMMENT ON COLUMN document_tables.table_data IS 'JSONB array of arrays representing table structure: [[cell1, cell2], [cell3, cell4]]';
COMMENT ON COLUMN document_tables.headers IS 'JSONB array of header row(s) if detected separately';
COMMENT ON COLUMN document_tables.table_text IS 'Flattened text representation for full-text search (auto-generated)';
COMMENT ON COLUMN document_tables.table_markdown IS 'Markdown representation for display and export';
COMMENT ON COLUMN document_tables.bbox IS 'Bounding box coordinates: {x, y, width, height, x1, y1}';
COMMENT ON COLUMN document_tables.quality_score IS 'Extraction quality score (0-1) based on structure consistency';
COMMENT ON COLUMN document_tables.extraction_method IS 'Method used: pdfplumber, camelot, layout_model';
COMMENT ON TABLE document_table_cells IS 'Optional granular cell-level storage for complex table queries';
COMMENT ON FUNCTION table_data_to_text IS 'Converts JSONB table data to searchable text';
COMMENT ON FUNCTION search_tables IS 'Full-text search across all tables with relevance ranking';
