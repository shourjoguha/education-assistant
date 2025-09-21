-- Rollback script for 003_refactored_schema migration
-- This script safely removes the new schema changes

-- Drop triggers first
DROP TRIGGER IF EXISTS update_users_updated_at ON users;
DROP TRIGGER IF EXISTS update_topics_updated_at ON topics;
DROP TRIGGER IF EXISTS update_content_sources_updated_at ON content_sources;
DROP TRIGGER IF EXISTS update_documents_updated_at ON documents;
DROP TRIGGER IF EXISTS update_topic_relationships_updated_at ON topic_relationships;
DROP TRIGGER IF EXISTS update_content_topic_mappings_updated_at ON content_topic_mappings;
DROP TRIGGER IF EXISTS update_learning_paths_updated_at ON learning_paths;

-- Drop function
DROP FUNCTION IF EXISTS update_updated_at_column();

-- Drop indexes
DROP INDEX IF EXISTS idx_users_email;
DROP INDEX IF EXISTS idx_users_username;
DROP INDEX IF EXISTS idx_users_status;
DROP INDEX IF EXISTS idx_users_role;
DROP INDEX IF EXISTS idx_users_created_at;
DROP INDEX IF EXISTS idx_users_preferences;
DROP INDEX IF EXISTS idx_users_learning_goals;
DROP INDEX IF EXISTS idx_users_skill_levels;

DROP INDEX IF EXISTS idx_topics_name;
DROP INDEX IF EXISTS idx_topics_slug;
DROP INDEX IF EXISTS idx_topics_category;
DROP INDEX IF EXISTS idx_topics_difficulty;
DROP INDEX IF EXISTS idx_topics_status;
DROP INDEX IF EXISTS idx_topics_parent;
DROP INDEX IF EXISTS idx_topics_created_by;
DROP INDEX IF EXISTS idx_topics_metadata;
DROP INDEX IF EXISTS idx_topics_prerequisites;
DROP INDEX IF EXISTS idx_topics_tags;
DROP INDEX IF EXISTS idx_topics_name_trgm;
DROP INDEX IF EXISTS idx_topics_description_trgm;

DROP INDEX IF EXISTS idx_content_sources_url_hash;
DROP INDEX IF EXISTS idx_content_sources_type;
DROP INDEX IF EXISTS idx_content_sources_status;
DROP INDEX IF EXISTS idx_content_sources_difficulty;
DROP INDEX IF EXISTS idx_content_sources_language;
DROP INDEX IF EXISTS idx_content_sources_scraped_at;
DROP INDEX IF EXISTS idx_content_sources_metadata;
DROP INDEX IF EXISTS idx_content_sources_topic_ids;
DROP INDEX IF EXISTS idx_content_sources_title_trgm;
DROP INDEX IF EXISTS idx_content_sources_description_trgm;

DROP INDEX IF EXISTS idx_documents_file_hash;
DROP INDEX IF EXISTS idx_documents_processing_status;
DROP INDEX IF EXISTS idx_documents_content_source;
DROP INDEX IF EXISTS idx_documents_created_by;
DROP INDEX IF EXISTS idx_documents_metadata;
DROP INDEX IF EXISTS idx_documents_title_trgm;

DROP INDEX IF EXISTS idx_document_chunks_document_id;
DROP INDEX IF EXISTS idx_document_chunks_chunk_index;
DROP INDEX IF EXISTS idx_document_chunks_embedding;
DROP INDEX IF EXISTS idx_document_chunks_content_trgm;

DROP INDEX IF EXISTS idx_topic_relationships_source;
DROP INDEX IF EXISTS idx_topic_relationships_target;
DROP INDEX IF EXISTS idx_topic_relationships_type;
DROP INDEX IF EXISTS idx_topic_relationships_strength;

DROP INDEX IF EXISTS idx_content_topic_mappings_content;
DROP INDEX IF EXISTS idx_content_topic_mappings_topic;
DROP INDEX IF EXISTS idx_content_topic_mappings_relevance;

DROP INDEX IF EXISTS idx_learning_paths_user_id;
DROP INDEX IF EXISTS idx_learning_paths_status;
DROP INDEX IF EXISTS idx_learning_paths_start_topic;
DROP INDEX IF EXISTS idx_learning_paths_end_topic;
DROP INDEX IF EXISTS idx_learning_paths_path_data;

DROP INDEX IF EXISTS idx_analytics_user_id;
DROP INDEX IF EXISTS idx_analytics_event_type;
DROP INDEX IF EXISTS idx_analytics_created_at;
DROP INDEX IF EXISTS idx_analytics_session_id;
DROP INDEX IF EXISTS idx_analytics_event_data;

-- Drop tables in reverse dependency order
DROP TABLE IF EXISTS analytics CASCADE;
DROP TABLE IF EXISTS learning_paths CASCADE;
DROP TABLE IF EXISTS content_topic_mappings CASCADE;
DROP TABLE IF EXISTS topic_relationships CASCADE;
DROP TABLE IF EXISTS document_chunks CASCADE;
DROP TABLE IF EXISTS documents CASCADE;
DROP TABLE IF EXISTS content_sources CASCADE;
DROP TABLE IF EXISTS topics CASCADE;
DROP TABLE IF EXISTS users CASCADE;
DROP TABLE IF EXISTS migration_history CASCADE;

-- Remove migration record
-- Note: This would be in a separate migration_history table if it still exists
-- DELETE FROM migration_history WHERE migration_name = '003_refactored_schema';

RAISE NOTICE 'Rollback of 003_refactored_schema completed';