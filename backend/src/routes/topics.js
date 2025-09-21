const express = require('express');
const { executeQuery } = require('../config/database');

const router = express.Router();

// GET /api/topics - list topics with optional search
router.get('/', async (req, res, next) => {
  const { q } = req.query;
  try {
    let rows;
    if (q) {
      rows = await executeQuery(
        `SELECT id, name, description, category, difficulty_level
         FROM topics
         WHERE name ILIKE $1 OR description ILIKE $1
         ORDER BY name ASC
         LIMIT 100`,
        [`%${q}%`]
      );
    } else {
      rows = await executeQuery(
        `SELECT id, name, description, category, difficulty_level
         FROM topics
         ORDER BY name ASC
         LIMIT 100`
      );
    }
    res.json({ topics: rows });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
