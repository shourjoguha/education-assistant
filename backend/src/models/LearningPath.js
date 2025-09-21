const Joi = require('joi');
const crypto = require('crypto');
const BaseModel = require('./base/BaseModel');

/**
 * LearningPath Model
 * Represents learning paths with progress tracking
 */
class LearningPath extends BaseModel {
  constructor(data = {}) {
    super(data);
    this.steps = [];
    this.progressData = {};
  }

  /**
   * Define validation schema for LearningPath
   */
  getValidationSchema() {
    return super.getValidationSchema().keys({
      title: Joi.string()
        .trim()
        .min(1)
        .max(200)
        .required()
        .messages({
          'string.empty': 'Learning path title is required',
          'string.min': 'Title must be at least 1 character',
          'string.max': 'Title cannot exceed 200 characters'
        }),
      
      description: Joi.string()
        .trim()
        .max(2000)
        .allow('')
        .optional()
        .messages({
          'string.max': 'Description cannot exceed 2000 characters'
        }),
      
      user_id: Joi.number()
        .integer()
        .positive()
        .required()
        .messages({
          'number.positive': 'User ID must be positive',
          'any.required': 'User ID is required'
        }),
      
      source_topic_id: Joi.number()
        .integer()
        .positive()
        .allow(null)
        .optional()
        .messages({
          'number.positive': 'Source topic ID must be positive'
        }),
      
      target_topic_id: Joi.number()
        .integer()
        .positive()
        .required()
        .messages({
          'number.positive': 'Target topic ID must be positive',
          'any.required': 'Target topic ID is required'
        }),
      
      difficulty_level: Joi.number()
        .integer()
        .min(1)
        .max(5)
        .optional()
        .messages({
          'number.min': 'Difficulty level must be between 1 and 5',
          'number.max': 'Difficulty level must be between 1 and 5'
        }),
      
      estimated_duration_hours: Joi.number()
        .positive()
        .precision(2)
        .allow(null)
        .optional()
        .messages({
          'number.positive': 'Estimated duration must be positive'
        }),
      
      steps: Joi.array()
        .items(Joi.object({
          id: Joi.string().uuid().required(),
          topic_id: Joi.number().integer().positive().required(),
          order_index: Joi.number().integer().min(0).required(),
          title: Joi.string().max(200).required(),
          description: Joi.string().max(1000).optional(),
          estimated_duration_hours: Joi.number().positive().precision(2).optional(),
          prerequisites: Joi.array().items(Joi.string().uuid()).default([]).optional(),
          resources: Joi.array().items(Joi.object({
            type: Joi.string().valid('content', 'document', 'external_link', 'exercise').required(),
            id: Joi.alternatives().try(Joi.number().integer().positive(), Joi.string()).optional(),
            url: Joi.string().uri().optional(),
            title: Joi.string().max(200).required(),
            description: Joi.string().max(500).optional(),
            required: Joi.boolean().default(false).optional()
          })).default([]).optional(),
          completion_criteria: Joi.object({
            type: Joi.string().valid('manual', 'time_based', 'assessment', 'resource_completion').default('manual').optional(),
            threshold: Joi.number().min(0).max(1).optional(),
            required_resources: Joi.array().items(Joi.string()).optional()
          }).default({}).optional(),
          status: Joi.string().valid('not_started', 'in_progress', 'completed', 'skipped').default('not_started').optional(),
          started_at: Joi.date().allow(null).optional(),
          completed_at: Joi.date().allow(null).optional(),
          time_spent_minutes: Joi.number().integer().min(0).default(0).optional()
        }))
        .min(1)
        .required()
        .messages({
          'array.min': 'Learning path must have at least one step'
        }),
      
      status: Joi.string()
        .valid('draft', 'active', 'completed', 'paused', 'cancelled', 'archived')
        .default('draft')
        .optional(),
      
      progress_percentage: Joi.number()
        .min(0)
        .max(100)
        .precision(2)
        .default(0)
        .optional(),
      
      started_at: Joi.date()
        .allow(null)
        .optional(),
      
      completed_at: Joi.date()
        .allow(null)
        .optional(),
      
      last_accessed_at: Joi.date()
        .allow(null)
        .optional(),
      
      total_time_spent_minutes: Joi.number()
        .integer()
        .min(0)
        .default(0)
        .optional(),
      
      generation_method: Joi.string()
        .valid('manual', 'ai_generated', 'template_based', 'recommendation_engine')
        .default('manual')
        .optional(),
      
      generation_metadata: Joi.object({
        algorithm: Joi.string().max(100).optional(),
        confidence_score: Joi.number().min(0).max(1).optional(),
        source_data: Joi.array().items(Joi.string()).optional(),
        generation_time: Joi.date().optional(),
        parameters: Joi.object().optional()
      })
        .default({})
        .optional(),
      
      tags: Joi.array()
        .items(Joi.string().trim().min(1).max(50))
        .default([])
        .optional(),
      
      is_public: Joi.boolean()
        .default(false)
        .optional(),
      
      is_template: Joi.boolean()
        .default(false)
        .optional(),
      
      template_id: Joi.number()
        .integer()
        .positive()
        .allow(null)
        .optional(),
      
      feedback: Joi.object({
        rating: Joi.number().integer().min(1).max(5).optional(),
        difficulty_rating: Joi.number().integer().min(1).max(5).optional(),
        usefulness_rating: Joi.number().integer().min(1).max(5).optional(),
        comments: Joi.string().max(1000).optional(),
        submitted_at: Joi.date().optional()
      })
        .allow(null)
        .optional(),
      
      metadata: Joi.object()
        .default({})
        .optional()
    });
  }

