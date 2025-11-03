const BaseService = require('../base/BaseService');
const axios = require('axios');
const cheerio = require('cheerio');
const natural = require('natural');
const nlp = require('compromise');

/**
 * Google Docs Crawler Service
 * Handles crawling and processing of Google Docs content
 */
class GoogleDocsCrawler extends BaseService {
  constructor(options = {}) {
    super();
    this.maxDepth = options.maxDepth || 5;
    this.maxDocuments = options.maxDocuments || 50;
    this.crawlStats = {
      documentsProcessed: 0,
      urlsVisited: 0,
      pendingUrls: 0,
      errorCount: 0,
      isActive: false
    };
    this.visitedUrls = new Set();
    this.pendingUrls = [];
  }

  /**
   * Start crawling from a seed URL
   */
  async crawlFromSeed(seedUrl, options = {}) {
    this.crawlStats.isActive = true;
    this.crawlStats.documentsProcessed = 0;
    this.crawlStats.urlsVisited = 0;
    this.crawlStats.errorCount = 0;
    
    try {
      console.log(`🚀 Starting crawl from seed: ${seedUrl}`);
      
      // Add seed URL to pending queue
      this.pendingUrls.push({ url: seedUrl, depth: 0, parentUrl: null });
      
      const results = [];
      
      while (this.pendingUrls.length > 0 && this.crawlStats.documentsProcessed < this.maxDocuments) {
        const { url, depth, parentUrl } = this.pendingUrls.shift();
        
        if (this.visitedUrls.has(url) || depth > this.maxDepth) {
          continue;
        }
        
        try {
          const result = await this.scrapeGoogleDoc(url, depth, parentUrl);
          if (result) {
            results.push(result);
            this.crawlStats.documentsProcessed++;
          }
          this.crawlStats.urlsVisited++;
          
        } catch (error) {
          console.error(`❌ Error processing ${url}:`, error.message);
          this.crawlStats.errorCount++;
        }
        
        // Small delay to be respectful
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      
      this.crawlStats.isActive = false;
      
      return {
        success: true,
        documentsProcessed: results.length,
        crawlSummary: {
          totalDocuments: results.length,
          totalUrls: this.crawlStats.urlsVisited,
          errors: this.crawlStats.errorCount,
          maxDepthReached: Math.max(...results.map(r => r.crawlDepth || 0))
        },
        results
      };
      
    } catch (error) {
      this.crawlStats.isActive = false;
      throw error;
    }
  }

  /**
   * Scrape a single Google Doc
   */
  async scrapeGoogleDoc(url, depth = 0, parentUrl = null) {
    if (this.visitedUrls.has(url)) {
      return null;
    }
    
    this.visitedUrls.add(url);
    
    try {
      console.log(`📄 Scraping Google Doc (depth ${depth}): ${url}`);
      
      // Convert to published format for scraping
      const publishedUrl = this.convertToPublishedUrl(url);
      
      const response = await axios.get(publishedUrl, {
        timeout: 30000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; EducationBot/1.0)'
        }
      });
      
      const $ = cheerio.load(response.data);
      
      // Extract content
      const title = this.extractTitle($);
      const content = this.extractContent($);
      const links = this.extractLinks($, url, depth);
      
      if (!content || content.length < 100) {
        console.log(`⚠️ Skipping document with insufficient content: ${title}`);
        return null;
      }
      
      // Process content with NLP
      const processedContent = await this.processContent(content, title);
      
      // Store in database
      const storedContent = await this.storeContent({
        url: url,
        title: title,
        content: content,
        ...processedContent,
        crawlDepth: depth,
        parentUrl: parentUrl
      });
      
      // Add discovered links to pending queue
      if (depth < this.maxDepth) {
        links.forEach(link => {
          if (!this.visitedUrls.has(link)) {
            this.pendingUrls.push({ url: link, depth: depth + 1, parentUrl: url });
          }
        });
      }
      
      return storedContent;
      
    } catch (error) {
      console.error(`❌ Error scraping ${url}:`, error.message);
      throw error;
    }
  }

  /**
   * Convert Google Docs URL to published format
   */
  convertToPublishedUrl(url) {
    const docIdMatch = url.match(/\/document\/d\/([a-zA-Z0-9-_]+)/);
    if (docIdMatch) {
      const docId = docIdMatch[1];
      return `https://docs.google.com/document/d/${docId}/pub`;
    }
    return url;
  }

  /**
   * Extract title from Google Doc
   */
  extractTitle($) {
    // Try multiple selectors for title
    let title = $('title').text();
    if (!title || title === 'Google Docs') {
      title = $('h1').first().text();
    }
    if (!title) {
      title = $('.doc-title').text();
    }
    return title.trim() || 'Untitled Document';
  }

  /**
   * Extract main content from Google Doc
   */
  extractContent($) {
    // Remove script and style elements
    $('script, style, nav, header, footer').remove();
    
    // Get main content area
    let content = '';
    
    // Try different content selectors
    const contentSelectors = [
      '.doc-content',
      '#contents',
      '.kix-page-content-wrap',
      'body'
    ];
    
    for (const selector of contentSelectors) {
      const element = $(selector);
      if (element.length > 0) {
        content = element.text();
        break;
      }
    }
    
    // Clean up the content
    return content
      .replace(/\s+/g, ' ')
      .replace(/\n\s*\n/g, '\n')
      .trim();
  }

  /**
   * Extract links to other Google Docs
   */
  extractLinks($, currentUrl, currentDepth) {
    const links = [];
    
    $('a[href*="docs.google.com/document"]').each((i, element) => {
      const href = $(element).attr('href');
      if (href && href !== currentUrl) {
        // Clean up the URL
        const cleanUrl = href.split('?')[0].split('#')[0];
        if (cleanUrl.includes('/document/d/')) {
          links.push(cleanUrl);
        }
      }
    });
    
    return [...new Set(links)]; // Remove duplicates
  }

  /**
   * Process content with NLP
   */
  async processContent(content, title) {
    try {
      // Extract key concepts using compromise
      const doc = nlp(content);
      
      // Extract nouns and noun phrases as potential concepts
      const nouns = doc.nouns().out('array');
      const concepts = [...new Set(nouns)]
        .filter(concept => concept.length > 2)
        .slice(0, 20);
      
      // Extract key terms using TF-IDF
      const sentences = content.split(/[.!?]+/);
      const keyTerms = this.extractKeyTerms(sentences);
      
      // Estimate difficulty based on vocabulary complexity
      const difficulty = this.estimateDifficulty(content);
      
      return {
        concepts,
        keyTerms,
        difficulty,
        contentLength: content.length,
        wordCount: content.split(/\s+/).length
      };
      
    } catch (error) {
      console.error('❌ Error processing content:', error);
      return {
        concepts: [],
        keyTerms: [],
        difficulty: 'unknown',
        contentLength: content.length,
        wordCount: content.split(/\s+/).length
      };
    }
  }

  /**
   * Extract key terms using simple frequency analysis
   */
  extractKeyTerms(sentences) {
    const termFreq = {};
    const stopWords = new Set(['the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'is', 'are', 'was', 'were', 'be', 'been', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might', 'must', 'can', 'this', 'that', 'these', 'those']);
    
    sentences.forEach(sentence => {
      const words = sentence.toLowerCase().match(/\b\w+\b/g) || [];
      words.forEach(word => {
        if (word.length > 3 && !stopWords.has(word)) {
          termFreq[word] = (termFreq[word] || 0) + 1;
        }
      });
    });
    
    return Object.entries(termFreq)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 10)
      .map(([term]) => term);
  }

  /**
   * Estimate content difficulty
   */
  estimateDifficulty(content) {
    const words = content.split(/\s+/);
    const avgWordLength = words.reduce((sum, word) => sum + word.length, 0) / words.length;
    const sentences = content.split(/[.!?]+/).length;
    const avgSentenceLength = words.length / sentences;
    
    if (avgWordLength > 6 || avgSentenceLength > 20) {
      return 'advanced';
    } else if (avgWordLength > 4.5 || avgSentenceLength > 15) {
      return 'intermediate';
    } else {
      return 'beginner';
    }
  }

  /**
   * Store content in database
   */
  async storeContent(contentData) {
    try {
      const { executeQuery } = require('../../config/database');
      
      // Insert into content_sources table
      const insertResult = await executeQuery(`
        INSERT INTO content_sources (url, title, content, content_type, scraped_at, metadata)
        VALUES ($1, $2, $3, $4, NOW(), $5)
        ON CONFLICT (url) DO UPDATE SET
          title = EXCLUDED.title,
          content = EXCLUDED.content,
          scraped_at = NOW(),
          metadata = EXCLUDED.metadata
        RETURNING id
      `, [
        contentData.url,
        contentData.title,
        contentData.content,
        'google_doc',
        JSON.stringify({
          concepts: contentData.concepts,
          keyTerms: contentData.keyTerms,
          difficulty: contentData.difficulty,
          wordCount: contentData.wordCount
        })
      ]);
      
      const contentId = insertResult[0].id;
      
      // Insert crawl metadata
      await executeQuery(`
        INSERT INTO content_crawl_metadata (content_id, crawl_depth, parent_url, discovered_at, content_length)
        VALUES ($1, $2, $3, NOW(), $4)
        ON CONFLICT (content_id) DO UPDATE SET
          crawl_depth = EXCLUDED.crawl_depth,
          parent_url = EXCLUDED.parent_url,
          discovered_at = NOW(),
          content_length = EXCLUDED.content_length
      `, [
        contentId,
        contentData.crawlDepth,
        contentData.parentUrl,
        contentData.contentLength
      ]);
      
      return {
        id: contentId,
        ...contentData
      };
      
    } catch (error) {
      console.error('❌ Error storing content:', error);
      throw error;
    }
  }

  /**
   * Get crawl statistics
   */
  getCrawlStats() {
    return {
      ...this.crawlStats,
      pendingUrls: this.pendingUrls.length
    };
  }
}

module.exports = { GoogleDocsCrawler };