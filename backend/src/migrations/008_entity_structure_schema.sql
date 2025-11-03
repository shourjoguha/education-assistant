-- Migration 008: Entity and Structure Schema
-- Task 13.4: Add entity and structure tables for extracted concepts, citations, equations, and layout

-- ============================================================================
-- PART 1: Create document_entities table for extracted concepts
-- ============================================================================

CREATE TABLE IF NOT EXISTS document_entities (
    id SERIAL PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    chunk_id INTEGER REFERENCES document_chunks(id) ON DELETE SET NULL,
    
    -- Entity information
    entity_text VARCHAR(500) NOT NULL,
    entity_type VARCHAR(50) NOT NULL, -- concept, person, organization, location, term, definition
    entity_category VARCHAR(100), -- For educational content: algorithm, data_structure, theorem, etc.
    
    -- Context
    context_text TEXT, -- Surrounding text for context
    page_number INTEGER,
    section_title VARCHAR(500),
    
    -- Confidence and extraction
    confidence_score FLOAT, -- 0-1 confidence in entity extraction
    extraction_method VARCHAR(50) DEFAULT 'nlp', -- nlp, layout_model, manual, regex
    
    -- Relationships and importance
    importance_score FLOAT, -- 0-1 how important/central this entity is
    frequency INTEGER DEFAULT 1, -- How many times entity appears in document
    first_occurrence_page INTEGER,
    
    -- Definition and description
    definition TEXT, -- If entity is a defined term
    description TEXT, -- Additional context or explanation
    
    -- Metadata
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT valid_confidence CHECK (confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 1)),
    CONSTRAINT valid_importance CHECK (importance_score IS NULL OR (importance_score >= 0 AND importance_score <= 1)),
    CONSTRAINT valid_frequency CHECK (frequency > 0)
);

-- Indexes for entity queries
CREATE INDEX IF NOT EXISTS idx_entities_document ON document_entities(document_id);
CREATE INDEX IF NOT EXISTS idx_entities_chunk ON document_entities(chunk_id);
CREATE INDEX IF NOT EXISTS idx_entities_type ON document_entities(entity_type);
CREATE INDEX IF NOT EXISTS idx_entities_category ON document_entities(entity_category);
CREATE INDEX IF NOT EXISTS idx_entities_text ON document_entities(entity_text);
CREATE INDEX IF NOT EXISTS idx_entities_importance ON document_entities(importance_score) WHERE importance_score IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_entities_page ON document_entities(page_number);

-- Full-text search on entity text and definition
CREATE INDEX IF NOT EXISTS idx_entities_text_search ON document_entities 
    USING gin(to_tsvector('english', entity_text || ' ' || COALESCE(definition, '') || ' ' || COALESCE(description, '')));

-- JSONB metadata index
CREATE INDEX IF NOT EXISTS idx_entities_metadata ON document_entities USING gin(metadata);

-- ============================================================================
-- PART 2: Create document_citations table for references
-- ============================================================================

CREATE TABLE IF NOT EXISTS document_citations (
    id SERIAL PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    chunk_id INTEGER REFERENCES document_chunks(id) ON DELETE SET NULL,
    
    -- Citation information
    citation_text TEXT NOT NULL, -- Full citation text as it appears
    citation_type VARCHAR(50) DEFAULT 'reference', -- reference, footnote, endnote, bibliography
    citation_style VARCHAR(50), -- apa, mla, chicago, ieee, etc.
    
    -- Parsed citation components
    authors JSONB, -- Array of author names
    title VARCHAR(1000),
    publication_year INTEGER,
    publication_venue VARCHAR(500), -- Journal, conference, book, etc.
    doi VARCHAR(255),
    url VARCHAR(2048),
    isbn VARCHAR(20),
    pages VARCHAR(50),
    volume VARCHAR(50),
    issue VARCHAR(50),
    
    -- Location in document
    page_number INTEGER,
    section_title VARCHAR(500),
    citation_number VARCHAR(20), -- e.g., "[1]", "(Smith, 2020)"
    
    -- Context
    context_text TEXT, -- Text around the citation
    is_inline BOOLEAN DEFAULT FALSE, -- Inline citation vs bibliography entry
    
    -- Extraction metadata
    extraction_method VARCHAR(50) DEFAULT 'regex', -- regex, nlp, layout_model
    confidence_score FLOAT,
    parsing_status VARCHAR(20) DEFAULT 'parsed', -- parsed, partial, failed
    
    -- Metadata
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT valid_year CHECK (publication_year IS NULL OR (publication_year >= 1000 AND publication_year <= 2100)),
    CONSTRAINT valid_confidence CHECK (confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 1))
);

