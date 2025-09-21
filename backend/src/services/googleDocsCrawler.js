const axios = require('axios');
const cheerio = require('cheerio');
// Note: ContentService should be injected as dependency instead of direct import
const { executeQuery } = require('../config/database');

/**
 * Google Docs Crawler Service
 * Automatically discovers and scrapes interconnected Google Docs
 */

class GoogleDocsCrawler {
  constructor(options = {}) {
    this.maxDepth = options.maxDepth || 5;
    this.maxDocuments = options.maxDocuments || 50;
    this.visitedUrls = new Set();
    this.pendingUrls = [];
    this.scrapedCount = 0;
    this.errors = [];
    this.crawlStartTime = null;
  }

  /**
   * Start crawling from a seed Google Doc URL
   */
  async crawlFromSeed(seedUrl, options = {}) {
    console.log(`🕷️ Starting Google Docs crawl from: ${seedUrl}`);
    
    this.crawlStartTime = new Date();
    this.resetCrawlState();
    
    // Add seed URL to pending queue
    this.pendingUrls.push({
      url: this.normalizeGoogleDocUrl(seedUrl),
      depth: 0,
      parentUrl: null
    });

    const results = [];
    
    try {
      while (this.pendingUrls.length > 0 && this.scrapedCount < this.maxDocuments) {
        const { url, depth, parentUrl } = this.pendingUrls.shift();
        
        // Skip if already visited or too deep
        if (this.visitedUrls.has(url) || depth > this.maxDepth) {
          continue;
        }

        console.log(`📄 Processing doc ${this.scrapedCount + 1}: ${url} (depth: ${depth})`);
        
        try {
          // Scrape the document
          const docResult = await this.scrapeGoogleDoc(url, depth, parentUrl);
          if (docResult) {
            results.push(docResult);
            this.scrapedCount++;
            
            // Extract and queue linked documents
            const linkedDocs = await this.extractLinkedGoogleDocs(url);
            this.queueLinkedDocuments(linkedDocs, depth + 1, url);
          }
          
        } catch (error) {
          console.error(`❌ Failed to scrape ${url}:`, error.message);
          this.errors.push({
            url,
            depth,
            parentUrl,
            error: error.message,
            timestamp: new Date()
          });
        }

        // Small delay to be respectful
        await this.delay(1000);
      }

      console.log(`✅ Crawl completed: ${this.scrapedCount} documents processed`);
      
      return {
        success: true,
        crawlSummary: {
          documentsProcessed: this.scrapedCount,
          totalUrls: this.visitedUrls.size,
          errors: this.errors.length,
          crawlDuration: Date.now() - this.crawlStartTime.getTime(),
          maxDepthReached: Math.max(...results.map(r => r.depth)),
        },
        results,
        errors: this.errors
      };
      
    } catch (error) {
      console.error('❌ Crawl failed:', error);
      throw error;
    }
  }

