/**
 * Models Index
 * Exports all domain models for easy importing
 */

const BaseModel = require('./base/BaseModel');
const Topic = require('./Topic');
const TopicRelationship = require('./TopicRelationship');
const Content = require('./Content');
const Document = require('./Document');
const User = require('./User');
const LearningPath = require('./LearningPath');
const Analytics = require('./Analytics');

module.exports = {
  BaseModel,
  Topic,
  TopicRelationship,
  Content,
  Document,
  User,
  LearningPath,
  Analytics
};