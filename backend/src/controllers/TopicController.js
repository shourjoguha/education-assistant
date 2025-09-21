const BaseController = require('./base/BaseController');
const Joi = require('joi');

/**
 * Topic Controller
 * Handles topic CRUD operations and relationships
 */
class TopicController extends BaseController {
  constructor(logger, config, topicRepository, knowledgeGraphService) {
    super(logger, config);
    this.topicRepository = topicRepository;
    this.knowledgeGraphService = knowledgeGraphService;
  }

  /**
   * Get all topics with optional filtering and pagination
   * GET /api/topics
   */
  async getTopics(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getTopicsListSchema());
      
      const {
        page,
        limit,
        sortBy,
        sortOrder,
        search,
        category,
        difficulty,
        status
      } = query;

      const { offset } = this.getPaginationParams(query);
      const filters = this.getFilterParams(query, [
        'category', 'difficulty', 'status'
      ]);

      // Get topics with filters
      const result = await this.topicRepository.findWithFilters({
        search,
        filters,
        pagination: { limit, offset },
        sorting: { sortBy, sortOrder }
      });

      const paginationMeta = this.createPaginationMeta(
        result.totalCount,
        page,
        limit
      );

      return this.formatResponse(result.topics, paginationMeta);
    });
  }

  /**
   * Get topic by ID
   * GET /api/topics/:id
   */
  async getTopicById(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, BaseController.createIdSchema());
      const { id } = params;

      const topic = await this.topicRepository.findById(id);
      
      if (!topic) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Topic', id);
      }

      // Get topic relationships
      const relationships = await this.topicRepository.getRelationships(id);
      
      return this.formatResponse({
        ...topic,
        relationships
      });
    });
  }

  /**
   * Create new topic
   * POST /api/topics
   */
  async createTopic(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate request body
      const body = this.validateBody(req, this.getCreateTopicSchema());
      
      // Check if topic with same name already exists
      const existingTopic = await this.topicRepository.findByName(body.name);
      if (existingTopic) {
        const ConflictError = require('../utils/errors/ConflictError');
        throw new ConflictError(`Topic with name '${body.name}' already exists`);
      }

      // Create topic
      const topic = await this.topicRepository.create({
        ...body,
        createdBy: req.user?.id
      });

      // Create relationships if provided
      if (body.prerequisites && body.prerequisites.length > 0) {
        await this.createTopicRelationships(topic.id, body.prerequisites, 'prerequisite');
      }

      // Update knowledge graph
      await this.knowledgeGraphService.addTopic(topic);

      return this.formatResponse(topic, { created: true });
    });
  }

  /**
   * Update topic
   * PUT /api/topics/:id
   */
  async updateTopic(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters and body
      const params = this.validateParams(req, BaseController.createIdSchema());
      const body = this.validateBody(req, this.getUpdateTopicSchema());
      const { id } = params;

      // Check if topic exists
      const existingTopic = await this.topicRepository.findById(id);
      if (!existingTopic) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Topic', id);
      }

      // Check for name conflicts if name is being updated
      if (body.name && body.name !== existingTopic.name) {
        const conflictTopic = await this.topicRepository.findByName(body.name);
        if (conflictTopic) {
          const ConflictError = require('../utils/errors/ConflictError');
          throw new ConflictError(`Topic with name '${body.name}' already exists`);
        }
      }

      // Update topic
      const updatedTopic = await this.topicRepository.update(id, {
        ...body,
        updatedBy: req.user?.id
      });

      // Update relationships if provided
      if (body.prerequisites !== undefined) {
        await this.updateTopicRelationships(id, body.prerequisites, 'prerequisite');
      }

      // Update knowledge graph
      await this.knowledgeGraphService.updateTopic(updatedTopic);

      return this.formatResponse(updatedTopic, { updated: true });
    });
  }

  /**
   * Delete topic
   * DELETE /api/topics/:id
   */
  async deleteTopic(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, BaseController.createIdSchema());
      const { id } = params;

      // Check if topic exists
      const topic = await this.topicRepository.findById(id);
      if (!topic) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Topic', id);
      }

      // Check for dependencies (topics that have this as prerequisite)
      const dependencies = await this.topicRepository.findDependentTopics(id);
      if (dependencies.length > 0) {
        const ConflictError = require('../utils/errors/ConflictError');
        throw new ConflictError(
          `Cannot delete topic. It is a prerequisite for: ${dependencies.map(d => d.name).join(', ')}`
        );
      }

      // Delete topic and its relationships
      await this.topicRepository.delete(id);

      // Update knowledge graph
      await this.knowledgeGraphService.removeTopic(id);

      return this.formatResponse({ deleted: true, id });
    });
  }

  /**
   * Get topic relationships
   * GET /api/topics/:id/relationships
   */
  async getTopicRelationships(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, BaseController.createIdSchema());
      const query = this.validateQuery(req, this.getRelationshipsSchema());
      
      const { id } = params;
      const { type, direction } = query;

      // Check if topic exists
      const topic = await this.topicRepository.findById(id);
      if (!topic) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Topic', id);
      }

      const relationships = await this.topicRepository.getRelationships(id, {
        type,
        direction
      });

      return this.formatResponse({
        topicId: id,
        topicName: topic.name,
        relationships
      });
    });
  }

  /**
   * Create topic relationship
   * POST /api/topics/:id/relationships
   */
  async createTopicRelationship(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters and body
      const params = this.validateParams(req, BaseController.createIdSchema());
      const body = this.validateBody(req, this.getCreateRelationshipSchema());
      
      const { id } = params;
      const { targetTopicId, relationshipType, strength, confidence } = body;

      // Validate both topics exist
      const [sourceTopic, targetTopic] = await Promise.all([
        this.topicRepository.findById(id),
        this.topicRepository.findById(targetTopicId)
      ]);

      if (!sourceTopic) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Source topic', id);
      }

      if (!targetTopic) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Target topic', targetTopicId);
      }

      // Check for existing relationship
      const existingRelationship = await this.topicRepository.findRelationship(
        id, targetTopicId, relationshipType
      );

      if (existingRelationship) {
        const ConflictError = require('../utils/errors/ConflictError');
        throw new ConflictError(
          `Relationship '${relationshipType}' already exists between these topics`
        );
      }

      // Create relationship
      const relationship = await this.topicRepository.createRelationship({
        sourceTopicId: id,
        targetTopicId,
        relationshipType,
        strength,
        confidence,
        createdBy: req.user?.id
      });

      // Update knowledge graph
      await this.knowledgeGraphService.addRelationship(relationship);

      return this.formatResponse(relationship, { created: true });
    });
  }

  /**
   * Delete topic relationship
   * DELETE /api/topics/:id/relationships/:relationshipId
   */
  async deleteTopicRelationship(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate parameters
      const params = this.validateParams(req, this.getDeleteRelationshipSchema());
      const { id, relationshipId } = params;

      // Check if topic exists
      const topic = await this.topicRepository.findById(id);
      if (!topic) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Topic', id);
      }

      // Check if relationship exists and belongs to this topic
      const relationship = await this.topicRepository.findRelationshipById(relationshipId);
      if (!relationship || relationship.sourceTopicId !== parseInt(id)) {
        const NotFoundError = require('../utils/errors/NotFoundError');
        throw new NotFoundError('Relationship', relationshipId);
      }

      // Delete relationship
      await this.topicRepository.deleteRelationship(relationshipId);

      // Update knowledge graph
      await this.knowledgeGraphService.removeRelationship(relationshipId);

      return this.formatResponse({ deleted: true, relationshipId });
    });
  }

  /**
   * Search topics
   * GET /api/topics/search
   */
  async searchTopics(req, res, next) {
    return this.handleRequest(req, res, next, async (req, res) => {
      // Validate query parameters
      const query = this.validateQuery(req, this.getSearchSchema());
      const { q, limit, category, difficulty } = query;

      const results = await this.topicRepository.search(q, {
        limit,
        filters: { category, difficulty }
      });

      return this.formatResponse(results, {
        query: q,
        resultCount: results.length
      });
    });
  }

  // Helper Methods

  async createTopicRelationships(topicId, prerequisiteIds, relationshipType) {
    const relationships = prerequisiteIds.map(prereqId => ({
      sourceTopicId: prereqId,
      targetTopicId: topicId,
      relationshipType,
      strength: 0.8,
      confidence: 0.9
    }));

    return Promise.all(
      relationships.map(rel => this.topicRepository.createRelationship(rel))
    );
  }

  async updateTopicRelationships(topicId, prerequisiteIds, relationshipType) {
    // Remove existing relationships of this type
    await this.topicRepository.deleteRelationshipsByType(topicId, relationshipType);
    
    // Create new relationships
    if (prerequisiteIds.length > 0) {
      await this.createTopicRelationships(topicId, prerequisiteIds, relationshipType);
    }
  }

  // Validation Schemas

  getTopicsListSchema() {
    return Joi.object({
      ...BaseController.createPaginationSchema().describe().keys,
      search: Joi.string().min(1).max(255).optional(),
      category: Joi.string().max(100).optional(),
      difficulty: Joi.number().integer().min(1).max(5).optional(),
      status: Joi.string().valid('active', 'inactive', 'draft').optional()
    });
  }

  getCreateTopicSchema() {
    return Joi.object({
      name: Joi.string().min(1).max(255).required(),
      description: Joi.string().max(2000).optional(),
      category: Joi.string().min(1).max(100).required(),
      difficulty: Joi.number().integer().min(1).max(5).default(1),
      prerequisites: Joi.array().items(Joi.number().integer().positive()).optional(),
      tags: Joi.array().items(Joi.string().max(50)).max(20).optional(),
      metadata: Joi.object().optional()
    });
  }

  getUpdateTopicSchema() {
    return Joi.object({
      name: Joi.string().min(1).max(255).optional(),
      description: Joi.string().max(2000).optional(),
      category: Joi.string().min(1).max(100).optional(),
      difficulty: Joi.number().integer().min(1).max(5).optional(),
      prerequisites: Joi.array().items(Joi.number().integer().positive()).optional(),
      tags: Joi.array().items(Joi.string().max(50)).max(20).optional(),
      metadata: Joi.object().optional(),
      status: Joi.string().valid('active', 'inactive', 'draft').optional()
    });
  }

  getRelationshipsSchema() {
    return Joi.object({
      type: Joi.string().valid(
        'prerequisite', 'related', 'similar', 'subtopic', 'parent'
      ).optional(),
      direction: Joi.string().valid('incoming', 'outgoing', 'both').default('both')
    });
  }

  getCreateRelationshipSchema() {
    return Joi.object({
      targetTopicId: Joi.number().integer().positive().required(),
      relationshipType: Joi.string().valid(
        'prerequisite', 'related', 'similar', 'subtopic', 'parent'
      ).required(),
      strength: Joi.number().min(0).max(1).default(0.5),
      confidence: Joi.number().min(0).max(1).default(0.5)
    });
  }

  getDeleteRelationshipSchema() {
    return Joi.object({
      id: Joi.alternatives().try(
        Joi.number().integer().positive(),
        Joi.string().uuid()
      ).required(),
      relationshipId: Joi.number().integer().positive().required()
    });
  }

  getSearchSchema() {
    return Joi.object({
      q: Joi.string().min(1).max(500).required(),
      limit: Joi.number().integer().min(1).max(100).default(20),
      category: Joi.string().max(100).optional(),
      difficulty: Joi.number().integer().min(1).max(5).optional()
    });
  }
}

module.exports = TopicController;