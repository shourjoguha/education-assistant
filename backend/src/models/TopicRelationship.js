const Joi = require('joi');
const BaseModel = require('./base/BaseModel');

/**
 * TopicRelationship Model
 * Represents relationships between topics with strength and confidence scoring
 */
class TopicRelationship extends BaseModel {
  constructor(data = {}) {
    super(data);
  }

  /**
   * Define validation schema for TopicRelationship
   */
  getValidationSchema() {
    return super.getValidationSchema().keys({
      source_topic_id: Joi.number()
        .integer()
        .positive()
        .required()
        .messages({
          'number.base': 'Source topic ID must be a number',
          'number.positive': 'Source topic ID must be positive',
          'any.required': 'Source topic ID is required'
        }),
      
      target_topic_id: Joi.number()
        .integer()
        .positive()
        .required()
        .messages({
          'number.base': 'Target topic ID must be a number',
          'number.positive': 'Target topic ID must be positive',
          'any.required': 'Target topic ID is required'
        }),
      
      relationship_type: Joi.string()
        .valid(
          'prerequisite',      // Target is prerequisite of source
          'successor',         // Target is successor of source
          'related',          // Topics are related but no hierarchy
          'similar',          // Topics are similar in content
          'complementary',    // Topics complement each other
          'alternative',      // Topics are alternative approaches
          'part_of',         // Target is part of source
          'contains',        // Source contains target
          'depends_on',      // Source depends on target
          'enables',         // Source enables target
          'conflicts_with'   // Topics conflict with each other
        )
        .required()
        .messages({
          'any.only': 'Relationship type must be one of the predefined types',
          'any.required': 'Relationship type is required'
        }),
      
      strength: Joi.number()
        .precision(2)
        .min(0)
        .max(1)
        .default(0.5)
        .messages({
          'number.min': 'Strength must be between 0 and 1',
          'number.max': 'Strength must be between 0 and 1'
        }),
      
      confidence: Joi.number()
        .precision(2)
        .min(0)
        .max(1)
        .default(0.5)
        .messages({
          'number.min': 'Confidence must be between 0 and 1',
          'number.max': 'Confidence must be between 0 and 1'
        }),
      
      weight: Joi.number()
        .precision(2)
        .min(0)
        .max(1)
        .optional()
        .messages({
          'number.min': 'Weight must be between 0 and 1',
          'number.max': 'Weight must be between 0 and 1'
        }),
      
      metadata: Joi.object()
        .default({})
        .optional(),
      
      created_by: Joi.number()
        .integer()
        .positive()
        .optional(),
      
      source: Joi.string()
        .valid('manual', 'automatic', 'ml_generated', 'user_feedback', 'content_analysis')
        .default('manual')
        .optional(),
      
      status: Joi.string()
        .valid('active', 'inactive', 'pending_review', 'rejected')
        .default('active')
        .optional(),
      
      review_count: Joi.number()
        .integer()
        .min(0)
        .default(0)
        .optional(),
      
      last_reviewed_at: Joi.date()
        .allow(null)
        .optional(),
      
      evidence: Joi.object({
        content_similarity: Joi.number().min(0).max(1).optional(),
        user_behavior: Joi.number().min(0).max(1).optional(),
        expert_validation: Joi.number().min(0).max(1).optional(),
        learning_path_data: Joi.number().min(0).max(1).optional()
      })
        .default({})
        .optional()
    });
  }

  /**
   * Define fillable fields for mass assignment
   */
  getFillableFields() {
    return [
      'source_topic_id', 'target_topic_id', 'relationship_type',
      'strength', 'confidence', 'weight', 'metadata', 'source',
      'status', 'evidence'
    ];
  }

  /**
   * Define serializable fields
   */
  getSerializableFields() {
    return [
      'id', 'source_topic_id', 'target_topic_id', 'relationship_type',
      'strength', 'confidence', 'weight', 'metadata', 'created_by',
      'source', 'status', 'review_count', 'last_reviewed_at',
      'evidence', 'created_at', 'updated_at'
    ];
  }

