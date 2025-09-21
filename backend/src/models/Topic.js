const Joi = require('joi');
const BaseModel = require('./base/BaseModel');

/**
 * Topic Model
 * Represents a learning topic with category, difficulty, and relationship management
 */
class Topic extends BaseModel {
  constructor(data = {}) {
    super(data);
    this.relationships = new Map();
  }

  /**
   * Define validation schema for Topic
   */
  getValidationSchema() {
    return super.getValidationSchema().keys({
      name: Joi.string()
        .trim()
        .min(2)
        .max(255)
        .required()
        .messages({
          'string.empty': 'Topic name is required',
          'string.min': 'Topic name must be at least 2 characters',
          'string.max': 'Topic name cannot exceed 255 characters'
        }),
      
      slug: Joi.string()
        .trim()
        .lowercase()
        .pattern(/^[a-z0-9-]+$/)
        .max(255)
        .optional()
        .messages({
          'string.pattern.base': 'Slug must contain only lowercase letters, numbers, and hyphens'
        }),
      
      category: Joi.string()
        .valid(
          'programming',
          'mathematics',
          'science',
          'engineering',
          'business',
          'design',
          'language',
          'arts',
          'social-science',
          'health',
          'technology',
          'other'
        )
        .required()
        .messages({
          'any.only': 'Category must be one of the predefined categories'
        }),
      
      difficulty_level: Joi.number()
        .integer()
        .min(1)
        .max(5)
        .required()
        .messages({
          'number.min': 'Difficulty level must be between 1 and 5',
          'number.max': 'Difficulty level must be between 1 and 5'
        }),
      
      description: Joi.string()
        .trim()
        .max(2000)
        .allow('')
        .optional()
        .messages({
          'string.max': 'Description cannot exceed 2000 characters'
        }),
      
      metadata: Joi.object()
        .default({})
        .optional(),
      
      status: Joi.string()
        .valid('active', 'inactive', 'draft', 'archived')
        .default('active')
        .optional(),
      
      created_by: Joi.number()
        .integer()
        .positive()
        .optional(),
      
      parent_topic_id: Joi.number()
        .integer()
        .positive()
        .allow(null)
        .optional(),
      
      learning_objectives: Joi.array()
        .items(Joi.string().trim().min(1))
        .default([])
        .optional(),
      
      prerequisites: Joi.array()
        .items(Joi.number().integer().positive())
        .default([])
        .optional(),
      
      estimated_duration_hours: Joi.number()
        .positive()
        .precision(2)
        .allow(null)
        .optional(),
      
      tags: Joi.array()
        .items(Joi.string().trim().min(1).max(50))
        .default([])
        .optional()
    });
  }

  /**
   * Define fillable fields for mass assignment
   */
  getFillableFields() {
    return [
      'name', 'slug', 'category', 'difficulty_level', 'description',
      'metadata', 'status', 'parent_topic_id', 'learning_objectives',
      'prerequisites', 'estimated_duration_hours', 'tags'
    ];
  }

  /**
   * Define serializable fields
   */
  getSerializableFields() {
    return [
      'id', 'name', 'slug', 'category', 'difficulty_level', 'description',
      'metadata', 'status', 'created_by', 'parent_topic_id', 'learning_objectives',
      'prerequisites', 'estimated_duration_hours', 'tags', 'created_at', 'updated_at'
    ];
  }

  /**
   * Generate slug from name if not provided
   */
  generateSlug() {
    const name = this.get('name');
    if (!name) {
      throw new Error('Cannot generate slug: name is required');
    }
    
    const slug = name
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '') // Remove special characters
      .replace(/\s+/g, '-') // Replace spaces with hyphens
      .replace(/-+/g, '-') // Replace multiple hyphens with single
      .replace(/^-|-$/g, ''); // Remove leading/trailing hyphens
    
