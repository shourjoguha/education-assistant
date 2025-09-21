/**
 * Migration Guide Generator
 * Provides migration guidance and documentation for API changes
 */

/**
 * API Migration Guide Data
 */
const MIGRATION_GUIDES = {
  'v1-to-v2': {
    version: {
      from: 'v1',
      to: 'v2'
    },
    overview: {
      title: 'Migrating from API v1 to v2',
      description: 'This guide helps you migrate from the legacy API v1 to the new refactored API v2.',
      breaking_changes: true,
      estimated_effort: 'Medium',
      timeline: '2-4 weeks'
    },
    changes: {
      response_format: {
        title: 'Response Format Changes',
        description: 'API v2 uses a standardized response format with enhanced metadata.',
        examples: [
          {
            title: 'Paginated Responses',
            v1: {
              success: true,
              results: [],
              total: 100,
              page: 1,
              per_page: 20
            },
            v2: {
              success: true,
              data: [],
              pagination: {
                total: 100,
                page: 1,
                limit: 20,
                pages: 5,
                has_next: true,
                has_prev: false
              },
              metadata: {
                query_time: 45,
                cache_hit: false
              }
            }
          },
          {
            title: 'Single Resource Responses',
            v1: {
              success: true,
              result: {
                id: 1,
                name: 'JavaScript',
                difficulty: 3
              }
            },
            v2: {
              success: true,
              data: {
                id: 1,
                name: 'JavaScript',
                difficulty_level: 3,
                slug: 'javascript',
                metadata: {}
              }
            }
          }
        ]
      },
      field_names: {
        title: 'Field Name Changes',
        description: 'Several field names have been updated for consistency.',
        mapping: {
          'difficulty': 'difficulty_level',
          'type': 'content_type',
          'createdAt': 'created_at',
          'updatedAt': 'updated_at',
          'scrapedAt': 'scraped_at',
          'quality': 'quality_score',
          'relevance': 'relevance_score'
        }
      },
      new_features: {
        title: 'New Features in v2',
        features: [
          {
            name: 'Enhanced Search',
            description: 'Vector similarity search with improved relevance scoring',
            endpoint: '/api/v2/search'
          },
          {
            name: 'Learning Paths',
            description: 'Personalized learning path generation and tracking',
            endpoint: '/api/v2/learning-paths'
          },
          {
            name: 'Document Chunking',
            description: 'Automatic document processing and embedding generation',
            endpoint: '/api/v2/documents'
          },
          {
            name: 'Analytics Tracking',
            description: 'Enhanced user interaction and progress tracking',
            endpoint: '/api/v2/analytics'
          }
        ]
      },
      deprecated_endpoints: {
        title: 'Deprecated Endpoints',
        endpoints: [
          {
            v1: 'GET /api/topics',
            v2: 'GET /api/v2/topics',
            status: 'deprecated',
            sunset_date: '2024-12-31'
          },
          {
            v1: 'GET /api/search',
            v2: 'GET /api/v2/search',
            status: 'deprecated',
            sunset_date: '2024-12-31'
          },
          {
            v1: 'GET /api/graph/recommendations',
            v2: 'GET /api/v2/recommendations',
            status: 'deprecated',
            sunset_date: '2024-12-31'
          }
        ]
      }
    },
    migration_steps: [
      {
        step: 1,
        title: 'Update API Version Header',
        description: 'Add API version header to your requests',
        code_example: {
          before: `fetch('/api/topics')`,
          after: `fetch('/api/v2/topics', {
  headers: {
    'API-Version': 'v2'
  }
})`
        }
      },
      {
        step: 2,
        title: 'Update Response Parsing',
        description: 'Update your code to handle the new response format',
        code_example: {
          before: `const topics = response.results;
const total = response.total;`,
          after: `const topics = response.data;
const total = response.pagination.total;`
        }
      },
      {
        step: 3,
        title: 'Update Field Names',
        description: 'Update field names in your request and response handling',
        code_example: {
          before: `const topic = {
  name: 'JavaScript',
  difficulty: 3,
  type: 'programming'
};`,
          after: `const topic = {
  name: 'JavaScript',
  difficulty_level: 3,
  category: 'programming'
};`
        }
      },
      {
        step: 4,
        title: 'Handle New Error Format',
        description: 'Update error handling for the new error response format',
        code_example: {
          before: `if (!response.success) {
  console.error(response.error);
}`,
          after: `if (!response.success) {
  console.error(response.error.message);
  console.log('Error code:', response.error.code);
}`
        }
      },
      {
        step: 5,
        title: 'Test and Validate',
        description: 'Thoroughly test your integration with the new API',
        checklist: [
          'All API calls return expected data',
          'Error handling works correctly',
          'Pagination works as expected',
          'New features are properly integrated'
        ]
      }
    ],
    compatibility: {
      title: 'Backward Compatibility',
      description: 'API v1 will continue to work during the transition period.',
      support_timeline: {
        'v1_full_support': '2024-06-30',
        'v1_maintenance_only': '2024-09-30',
        'v1_sunset': '2024-12-31'
      },
      migration_tools: [
        {
          name: 'Response Transformer',
          description: 'Middleware to transform v2 responses to v1 format',
          usage: 'Add API-Version: v1 header to continue using legacy format'
        },
        {
          name: 'Migration Validator',
          description: 'Tool to validate your API usage and identify migration issues',
          endpoint: '/api/migration/validate'
        }
      ]
    },
    resources: {
      documentation: '/docs/api/v2',
      examples: '/docs/api/v2/examples',
      migration_tool: '/tools/api-migration',
      support: 'support@education-assistant.com'
    }
  }
};

