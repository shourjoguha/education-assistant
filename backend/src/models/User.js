const Joi = require('joi');
const crypto = require('crypto');
const BaseModel = require('./base/BaseModel');

/**
 * User Model
 * Represents users with preferences and learning history
 */
class User extends BaseModel {
  constructor(data = {}) {
    super(data);
    this.learningHistory = [];
    this.preferences = {};
  }

  /**
   * Define validation schema for User
   */
  getValidationSchema() {
    return super.getValidationSchema().keys({
      username: Joi.string()
        .alphanum()
        .min(3)
        .max(30)
        .required()
        .messages({
          'string.alphanum': 'Username must contain only alphanumeric characters',
          'string.min': 'Username must be at least 3 characters',
          'string.max': 'Username cannot exceed 30 characters',
          'any.required': 'Username is required'
        }),
      
      email: Joi.string()
        .email()
        .max(255)
        .required()
        .messages({
          'string.email': 'Email must be a valid email address',
          'string.max': 'Email cannot exceed 255 characters',
          'any.required': 'Email is required'
        }),
      
      password_hash: Joi.string()
        .min(60)
        .max(255)
        .required()
        .messages({
          'string.min': 'Password hash is invalid',
          'any.required': 'Password hash is required'
        }),
      
      first_name: Joi.string()
        .trim()
        .max(100)
        .allow('')
        .optional()
        .messages({
          'string.max': 'First name cannot exceed 100 characters'
        }),
      
      last_name: Joi.string()
        .trim()
        .max(100)
        .allow('')
        .optional()
        .messages({
          'string.max': 'Last name cannot exceed 100 characters'
        }),
      
      display_name: Joi.string()
        .trim()
        .max(150)
        .allow('')
        .optional()
        .messages({
          'string.max': 'Display name cannot exceed 150 characters'
        }),
      
      role: Joi.string()
        .valid('student', 'educator', 'admin', 'moderator', 'guest')
        .default('student')
        .optional(),
      
      status: Joi.string()
        .valid('active', 'inactive', 'suspended', 'pending_verification')
        .default('pending_verification')
        .optional(),
      
      email_verified: Joi.boolean()
        .default(false)
        .optional(),
      
      email_verified_at: Joi.date()
        .allow(null)
        .optional(),
      
      last_login_at: Joi.date()
        .allow(null)
        .optional(),
      
      login_count: Joi.number()
        .integer()
        .min(0)
        .default(0)
        .optional(),
      
      preferences: Joi.object({
        language: Joi.string().length(2).default('en').optional(),
        timezone: Joi.string().max(50).default('UTC').optional(),
        difficulty_preference: Joi.number().integer().min(1).max(5).default(3).optional(),
        learning_style: Joi.string().valid('visual', 'auditory', 'kinesthetic', 'reading').optional(),
        topics_of_interest: Joi.array().items(Joi.number().integer().positive()).default([]).optional(),
        notification_settings: Joi.object({
          email_notifications: Joi.boolean().default(true).optional(),
          push_notifications: Joi.boolean().default(false).optional(),
          learning_reminders: Joi.boolean().default(true).optional(),
          recommendation_updates: Joi.boolean().default(true).optional()
        }).default({}).optional(),
        privacy_settings: Joi.object({
          profile_visibility: Joi.string().valid('public', 'private', 'friends').default('public').optional(),
          learning_history_visible: Joi.boolean().default(true).optional(),
          allow_recommendations: Joi.boolean().default(true).optional()
        }).default({}).optional(),
        ui_preferences: Joi.object({
          theme: Joi.string().valid('light', 'dark', 'auto').default('auto').optional(),
          compact_mode: Joi.boolean().default(false).optional(),
          show_difficulty_indicators: Joi.boolean().default(true).optional()
        }).default({}).optional()
      })
        .default({})
        .optional(),
      
      learning_goals: Joi.array()
        .items(Joi.object({
          id: Joi.string().uuid().required(),
          title: Joi.string().max(200).required(),
          description: Joi.string().max(1000).optional(),
          target_topics: Joi.array().items(Joi.number().integer().positive()).required(),
          target_date: Joi.date().optional(),
          priority: Joi.string().valid('low', 'medium', 'high').default('medium').optional(),
          status: Joi.string().valid('active', 'completed', 'paused', 'cancelled').default('active').optional(),
          progress_percentage: Joi.number().min(0).max(100).default(0).optional(),
          created_at: Joi.date().default(() => new Date()).optional()
        }))
        .default([])
        .optional(),
      
      skill_levels: Joi.object()
        .pattern(
          Joi.number().integer().positive(), // topic_id
          Joi.object({
            level: Joi.number().integer().min(1).max(5).required(),
            confidence: Joi.number().min(0).max(1).default(0.5).optional(),
            last_assessed: Joi.date().default(() => new Date()).optional(),
            assessment_count: Joi.number().integer().min(0).default(0).optional()
          })
        )
        .default({})
        .optional(),
      
      metadata: Joi.object({
        registration_source: Joi.string().max(100).optional(),
        referral_code: Joi.string().max(50).optional(),
        onboarding_completed: Joi.boolean().default(false).optional(),
        terms_accepted_at: Joi.date().optional(),
        privacy_policy_accepted_at: Joi.date().optional()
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
      'username', 'email', 'first_name', 'last_name', 'display_name',
      'preferences', 'learning_goals', 'skill_levels', 'metadata'
    ];
  }

  /**
   * Define serializable fields
   */
  getSerializableFields() {
    return [
      'id', 'username', 'email', 'first_name', 'last_name', 'display_name',
      'role', 'status', 'email_verified', 'email_verified_at', 'last_login_at',
      'login_count', 'preferences', 'learning_goals', 'skill_levels',
      'metadata', 'created_at', 'updated_at'
    ];
  }

  /**
   * Define hidden fields (password should never be serialized)
   */
  getHiddenFields() {
    return ['password_hash', 'deleted_at'];
  }

  /**
   * Validate email uniqueness (would typically be done at repository level)
   */
  validateEmailFormat() {
    const email = this.get('email');
    
    if (!email) {
      return true;
    }

    // Additional email validation beyond Joi
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      const ValidationError = require('../utils/errors/ValidationError');
      throw new ValidationError('Email format is invalid');
    }

    // Check for common disposable email domains
    const disposableDomains = [
      '10minutemail.com', 'tempmail.org', 'guerrillamail.com'
    ];
    
    const domain = email.split('@')[1];
    if (disposableDomains.includes(domain.toLowerCase())) {
      const ValidationError = require('../utils/errors/ValidationError');
      throw new ValidationError('Disposable email addresses are not allowed');
    }

    return true;
  }

  /**
   * Validate username format and restrictions
   */
  validateUsername() {
    const username = this.get('username');
    
    if (!username) {
      return true;
    }

    // Check for reserved usernames
    const reservedUsernames = [
      'admin', 'administrator', 'root', 'system', 'api', 'support',
      'help', 'info', 'contact', 'about', 'terms', 'privacy'
    ];
    
    if (reservedUsernames.includes(username.toLowerCase())) {
      const ValidationError = require('../utils/errors/ValidationError');
      throw new ValidationError('Username is reserved and cannot be used');
    }

    return true;
  }

  /**
   * Hash password (would typically use bcrypt)
   */
  static hashPassword(plainPassword) {
    // This is a simplified example - use bcrypt in production
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.pbkdf2Sync(plainPassword, salt, 10000, 64, 'sha512').toString('hex');
    return `${salt}:${hash}`;
  }

  /**
   * Verify password
   */
  verifyPassword(plainPassword) {
    const passwordHash = this.get('password_hash');
    
    if (!passwordHash) {
      return false;
    }

    // This is a simplified example - use bcrypt in production
    const [salt, hash] = passwordHash.split(':');
    const verifyHash = crypto.pbkdf2Sync(plainPassword, salt, 10000, 64, 'sha512').toString('hex');
    
    return hash === verifyHash;
  }

  /**
   * Update password
   */
  updatePassword(newPassword) {
    if (!newPassword || newPassword.length < 8) {
      throw new Error('Password must be at least 8 characters long');
    }

    const hashedPassword = User.hashPassword(newPassword);
    this.set('password_hash', hashedPassword);
    this.emit('password.updated');
    
    return this;
  }

  /**
   * Update login information
   */
  recordLogin() {
    const currentCount = this.get('login_count') || 0;
    this.set('login_count', currentCount + 1);
    this.set('last_login_at', new Date());
    this.emit('user.login', { loginCount: currentCount + 1 });
    
    return this;
  }

  /**
   * Verify email
   */
  verifyEmail() {
    this.set('email_verified', true);
    this.set('email_verified_at', new Date());
    
    // Update status if pending verification
    if (this.get('status') === 'pending_verification') {
      this.set('status', 'active');
    }
    
    this.emit('email.verified');
    
    return this;
  }

  /**
   * Update preference
   */
  updatePreference(key, value) {
    const preferences = this.get('preferences') || {};
    
    // Handle nested preference keys (e.g., 'notification_settings.email_notifications')
    const keys = key.split('.');
    let current = preferences;
    
    for (let i = 0; i < keys.length - 1; i++) {
      if (!current[keys[i]]) {
        current[keys[i]] = {};
      }
      current = current[keys[i]];
    }
    
    current[keys[keys.length - 1]] = value;
    
    this.set('preferences', preferences);
    this.emit('preference.updated', { key, value });
    
    return this;
  }

  /**
   * Get preference value
   */
  getPreference(key, defaultValue = null) {
    const preferences = this.get('preferences') || {};
    const keys = key.split('.');
    let current = preferences;
    
    for (const k of keys) {
      if (current && typeof current === 'object' && current.hasOwnProperty(k)) {
        current = current[k];
      } else {
        return defaultValue;
      }
    }
    
    return current;
  }

  /**
   * Add learning goal
   */
  addLearningGoal(goalData) {
    const goals = this.get('learning_goals') || [];
    
    const goal = {
      id: crypto.randomUUID(),
      title: goalData.title,
      description: goalData.description || '',
      target_topics: goalData.target_topics || [],
      target_date: goalData.target_date,
      priority: goalData.priority || 'medium',
      status: 'active',
      progress_percentage: 0,
      created_at: new Date()
    };
    
    goals.push(goal);
    this.set('learning_goals', goals);
    this.emit('learning_goal.added', { goal });
    
    return goal;
  }

  /**
   * Update learning goal progress
   */
  updateLearningGoalProgress(goalId, progressPercentage) {
    const goals = this.get('learning_goals') || [];
    const goal = goals.find(g => g.id === goalId);
    
    if (!goal) {
      throw new Error('Learning goal not found');
    }
    
    goal.progress_percentage = Math.max(0, Math.min(100, progressPercentage));
    
    if (goal.progress_percentage >= 100) {
      goal.status = 'completed';
    }
    
    this.set('learning_goals', goals);
    this.emit('learning_goal.progress_updated', { goalId, progress: goal.progress_percentage });
    
    return goal;
  }

  /**
   * Update skill level for a topic
   */
  updateSkillLevel(topicId, level, confidence = null) {
    if (!Number.isInteger(topicId) || topicId <= 0) {
      throw new Error('Topic ID must be a positive integer');
    }
    
    if (!Number.isInteger(level) || level < 1 || level > 5) {
      throw new Error('Skill level must be between 1 and 5');
    }
    
    const skillLevels = this.get('skill_levels') || {};
    
    if (!skillLevels[topicId]) {
      skillLevels[topicId] = {
        level: level,
        confidence: confidence || 0.5,
        last_assessed: new Date(),
        assessment_count: 1
      };
    } else {
      skillLevels[topicId].level = level;
      if (confidence !== null) {
        skillLevels[topicId].confidence = confidence;
      }
      skillLevels[topicId].last_assessed = new Date();
      skillLevels[topicId].assessment_count = (skillLevels[topicId].assessment_count || 0) + 1;
    }
    
    this.set('skill_levels', skillLevels);
    this.emit('skill_level.updated', { topicId, level, confidence });
    
    return skillLevels[topicId];
  }

  /**
   * Get skill level for a topic
   */
  getSkillLevel(topicId) {
    const skillLevels = this.get('skill_levels') || {};
    return skillLevels[topicId] || null;
  }

  /**
   * Get average skill level across all topics
   */
  getAverageSkillLevel() {
    const skillLevels = this.get('skill_levels') || {};
    const levels = Object.values(skillLevels).map(skill => skill.level);
    
    if (levels.length === 0) {
      return null;
    }
    
    const average = levels.reduce((sum, level) => sum + level, 0) / levels.length;
    return Math.round(average * 100) / 100; // Round to 2 decimal places
  }

  /**
   * Get topics of interest from preferences
   */
  getTopicsOfInterest() {
    return this.getPreference('topics_of_interest', []);
  }

  /**
   * Add topic of interest
   */
  addTopicOfInterest(topicId) {
    if (!Number.isInteger(topicId) || topicId <= 0) {
      throw new Error('Topic ID must be a positive integer');
    }
    
    const topics = this.getTopicsOfInterest();
    if (!topics.includes(topicId)) {
      topics.push(topicId);
      this.updatePreference('topics_of_interest', topics);
      this.emit('topic_interest.added', { topicId });
    }
    
    return this;
  }

  /**
   * Remove topic of interest
   */
  removeTopicOfInterest(topicId) {
    const topics = this.getTopicsOfInterest();
    const index = topics.indexOf(topicId);
    
    if (index > -1) {
      topics.splice(index, 1);
      this.updatePreference('topics_of_interest', topics);
      this.emit('topic_interest.removed', { topicId });
    }
    
    return this;
  }

  /**
   * Get user's full name
   */
  getFullName() {
    const firstName = this.get('first_name') || '';
    const lastName = this.get('last_name') || '';
    
    if (firstName && lastName) {
      return `${firstName} ${lastName}`.trim();
    }
    
    return firstName || lastName || this.get('username');
  }

  /**
   * Get display name (with fallback)
   */
  getDisplayName() {
    return this.get('display_name') || this.getFullName() || this.get('username');
  }

  /**
   * Check if user has permission
   */
  hasPermission(permission) {
    const role = this.get('role');
    
    const permissions = {
      'admin': ['*'], // Admin has all permissions
      'moderator': ['moderate_content', 'view_analytics', 'manage_topics'],
      'educator': ['create_content', 'view_analytics', 'manage_own_content'],
      'student': ['view_content', 'track_progress', 'set_goals'],
      'guest': ['view_public_content']
    };
    
    const userPermissions = permissions[role] || [];
    
    return userPermissions.includes('*') || userPermissions.includes(permission);
  }

  /**
   * Check if user is active
   */
  isActive() {
    return this.get('status') === 'active' && this.get('email_verified');
  }

  /**
   * Get user statistics
   */
  getStatistics() {
    const skillLevels = this.get('skill_levels') || {};
    const learningGoals = this.get('learning_goals') || [];
    
    return {
      total_skill_assessments: Object.keys(skillLevels).length,
      average_skill_level: this.getAverageSkillLevel(),
      active_learning_goals: learningGoals.filter(g => g.status === 'active').length,
      completed_learning_goals: learningGoals.filter(g => g.status === 'completed').length,
      login_count: this.get('login_count') || 0,
      last_login: this.get('last_login_at'),
      account_age_days: this.getAccountAge(),
      topics_of_interest_count: this.getTopicsOfInterest().length
    };
  }

  /**
   * Get account age in days
   */
  getAccountAge() {
    const createdAt = this.get('created_at');
    if (!createdAt) return null;
    
    const now = new Date();
    const ageMs = now - createdAt;
    return Math.floor(ageMs / (24 * 60 * 60 * 1000));
  }

  /**
   * Override validate to include custom validations
   */
  validate(options = {}) {
    // Run base validation first
    super.validate(options);
    
    // Run custom validations
    this.validateEmailFormat();
    this.validateUsername();
    
    return this;
  }

  /**
   * Override toJSON to include computed fields
   */
  toJSON(options = {}) {
    const json = super.toJSON(options);
    
    // Add computed fields
    json.full_name = this.getFullName();
    json.display_name_computed = this.getDisplayName();
    json.is_active = this.isActive();
    json.average_skill_level = this.getAverageSkillLevel();
    json.statistics = this.getStatistics();
    
    // Remove sensitive data unless explicitly requested
    if (!options.includeSensitive) {
      delete json.password_hash;
    }
    
    return json;
  }

  /**
   * Create user with hashed password
   */
  static create(data, plainPassword = null) {
    const user = new User(data);
    
    // Hash password if provided
    if (plainPassword) {
      user.set('password_hash', User.hashPassword(plainPassword));
    }
    
    // Generate display name if not provided
    if (!user.get('display_name')) {
      user.set('display_name', user.getFullName());
    }
    
    return user;
  }

  /**
   * Get available roles
   */
  static getAvailableRoles() {
    return [
      { role: 'student', description: 'Regular student user' },
      { role: 'educator', description: 'Educator or teacher' },
      { role: 'admin', description: 'System administrator' },
      { role: 'moderator', description: 'Content moderator' },
      { role: 'guest', description: 'Guest user with limited access' }
    ];
  }

  /**
   * Get available statuses
   */
  static getAvailableStatuses() {
    return [
      { status: 'active', description: 'Active user account' },
      { status: 'inactive', description: 'Inactive user account' },
      { status: 'suspended', description: 'Suspended user account' },
      { status: 'pending_verification', description: 'Pending email verification' }
    ];
  }
}

module.exports = User;