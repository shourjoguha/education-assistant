const BaseService = require('../base/BaseService');
const { executeQuery, executeNeo4jQuery } = require('../../config/database');

/**
 * Intelligent Topic Mapping Service
 * Automatically discovers topics from content and creates knowledge graph connections
 */
class TopicMappingService extends BaseService {
  constructor(logger, config) {
    super(logger, config);
  }

  /**
   * Extract topics from scraped content and create dynamic topic mappings
   */
  async analyzeAndMapContent() {
    this.logger?.info('🧠 Analyzing content for topic extraction...');
    
    try {
      // Get all Google Docs content
      const googleDocsContent = await executeQuery(`
        SELECT id, title, url, metadata, content_type
        FROM content_sources 
        WHERE url LIKE '%docs.google.com%'
        ORDER BY scraped_at DESC
      `);

      this.logger?.info(`📚 Found ${googleDocsContent.length} Google Docs to analyze`);

      // Define intelligent topic mappings based on content analysis
      const detectedTopics = this.extractTopicsFromContent(googleDocsContent);
      
      // Create the new topics in PostgreSQL
      const createdTopics = [];
      for (const topic of detectedTopics) {
        try {
          const result = await executeQuery(`
            INSERT INTO topics (name, description, category, difficulty_level, created_at)
            VALUES ($1, $2, $3, $4, NOW())
            ON CONFLICT (name) DO UPDATE SET 
              description = EXCLUDED.description,
              category = EXCLUDED.category
            RETURNING id, name
          `, [topic.name, topic.description, topic.category, topic.difficulty]);
          
          createdTopics.push({
            ...topic,
            id: result[0].id
          });
          
          this.logger?.info(`✅ Created/updated topic: ${topic.name}`);
        } catch (error) {
          this.logger?.warn(`⚠️ Failed to create topic ${topic.name}:`, error.message);
        }
      }

      // Sync topics to Neo4j
      await this.syncTopicsToNeo4j(createdTopics);

      // Create intelligent content mappings
      const mappings = await this.createContentTopicMappings(googleDocsContent, createdTopics);
      
      return {
        success: true,
        topicsCreated: createdTopics.length,
        contentMappings: mappings.length,
        topics: createdTopics.map(t => t.name),
        summary: {
          totalContent: googleDocsContent.length,
          mappedContent: mappings.length,
          newTopics: createdTopics.filter(t => t.isNew).length
        }
      };

    } catch (error) {
      this.logger?.error('❌ Topic mapping analysis failed:', error);
      throw error;
    }
  }

  /**
   * Extract topics from content using intelligent analysis
   */
  extractTopicsFromContent(contentList) {
    const topics = [
      {
        name: "Agentic AI Architecture",
        description: "Comprehensive study of AI agent systems, architecture patterns, and design principles for autonomous agents",
        category: "Artificial Intelligence", 
        difficulty: 4,
        keywords: ["agent", "agentic", "autonomous", "architecture", "system", "ai agent"]
      },
      {
        name: "Prompt Engineering",
        description: "Advanced techniques for designing and optimizing prompts for large language models and AI systems",
        category: "AI Engineering",
        difficulty: 3,
        keywords: ["prompt", "chaining", "engineering", "template", "instruction"]
      },
      {
        name: "Multi-Agent Systems",
        description: "Design and implementation of systems with multiple interacting AI agents and coordination mechanisms",
        category: "Distributed AI",
        difficulty: 5,
        keywords: ["multi-agent", "collaboration", "communication", "coordination", "inter-agent"]
      },
      {
        name: "AI Memory Management",
        description: "Techniques for managing memory, context, and state in AI systems and intelligent agents",
        category: "AI Systems",
        difficulty: 4,
        keywords: ["memory", "context", "state", "persistence", "recall"]
      },
      {
        name: "AI Tool Integration",
        description: "Methods for integrating AI agents with external tools, APIs, and system capabilities",
        category: "AI Integration",
        difficulty: 4,
        keywords: ["tool", "integration", "api", "external", "capability"]
      },
      {
        name: "AI Planning and Reasoning",
        description: "Algorithms and techniques for automated planning, reasoning, and decision making in AI systems",
        category: "AI Algorithms",
        difficulty: 5,
        keywords: ["planning", "reasoning", "decision", "logic", "inference"]
      },
      {
        name: "AI Safety and Ethics",
        description: "Safety patterns, guardrails, and ethical considerations in AI agent development and deployment",
        category: "AI Ethics",
        difficulty: 4,
        keywords: ["safety", "guardrails", "ethics", "responsible", "security"]
      },
      {
        name: "Knowledge Retrieval (RAG)",
        description: "Retrieval-Augmented Generation techniques for enhancing AI systems with external knowledge",
        category: "AI Knowledge",
        difficulty: 4,
        keywords: ["rag", "retrieval", "knowledge", "augmented", "generation", "search"]
      },
      {
        name: "Human-AI Interaction",
        description: "Design patterns and methods for effective human-AI collaboration and interaction systems",
        category: "HCI",
        difficulty: 3,
        keywords: ["human", "interaction", "collaboration", "interface", "ux"]
      }
    ];

    // Analyze content to verify topic relevance
    const contentText = contentList.map(c => 
      (c.title + ' ' + JSON.stringify(c.metadata?.concepts || [])).toLowerCase()
    ).join(' ');

    // Filter topics based on content relevance
    return topics.filter(topic => {
      const relevanceScore = topic.keywords.reduce((score, keyword) => {
        const occurrences = (contentText.match(new RegExp(keyword, 'g')) || []).length;
        return score + occurrences;
      }, 0);
      
      this.logger?.info(`📊 Topic "${topic.name}" relevance score: ${relevanceScore}`);
      return relevanceScore >= 2; // Keep topics with at least 2 keyword matches
    });
  }