    this.set('slug', slug);
    return slug;
  }

  /**
   * Validate category-specific constraints
   */
  validateCategoryConstraints() {
    const category = this.get('category');
    const difficultyLevel = this.get('difficulty_level');
    
    // Category-specific difficulty constraints
    const categoryConstraints = {
      'programming': { minDifficulty: 1, maxDifficulty: 5 },
      'mathematics': { minDifficulty: 1, maxDifficulty: 5 },
      'science': { minDifficulty: 1, maxDifficulty: 5 },
      'engineering': { minDifficulty: 2, maxDifficulty: 5 },
      'business': { minDifficulty: 1, maxDifficulty: 4 },
      'design': { minDifficulty: 1, maxDifficulty: 4 },
      'language': { minDifficulty: 1, maxDifficulty: 4 },
      'arts': { minDifficulty: 1, maxDifficulty: 4 },
      'social-science': { minDifficulty: 1, maxDifficulty: 4 },
      'health': { minDifficulty: 1, maxDifficulty: 5 },
      'technology': { minDifficulty: 1, maxDifficulty: 5 },
      'other': { minDifficulty: 1, maxDifficulty: 5 }
    };

    const constraints = categoryConstraints[category];
    if (constraints && (difficultyLevel < constraints.minDifficulty || difficultyLevel > constraints.maxDifficulty)) {
      const ValidationError = require('../utils/errors/ValidationError');
      throw new ValidationError(
        `Difficulty level ${difficultyLevel} is not valid for category '${category}'. Must be between ${constraints.minDifficulty} and ${constraints.maxDifficulty}.`
      );
    }

    return true;
  }

  /**
   * Validate prerequisite chain to prevent circular dependencies
   */
  validatePrerequisiteChain(allTopics = []) {
    const prerequisites = this.get('prerequisites') || [];
    const topicId = this.get('id');
    
    if (!topicId || prerequisites.length === 0) {
      return true;
    }

    // Check for direct circular reference
    if (prerequisites.includes(topicId)) {
      const ValidationError = require('../utils/errors/ValidationError');
      throw new ValidationError('Topic cannot be a prerequisite of itself');
    }

    // Check for indirect circular references (if allTopics provided)
    if (allTopics.length > 0) {
      const visited = new Set();
      const recursionStack = new Set();
      
      const hasCircularDependency = (currentId, topics) => {
        if (recursionStack.has(currentId)) {
          return true; // Circular dependency found
        }
        
        if (visited.has(currentId)) {
          return false; // Already processed
        }
        
        visited.add(currentId);
        recursionStack.add(currentId);
        
        const currentTopic = topics.find(t => t.id === currentId);
        if (currentTopic && currentTopic.prerequisites) {
          for (const prereqId of currentTopic.prerequisites) {
            if (hasCircularDependency(prereqId, topics)) {
              return true;
            }
          }
        }
        
        recursionStack.delete(currentId);
        return false;
      };
      
      if (hasCircularDependency(topicId, allTopics)) {
        const ValidationError = require('../utils/errors/ValidationError');
        throw new ValidationError('Circular dependency detected in prerequisite chain');
      }
    }

    return true;
  }

  /**
   * Calculate topic hierarchy depth
   */
  calculateHierarchyDepth(allTopics = []) {
    const prerequisites = this.get('prerequisites') || [];
    
    if (prerequisites.length === 0) {
      return 0; // Root level topic
    }

    let maxDepth = 0;
    
    for (const prereqId of prerequisites) {
      const prereqTopic = allTopics.find(t => t.id === prereqId);
      if (prereqTopic) {
        const prereqDepth = prereqTopic.calculateHierarchyDepth ? 
          prereqTopic.calculateHierarchyDepth(allTopics) : 0;
        maxDepth = Math.max(maxDepth, prereqDepth + 1);
      }
    }

    return maxDepth;
  }

  /**
   * Get difficulty label
   */
  getDifficultyLabel() {
    const level = this.get('difficulty_level');
    const labels = {
      1: 'Beginner',
      2: 'Elementary',
      3: 'Intermediate',
      4: 'Advanced',
      5: 'Expert'
    };
    return labels[level] || 'Unknown';
  }

  /**
   * Check if topic is suitable for a given skill level
   */
  isSuitableForLevel(userLevel) {
    const topicLevel = this.get('difficulty_level');
    return Math.abs(topicLevel - userLevel) <= 1; // Within 1 level difference
  }

  /**
   * Add learning objective
   */
  addLearningObjective(objective) {
    if (!objective || typeof objective !== 'string') {
      throw new Error('Learning objective must be a non-empty string');
    }

    const objectives = this.get('learning_objectives') || [];
    if (!objectives.includes(objective.trim())) {
      objectives.push(objective.trim());
      this.set('learning_objectives', objectives);
      this.emit('learning_objective.added', { objective });
    }
    
    return this;
  }

  /**
   * Remove learning objective
   */
  removeLearningObjective(objective) {
    const objectives = this.get('learning_objectives') || [];
    const index = objectives.indexOf(objective);
    
    if (index > -1) {
      objectives.splice(index, 1);
      this.set('learning_objectives', objectives);
      this.emit('learning_objective.removed', { objective });
    }
    
    return this;
  }

  /**
   * Add prerequisite
   */
  addPrerequisite(topicId) {
    if (!topicId || !Number.isInteger(topicId) || topicId <= 0) {
      throw new Error('Prerequisite topic ID must be a positive integer');
    }

    const prerequisites = this.get('prerequisites') || [];
    if (!prerequisites.includes(topicId)) {
      prerequisites.push(topicId);
      this.set('prerequisites', prerequisites);
      this.emit('prerequisite.added', { topicId });
    }
    
    return this;
  }

  /**
   * Remove prerequisite
   */
  removePrerequisite(topicId) {
    const prerequisites = this.get('prerequisites') || [];
    const index = prerequisites.indexOf(topicId);
    
    if (index > -1) {
      prerequisites.splice(index, 1);
      this.set('prerequisites', prerequisites);
      this.emit('prerequisite.removed', { topicId });
    }
    
    return this;
  }

  /**
   * Add tag
   */
  addTag(tag) {
    if (!tag || typeof tag !== 'string') {
      throw new Error('Tag must be a non-empty string');
    }

    const tags = this.get('tags') || [];
    const normalizedTag = tag.trim().toLowerCase();
    
    if (!tags.includes(normalizedTag)) {
      tags.push(normalizedTag);
      this.set('tags', tags);
      this.emit('tag.added', { tag: normalizedTag });
    }
    
    return this;
  }

  /**
   * Remove tag
   */
  removeTag(tag) {
    const tags = this.get('tags') || [];
    const normalizedTag = tag.toLowerCase();
    const index = tags.indexOf(normalizedTag);
    
    if (index > -1) {
      tags.splice(index, 1);
      this.set('tags', tags);
      this.emit('tag.removed', { tag: normalizedTag });
    }
    
    return this;
  }

  /**
   * Override validate to include custom validations
   */
  validate(options = {}) {
    // Run base validation first
    super.validate(options);
    
    // Run custom validations
    this.validateCategoryConstraints();
    
    return this;
  }

  /**
   * Override toJSON to include computed fields
   */
  toJSON(options = {}) {
    const json = super.toJSON(options);
    
    // Add computed fields
    json.difficulty_label = this.getDifficultyLabel();
    json.hierarchy_depth = this.calculateHierarchyDepth();
    
    return json;
  }

  /**
   * Create topic with automatic slug generation
   */
  static create(data) {
    const topic = new Topic(data);
    
    // Generate slug if not provided
    if (!topic.get('slug') && topic.get('name')) {
      topic.generateSlug();
    }
    
    return topic;
  }

  /**
   * Get available categories
   */
  static getAvailableCategories() {
    return [
      'programming',
      'mathematics',
      'science',
      'engineering',
      'business',
      'design',
      'language',
      'arts',
      'social-science',
      'health',
      'technology',
      'other'
    ];
  }

  /**
   * Get difficulty levels
   */
  static getDifficultyLevels() {
    return [
      { level: 1, label: 'Beginner' },
      { level: 2, label: 'Elementary' },
      { level: 3, label: 'Intermediate' },
      { level: 4, label: 'Advanced' },
      { level: 5, label: 'Expert' }
    ];
  }
}

module.exports = Topic;