-- Indexes for citation queries
CREATE INDEX IF NOT EXISTS idx_citations_document ON document_citations(document_id);
CREATE INDEX IF NOT EXISTS idx_citations_chunk ON document_citations(chunk_id);
CREATE INDEX IF NOT EXISTS idx_citations_type ON document_citations(citation_type);
CREATE INDEX IF NOT EXISTS idx_citations_year ON document_citations(publication_year);
CREATE INDEX IF NOT EXISTS idx_citations_doi ON document_citations(doi) WHERE doi IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_citations_page ON document_citations(page_number);
CREATE INDEX IF NOT EXISTS idx_citations_status ON document_citations(parsing_status);

-- Full-text search on citation text and title
CREATE INDEX IF NOT EXISTS idx_citations_text_search ON document_citations 
    USING gin(to_tsvector('english', citation_text || ' ' || COALESCE(title, '')));

-- JSONB indexes
CREATE INDEX IF NOT EXISTS idx_citations_authors ON document_citations USING gin(authors);
CREATE INDEX IF NOT EXISTS idx_citations_metadata ON document_citations USING gin(metadata);

-- ============================================================================
-- PART 3: Create document_equations table for mathematical content
-- ============================================================================

CREATE TABLE IF NOT EXISTS document_equations (
    id SERIAL PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    chunk_id INTEGER REFERENCES document_chunks(id) ON DELETE SET NULL,
    
    -- Equation content
    equation_text TEXT NOT NULL, -- Raw equation text (LaTeX, MathML, or plain text)
    equation_format VARCHAR(20) DEFAULT 'latex', -- latex, mathml, ascii, image
    equation_type VARCHAR(50) DEFAULT 'inline', -- inline, display, numbered
    
    -- Parsed/rendered versions
    latex_code TEXT, -- LaTeX representation
    mathml_code TEXT, -- MathML representation
    ascii_representation TEXT, -- Plain text approximation
    
    -- Equation metadata
    equation_number VARCHAR(20), -- e.g., "(3.14)" or "Equation 5"
    equation_label VARCHAR(100), -- Label for referencing
    
    -- Location
    page_number INTEGER,
    section_title VARCHAR(500),
    
    -- Context
    context_before TEXT, -- Text before equation
    context_after TEXT, -- Text after equation
    description TEXT, -- Explanation of what equation represents
    
    -- Variables and symbols
    variables JSONB, -- Array of variables used: [{symbol: 'x', description: 'position'}]
    
    -- Image representation (if equation is in image form)
    image_id INTEGER REFERENCES document_images(id) ON DELETE SET NULL,
    
    -- Extraction metadata
    extraction_method VARCHAR(50) DEFAULT 'regex', -- regex, ocr, layout_model
    confidence_score FLOAT,
    ocr_confidence FLOAT, -- If extracted from image
    
    -- Metadata
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT valid_confidence CHECK (confidence_score IS NULL OR (confidence_score >= 0 AND confidence_score <= 1)),
    CONSTRAINT valid_ocr_confidence CHECK (ocr_confidence IS NULL OR (ocr_confidence >= 0 AND ocr_confidence <= 1))
);

-- Indexes for equation queries
CREATE INDEX IF NOT EXISTS idx_equations_document ON document_equations(document_id);
CREATE INDEX IF NOT EXISTS idx_equations_chunk ON document_equations(chunk_id);
CREATE INDEX IF NOT EXISTS idx_equations_type ON document_equations(equation_type);
CREATE INDEX IF NOT EXISTS idx_equations_format ON document_equations(equation_format);
CREATE INDEX IF NOT EXISTS idx_equations_page ON document_equations(page_number);
CREATE INDEX IF NOT EXISTS idx_equations_image ON document_equations(image_id);
CREATE INDEX IF NOT EXISTS idx_equations_label ON document_equations(equation_label) WHERE equation_label IS NOT NULL;

-- Full-text search on equation text and description
CREATE INDEX IF NOT EXISTS idx_equations_text_search ON document_equations 
    USING gin(to_tsvector('english', COALESCE(description, '') || ' ' || COALESCE(ascii_representation, '')));

-- JSONB indexes
CREATE INDEX IF NOT EXISTS idx_equations_variables ON document_equations USING gin(variables);
CREATE INDEX IF NOT EXISTS idx_equations_metadata ON document_equations USING gin(metadata);