  /**
   * Validate relationship type constraints
   */
  validateRelationshipConstraints() {
    const sourceId = this.get('source_topic_id');
    const targetId = this.get('target_topic_id');
    const relationshipType = this.get('relationship_type');

    // Prevent self-relationships
    if (sourceId === targetId) {
      const ValidationError = require('../utils/errors/ValidationError');
      throw new ValidationError('A topic cannot have a relationship with itself');
    }

    // Validate bidirectional relationship constraints
    const bidirectionalTypes = ['related', 'similar', 'complementary', 'alternative', 'conflicts_with'];
    const hierarchicalTypes = ['prerequisite', 'successor', 'part_of', 'contains', 'depends_on', 'enables'];

    if (bidirectionalTypes.includes(relationshipType)) {
      // For bidirectional relationships, ensure consistent ordering (lower ID as source)
      if (sourceId > targetId) {
        this.set('source_topic_id', targetId);
        this.set('target_topic_id', sourceId);
      }
    }

    // Validate strength and confidence for specific relationship types
    const strength = this.get('strength');
    const confidence = this.get('confidence');

    if (relationshipType === 'conflicts_with' && strength > 0.7) {
      const ValidationError = require('../utils/errors/ValidationError');
      throw new ValidationError('Conflicting relationships should have lower strength values');
    }

    if (hierarchicalTypes.includes(relationshipType) && strength < 0.3) {
      console.warn(`Hierarchical relationship '${relationshipType}' has low strength (${strength})`);
    }

    return true;
  }

  /**
   * Calculate composite score based on strength and confidence
   */
  calculateCompositeScore() {
    const strength = this.get('strength') || 0.5;
    const confidence = this.get('confidence') || 0.5;
    
    // Weighted combination: strength is more important than confidence
    const compositeScore = (strength * 0.7) + (confidence * 0.3);
    
    return Math.round(compositeScore * 100) / 100; // Round to 2 decimal places
  }

  /**
   * Update strength based on evidence
   */
  updateStrengthFromEvidence() {
    const evidence = this.get('evidence') || {};
    const evidenceValues = Object.values(evidence).filter(v => typeof v === 'number');
    
    if (evidenceValues.length === 0) {
      return this;
    }

    // Calculate weighted average of evidence
    const avgEvidence = evidenceValues.reduce((sum, val) => sum + val, 0) / evidenceValues.length;
    
    // Update strength with evidence influence (70% current strength, 30% evidence)
    const currentStrength = this.get('strength') || 0.5;
    const newStrength = (currentStrength * 0.7) + (avgEvidence * 0.3);
    
    this.set('strength', Math.round(newStrength * 100) / 100);
    this.emit('strength.updated', { 
      oldStrength: currentStrength, 
      newStrength: this.get('strength'),
      evidence 
    });
    
    return this;
  }

  /**
   * Update confidence based on review count and evidence
   */
  updateConfidence() {
    const reviewCount = this.get('review_count') || 0;
    const evidence = this.get('evidence') || {};
    const evidenceCount = Object.keys(evidence).length;
    
    // Base confidence increases with reviews and evidence
    let confidence = 0.5; // Base confidence
    
    // Increase confidence with reviews (max 0.3 boost)
    confidence += Math.min(reviewCount * 0.05, 0.3);
    
    // Increase confidence with evidence types (max 0.2 boost)
    confidence += Math.min(evidenceCount * 0.05, 0.2);
    
    // Cap at 1.0
    confidence = Math.min(confidence, 1.0);
    
    this.set('confidence', Math.round(confidence * 100) / 100);
    this.emit('confidence.updated', { 
      confidence: this.get('confidence'),
      reviewCount,
      evidenceCount 
    });
    
    return this;
  }

  /**
   * Add evidence for the relationship
   */
  addEvidence(evidenceType, value) {
    const validEvidenceTypes = [
      'content_similarity', 'user_behavior', 'expert_validation', 'learning_path_data'
    ];
    
    if (!validEvidenceTypes.includes(evidenceType)) {
      throw new Error(`Invalid evidence type: ${evidenceType}`);
    }
    
    if (typeof value !== 'number' || value < 0 || value > 1) {
      throw new Error('Evidence value must be a number between 0 and 1');
    }
    
    const evidence = this.get('evidence') || {};
    evidence[evidenceType] = value;
    
    this.set('evidence', evidence);
    this.updateStrengthFromEvidence();
    this.updateConfidence();
    
    this.emit('evidence.added', { evidenceType, value });
    
    return this;
  }

  /**
   * Increment review count
   */
  addReview() {
    const currentCount = this.get('review_count') || 0;
    this.set('review_count', currentCount + 1);
    this.set('last_reviewed_at', new Date());
    
    this.updateConfidence();
    this.emit('review.added', { reviewCount: this.get('review_count') });
    
    return this;
  }

