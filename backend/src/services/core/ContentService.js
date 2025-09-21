const BaseService = require('../base/BaseService');
const Joi = require('joi');
const axios = require('axios');
const cheerio = require('cheerio');
const crypto = require('crypto');
const natural = require('natural');
const nlp = require('compromise');

/**
 * Unified Content Service
 * Handles scraping, processing, storage, and quality assessment of educational content
 */
class ContentService extends BaseService {
  constructor(contentRepository, cacheService, logger, config, eventEmitter) {
    super(logger, config, eventEmitter);
    
    this.contentRepo = contentRepository;
    this.cache = cacheService;
    
    // Configuration
    this.scrapingTimeout = config.get('content.scrapingTimeout', 30000);
    this.maxContentSize = config.get('content.maxContentSize', 1024 * 1024); // 1MB
    this.userAgent = config.get('content.userAgent', 'EducationAssistantBot/1.0');
    this.minContentLength = config.get('content.minContentLength', 100);
    this.maxRetries = config.get('content.maxRetries', 3);
    this.rateLimitDelay = config.get('content.rateLimitDelay', 1000);
    
    // Content quality thresholds
    this.qualityThresholds = {
      minTextLength: 200,
      maxTextLength: 50000,
      minSentences: 3,
      maxComplexityRatio: 0.4,
      minEducationalKeywords: 1
    };
    
    // Educational keywords for content classification
    this.educationalKeywords = [
      'algorithm', 'method', 'theory', 'concept', 'principle', 'technique',
      'approach', 'model', 'framework', 'system', 'process', 'strategy',
      'learning', 'analysis', 'development', 'implementation', 'solution',
      'tutorial', 'guide', 'course', 'lesson', 'chapter', 'introduction',
      'advanced', 'beginner', 'intermediate', 'fundamentals', 'basics'
    ];
    
    // Content deduplication cache
    this.contentHashes = new Map();
    this.processingQueue = new Set();
  }

  /**
   * Initialize the service
   */
  async onInitialize() {
    // Load existing content hashes for deduplication
    await this.loadContentHashes();
    
    this.logger.info('ContentService initialized successfully');
  }

  /**
   * Scrape and process content from URL
   */
  async scrapeContent(url, options = {}) {
    const schema = Joi.object({
      url: Joi.string().uri().required(),
      options: Joi.object({
        forceRefresh: Joi.boolean().default(false),
        skipQualityCheck: Joi.boolean().default(false),
        customHeaders: Joi.object().default({}),
        followRedirects: Joi.boolean().default(true)
      }).default({})
    });

    const { url: validUrl, options: validOptions } = 
      this.validateInput({ url, options }, schema);

    return this.execute('scrapeContent', async () => {
      // Check if already processing
      if (this.processingQueue.has(validUrl)) {
        throw new Error('Content is already being processed');
      }

      this.processingQueue.add(validUrl);
      
      try {
        // Check for existing content unless force refresh
        if (!validOptions.forceRefresh) {
          const existing = await this.contentRepo.findByUrl(validUrl);
          if (existing && this.isContentFresh(existing)) {
            this.logger.debug(`Returning existing content for: ${validUrl}`);
            return this.formatContentResponse(existing);
          }
        }

        // Scrape the content
        const scrapedData = await this.performScraping(validUrl, validOptions);
        
        // Process and analyze content
        const processedContent = await this.processScrapedContent(scrapedData, validOptions);
        
        // Store content and create relationships
        const contentId = await this.storeContent(processedContent);
        
        // Create knowledge graph relationships
        await this.createKnowledgeGraphRelationships(contentId, processedContent);
        
        this.emitEvent('content.scraped', {
          url: validUrl,
          contentId,
          quality: processedContent.qualityScore
        });

        return this.formatContentResponse(processedContent, contentId);
        
      } finally {
        this.processingQueue.delete(validUrl);
      }
    }, { url: validUrl });
  }