-- ============================================================================
-- PART 4: Create document_layout table for visual structure
-- ============================================================================

CREATE TABLE IF NOT EXISTS document_layout (
    id SERIAL PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    page_number INTEGER NOT NULL,
    
    -- Layout information
    layout_type VARCHAR(50) NOT NULL, -- single_column, two_column, multi_column, complex
    column_count INTEGER DEFAULT 1,
    has_header BOOLEAN DEFAULT FALSE,
    has_footer BOOLEAN DEFAULT FALSE,
    has_sidebar BOOLEAN DEFAULT FALSE,
    
    -- Page dimensions
    page_width FLOAT,
    page_height FLOAT,
    margin_top FLOAT,
    margin_bottom FLOAT,
    margin_left FLOAT,
    margin_right FLOAT,
    
    -- Content regions (JSONB array of bounding boxes)
    text_regions JSONB, -- [{x, y, width, height, type: 'body'}]
    image_regions JSONB, -- [{x, y, width, height, type: 'figure'}]
    table_regions JSONB, -- [{x, y, width, height, type: 'table'}]
    header_regions JSONB,
    footer_regions JSONB,
    
    -- Reading order
    reading_order JSONB, -- Array defining reading sequence of regions
    
    -- Layout quality
    layout_confidence FLOAT, -- 0-1 confidence in layout detection
    is_complex BOOLEAN DEFAULT FALSE, -- Flag for complex/unusual layouts
    
    -- Extraction metadata
    extraction_method VARCHAR(50) DEFAULT 'layout_model', -- layout_model, heuristic
    model_version VARCHAR(50),
    
    -- Metadata
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    UNIQUE(document_id, page_number),
    CONSTRAINT valid_column_count CHECK (column_count > 0 AND column_count <= 10),
    CONSTRAINT valid_layout_confidence CHECK (layout_confidence IS NULL OR (layout_confidence >= 0 AND layout_confidence <= 1))
);

-- Indexes for layout queries
CREATE INDEX IF NOT EXISTS idx_layout_document ON document_layout(document_id);
CREATE INDEX IF NOT EXISTS idx_layout_page ON document_layout(page_number);
CREATE INDEX IF NOT EXISTS idx_layout_type ON document_layout(layout_type);
CREATE INDEX IF NOT EXISTS idx_layout_columns ON document_layout(column_count);
CREATE INDEX IF NOT EXISTS idx_layout_complex ON document_layout(is_complex) WHERE is_complex = TRUE;

-- JSONB indexes for region queries
CREATE INDEX IF NOT EXISTS idx_layout_text_regions ON document_layout USING gin(text_regions);
CREATE INDEX IF NOT EXISTS idx_layout_image_regions ON document_layout USING gin(image_regions);
CREATE INDEX IF NOT EXISTS idx_layout_table_regions ON document_layout USING gin(table_regions);
CREATE INDEX IF NOT EXISTS idx_layout_metadata ON document_layout USING gin(metadata);

-- ============================================================================
-- PART 5: Create entity relationships table
-- ============================================================================

CREATE TABLE IF NOT EXISTS entity_relationships (
    id SERIAL PRIMARY KEY,
    source_entity_id INTEGER NOT NULL REFERENCES document_entities(id) ON DELETE CASCADE,
    target_entity_id INTEGER NOT NULL REFERENCES document_entities(id) ON DELETE CASCADE,
    relationship_type VARCHAR(50) NOT NULL, -- defines, relates_to, prerequisite, example_of, part_of
    confidence_score FLOAT DEFAULT 0.5,
    extraction_method VARCHAR(50) DEFAULT 'nlp',
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    UNIQUE(source_entity_id, target_entity_id, relationship_type),
    CONSTRAINT valid_confidence CHECK (confidence_score >= 0 AND confidence_score <= 1),
    CONSTRAINT no_self_reference CHECK (source_entity_id != target_entity_id)
);

CREATE INDEX IF NOT EXISTS idx_entity_rel_source ON entity_relationships(source_entity_id);
CREATE INDEX IF NOT EXISTS idx_entity_rel_target ON entity_relationships(target_entity_id);
CREATE INDEX IF NOT EXISTS idx_entity_rel_type ON entity_relationships(relationship_type);

-- ============================================================================
-- PART 6: Create helper functions
-- ============================================================================

