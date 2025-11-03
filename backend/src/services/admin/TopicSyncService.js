const BaseService = require('../base/BaseService');
const { executeQuery, executeNeo4jQuery } = require('../../config/database');

/**
 * Topic Synchronization Service
 * Handles syncing topics between PostgreSQL and Neo4j, and creating relationships
 */
class TopicSyncService extends BaseService {
  constructor(logger, config) {
    super(logger, config);
  }

  /**
   * Sync topics from PostgreSQL to Neo4j
   */
  async syncTopicsToNeo4j() {
    try {
      this.logger?.info('🔄 Syncing topics from PostgreSQL to Neo4j...');
      
      // Get all topics from PostgreSQL
      const topics = await executeQuery(
        'SELECT id, name, description, category, difficulty_level FROM topics ORDER BY id'
      );

      let syncedCount = 0;
      let createdRelationships = 0;

      for (const topic of topics) {
        try {
          // Create or update topic node in Neo4j
          await executeNeo4jQuery(
            `MERGE (t:Topic { name: $name })
             SET t.id = $id,
                 t.description = $description,
                 t.category = $category,
                 t.difficulty = $difficulty,
                 t.type = 'topic',
                 t.updated = datetime()`,
            {
              id: topic.id,
              name: topic.name,
              description: topic.description,
              category: topic.category,
              difficulty: topic.difficulty_level
            }
          );

          syncedCount++;

          // Create relationships between related topics based on category
          const relatedTopicsInCategory = await executeQuery(
            'SELECT name FROM topics WHERE category = $1 AND name != $2 LIMIT 3',
            [topic.category, topic.name]
          );

          for (const relatedTopic of relatedTopicsInCategory) {
            try {
              await executeNeo4jQuery(
                `MATCH (t1:Topic { name: $topic1 })
                 MATCH (t2:Topic { name: $topic2 })
                 MERGE (t1)-[r:RELATED_TO]-(t2)
                 SET r.type = 'category_related',
                     r.strength = 0.6,
                     r.created = datetime()`,
                { topic1: topic.name, topic2: relatedTopic.name }
              );
              createdRelationships++;
            } catch (error) {
              // Skip relationship if it fails
              continue;
            }
          }

          // Create prerequisite relationships based on difficulty
          if (topic.difficulty_level > 1) {
            const prerequisites = await executeQuery(
              `SELECT name FROM topics 
               WHERE category = $1 
               AND difficulty_level < $2 
               AND name != $3 
               LIMIT 2`,
              [topic.category, topic.difficulty_level, topic.name]
            );

            for (const prereq of prerequisites) {
              try {
                await executeNeo4jQuery(
                  `MATCH (prereq:Topic { name: $prereq })
                   MATCH (topic:Topic { name: $topic })
                   MERGE (prereq)-[r:PREREQUISITE_FOR]->(topic)
                   SET r.strength = 0.8,
                       r.created = datetime()`,
                  { prereq: prereq.name, topic: topic.name }
                );
                createdRelationships++;
              } catch (error) {
                // Skip relationship if it fails
                continue;
              }
            }
          }

        } catch (error) {
          this.logger?.error(`❌ Error syncing topic ${topic.name}:`, error.message);
          continue;
        }
      }

      this.logger?.info(`✅ Synced ${syncedCount} topics and created ${createdRelationships} relationships`);
      return { syncedCount, createdRelationships };

    } catch (error) {
      this.logger?.error('❌ Error syncing topics to Neo4j:', error);
      throw error;
    }
  }

  /**
   * Create semantic relationships between topics based on content analysis
   */
  async createSemanticRelationships() {
    try {
      this.logger?.info('🧠 Creating semantic relationships between topics...');

      // Define semantic relationships based on educational domain knowledge
      const semanticRelationships = [
        // Programming relationships
        { from: 'Python Programming', to: 'Data Structures', type: 'USES', strength: 0.9 },
        { from: 'Data Structures', to: 'Machine Learning', type: 'PREREQUISITE_FOR', strength: 0.8 },
        { from: 'Linear Algebra', to: 'Machine Learning', type: 'PREREQUISITE_FOR', strength: 0.9 },
        { from: 'Python Programming', to: 'Web Development', type: 'RELATED_TO', strength: 0.6 },
        { from: 'Machine Learning', to: 'Linear Algebra', type: 'REQUIRES', strength: 0.8 },
        
        // Cross-domain relationships
        { from: 'Mathematics', to: 'Computer Science', type: 'SUPPORTS', strength: 0.7 },
        { from: 'Programming', to: 'Computer Science', type: 'PART_OF', strength: 0.9 }
      ];

      let createdCount = 0;

      for (const rel of semanticRelationships) {
        try {
          const result = await executeNeo4jQuery(
            `MATCH (from:Topic) WHERE toLower(from.name) CONTAINS toLower($from) OR toLower(from.category) CONTAINS toLower($from)
             MATCH (to:Topic) WHERE toLower(to.name) CONTAINS toLower($to) OR toLower(to.category) CONTAINS toLower($to)
             MERGE (from)-[r:${rel.type}]->(to)
             SET r.strength = $strength,
                 r.semantic = true,
                 r.created = datetime()
             RETURN from.name, to.name`,
            { from: rel.from, to: rel.to, strength: rel.strength }
          );

          if (result.length > 0) {
            createdCount++;
            this.logger?.info(`🔗 Created relationship: ${result[0]['from.name']} -[${rel.type}]-> ${result[0]['to.name']}`);
          }

        } catch (error) {
          this.logger?.error(`❌ Error creating relationship ${rel.from} -> ${rel.to}:`, error.message);
          continue;
        }
      }

      this.logger?.info(`✅ Created ${createdCount} semantic relationships`);
      return createdCount;

    } catch (error) {
      this.logger?.error('❌ Error creating semantic relationships:', error);
      throw error;
    }
  }

  /**
   * Get topic statistics from Neo4j
   */
  async getTopicStats() {
    try {
      const stats = await executeNeo4jQuery(
        `MATCH (t:Topic)
         OPTIONAL MATCH (t)-[r]-()
         RETURN 
           count(DISTINCT t) as topicCount,
           count(r) as relationshipCount,
           collect(DISTINCT t.category) as categories`
      );

      const contentStats = await executeNeo4jQuery(
        `MATCH (c:Content)
         OPTIONAL MATCH (c)-[r]-(t:Topic)
         RETURN 
           count(DISTINCT c) as contentCount,
           count(r) as contentTopicLinks`
      );

      return {
        topics: stats[0]?.topicCount || 0,
        relationships: stats[0]?.relationshipCount || 0,
        categories: stats[0]?.categories || [],
        content: contentStats[0]?.contentCount || 0,
        contentLinks: contentStats[0]?.contentTopicLinks || 0
      };

    } catch (error) {
      this.logger?.error('❌ Error getting topic stats:', error);
      return { topics: 0, relationships: 0, categories: [], content: 0, contentLinks: 0 };
    }
  }
}

// Export both class and legacy functions for backward compatibility
const topicSyncService = new TopicSyncService();

module.exports = {
  TopicSyncService,
  // Legacy exports for existing code
  syncTopicsToNeo4j: () => topicSyncService.syncTopicsToNeo4j(),
  createSemanticRelationships: () => topicSyncService.createSemanticRelationships(),
  getTopicStats: () => topicSyncService.getTopicStats()
};