/**
 * Generate migration guide for specific version transition
 */
function generateMigrationGuide(fromVersion, toVersion) {
  const guideKey = `${fromVersion}-to-${toVersion}`;
  const guide = MIGRATION_GUIDES[guideKey];

  if (!guide) {
    throw new Error(`Migration guide not found for ${fromVersion} to ${toVersion}`);
  }

  return guide;
}

/**
 * Generate migration checklist
 */
function generateMigrationChecklist(fromVersion, toVersion) {
  const guide = generateMigrationGuide(fromVersion, toVersion);
  
  const checklist = {
    title: `Migration Checklist: ${fromVersion} to ${toVersion}`,
    items: []
  };

  // Add steps from migration guide
  guide.migration_steps.forEach(step => {
    checklist.items.push({
      category: 'Migration Steps',
      task: step.title,
      description: step.description,
      completed: false,
      required: true
    });
  });

  // Add validation items
  if (guide.migration_steps.find(step => step.checklist)) {
    const validationStep = guide.migration_steps.find(step => step.checklist);
    validationStep.checklist.forEach(item => {
      checklist.items.push({
        category: 'Validation',
        task: item,
        completed: false,
        required: true
      });
    });
  }

  // Add optional improvements
  if (guide.changes.new_features) {
    guide.changes.new_features.features.forEach(feature => {
      checklist.items.push({
        category: 'New Features',
        task: `Implement ${feature.name}`,
        description: feature.description,
        completed: false,
        required: false
      });
    });
  }

  return checklist;
}

/**
 * Validate API usage for migration readiness
 */
function validateMigrationReadiness(apiUsage, targetVersion) {
  const issues = [];
  const warnings = [];
  const recommendations = [];

  // Check for deprecated endpoint usage
  if (apiUsage.endpoints) {
    const guide = generateMigrationGuide('v1', targetVersion);
    const deprecatedEndpoints = guide.changes.deprecated_endpoints.endpoints;

    apiUsage.endpoints.forEach(endpoint => {
      const deprecated = deprecatedEndpoints.find(dep => 
        endpoint.path.includes(dep.v1.split(' ')[1])
      );

      if (deprecated) {
        issues.push({
          type: 'deprecated_endpoint',
          endpoint: endpoint.path,
          replacement: deprecated.v2,
          sunset_date: deprecated.sunset_date,
          severity: 'high'
        });
      }
    });
  }

  // Check for field name usage
  if (apiUsage.fields) {
    const guide = generateMigrationGuide('v1', targetVersion);
    const fieldMapping = guide.changes.field_names.mapping;

    Object.keys(fieldMapping).forEach(oldField => {
      if (apiUsage.fields.includes(oldField)) {
        warnings.push({
          type: 'field_name_change',
          old_field: oldField,
          new_field: fieldMapping[oldField],
          severity: 'medium'
        });
      }
    });
  }

  // Generate recommendations
  if (issues.length === 0 && warnings.length === 0) {
    recommendations.push({
      type: 'ready_to_migrate',
      message: 'Your API usage appears compatible with the new version',
      action: 'Proceed with migration testing'
    });
  } else {
    recommendations.push({
      type: 'migration_required',
      message: `Found ${issues.length} issues and ${warnings.length} warnings`,
      action: 'Review and fix issues before migrating'
    });
  }

  return {
    ready: issues.length === 0,
    issues,
    warnings,
    recommendations,
    migration_effort: calculateMigrationEffort(issues, warnings)
  };
}