-- Function to search entities by text
CREATE OR REPLACE FUNCTION search_entities(search_query TEXT, doc_id INTEGER DEFAULT NULL)
RETURNS TABLE(
    entity_id INTEGER,
    entity_text VARCHAR,
    entity_type VARCHAR,
    document_id INTEGER,
    relevance FLOAT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        de.id,
        de.entity_text,
        de.entity_type,
        de.document_id,
        ts_rank(
            to_tsvector('english', de.entity_text || ' ' || COALESCE(de.definition, '') || ' ' || COALESCE(de.description, '')),
            plainto_tsquery('english', search_query)
        ) as relevance
    FROM document_entities de
    WHERE 
        to_tsvector('english', de.entity_text || ' ' || COALESCE(de.definition, '') || ' ' || COALESCE(de.description, '')) 
        @@ plainto_tsquery('english', search_query)
        AND (doc_id IS NULL OR de.document_id = doc_id)
    ORDER BY relevance DESC;
END;
$$ LANGUAGE plpgsql;

-- Function to get entity co-occurrences
CREATE OR REPLACE FUNCTION get_entity_cooccurrences(entity_id_param INTEGER)
RETURNS TABLE(
    related_entity_id INTEGER,
    related_entity_text VARCHAR,
    cooccurrence_count BIGINT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        de2.id,
        de2.entity_text,
        COUNT(*) as cooccurrence_count
    FROM document_entities de1
    JOIN document_entities de2 ON de1.document_id = de2.document_id 
        AND de1.page_number = de2.page_number
        AND de1.id != de2.id
    WHERE de1.id = entity_id_param
    GROUP BY de2.id, de2.entity_text
    ORDER BY cooccurrence_count DESC;
END;
$$ LANGUAGE plpgsql;

-- Function to find documents by citation author
CREATE OR REPLACE FUNCTION find_documents_by_citation_author(author_name TEXT)
RETURNS TABLE(
    document_id INTEGER,
    citation_count BIGINT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        dc.document_id,
        COUNT(*) as citation_count
    FROM document_citations dc
    WHERE dc.authors @> to_jsonb(ARRAY[author_name])
    GROUP BY dc.document_id
    ORDER BY citation_count DESC;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- PART 7: Create triggers for automatic updates
-- ============================================================================

-- Trigger to update updated_at timestamp for entities
CREATE OR REPLACE FUNCTION update_entity_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at := CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_entity_timestamp
    BEFORE UPDATE ON document_entities
    FOR EACH ROW
    EXECUTE FUNCTION update_entity_timestamp();

CREATE TRIGGER trigger_update_citation_timestamp
    BEFORE UPDATE ON document_citations
    FOR EACH ROW
    EXECUTE FUNCTION update_entity_timestamp();

CREATE TRIGGER trigger_update_equation_timestamp
    BEFORE UPDATE ON document_equations
    FOR EACH ROW
    EXECUTE FUNCTION update_entity_timestamp();

CREATE TRIGGER trigger_update_layout_timestamp
    BEFORE UPDATE ON document_layout
    FOR EACH ROW
    EXECUTE FUNCTION update_entity_timestamp();

-- ============================================================================
-- PART 8: Add helpful comments
-- ============================================================================

COMMENT ON TABLE document_entities IS 'Extracted concepts, terms, and named entities from documents';
COMMENT ON TABLE document_citations IS 'References and citations extracted from academic and technical documents';
COMMENT ON TABLE document_equations IS 'Mathematical equations and formulas with LaTeX/MathML representations';
COMMENT ON TABLE document_layout IS 'Page-level layout information including columns, regions, and reading order';
COMMENT ON TABLE entity_relationships IS 'Relationships between extracted entities (defines, relates_to, etc.)';

COMMENT ON COLUMN document_entities.entity_type IS 'Type: concept, person, organization, location, term, definition';
COMMENT ON COLUMN document_entities.entity_category IS 'Educational category: algorithm, data_structure, theorem, etc.';
COMMENT ON COLUMN document_citations.authors IS 'JSONB array of author names';
COMMENT ON COLUMN document_equations.variables IS 'JSONB array of variables: [{symbol: "x", description: "position"}]';
COMMENT ON COLUMN document_layout.reading_order IS 'JSONB array defining reading sequence of content regions';

COMMENT ON FUNCTION search_entities IS 'Full-text search across entities with relevance ranking';
COMMENT ON FUNCTION get_entity_cooccurrences IS 'Find entities that appear on same pages';
COMMENT ON FUNCTION find_documents_by_citation_author IS 'Find documents citing a specific author';
