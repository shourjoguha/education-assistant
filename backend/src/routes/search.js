const express = require('express');
const { executeQuery } = require('../config/database');

const router = express.Router();

// GET /api/search?q=query&type=all|topics|content
router.get('/', async (req, res) => {
  try {
    const { q, type = 'all' } = req.query;
    
    if (!q) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Query parameter "q" is required'
      });
    }

    const results = {
      query: q,
      results: {
        topics: [],
        content: []
      }
    };

    // Search topics
    if (type === 'all' || type === 'topics') {
      const topics = await executeQuery(
        `SELECT id, name, description, category, difficulty_level
         FROM topics
         WHERE name ILIKE $1 OR description ILIKE $1
         ORDER BY 
           CASE WHEN name ILIKE $2 THEN 1 ELSE 2 END,
           name ASC
         LIMIT 10`,
        [`%${q}%`, `${q}%`]
      );
      results.results.topics = topics;
    }

    // Search content
    if (type === 'all' || type === 'content') {
      const content = await executeQuery(
        `SELECT id, url, title, description, content_type, scraped_at
         FROM content_sources
         WHERE (title ILIKE $1 OR description ILIKE $1)
           AND status = 'processed'
         ORDER BY 
           CASE WHEN title ILIKE $2 THEN 1 ELSE 2 END,
           scraped_at DESC
         LIMIT 10`,
        [`%${q}%`, `${q}%`]
      );
      results.results.content = content;
    }

    res.json(results);
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({
      error: 'Search Failed',
      message: error.message
    });
  }
});

module.exports = router;