/**
 * Calculate estimated migration effort
 */
function calculateMigrationEffort(issues, warnings) {
  let effort = 'Low';
  let estimatedHours = 2;

  // Calculate based on issues and warnings
  const highSeverityIssues = issues.filter(i => i.severity === 'high').length;
  const mediumSeverityIssues = issues.filter(i => i.severity === 'medium').length;
  const totalWarnings = warnings.length;

  estimatedHours += highSeverityIssues * 4; // 4 hours per high severity issue
  estimatedHours += mediumSeverityIssues * 2; // 2 hours per medium severity issue
  estimatedHours += totalWarnings * 0.5; // 30 minutes per warning

  if (estimatedHours <= 8) {
    effort = 'Low';
  } else if (estimatedHours <= 24) {
    effort = 'Medium';
  } else {
    effort = 'High';
  }

  return {
    level: effort,
    estimated_hours: Math.ceil(estimatedHours),
    breakdown: {
      high_severity_issues: highSeverityIssues,
      medium_severity_issues: mediumSeverityIssues,
      warnings: totalWarnings
    }
  };
}

/**
 * Generate migration timeline
 */
function generateMigrationTimeline(fromVersion, toVersion, effort) {
  const baseTimeline = {
    'Low': 1, // 1 week
    'Medium': 3, // 3 weeks
    'High': 6 // 6 weeks
  };

  const weeks = baseTimeline[effort.level] || 3;
  const startDate = new Date();
  
  const timeline = {
    total_weeks: weeks,
    phases: []
  };

  // Planning phase (1 week for all projects)
  timeline.phases.push({
    phase: 'Planning',
    duration_weeks: 1,
    start_date: new Date(startDate),
    end_date: new Date(startDate.getTime() + 7 * 24 * 60 * 60 * 1000),
    tasks: [
      'Review migration guide',
      'Analyze current API usage',
      'Plan migration approach',
      'Set up testing environment'
    ]
  });

  // Implementation phase
  const implWeeks = Math.max(1, weeks - 2);
  const implStart = new Date(startDate.getTime() + 7 * 24 * 60 * 60 * 1000);
  timeline.phases.push({
    phase: 'Implementation',
    duration_weeks: implWeeks,
    start_date: implStart,
    end_date: new Date(implStart.getTime() + implWeeks * 7 * 24 * 60 * 60 * 1000),
    tasks: [
      'Update API calls',
      'Modify response handling',
      'Update field names',
      'Implement new features'
    ]
  });

  // Testing phase (1 week for all projects)
  const testStart = new Date(implStart.getTime() + implWeeks * 7 * 24 * 60 * 60 * 1000);
  timeline.phases.push({
    phase: 'Testing & Validation',
    duration_weeks: 1,
    start_date: testStart,
    end_date: new Date(testStart.getTime() + 7 * 24 * 60 * 60 * 1000),
    tasks: [
      'Test all API integrations',
      'Validate data consistency',
      'Performance testing',
      'User acceptance testing'
    ]
  });

  return timeline;
}

/**
 * Create migration report
 */
function createMigrationReport(fromVersion, toVersion, apiUsage) {
  const guide = generateMigrationGuide(fromVersion, toVersion);
  const validation = validateMigrationReadiness(apiUsage, toVersion);
  const checklist = generateMigrationChecklist(fromVersion, toVersion);
  const timeline = generateMigrationTimeline(fromVersion, toVersion, validation.migration_effort);

  return {
    migration: {
      from_version: fromVersion,
      to_version: toVersion,
      generated_at: new Date().toISOString()
    },
    guide,
    validation,
    checklist,
    timeline,
    resources: guide.resources
  };
}

module.exports = {
  generateMigrationGuide,
  generateMigrationChecklist,
  validateMigrationReadiness,
  calculateMigrationEffort,
  generateMigrationTimeline,
  createMigrationReport,
  MIGRATION_GUIDES
};