  /**
   * Perform the actual web scraping
   */
  async performScraping(url, options) {
    return this.retry(async () => {
      this.logger.debug(`Scraping content from: ${url}`);
      
      const response = await axios.get(url, {
        timeout: this.scrapingTimeout,
        maxContentLength: this.maxContentSize,
        maxRedirects: options.followRedirects ? 5 : 0,
        headers: {
          'User-Agent': this.userAgent,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.5',
          'Accept-Encoding': 'gzip, deflate',
          'Connection': 'keep-alive',
          ...options.customHeaders
        }
      });

      if (response.status !== 200) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const html = response.data;
      const $ = cheerio.load(html);
      
      // Extract basic metadata
      const title = this.extractTitle($);
      const description = this.extractDescription($);
      const text = this.extractVisibleText($);
      
      // Validate minimum content requirements
      if (text.length < this.minContentLength) {
        throw new Error(`Content too short: ${text.length} characters`);
      }

      this.logger.debug(`Extracted ${text.length} characters from: ${url}`);

      return {
        url,
        title,
        description,
        text,
        html,
        metadata: {
          contentLength: text.length,
          scrapedAt: new Date().toISOString(),
          responseHeaders: response.headers,
          finalUrl: response.request.res.responseUrl || url
        }
      };
    }, {
      maxRetries: this.maxRetries,
      baseDelay: this.rateLimitDelay,
      retryCondition: (error) => {
        // Retry on network errors, timeouts, and 5xx errors
        return error.code === 'ECONNRESET' || 
               error.code === 'ETIMEDOUT' ||
               (error.response && error.response.status >= 500);
      }
    });
  }

  /**
   * Process scraped content with analysis and quality assessment
   */
  async processScrapedContent(scrapedData, options) {
    const { url, title, description, text, metadata } = scrapedData;
    
    // Calculate content hash for deduplication
    const contentHash = this.calculateContentHash(text);
    
    // Check for duplicate content
    if (!options.forceRefresh && this.contentHashes.has(contentHash)) {
      const existingUrl = this.contentHashes.get(contentHash);
      this.logger.info(`Duplicate content detected. Original: ${existingUrl}, Current: ${url}`);
    }
    
    // Analyze content
    const analysis = await this.analyzeContent(text, title, description);
    
    // Assess content quality
    const qualityAssessment = this.assessContentQuality(text, analysis, options.skipQualityCheck);
    
    // Classify content type and difficulty
    const contentType = this.classifyContentType(url, title, text);
    const difficulty = this.assessDifficulty(text, analysis);
    
    return {
      url,
      title: title || url,
      description: description || '',
      text,
      contentHash,
      contentType,
      difficulty,
      qualityScore: qualityAssessment.score,
      qualityIssues: qualityAssessment.issues,
      analysis,
      metadata: {
        ...metadata,
        processedAt: new Date().toISOString(),
        qualityPassed: qualityAssessment.passed
      }
    };
  }

  /**
   * Analyze content to extract concepts, keywords, and structure
   */
  async analyzeContent(text, title = '', description = '') {
    // Extract concepts using NLP
    const concepts = this.extractConcepts(text);
    
    // Extract key terms using TF-IDF
    const keyTerms = this.extractKeyTerms(text);
    
    // Analyze text structure
    const structure = this.analyzeTextStructure(text);
    
    // Detect educational indicators
    const educationalIndicators = this.detectEducationalIndicators(text, title, description);
    
    // Extract topics and categories
    const topicSuggestions = this.suggestTopics(text, concepts, keyTerms);
    
    return {
      concepts,
      keyTerms,
      structure,
      educationalIndicators,
      topicSuggestions,
      language: this.detectLanguage(text),
      readabilityScore: this.calculateReadabilityScore(text)
    };
  }

