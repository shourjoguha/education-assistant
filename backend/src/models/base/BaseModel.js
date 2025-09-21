const Joi = require('joi');
const EventEmitter = require('events');

/**
 * Base Model Class
 * Provides validation and serialization capabilities for all models
 */
class BaseModel extends EventEmitter {
  constructor(data = {}) {
    super();
    this.data = {};
    this.originalData = {};
    this.validationSchema = this.getValidationSchema();
    this.isDirty = false;
    this.isNew = true;
    
    if (data) {
      this.populate(data);
    }
  }

  /**
   * Override in derived classes to define validation schema
   */
  getValidationSchema() {
    return Joi.object({
      id: Joi.alternatives().try(
        Joi.number().integer().positive(),
        Joi.string().uuid()
      ).optional(),
      created_at: Joi.date().optional(),
      updated_at: Joi.date().optional(),
      deleted_at: Joi.date().allow(null).optional()
    });
  }

  /**
   * Override in derived classes to define serializable fields
   */
  getSerializableFields() {
    return Object.keys(this.data);
  }

  /**
   * Override in derived classes to define hidden fields
   */
  getHiddenFields() {
    return ['deleted_at'];
  }

  /**
   * Override in derived classes to define required fields
   */
  getRequiredFields() {
    return [];
  }

  /**
   * Populate model with data
   */
  populate(data) {
    if (!data || typeof data !== 'object') {
      return this;
    }

    // Store original data for change tracking
    if (Object.keys(this.originalData).length === 0) {
      this.originalData = { ...data };
      this.isNew = !data.id;
    }

    // Set data properties
    for (const [key, value] of Object.entries(data)) {
      this.set(key, value, false); // Don't mark as dirty during population
    }

    this.isDirty = false;
    return this;
  }

  /**
   * Set property value
   */
  set(key, value, markDirty = true) {
    const oldValue = this.data[key];
    
    // Convert dates
    if (key.endsWith('_at') && value && !(value instanceof Date)) {
      value = new Date(value);
    }

    this.data[key] = value;

    if (markDirty && oldValue !== value) {
      this.isDirty = true;
      this.emit('property.changed', { key, oldValue, newValue: value });
    }

    return this;
  }

  /**
   * Get property value
   */
  get(key, defaultValue = null) {
    return this.data.hasOwnProperty(key) ? this.data[key] : defaultValue;
  }

  /**
   * Check if property exists
   */
  has(key) {
    return this.data.hasOwnProperty(key);
  }

  /**
   * Get all data
   */
  getData() {
    return { ...this.data };
  }

  /**
   * Get changed fields
   */
  getChangedFields() {
    const changed = {};
    
    for (const [key, value] of Object.entries(this.data)) {
      if (this.originalData[key] !== value) {
        changed[key] = {
          old: this.originalData[key],
          new: value
        };
      }
    }
    
    return changed;
  }

  /**
   * Check if model has changes
   */
  hasChanges() {
    return this.isDirty;
  }

  /**
   * Mark model as clean (no changes)
   */
  markClean() {
    this.isDirty = false;
    this.originalData = { ...this.data };
    return this;
  }

  /**
   * Validate model data
   */
  validate(options = {}) {
    const validationOptions = {
      abortEarly: false,
      allowUnknown: false,
      stripUnknown: true,
      ...options
    };

    const { error, value } = this.validationSchema.validate(this.data, validationOptions);
    
    if (error) {
      const ValidationError = require('../../utils/errors/ValidationError');
      const details = error.details.map(detail => ({
        field: detail.path.join('.'),
        message: detail.message,
        value: detail.context?.value
      }));
      
      throw new ValidationError(`${this.constructor.name} validation failed`, details);
    }

    // Update data with validated/transformed values
    this.data = { ...this.data, ...value };
    
    return this;
  }

  /**
   * Validate specific field
   */
  validateField(fieldName, value = null) {
    const fieldValue = value !== null ? value : this.get(fieldName);
    const fieldSchema = this.getFieldSchema(fieldName);
    
    if (!fieldSchema) {
      return true;
    }

    const { error } = fieldSchema.validate(fieldValue);
    
    if (error) {
      const ValidationError = require('../../utils/errors/ValidationError');
      throw new ValidationError(`Field '${fieldName}' validation failed: ${error.message}`);
    }

    return true;
  }