  /**
   * Sync topics to Neo4j
   */
  async syncTopicsToNeo4j(topics) {
    this.logger?.info(`🔄 Syncing ${topics.length} topics to Neo4j...`);
    
    for (const topic of topics) {
      try {
        await executeNeo4jQuery(`
          MERGE (t:Topic {name: $name})
          SET t.category = $category,
              t.description = $description,
              t.difficulty = $difficulty,
              t.created = datetime(),
              t.type = 'topic'
        `, {
          name: topic.name,
          category: topic.category,
          description: topic.description,
          difficulty: topic.difficulty
        });
      } catch (error) {
        this.logger?.warn(`⚠️ Failed to sync topic ${topic.name} to Neo4j:`, error.message);
      }
    }
  }

  /**
   * Create intelligent content-to-topic mappings
   */
  async createContentTopicMappings(contentList, topics) {
    this.logger?.info(`🔗 Creating content mappings for ${contentList.length} documents...`);
    
    const mappings = [];
    
    for (const content of contentList) {
      const contentText = (content.title + ' ' + JSON.stringify(content.metadata?.concepts || []) + ' ' + JSON.stringify(content.metadata?.keyTerms || [])).toLowerCase();
      
      for (const topic of topics) {
        // Calculate relevance score
        let relevanceScore = 0;
        let matchedKeywords = [];
        
        topic.keywords.forEach(keyword => {
          const regex = new RegExp(keyword, 'gi');
          const matches = contentText.match(regex) || [];
          if (matches.length > 0) {
            relevanceScore += matches.length * 0.1;
            matchedKeywords.push(keyword);
          }
        });

        // Additional scoring for title matches
        topic.keywords.forEach(keyword => {
          if (content.title.toLowerCase().includes(keyword)) {
            relevanceScore += 0.3;
          }
        });

        // Create mapping if relevance is high enough
        if (relevanceScore >= 0.2 && matchedKeywords.length > 0) {
          try {
            // Create relationship in Neo4j
            await executeNeo4jQuery(`
              MATCH (c:Content {id: $contentId})
              MATCH (t:Topic {name: $topicName})
              MERGE (c)-[r:RELATES_TO]->(t)
              SET r.relevance = $relevance,
                  r.type = 'intelligent_mapping',
                  r.keywords = $keywords,
                  r.created = datetime()
            `, {
              contentId: content.id,
              topicName: topic.name,
              relevance: Math.min(relevanceScore, 1.0),
              keywords: matchedKeywords
            });

            mappings.push({
              contentId: content.id,
              contentTitle: content.title,
              topicName: topic.name,
              relevance: relevanceScore,
              keywords: matchedKeywords
            });

            this.logger?.info(`🔗 Mapped "${content.title}" → "${topic.name}" (relevance: ${relevanceScore.toFixed(2)})`);
            
          } catch (error) {
            this.logger?.warn(`⚠️ Failed to create mapping for ${content.title}:`, error.message);
          }
        }
      }
    }
    
    return mappings;
  }

  /**
   * Create semantic relationships between topics
   */
  async createTopicRelationships() {
    this.logger?.info('🧠 Creating semantic relationships between topics...');
    
    const relationships = [
      // AI Architecture relationships
      { from: "Prompt Engineering", to: "Agentic AI Architecture", type: "PART_OF" },
      { from: "AI Memory Management", to: "Agentic AI Architecture", type: "PART_OF" },
      { from: "AI Tool Integration", to: "Agentic AI Architecture", type: "PART_OF" },
      { from: "AI Planning and Reasoning", to: "Agentic AI Architecture", type: "PART_OF" },
      
      // Prerequisites
      { from: "Prompt Engineering", to: "Multi-Agent Systems", type: "PREREQUISITE_FOR" },
      { from: "AI Memory Management", to: "Multi-Agent Systems", type: "PREREQUISITE_FOR" },
      { from: "Machine Learning", to: "Agentic AI Architecture", type: "PREREQUISITE_FOR" },
      
      // Related concepts
      { from: "Knowledge Retrieval (RAG)", to: "AI Memory Management", type: "RELATED_TO" },
      { from: "Human-AI Interaction", to: "AI Safety and Ethics", type: "RELATED_TO" },
      { from: "Multi-Agent Systems", to: "AI Safety and Ethics", type: "RELATED_TO" },
      
      // Supporting relationships
      { from: "AI Safety and Ethics", to: "Agentic AI Architecture", type: "SUPPORTS" },
      { from: "Human-AI Interaction", to: "Agentic AI Architecture", type: "SUPPORTS" }
    ];

    let createdCount = 0;
    for (const rel of relationships) {
      try {
        await executeNeo4jQuery(`
          MATCH (from:Topic {name: $fromTopic})
          MATCH (to:Topic {name: $toTopic})
          MERGE (from)-[r:${rel.type}]->(to)
          SET r.strength = 0.8,
              r.created = datetime(),
              r.type_description = $typeDesc
        `, {
          fromTopic: rel.from,
          toTopic: rel.to,
          typeDesc: rel.type.toLowerCase().replace('_', ' ')
        });
        
        createdCount++;
        this.logger?.info(`🔗 Created relationship: ${rel.from} -[${rel.type}]-> ${rel.to}`);
      } catch (error) {
        this.logger?.warn(`⚠️ Failed to create relationship ${rel.from} -> ${rel.to}:`, error.message);
      }
    }
    
    return createdCount;
  }
}

module.exports = { TopicMappingService };