  /**
   * Extract educational concepts from text
   */
  extractConcepts(text) {
    const doc = nlp(text);
    
    // Extract proper nouns (potential topics)
    const properNouns = doc.nouns().toTitleCase().out('array')
      .filter(noun => noun.length > 3 && noun.length < 30)
      .slice(0, 20);
    
    // Extract technical terms and concepts
    const concepts = new Set();
    const sentences = natural.SentenceTokenizer.prototype.tokenize(text);
    
    // Look for educational patterns
    sentences.slice(0, 10).forEach(sentence => {
      const words = natural.WordTokenizer.prototype.tokenize(sentence.toLowerCase());
      
      this.educationalKeywords.forEach(keyword => {
        if (words.includes(keyword)) {
          // Extract phrases around educational keywords
          const keywordIndex = words.indexOf(keyword);
          for (let i = Math.max(0, keywordIndex - 2); i <= Math.min(words.length - 2, keywordIndex + 1); i++) {
            const phrase = words.slice(i, i + 2).join(' ');
            if (phrase.includes(keyword) && phrase.length > 5) {
              concepts.add(phrase);
            }
          }
        }
      });
    });
    
    return {
      properNouns: [...new Set(properNouns)],
      technicalTerms: [...concepts].slice(0, 10),
      namedEntities: this.extractNamedEntities(text)
    };
  }

