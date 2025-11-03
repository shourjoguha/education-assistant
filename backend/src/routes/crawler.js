const express = require('express');
const { GoogleDocsCrawler } = require('../services/crawling/GoogleDocsCrawler');

const router = express.Router();

// Global crawler instance (in production, you'd use a job queue)
let activeCrawler = null;

// POST /api/crawler/start - Start crawling from a seed URL
router.post('/start', async (req, res) => {
  try {
    const { seedUrl, options = {} } = req.body;
    
    if (!seedUrl) {
      return res.status(400).json({
        success: false,
        error: 'Seed URL is required'
      });
    }

    // Validate it's a Google Doc URL
    if (!seedUrl.includes('docs.google.com/document/d/')) {
      return res.status(400).json({
        success: false,
        error: 'Must be a Google Docs URL'
      });
    }

    // Check if crawler is already running
    if (activeCrawler) {
      return res.status(409).json({
        success: false,
        error: 'Crawler is already running',
        stats: activeCrawler.getCrawlStats()
      });
    }

    console.log(`🚀 Starting Google Docs crawl from: ${seedUrl}`);

    // Create new crawler instance
    activeCrawler = new GoogleDocsCrawler({
      maxDepth: options.maxDepth || 3,
      maxDocuments: options.maxDocuments || 25
    });

    // Start crawling (don't await - run in background)
    const crawlPromise = activeCrawler.crawlFromSeed(seedUrl, options);
    
    // Handle completion
    crawlPromise
      .then(results => {
        console.log('✅ Crawl completed:', results.crawlSummary);
        activeCrawler = null; // Reset global instance
      })
      .catch(error => {
        console.error('❌ Crawl failed:', error);
        activeCrawler = null; // Reset global instance
      });

    res.json({
      success: true,
      message: 'Crawl started successfully',
      crawlId: Date.now(),
      settings: {
        seedUrl,
        maxDepth: options.maxDepth || 3,
        maxDocuments: options.maxDocuments || 25
      }
    });

  } catch (error) {
    console.error('❌ Crawler start error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to start crawler',
      message: error.message
    });
  }
});

// GET /api/crawler/status - Get current crawl status
router.get('/status', (req, res) => {
  if (!activeCrawler) {
    return res.json({
      success: true,
      status: 'idle',
      message: 'No active crawl'
    });
  }

  const stats = activeCrawler.getCrawlStats();
  
  res.json({
    success: true,
    status: stats.isActive ? 'running' : 'completed',
    stats: {
      documentsProcessed: stats.documentsProcessed,
      urlsVisited: stats.urlsVisited,
      pendingUrls: stats.pendingUrls,
      errorCount: stats.errorCount,
      isActive: stats.isActive
    }
  });
});

// POST /api/crawler/stop - Stop the current crawl
router.post('/stop', (req, res) => {
  if (!activeCrawler) {
    return res.json({
      success: false,
      message: 'No active crawl to stop'
    });
  }

  // Clear the crawler (in a real implementation, you'd have proper cancellation)
  const finalStats = activeCrawler.getCrawlStats();
  activeCrawler = null;

  res.json({
    success: true,
    message: 'Crawl stopped',
    finalStats
  });
});

// GET /api/crawler/results - Get recent crawl results
router.get('/results', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 20;
    
    // Get recent crawled content with metadata
    const { executeQuery } = require('../config/database');
    
    const results = await executeQuery(`
      SELECT 
        cs.id,
        cs.url,
        cs.title,
        cs.content_type,
        cs.scraped_at,
        cs.metadata,
        ccm.crawl_depth,
        ccm.parent_url,
        ccm.discovered_at,
        ccm.content_length
      FROM content_sources cs
      LEFT JOIN content_crawl_metadata ccm ON cs.id = ccm.content_id
      WHERE cs.url LIKE '%docs.google.com%'
      ORDER BY cs.scraped_at DESC
      LIMIT $1
    `, [limit]);

    const summary = await executeQuery(`
      SELECT 
        COUNT(*) as total_google_docs,
        AVG(ccm.content_length) as avg_content_length,
        MAX(ccm.crawl_depth) as max_depth_crawled,
        COUNT(DISTINCT ccm.parent_url) as unique_parent_docs
      FROM content_sources cs
      LEFT JOIN content_crawl_metadata ccm ON cs.id = ccm.content_id
      WHERE cs.url LIKE '%docs.google.com%'
    `);

    res.json({
      success: true,
      results: results.map(row => ({
        id: row.id,
        url: row.url,
        title: row.title,
        contentType: row.content_type,
        scrapedAt: row.scraped_at,
        crawlDepth: row.crawl_depth,
        parentUrl: row.parent_url,
        discoveredAt: row.discovered_at,
        contentLength: row.content_length,
        concepts: row.metadata?.concepts || [],
        keyTerms: row.metadata?.keyTerms || []
      })),
      summary: summary[0] || {
        total_google_docs: 0,
        avg_content_length: 0,
        max_depth_crawled: 0,
        unique_parent_docs: 0
      }
    });

  } catch (error) {
    console.error('❌ Error fetching crawl results:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch crawl results',
      message: error.message
    });
  }
});

// POST /api/crawler/single - Crawl a single document (no recursion)
router.post('/single', async (req, res) => {
  try {
    const { url } = req.body;
    
    if (!url) {
      return res.status(400).json({
        success: false,
        error: 'URL is required'
      });
    }

    if (!url.includes('docs.google.com/document/d/')) {
      return res.status(400).json({
        success: false,
        error: 'Must be a Google Docs URL'
      });
    }

    console.log(`📄 Scraping single Google Doc: ${url}`);

    // Create a temporary crawler for single document
    const crawler = new GoogleDocsCrawler({ maxDepth: 0, maxDocuments: 1 });
    const result = await crawler.scrapeGoogleDoc(url, 0, null);

    if (result) {
      res.json({
        success: true,
        message: 'Document scraped successfully',
        result: {
          id: result.id,
          title: result.title,
          contentLength: result.contentLength,
          concepts: result.concepts,
          keyTerms: result.keyTerms,
          difficulty: result.difficulty,
          url: result.url
        }
      });
    } else {
      res.status(400).json({
        success: false,
        message: 'Document had insufficient content to process'
      });
    }

  } catch (error) {
    console.error('❌ Single document scrape error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to scrape document',
      message: error.message
    });
  }
});

module.exports = router;
