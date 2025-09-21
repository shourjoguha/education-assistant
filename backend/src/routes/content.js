const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');

const router = express.Router();

// Simple content scraping function for now
async function scrapeContent(url) {
  const response = await axios.get(url, {
    timeout: 30000,
    headers: {
      'User-Agent': 'EducationAssistantBot/1.0'
    }
  });
  
  const $ = cheerio.load(response.data);
  
  // Extract basic content
  const title = $('title').text().trim();
  const content = $('body').text().trim();
  
  return {
    url,
    title,
    content: content.substring(0, 5000), // Limit content size
    timestamp: new Date().toISOString()
  };
}

// POST /api/content/scrape
router.post('/scrape', async (req, res) => {
  try {
    const { url } = req.body;
    
    if (!url) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'URL is required'
      });
    }

    // Validate URL format
    try {
      new URL(url);
    } catch (err) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Invalid URL format'
      });
    }

    const result = await scrapeContent(url);
    res.json(result);
  } catch (error) {
    console.error('Content scraping error:', error);
    res.status(500).json({
      error: 'Scraping Failed',
      message: error.message
    });
  }
});

module.exports = router;