  /**
   * Get validation schema for specific field
   */
  getFieldSchema(fieldName) {
    const schema = this.validationSchema.describe();
    return schema.keys && schema.keys[fieldName] ? Joi.object({ [fieldName]: schema.keys[fieldName] }) : null;
  }

  /**
   * Check if model is valid
   */
  isValid() {
    try {
      this.validate();
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Get validation errors without throwing
   */
  getValidationErrors() {
    try {
      this.validate();
      return null;
    } catch (error) {
      return error.details || [{ message: error.message }];
    }
  }

  /**
   * Serialize model to JSON
   */
  toJSON(options = {}) {
    const {
      includeHidden = false,
      fields = null,
      excludeFields = []
    } = options;

    const serializableFields = this.getSerializableFields();
    const hiddenFields = includeHidden ? [] : this.getHiddenFields();
    const result = {};

    for (const field of serializableFields) {
      // Skip if field is hidden and not explicitly included
      if (hiddenFields.includes(field)) {
        continue;
      }

      // Skip if field is in exclude list
      if (excludeFields.includes(field)) {
        continue;
      }

      // Include only specified fields if provided
      if (fields && !fields.includes(field)) {
        continue;
      }

      const value = this.get(field);
      
      // Handle date serialization
      if (value instanceof Date) {
        result[field] = value.toISOString();
      } else {
        result[field] = value;
      }
    }

    return result;
  }

  /**
   * Serialize model to database format
   */
  toDatabase() {
    const data = { ...this.data };
    
    // Remove computed fields
    delete data.id; // ID is usually auto-generated
    
    // Convert dates to proper format
    for (const [key, value] of Object.entries(data)) {
      if (value instanceof Date) {
        data[key] = value;
      }
    }

    return data;
  }

  /**
   * Create model from JSON
   */
  static fromJSON(json) {
    const data = typeof json === 'string' ? JSON.parse(json) : json;
    return new this(data);
  }

  /**
   * Clone model
   */
  clone() {
    const cloned = new this.constructor(this.data);
    cloned.isNew = this.isNew;
    cloned.isDirty = this.isDirty;
    return cloned;
  }

  /**
   * Reset model to original state
   */
  reset() {
    this.data = { ...this.originalData };
    this.isDirty = false;
    this.emit('model.reset');
    return this;
  }

  /**
   * Fill model with data (mass assignment)
   */
  fill(data, allowedFields = null) {
    if (!data || typeof data !== 'object') {
      return this;
    }

    const fillableFields = allowedFields || this.getFillableFields();
    
    for (const [key, value] of Object.entries(data)) {
      if (fillableFields.includes(key)) {
        this.set(key, value);
      }
    }

    return this;
  }

  /**
   * Override in derived classes to define fillable fields
   */
  getFillableFields() {
    return Object.keys(this.getValidationSchema().describe().keys || {});
  }

  /**
   * Get model metadata
   */
  getMetadata() {
    return {
      modelName: this.constructor.name,
      isNew: this.isNew,
      isDirty: this.isDirty,
      hasChanges: this.hasChanges(),
      changedFields: Object.keys(this.getChangedFields()),
      validationErrors: this.getValidationErrors()
    };
  }

  /**
   * Convert model to string representation
   */
  toString() {
    const id = this.get('id');
    const name = this.get('name') || this.get('title') || 'Unknown';
    return `${this.constructor.name}(${id ? `id: ${id}, ` : ''}${name})`;
  }

  /**
   * Check equality with another model
   */
  equals(other) {
    if (!(other instanceof BaseModel)) {
      return false;
    }

    if (this.constructor !== other.constructor) {
      return false;
    }

    const thisId = this.get('id');
    const otherId = other.get('id');

    if (thisId && otherId) {
      return thisId === otherId;
    }

    // Compare all data if no IDs
    return JSON.stringify(this.toJSON()) === JSON.stringify(other.toJSON());
  }

  /**
   * Create a hash of the model data
   */
  hash() {
    const crypto = require('crypto');
    const data = JSON.stringify(this.toJSON({ includeHidden: true }));
    return crypto.createHash('md5').update(data).digest('hex');
  }
}

module.exports = BaseModel;