  /**
   * Extract key terms using TF-IDF analysis
   */
  extractKeyTerms(text) {
    const tokens = natural.WordTokenizer.prototype.tokenize(text.toLowerCase());
    const filteredTokens = tokens.filter(token => 
      token.length > 3 && 
      !natural.stopwords.includes(token) &&
      /^[a-zA-Z]+$/.test(token)
    );
    
    // Calculate term frequency
    const frequency = {};
    filteredTokens.forEach(token => {
      frequency[token] = (frequency[token] || 0) + 1;
    });
    
    // Return top terms by frequency
    return Object.entries(frequency)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 15)
      .map(([term, freq]) => ({ 
        term, 
        frequency: freq,
        score: freq / filteredTokens.length 
      }));
  }

  /**
   * Analyze text structure and organization
   */
  analyzeTextStructure(text) {
    const sentences = natural.SentenceTokenizer.prototype.tokenize(text);
    const paragraphs = text.split(/\n\s*\n/).filter(p => p.trim().length > 0);
    const words = natural.WordTokenizer.prototype.tokenize(text);
    
    return {
      sentenceCount: sentences.length,
      paragraphCount: paragraphs.length,
      wordCount: words.length,
      avgSentenceLength: words.length / sentences.length,
      avgParagraphLength: sentences.length / paragraphs.length,
      hasHeadings: /^#{1,6}\s/.test(text) || /<h[1-6]>/i.test(text),
      hasList: /^\s*[-*+]\s/m.test(text) || /<[uo]l>/i.test(text),
      hasCodeBlocks: /```/.test(text) || /<code>/i.test(text)
    };
  }

  /**
   * Detect educational indicators in content
   */
  detectEducationalIndicators(text, title, description) {
    const fullText = `${title} ${description} ${text}`.toLowerCase();
    
    const indicators = {
      hasLearningObjectives: /learning objectives?|goals?|outcomes?/i.test(fullText),
      hasExamples: /example|for instance|such as|e\.g\./i.test(fullText),
      hasExercises: /exercise|practice|assignment|homework|quiz/i.test(fullText),
      hasStepByStep: /step \d+|first|second|third|next|then|finally/i.test(fullText),
      hasDefinitions: /definition|defined as|means that|refers to/i.test(fullText),
      hasReferences: /reference|bibliography|source|citation/i.test(fullText),
      educationalKeywordCount: this.educationalKeywords.filter(keyword => 
        fullText.includes(keyword)
      ).length
    };
    
    // Calculate educational score
    const score = Object.values(indicators).filter(Boolean).length / Object.keys(indicators).length;
    
    return {
      ...indicators,
      educationalScore: Math.round(score * 100) / 100
    };
  }

  /**
   * Suggest topics based on content analysis
   */
  suggestTopics(text, concepts, keyTerms) {
    const suggestions = new Set();
    
    // Add concepts as topic suggestions
    concepts.properNouns.forEach(noun => suggestions.add(noun));
    concepts.technicalTerms.forEach(term => suggestions.add(term));
    
    // Add high-frequency terms as suggestions
    keyTerms.slice(0, 5).forEach(term => suggestions.add(term.term));
    
    // Category-based suggestions
    const category = this.classifyContentCategory(text, concepts);
    if (category !== 'General') {
      suggestions.add(category);
    }
    
    return Array.from(suggestions).slice(0, 10);
  }

  /**
   * Assess content quality
   */
  assessContentQuality(text, analysis, skipCheck = false) {
    if (skipCheck) {
      return { score: 1.0, passed: true, issues: [] };
    }
    
    const issues = [];
    let score = 1.0;
    
    // Check text length
    if (text.length < this.qualityThresholds.minTextLength) {
      issues.push('Content too short');
      score -= 0.3;
    }
    
    if (text.length > this.qualityThresholds.maxTextLength) {
      issues.push('Content too long');
      score -= 0.1;
    }
    
    // Check sentence count
    if (analysis.structure.sentenceCount < this.qualityThresholds.minSentences) {
      issues.push('Too few sentences');
      score -= 0.2;
    }
    
    // Check readability
    if (analysis.readabilityScore < 0.3) {
      issues.push('Poor readability');
      score -= 0.2;
    }
    
    // Check educational value
    if (analysis.educationalIndicators.educationalScore < 0.2) {
      issues.push('Low educational value');
      score -= 0.3;
    }
    
    // Check for spam indicators
    const spamScore = this.detectSpamIndicators(text);
    if (spamScore > 0.5) {
      issues.push('Potential spam content');
      score -= 0.4;
    }
    
    score = Math.max(0, score);
    const passed = score >= 0.6 && issues.length === 0;
    
    return {
      score: Math.round(score * 100) / 100,
      passed,
      issues
    };
  }

  /**
   * Classify content type
   */
  classifyContentType(url, title, text) {
    const urlLower = url.toLowerCase();
    const titleLower = title.toLowerCase();
    const textSample = text.slice(0, 500).toLowerCase();
    
    // Video patterns
    if (/youtube\.com|youtu\.be|vimeo\.com|video/i.test(urlLower)) {
      return 'video';
    }
    
    // Document patterns
    if (/\.pdf($|\?)/i.test(urlLower) || /pdf/i.test(titleLower)) {
      return 'pdf';
    }
    
    // Course/tutorial patterns
    if (/course|tutorial|lesson|chapter/i.test(titleLower) || 
        /learn|study|guide|introduction/i.test(textSample)) {
      return 'course';
    }
    
    // Documentation patterns
    if (/docs|documentation|api|reference/i.test(urlLower) || 
        /documentation|reference|specification/i.test(titleLower)) {
      return 'documentation';
    }
    
    // Article patterns
    if (/article|blog|post|news/i.test(urlLower) || text.length > 2000) {
      return 'article';
    }
    
    return 'text';
  }

  /**
   * Assess content difficulty
   */
  assessDifficulty(text, analysis) {
    let difficulty = 1;
    
    // Sentence complexity
    if (analysis.structure.avgSentenceLength > 20) difficulty++;
    
    // Technical terms ratio
    const technicalRatio = analysis.concepts.technicalTerms.length / analysis.structure.wordCount;
    if (technicalRatio > 0.05) difficulty++;
    
    // Educational indicators
    if (analysis.educationalIndicators.educationalScore > 0.7) difficulty++;
    
    // Content length
    if (text.length > 5000) difficulty++;
    
    return Math.min(difficulty, 5);
  }

  /**
   * Store content in repository
   */
  async storeContent(processedContent) {
    const contentData = {
      url: processedContent.url,
      title: processedContent.title,
      description: processedContent.description,
      contentType: processedContent.contentType,
      difficulty: processedContent.difficulty,
      contentHash: processedContent.contentHash,
      qualityScore: processedContent.qualityScore,
      scrapedAt: new Date(),
      status: processedContent.qualityScore >= 0.6 ? 'processed' : 'low_quality',
      metadata: {
        ...processedContent.metadata,
        analysis: processedContent.analysis,
        qualityIssues: processedContent.qualityIssues
      }
    };

    const result = await this.contentRepo.upsert(contentData);
    
    // Update deduplication cache
    this.contentHashes.set(processedContent.contentHash, processedContent.url);
    
    return result.id;
  }

  /**
   * Create knowledge graph relationships
   */
  async createKnowledgeGraphRelationships(contentId, processedContent) {
    try {
      // Create content node in Neo4j
      await this.createContentNode(contentId, processedContent);
      
      // Create topic relationships
      await this.createTopicRelationships(contentId, processedContent);
      
      // Create inter-content relationships
      await this.createInterContentRelationships(contentId, processedContent);
      
      this.logger.debug(`Created knowledge graph relationships for content: ${contentId}`);
      
    } catch (error) {
      this.logger.error('Error creating knowledge graph relationships:', error);
      // Don't throw - content was still processed successfully
    }
  }

  /**
   * Create content node in Neo4j
   */
  async createContentNode(contentId, content) {
    const { executeNeo4jQuery } = require('../../config/database');
    
    await executeNeo4jQuery(
      `CREATE (c:Content {
        id: $contentId,
        url: $url,
        title: $title,
        difficulty: $difficulty,
        type: $contentType,
        qualityScore: $qualityScore,
        created: datetime(),
        conceptCount: $conceptCount,
        keyTermsCount: $keyTermsCount
      })`,
      { 
        contentId, 
        url: content.url,
        title: content.title, 
        difficulty: content.difficulty,
        contentType: content.contentType,
        qualityScore: content.qualityScore,
        conceptCount: content.analysis.concepts.properNouns.length,
        keyTermsCount: content.analysis.keyTerms.length
      }
    );
  }

  /**
   * Create topic relationships
   */
  async createTopicRelationships(contentId, content) {
    const { executeNeo4jQuery } = require('../../config/database');
    
    const allConcepts = [
      ...content.analysis.concepts.properNouns,
      ...content.analysis.concepts.technicalTerms,
      ...content.analysis.topicSuggestions
    ];
    
    let relationshipCount = 0;
    
    for (const concept of allConcepts.slice(0, 15)) {
      try {
        // Find exact matches
        const exactMatches = await executeNeo4jQuery(
          `MATCH (t:Topic)
           WHERE toLower(t.name) = toLower($concept)
           RETURN t`,
          { concept }
        );
        
        if (exactMatches.length > 0) {
          await executeNeo4jQuery(
            `MATCH (t:Topic), (c:Content { id: $contentId })
             WHERE toLower(t.name) = toLower($concept)
             MERGE (c)-[r:RELATES_TO]->(t)
             SET r.relevance = 0.9, r.strength = 1.0, r.type = 'exact_match', r.created = datetime()`,
            { concept, contentId }
          );
          relationshipCount++;
          continue;
        }
        
        // Find partial matches
        const partialMatches = await executeNeo4jQuery(
          `MATCH (t:Topic)
           WHERE toLower(t.name) CONTAINS toLower($concept) OR toLower($concept) CONTAINS toLower(t.name)
           RETURN t, 
                  CASE 
                    WHEN toLower(t.name) CONTAINS toLower($concept) THEN 0.7
                    ELSE 0.6
                  END as relevanceScore
           LIMIT 2`,
          { concept }
        );
        
        for (const match of partialMatches) {
          await executeNeo4jQuery(
            `MATCH (t:Topic { name: $topicName }), (c:Content { id: $contentId })
             MERGE (c)-[r:RELATES_TO]->(t)
             SET r.relevance = $relevance, r.strength = 0.7, r.type = 'partial_match', r.created = datetime()`,
            { topicName: match.t.name, contentId, relevance: match.relevanceScore }
          );
          relationshipCount++;
        }
        
      } catch (error) {
        continue; // Skip failed relationships
      }
    }
    
    this.logger.debug(`Created ${relationshipCount} topic relationships`);
  }

  /**
   * Create relationships between similar content
   */
  async createInterContentRelationships(contentId, content) {
    const { executeNeo4jQuery } = require('../../config/database');
    
    try {
      // Find content with similar concepts
      const conceptList = content.analysis.concepts.properNouns.slice(0, 5);
      
      for (const concept of conceptList) {
        const relatedContent = await executeNeo4jQuery(
          `MATCH (other:Content)-[r:RELATES_TO]-(t:Topic)
           WHERE other.id <> $contentId 
             AND (toLower(t.name) CONTAINS toLower($concept) 
                  OR toLower($concept) CONTAINS toLower(t.name))
           WITH other, count(r) as sharedTopics
           WHERE sharedTopics >= 2
           RETURN other
           LIMIT 3`,
          { contentId, concept }
        );
        
        // Create similarity relationships
        for (const related of relatedContent) {
          await executeNeo4jQuery(
            `MATCH (c1:Content { id: $contentId }), (c2:Content { id: $relatedId })
             MERGE (c1)-[r:SIMILAR_TO]-(c2)
             SET r.similarity = 0.6, r.sharedConcepts = 1, r.created = datetime()`,
            { contentId, relatedId: related.other.id }
          );
        }
      }
      
    } catch (error) {
      this.logger.warn('Inter-content relationship creation failed:', error.message);
    }
  }

  // Helper methods
  extractTitle($) {
    return $('title').first().text().trim() || 
           $('h1').first().text().trim() || 
           $('meta[property="og:title"]').attr('content') || '';
  }

  extractDescription($) {
    return $('meta[name="description"]').attr('content') || 
           $('meta[property="og:description"]').attr('content') || '';
  }

  extractVisibleText($) {
    // Remove unwanted elements
    ['script', 'style', 'noscript', 'iframe', 'svg', 'nav', 'footer', 'header'].forEach(tag => 
      $(tag).remove()
    );
    
    const text = $('body').text();
    return text.replace(/\s+/g, ' ').trim();
  }

  calculateContentHash(text) {
    return crypto.createHash('sha256').update(text).digest('hex');
  }

  extractNamedEntities(text) {
    // Simple named entity extraction
    const entities = [];
    const doc = nlp(text);
    
    // Extract people, places, organizations
    entities.push(...doc.people().out('array'));
    entities.push(...doc.places().out('array'));
    entities.push(...doc.organizations().out('array'));
    
    return [...new Set(entities)].slice(0, 10);
  }

  detectLanguage(text) {
    // Simple language detection based on common words
    const englishWords = ['the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of'];
    const words = text.toLowerCase().split(/\s+/).slice(0, 100);
    const englishCount = words.filter(word => englishWords.includes(word)).length;
    
    return englishCount > words.length * 0.1 ? 'en' : 'unknown';
  }

  calculateReadabilityScore(text) {
    // Simplified readability calculation
    const sentences = natural.SentenceTokenizer.prototype.tokenize(text);
    const words = natural.WordTokenizer.prototype.tokenize(text);
    const syllables = words.reduce((count, word) => count + this.countSyllables(word), 0);
    
    if (sentences.length === 0 || words.length === 0) return 0;
    
    // Flesch Reading Ease approximation
    const avgSentenceLength = words.length / sentences.length;
    const avgSyllablesPerWord = syllables / words.length;
    
    const score = 206.835 - (1.015 * avgSentenceLength) - (84.6 * avgSyllablesPerWord);
    return Math.max(0, Math.min(1, score / 100));
  }

  countSyllables(word) {
    // Simple syllable counting
    const cleanWord = word.toLowerCase().replace(/[^a-z]/g, '');
    if (cleanWord.length === 0) return 0;
    
    const vowelGroups = cleanWord.match(/[aeiouy]+/g) || [];
    let syllables = vowelGroups.length;
    
    // Adjust for silent 'e'
    if (cleanWord.endsWith('e') && syllables > 1) {
      syllables--;
    }
    
    return Math.max(syllables, 1);
  }

  detectSpamIndicators(text) {
    let spamScore = 0;
    
    // Check for excessive capitalization
    const capsRatio = (text.match(/[A-Z]/g) || []).length / text.length;
    if (capsRatio > 0.3) spamScore += 0.3;
    
    // Check for excessive punctuation
    const punctRatio = (text.match(/[!?]{2,}/g) || []).length / text.length;
    if (punctRatio > 0.01) spamScore += 0.2;
    
    // Check for promotional keywords
    const promoKeywords = ['buy now', 'click here', 'free', 'limited time', 'act now'];
    const promoCount = promoKeywords.filter(keyword => 
      text.toLowerCase().includes(keyword)
    ).length;
    spamScore += promoCount * 0.1;
    
    return Math.min(spamScore, 1);
  }

  classifyContentCategory(text, concepts) {
    const titleLower = text.slice(0, 200).toLowerCase();
    const allTerms = [
      ...concepts.properNouns.map(n => n.toLowerCase()),
      ...concepts.technicalTerms.map(t => t.toLowerCase())
    ].join(' ');
    
    // Technology categories
    if (/machine learning|ai|artificial intelligence|deep learning/.test(titleLower + ' ' + allTerms)) {
      return 'Artificial Intelligence';
    }
    if (/programming|software|coding|development|algorithm/.test(titleLower + ' ' + allTerms)) {
      return 'Computer Science';
    }
    if (/database|sql|data|analytics/.test(titleLower + ' ' + allTerms)) {
      return 'Data Science';
    }
    
    return 'General';
  }

  isContentFresh(content) {
    const ageHours = (Date.now() - new Date(content.scrapedAt).getTime()) / (1000 * 60 * 60);
    return ageHours < 24; // Consider content fresh for 24 hours
  }

  formatContentResponse(content, contentId = null) {
    return {
      id: contentId || content.id,
      url: content.url,
      title: content.title,
      description: content.description,
      contentType: content.contentType || content.content_type,
      difficulty: content.difficulty,
      qualityScore: content.qualityScore || content.quality_score,
      scrapedAt: content.scrapedAt || content.scraped_at,
      concepts: content.analysis?.concepts?.properNouns?.slice(0, 5) || [],
      keyTerms: content.analysis?.keyTerms?.slice(0, 5) || []
    };
  }

  async loadContentHashes() {
    try {
      const contents = await this.contentRepo.getAllHashes();
      contents.forEach(content => {
        this.contentHashes.set(content.contentHash, content.url);
      });
      this.logger.debug(`Loaded ${contents.length} content hashes for deduplication`);
    } catch (error) {
      this.logger.warn('Failed to load content hashes:', error.message);
    }
  }

  /**
   * Health check
   */
  async checkHealth() {
    try {
      // Test scraping capability with a simple request
      const testUrl = 'https://httpbin.org/status/200';
      await axios.get(testUrl, { timeout: 5000 });
      
      return {
        status: 'healthy',
        scrapingCapable: true,
        processingQueue: this.processingQueue.size,
        contentHashes: this.contentHashes.size
      };
    } catch (error) {
      return {
        status: 'degraded',
        scrapingCapable: false,
        error: error.message
      };
    }
  }

  /**
   * Cleanup resources
   */
  async onDispose() {
    this.processingQueue.clear();
    this.contentHashes.clear();
    this.logger.info('ContentService disposed');
  }
}

module.exports = ContentService;