  /**
   * Define fillable fields for mass assignment
   */
  getFillableFields() {
    return [
      'title', 'description', 'user_id', 'source_topic_id', 'target_topic_id',
      'difficulty_level', 'estimated_duration_hours', 'steps', 'tags',
      'is_public', 'is_template', 'template_id', 'metadata'
    ];
  }

  /**
   * Define serializable fields
   */
  getSerializableFields() {
    return [
      'id', 'title', 'description', 'user_id', 'source_topic_id', 'target_topic_id',
      'difficulty_level', 'estimated_duration_hours', 'steps', 'status',
      'progress_percentage', 'started_at', 'completed_at', 'last_accessed_at',
      'total_time_spent_minutes', 'generation_method', 'generation_metadata',
      'tags', 'is_public', 'is_template', 'template_id', 'feedback',
      'metadata', 'created_at', 'updated_at'
    ];
  }

  /**
   * Validate learning path structure
   */
  validatePathStructure() {
    const steps = this.get('steps') || [];
    
    if (steps.length === 0) {
      const ValidationError = require('../utils/errors/ValidationError');
      throw new ValidationError('Learning path must have at least one step');
    }

    // Validate step order indices are sequential
    const orderIndices = steps.map(step => step.order_index).sort((a, b) => a - b);
    for (let i = 0; i < orderIndices.length; i++) {
      if (orderIndices[i] !== i) {
        const ValidationError = require('../utils/errors/ValidationError');
        throw new ValidationError('Step order indices must be sequential starting from 0');
      }
    }

    // Validate prerequisite references
    const stepIds = new Set(steps.map(step => step.id));
    for (const step of steps) {
      if (step.prerequisites) {
        for (const prereqId of step.prerequisites) {
          if (!stepIds.has(prereqId)) {
            const ValidationError = require('../utils/errors/ValidationError');
            throw new ValidationError(`Step prerequisite '${prereqId}' not found in path steps`);
          }
        }
      }
    }

    return true;
  }

