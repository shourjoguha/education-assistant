/**
 * Repository Index
 * Exports all repository classes for easy importing
 */

const BaseRepository = require('./base/BaseRepository');
const TopicRepository = require('./TopicRepository');
const ContentRepository = require('./ContentRepository');
const DocumentRepository = require('./DocumentRepository');
const UserRepository = require('./UserRepository');
const AnalyticsRepository = require('./AnalyticsRepository');

module.exports = {
  BaseRepository,
  TopicRepository,
  ContentRepository,
  DocumentRepository,
  UserRepository,
  AnalyticsRepository
};