  /**
   * Get relationship strength category
   */
  getStrengthCategory() {
    const strength = this.get('strength') || 0;
    
    if (strength >= 0.8) return 'very_strong';
    if (strength >= 0.6) return 'strong';
    if (strength >= 0.4) return 'moderate';
    if (strength >= 0.2) return 'weak';
    return 'very_weak';
  }

  /**
   * Get confidence category
   */
  getConfidenceCategory() {
    const confidence = this.get('confidence') || 0;
    
    if (confidence >= 0.8) return 'very_high';
    if (confidence >= 0.6) return 'high';
    if (confidence >= 0.4) return 'moderate';
    if (confidence >= 0.2) return 'low';
    return 'very_low';
  }

  /**
   * Check if relationship is bidirectional
   */
  isBidirectional() {
    const relationshipType = this.get('relationship_type');
    const bidirectionalTypes = ['related', 'similar', 'complementary', 'alternative', 'conflicts_with'];
    return bidirectionalTypes.includes(relationshipType);
  }

  /**
   * Check if relationship is hierarchical
   */
  isHierarchical() {
    const relationshipType = this.get('relationship_type');
    const hierarchicalTypes = ['prerequisite', 'successor', 'part_of', 'contains', 'depends_on', 'enables'];
    return hierarchicalTypes.includes(relationshipType);
  }

  /**
   * Get inverse relationship type
   */
  getInverseRelationshipType() {
    const relationshipType = this.get('relationship_type');
    const inverseMap = {
      'prerequisite': 'successor',
      'successor': 'prerequisite',
      'part_of': 'contains',
      'contains': 'part_of',
      'depends_on': 'enables',
      'enables': 'depends_on',
      'related': 'related',
      'similar': 'similar',
      'complementary': 'complementary',
      'alternative': 'alternative',
      'conflicts_with': 'conflicts_with'
    };
    
    return inverseMap[relationshipType] || null;
  }

  /**
   * Override validate to include custom validations
   */
  validate(options = {}) {
    // Run base validation first
    super.validate(options);
    
    // Run custom validations
    this.validateRelationshipConstraints();
    
    return this;
  }

  /**
   * Override toJSON to include computed fields
   */
  toJSON(options = {}) {
    const json = super.toJSON(options);
    
    // Add computed fields
    json.composite_score = this.calculateCompositeScore();
    json.strength_category = this.getStrengthCategory();
    json.confidence_category = this.getConfidenceCategory();
    json.is_bidirectional = this.isBidirectional();
    json.is_hierarchical = this.isHierarchical();
    json.inverse_relationship_type = this.getInverseRelationshipType();
    
    return json;
  }

  /**
   * Create relationship with automatic weight calculation
   */
  static create(data) {
    const relationship = new TopicRelationship(data);
    
    // Calculate weight if not provided
    if (!relationship.get('weight')) {
      const compositeScore = relationship.calculateCompositeScore();
      relationship.set('weight', compositeScore);
    }
    
    return relationship;
  }

  /**
   * Get available relationship types
   */
  static getAvailableRelationshipTypes() {
    return [
      { type: 'prerequisite', description: 'Target is prerequisite of source', hierarchical: true },
      { type: 'successor', description: 'Target is successor of source', hierarchical: true },
      { type: 'related', description: 'Topics are related but no hierarchy', hierarchical: false },
      { type: 'similar', description: 'Topics are similar in content', hierarchical: false },
      { type: 'complementary', description: 'Topics complement each other', hierarchical: false },
      { type: 'alternative', description: 'Topics are alternative approaches', hierarchical: false },
      { type: 'part_of', description: 'Target is part of source', hierarchical: true },
      { type: 'contains', description: 'Source contains target', hierarchical: true },
      { type: 'depends_on', description: 'Source depends on target', hierarchical: true },
      { type: 'enables', description: 'Source enables target', hierarchical: true },
      { type: 'conflicts_with', description: 'Topics conflict with each other', hierarchical: false }
    ];
  }

  /**
   * Get evidence types
   */
  static getEvidenceTypes() {
    return [
      { type: 'content_similarity', description: 'Similarity based on content analysis' },
      { type: 'user_behavior', description: 'Evidence from user learning patterns' },
      { type: 'expert_validation', description: 'Validation from domain experts' },
      { type: 'learning_path_data', description: 'Evidence from learning path effectiveness' }
    ];
  }
}

module.exports = TopicRelationship;