  /**
   * Calculate progress percentage based on completed steps
   */
  calculateProgress() {
    const steps = this.get('steps') || [];
    
    if (steps.length === 0) {
      return 0;
    }

    const completedSteps = steps.filter(step => step.status === 'completed').length;
    const progress = (completedSteps / steps.length) * 100;
    
    this.set('progress_percentage', Math.round(progress * 100) / 100);
    
    // Update path status based on progress
    if (progress === 100) {
      this.set('status', 'completed');
      if (!this.get('completed_at')) {
        this.set('completed_at', new Date());
      }
    } else if (progress > 0 && this.get('status') === 'draft') {
      this.set('status', 'active');
      if (!this.get('started_at')) {
        this.set('started_at', new Date());
      }
    }

    this.emit('progress.updated', { progress: this.get('progress_percentage') });
    
    return this.get('progress_percentage');
  }

  /**
   * Start a step
   */
  startStep(stepId) {
    const steps = this.get('steps') || [];
    const step = steps.find(s => s.id === stepId);
    
    if (!step) {
      throw new Error('Step not found');
    }

    if (step.status !== 'not_started') {
      throw new Error('Step has already been started');
    }

    // Check prerequisites
    if (step.prerequisites && step.prerequisites.length > 0) {
      for (const prereqId of step.prerequisites) {
        const prereqStep = steps.find(s => s.id === prereqId);
        if (!prereqStep || prereqStep.status !== 'completed') {
          throw new Error(`Prerequisite step '${prereqId}' must be completed first`);
        }
      }
    }

    step.status = 'in_progress';
    step.started_at = new Date();
    
    this.set('steps', steps);
    this.set('last_accessed_at', new Date());
    
    // Start the path if not already started
    if (this.get('status') === 'draft') {
      this.set('status', 'active');
      this.set('started_at', new Date());
    }

    this.emit('step.started', { stepId, step });
    
    return step;
  }

  /**
   * Complete a step
   */
  completeStep(stepId, timeSpentMinutes = 0) {
    const steps = this.get('steps') || [];
    const step = steps.find(s => s.id === stepId);
    
    if (!step) {
      throw new Error('Step not found');
    }

    if (step.status === 'completed') {
      return step; // Already completed
    }

    step.status = 'completed';
    step.completed_at = new Date();
    step.time_spent_minutes = (step.time_spent_minutes || 0) + timeSpentMinutes;
    
    this.set('steps', steps);
    this.set('last_accessed_at', new Date());
    
    // Update total time spent
    const totalTime = (this.get('total_time_spent_minutes') || 0) + timeSpentMinutes;
    this.set('total_time_spent_minutes', totalTime);
    
    // Recalculate progress
    this.calculateProgress();
    
    this.emit('step.completed', { stepId, step, timeSpent: timeSpentMinutes });
    
    return step;
  }

  /**
   * Skip a step
   */
  skipStep(stepId, reason = null) {
    const steps = this.get('steps') || [];
    const step = steps.find(s => s.id === stepId);
    
    if (!step) {
      throw new Error('Step not found');
    }

    step.status = 'skipped';
    step.completed_at = new Date();
    
    if (reason) {
      step.skip_reason = reason;
    }
    
    this.set('steps', steps);
    this.set('last_accessed_at', new Date());
    
    // Recalculate progress (skipped steps count as completed for progress)
    this.calculateProgress();
    
    this.emit('step.skipped', { stepId, step, reason });
    
    return step;
  }

  /**
   * Reset a step
   */
  resetStep(stepId) {
    const steps = this.get('steps') || [];
    const step = steps.find(s => s.id === stepId);
    
    if (!step) {
      throw new Error('Step not found');
    }

    step.status = 'not_started';
    step.started_at = null;
    step.completed_at = null;
    step.time_spent_minutes = 0;
    delete step.skip_reason;
    
    this.set('steps', steps);
    
    // Recalculate progress
    this.calculateProgress();
    
    this.emit('step.reset', { stepId, step });
    
    return step;
  }