  /**
   * Scrape a single Google Doc and process it through our content pipeline
   */
  async scrapeGoogleDoc(url, depth, parentUrl) {
    // Mark as visited
    this.visitedUrls.add(url);

    try {
      // Convert to exportable format for better content extraction
      const exportUrl = this.convertToExportUrl(url);
      
      console.log(`🔍 Fetching content from: ${exportUrl}`);
      
      // Fetch the document
      const response = await axios.get(exportUrl, {
        timeout: 30000,
        headers: {
          'User-Agent': 'EducationAssistantBot/1.0 (+https://example.com)'
        },
        maxContentLength: 5 * 1024 * 1024, // 5MB limit
      });

      const html = response.data;
      const $ = cheerio.load(html);
      
      // Extract title
      const title = $('title').first().text().trim() || 
                   $('.doc-title').first().text().trim() ||
                   `Google Doc - Depth ${depth}`;

      // Extract clean text content
      const textContent = this.extractCleanText($);
      
      if (textContent.length < 100) {
        console.log(`⚠️ Skipping ${url} - insufficient content (${textContent.length} chars)`);
        return null;
      }

      console.log(`📝 Extracted ${textContent.length} characters from: ${title}`);

      // Create content result from already extracted data
      const contentResult = {
        title: title,
        content: textContent.substring(0, 5000),
        url: url,
        id: `doc_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
      };
      
      // Store additional metadata about the crawl
      await this.storeCrawlMetadata(contentResult.id, {
        crawlDepth: depth,
        parentUrl,
        discoveredAt: new Date(),
        title,
        contentLength: textContent.length
      });

      return {
        id: contentResult.id,
        url,
        title,
        depth,
        parentUrl,
        contentLength: textContent.length,
        concepts: contentResult.concepts,
        keyTerms: contentResult.keyTerms,
        difficulty: contentResult.difficulty,
        relationships: contentResult.relationships || 0
      };

    } catch (error) {
      console.error(`❌ Error scraping Google Doc ${url}:`, error.message);
      throw error;
    }
  }

  /**
   * Extract Google Docs links from a document
   */
  async extractLinkedGoogleDocs(url) {
    try {
      const exportUrl = this.convertToExportUrl(url);
      const response = await axios.get(exportUrl, {
        timeout: 15000,
        headers: {
          'User-Agent': 'EducationAssistantBot/1.0 (+https://example.com)'
        }
      });

      const $ = cheerio.load(response.data);
      const linkedDocs = new Set();

      // Find all links that point to Google Docs
      $('a[href*="docs.google.com"]').each((i, element) => {
        const href = $(element).attr('href');
        if (href && this.isGoogleDocUrl(href)) {
          const normalizedUrl = this.normalizeGoogleDocUrl(href);
          linkedDocs.add(normalizedUrl);
        }
      });

      // Also check for direct Google Docs URLs in text content
      const textContent = $('body').text();
      const urlRegex = /https:\/\/docs\.google\.com\/document\/d\/[a-zA-Z0-9-_]+/g;
      const matches = textContent.match(urlRegex) || [];
      
      matches.forEach(match => {
        const normalizedUrl = this.normalizeGoogleDocUrl(match);
        linkedDocs.add(normalizedUrl);
      });

      const uniqueLinks = Array.from(linkedDocs);
      console.log(`🔗 Found ${uniqueLinks.length} linked Google Docs in ${url}`);
      
      return uniqueLinks;

    } catch (error) {
      console.error(`❌ Error extracting links from ${url}:`, error.message);
      return [];
    }
  }

  /**
   * Queue discovered documents for processing
   */
  queueLinkedDocuments(linkedUrls, depth, parentUrl) {
    linkedUrls.forEach(url => {
      if (!this.visitedUrls.has(url) && depth <= this.maxDepth) {
        this.pendingUrls.push({
          url,
          depth,
          parentUrl
        });
      }
    });

    console.log(`📋 Queued ${linkedUrls.length} documents at depth ${depth}`);
  }

  /**
   * Store crawl-specific metadata
   */
  async storeCrawlMetadata(contentId, metadata) {
    try {
      await executeQuery(
        `INSERT INTO content_crawl_metadata 
         (content_id, crawl_depth, parent_url, discovered_at, title, content_length) 
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (content_id) DO UPDATE SET
         crawl_depth = EXCLUDED.crawl_depth,
         parent_url = EXCLUDED.parent_url,
         discovered_at = EXCLUDED.discovered_at`,
        [
          contentId, 
          metadata.crawlDepth, 
          metadata.parentUrl, 
          metadata.discoveredAt,
          metadata.title,
          metadata.contentLength
        ]
      );
    } catch (error) {
      // Create table if it doesn't exist
      if (error.message.includes('does not exist')) {
        await this.createCrawlMetadataTable();
        // Retry the insert
        await this.storeCrawlMetadata(contentId, metadata);
      } else {
        console.warn('Failed to store crawl metadata:', error.message);
      }
    }
  }

  /**
   * Create the crawl metadata table
   */
  async createCrawlMetadataTable() {
    await executeQuery(`
      CREATE TABLE IF NOT EXISTS content_crawl_metadata (
        id SERIAL PRIMARY KEY,
        content_id INTEGER REFERENCES content_sources(id) ON DELETE CASCADE,
        crawl_depth INTEGER,
        parent_url TEXT,
        discovered_at TIMESTAMP DEFAULT NOW(),
        title TEXT,
        content_length INTEGER,
        created_at TIMESTAMP DEFAULT NOW(),
        UNIQUE(content_id)
      );
      CREATE INDEX IF NOT EXISTS idx_crawl_metadata_depth ON content_crawl_metadata(crawl_depth);
    `);
  }

  /**
   * Utility functions
   */
  normalizeGoogleDocUrl(url) {
    // Extract document ID and create a consistent format
    const match = url.match(/\/document\/d\/([a-zA-Z0-9-_]+)/);
    if (match) {
      return `https://docs.google.com/document/d/${match[1]}/preview`;
    }
    return url;
  }

  convertToExportUrl(url) {
    // Convert to HTML export format for better scraping
    const match = url.match(/\/document\/d\/([a-zA-Z0-9-_]+)/);
    if (match) {
      return `https://docs.google.com/document/d/${match[1]}/export?format=html`;
    }
    return url;
  }

  isGoogleDocUrl(url) {
    return url.includes('docs.google.com/document/d/') && 
           url.match(/\/document\/d\/[a-zA-Z0-9-_]+/);
  }

  extractCleanText($) {
    // Remove scripts, styles, and navigation
    $('script, style, nav, header, footer').remove();
    
    // Get main content
    let content = $('body').text() || $('.doc-content').text() || $('main').text();
    
    // Clean up whitespace
    return content.replace(/\s+/g, ' ').trim();
  }

  resetCrawlState() {
    this.visitedUrls.clear();
    this.pendingUrls = [];
    this.scrapedCount = 0;
    this.errors = [];
  }

  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Get crawl statistics
   */
  getCrawlStats() {
    return {
      documentsProcessed: this.scrapedCount,
      urlsVisited: this.visitedUrls.size,
      pendingUrls: this.pendingUrls.length,
      errorCount: this.errors.length,
      isActive: this.pendingUrls.length > 0
    };
  }
}

module.exports = { GoogleDocsCrawler };