  /**
   * Get next available step
   */
  getNextStep() {
    const steps = this.get('steps') || [];
    
    // Find the first step that is not completed and has all prerequisites met
    for (const step of steps.sort((a, b) => a.order_index - b.order_index)) {
      if (step.status === 'completed' || step.status === 'skipped') {
        continue;
      }
      
      // Check if prerequisites are met
      if (step.prerequisites && step.prerequisites.length > 0) {
        const prereqsMet = step.prerequisites.every(prereqId => {
          const prereqStep = steps.find(s => s.id === prereqId);
          return prereqStep && (prereqStep.status === 'completed' || prereqStep.status === 'skipped');
        });
        
        if (!prereqsMet) {
          continue;
        }
      }
      
      return step;
    }
    
    return null; // No available steps
  }

  /**
   * Get current step (in progress)
   */
  getCurrentStep() {
    const steps = this.get('steps') || [];
    return steps.find(step => step.status === 'in_progress') || null;
  }

  /**
   * Add step to learning path
   */
  addStep(stepData) {
    const steps = this.get('steps') || [];
    
    const step = {
      id: crypto.randomUUID(),
      topic_id: stepData.topic_id,
      order_index: stepData.order_index !== undefined ? stepData.order_index : steps.length,
      title: stepData.title,
      description: stepData.description || '',
      estimated_duration_hours: stepData.estimated_duration_hours,
      prerequisites: stepData.prerequisites || [],
      resources: stepData.resources || [],
      completion_criteria: stepData.completion_criteria || {},
      status: 'not_started',
      started_at: null,
      completed_at: null,
      time_spent_minutes: 0
    };
    
    steps.push(step);
    
    // Re-sort steps by order_index
    steps.sort((a, b) => a.order_index - b.order_index);
    
    this.set('steps', steps);
    this.emit('step.added', { step });
    
    return step;
  }

  /**
   * Remove step from learning path
   */
  removeStep(stepId) {
    const steps = this.get('steps') || [];
    const stepIndex = steps.findIndex(s => s.id === stepId);
    
    if (stepIndex === -1) {
      throw new Error('Step not found');
    }
    
    const removedStep = steps.splice(stepIndex, 1)[0];
    
    // Remove this step from other steps' prerequisites
    steps.forEach(step => {
      if (step.prerequisites) {
        step.prerequisites = step.prerequisites.filter(id => id !== stepId);
      }
    });
    
    this.set('steps', steps);
    this.calculateProgress();
    this.emit('step.removed', { stepId, removedStep });
    
    return removedStep;
  }

  /**
   * Reorder steps
   */
  reorderSteps(stepOrder) {
    const steps = this.get('steps') || [];
    
    if (stepOrder.length !== steps.length) {
      throw new Error('Step order array must contain all step IDs');
    }
    
    // Update order indices
    stepOrder.forEach((stepId, index) => {
      const step = steps.find(s => s.id === stepId);
      if (step) {
        step.order_index = index;
      }
    });
    
    // Sort by new order
    steps.sort((a, b) => a.order_index - b.order_index);
    
    this.set('steps', steps);
    this.emit('steps.reordered', { newOrder: stepOrder });
    
    return steps;
  }

  /**
   * Submit feedback for the learning path
   */
  submitFeedback(feedbackData) {
    const feedback = {
      rating: feedbackData.rating,
      difficulty_rating: feedbackData.difficulty_rating,
      usefulness_rating: feedbackData.usefulness_rating,
      comments: feedbackData.comments || '',
      submitted_at: new Date()
    };
    
    this.set('feedback', feedback);
    this.emit('feedback.submitted', { feedback });
    
    return feedback;
  }

  /**
   * Clone learning path for another user
   */
  clone(newUserId, newTitle = null) {
    const clonedData = {
      ...this.getData(),
      user_id: newUserId,
      title: newTitle || `${this.get('title')} (Copy)`,
      status: 'draft',
      progress_percentage: 0,
      started_at: null,
      completed_at: null,
      last_accessed_at: null,
      total_time_spent_minutes: 0,
      feedback: null,
      template_id: this.get('id') // Reference to original
    };
    
    // Reset all steps
    clonedData.steps = clonedData.steps.map(step => ({
      ...step,
      id: crypto.randomUUID(), // New UUID for each step
      status: 'not_started',
      started_at: null,
      completed_at: null,
      time_spent_minutes: 0
    }));
    
    delete clonedData.id;
    delete clonedData.created_at;
    delete clonedData.updated_at;
    
    return new LearningPath(clonedData);
  }

  /**
   * Get learning path statistics
   */
  getStatistics() {
    const steps = this.get('steps') || [];
    
    const completedSteps = steps.filter(s => s.status === 'completed').length;
    const skippedSteps = steps.filter(s => s.status === 'skipped').length;
    const inProgressSteps = steps.filter(s => s.status === 'in_progress').length;
    
    const totalEstimatedHours = steps.reduce((sum, step) => 
      sum + (step.estimated_duration_hours || 0), 0);
    
    const totalTimeSpent = this.get('total_time_spent_minutes') || 0;
    
    return {
      total_steps: steps.length,
      completed_steps: completedSteps,
      skipped_steps: skippedSteps,
      in_progress_steps: inProgressSteps,
      remaining_steps: steps.length - completedSteps - skippedSteps,
      progress_percentage: this.get('progress_percentage'),
      total_estimated_hours: totalEstimatedHours,
      total_time_spent_hours: Math.round((totalTimeSpent / 60) * 100) / 100,
      average_step_time_minutes: completedSteps > 0 ? 
        Math.round((totalTimeSpent / completedSteps) * 100) / 100 : 0,
      completion_rate: steps.length > 0 ? 
        Math.round((completedSteps / steps.length) * 10000) / 100 : 0
    };
  }

  /**
   * Override validate to include custom validations
   */
  validate(options = {}) {
    // Run base validation first
    super.validate(options);
    
    // Run custom validations
    this.validatePathStructure();
    
    return this;
  }

  /**
   * Override toJSON to include computed fields
   */
  toJSON(options = {}) {
    const json = super.toJSON(options);
    
    // Add computed fields
    json.statistics = this.getStatistics();
    json.next_step = this.getNextStep();
    json.current_step = this.getCurrentStep();
    
    return json;
  }

  /**
   * Create learning path with automatic step ordering
   */
  static create(data) {
    const learningPath = new LearningPath(data);
    
    // Ensure steps have proper order indices
    const steps = learningPath.get('steps') || [];
    steps.forEach((step, index) => {
      if (step.order_index === undefined) {
        step.order_index = index;
      }
      if (!step.id) {
        step.id = crypto.randomUUID();
      }
    });
    
    learningPath.set('steps', steps);
    learningPath.calculateProgress();
    
    return learningPath;
  }

  /**
   * Get available statuses
   */
  static getAvailableStatuses() {
    return [
      { status: 'draft', description: 'Draft learning path' },
      { status: 'active', description: 'Active learning path in progress' },
      { status: 'completed', description: 'Completed learning path' },
      { status: 'paused', description: 'Paused learning path' },
      { status: 'cancelled', description: 'Cancelled learning path' },
      { status: 'archived', description: 'Archived learning path' }
    ];
  }

  /**
   * Get generation methods
   */
  static getGenerationMethods() {
    return [
      { method: 'manual', description: 'Manually created by user' },
      { method: 'ai_generated', description: 'Generated by AI algorithm' },
      { method: 'template_based', description: 'Created from template' },
      { method: 'recommendation_engine', description: 'Generated by recommendation engine' }
    ];
  }
}

module.exports = LearningPath;