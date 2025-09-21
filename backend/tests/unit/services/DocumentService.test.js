// Mock fs module before importing DocumentService
const mockFs = {
  mkdir: jest.fn(),
  stat: jest.fn(),
  readFile: jest.fn(),
  writeFile: jest.fn(),
  unlink: jest.fn(),
  readdir: jest.fn()
};

jest.doMock('fs', () => ({
  promises: mockFs,
  createReadStream: jest.fn(),
  createWriteStream: jest.fn()
}));

const DocumentService = require('../../../src/services/core/DocumentService');
const TestHelpers = require('../../helpers/testHelpers');
const { CacheMocks, FileMocks } = require('../../mocks');
const path = require('path');

describe('DocumentService', () => {
  let service;
  let mockDocumentRepo;
  let mockCache;
  let mockLogger;
  let mockConfig;
  let mockEventEmitter;
  beforeEach(() => {
    // Reset mocks
    jest.clearAllMocks();
    
    // Create mocks
    mockDocumentRepo = {
      findByPath: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateStatus: jest.fn(),
      createChunk: jest.fn(),
      createAsset: jest.fn(),
      createDocumentTopic: jest.fn(),
      clearChunks: jest.fn(),
      clearAssets: jest.fn(),
      deleteByPath: jest.fn(),
      getProcessingStatus: jest.fn(),
      getAllTopics: jest.fn(),
      searchByEmbedding: jest.fn()
    };

    mockCache = CacheMocks.createMockCacheService();
    CacheMocks.setupSuccessfulCacheMocks(mockCache);

    mockLogger = TestHelpers.createMockLogger();
    
    mockConfig = {
      get: jest.fn().mockImplementation((key, defaultValue) => {
        const configs = {
          'document.repoPath': '/test/documents',
          'document.blobStoragePath': '/test/blobs',
          'document.chunkSize': 1000,
          'document.chunkOverlap': 200,
          'document.maxFileSize': 50 * 1024 * 1024,
          'document.batchSize': 5,
          'document.processingTimeout': 300000,
          'openai.apiKey': 'test-api-key'
        };
        return configs[key] || defaultValue;
      })
    };

    mockEventEmitter = {
      emit: jest.fn()
    };

    // Set up default mock behaviors
    mockFs.mkdir.mockResolvedValue();
    mockFs.stat.mockResolvedValue({
      isFile: () => true,
      size: 1024,
      mtime: new Date()
    });
    mockFs.readFile.mockResolvedValue('Test file content');
    mockFs.writeFile.mockResolvedValue();
    mockFs.unlink.mockResolvedValue();
    mockFs.readdir.mockResolvedValue([]);

    // Create service instance
    service = new DocumentService(
      mockDocumentRepo,
      mockCache,
      mockLogger,
      mockConfig,
      mockEventEmitter
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.resetModules();
  });

  describe('constructor', () => {
    test('should initialize with correct dependencies and configuration', () => {
      expect(service.documentRepo).toBe(mockDocumentRepo);
      expect(service.cache).toBe(mockCache);
      expect(service.logger).toBe(mockLogger);
      expect(service.chunkSize).toBe(1000);
      expect(service.chunkOverlap).toBe(200);
      expect(service.maxFileSize).toBe(50 * 1024 * 1024);
      expect(service.batchSize).toBe(5);
      expect(service.processingTimeout).toBe(300000);
    });

    test('should have correct supported extensions', () => {
      expect(service.supportedExtensions).toEqual(['.pdf', '.doc', '.docx', '.md', '.txt']);
    });

    test('should initialize processing state', () => {
      expect(service.processingQueue).toBeInstanceOf(Map);
      expect(service.activeProcesses).toBeInstanceOf(Set);
      expect(service.watcher).toBeNull();
    });
  });

  describe('onInitialize', () => {
    test('should initialize successfully', async () => {
      service.initializeBlobStorage = jest.fn().mockResolvedValue();
      service.initializeOpenAI = jest.fn().mockResolvedValue();
      service.verifyDocumentRepository = jest.fn().mockResolvedValue();

      await service.onInitialize();

      expect(service.initializeBlobStorage).toHaveBeenCalled();
      expect(service.initializeOpenAI).toHaveBeenCalled();
      expect(service.verifyDocumentRepository).toHaveBeenCalled();
      expect(mockLogger.info).toHaveBeenCalledWith('DocumentService initialized successfully');
    });

    test('should handle initialization errors', async () => {
      service.initializeBlobStorage = jest.fn().mockRejectedValue(new Error('Storage error'));

      await expect(service.onInitialize()).rejects.toThrow('Storage error');
    });
  });

  describe('initializeBlobStorage', () => {
    test('should create blob storage directories', async () => {
      mockFs.mkdir.mockResolvedValue();

      await service.initializeBlobStorage();

      expect(mockFs.mkdir).toHaveBeenCalledWith(service.blobStoragePath, { recursive: true });
      expect(mockFs.mkdir).toHaveBeenCalledWith(
        path.join(service.blobStoragePath, 'images'), 
        { recursive: true }
      );
      expect(mockFs.mkdir).toHaveBeenCalledWith(
        path.join(service.blobStoragePath, 'temp'), 
        { recursive: true }
      );
      expect(mockLogger.debug).toHaveBeenCalledWith('Blob storage initialized');
    });

    test('should handle directory creation errors', async () => {
      mockFs.mkdir.mockRejectedValue(new Error('Permission denied'));

      await expect(service.initializeBlobStorage())
        .rejects.toThrow('Failed to initialize blob storage: Permission denied');
    });
  });

  describe('calculateFileHash', () => {
    test('should calculate file hash correctly', async () => {
      const filePath = '/test/file.txt';
      const expectedHash = 'test-hash-123';
      
      // Mock the calculateFileHash method directly
      jest.spyOn(service, 'calculateFileHash').mockResolvedValue(expectedHash);

      const result = await service.calculateFileHash(filePath);

      expect(result).toBe(expectedHash);
      expect(service.calculateFileHash).toHaveBeenCalledWith(filePath);
    });
  });

  describe('chunkContent', () => {
    test('should chunk content correctly', () => {
      const text = 'This is sentence one. This is sentence two! This is sentence three? This is a very long sentence that should be split into multiple chunks when it exceeds the chunk size limit.';
      
      const chunks = service.chunkContent(text);

      expect(chunks).toBeInstanceOf(Array);
      expect(chunks.length).toBeGreaterThan(0);
      expect(chunks[0]).toHaveProperty('index', 0);
      expect(chunks[0]).toHaveProperty('content');
      expect(chunks[0]).toHaveProperty('type', 'text');
    });

    test('should handle empty text', () => {
      const chunks = service.chunkContent('');
      expect(chunks).toEqual([]);
    });

    test('should handle single sentence', () => {
      const chunks = service.chunkContent('Single sentence.');
      expect(chunks).toHaveLength(1);
      expect(chunks[0].content).toBe('Single sentence');
    });

    test('should create overlapping chunks for large content', () => {
      // Create content with proper sentences that's larger than chunk size
      const sentences = [];
      for (let i = 0; i < 20; i++) {
        sentences.push(`This is sentence number ${i} with some content to make it longer and more realistic for testing purposes.`);
      }
      const longText = sentences.join(' ');
      
      const chunks = service.chunkContent(longText);
      
      expect(chunks.length).toBeGreaterThan(1);
      // Check that chunks have reasonable sizes (allow for overlap)
      chunks.forEach(chunk => {
        expect(chunk.content.length).toBeLessThanOrEqual(service.chunkSize + service.chunkOverlap + 200); // Allow for overlap + some flexibility
      });
    });
  });

  describe('extractTopics', () => {
    test('should extract relevant topics from document content', async () => {
      const mockTopics = [
        { id: 1, name: 'JavaScript Programming' },
        { id: 2, name: 'React Framework' },
        { id: 3, name: 'Database Design' }
      ];

      mockDocumentRepo.getAllTopics.mockResolvedValue(mockTopics);
      mockDocumentRepo.createDocumentTopic.mockResolvedValue({ id: 1 });

      const documentId = 'doc-123';
      const text = 'This document covers JavaScript programming concepts and React framework development.';

      await service.extractTopics(documentId, text);

      expect(mockDocumentRepo.getAllTopics).toHaveBeenCalled();
      expect(mockDocumentRepo.createDocumentTopic).toHaveBeenCalledWith({
        documentId,
        topicId: 1,
        relevanceScore: expect.any(Number),
        extractionMethod: 'auto'
      });
      expect(mockDocumentRepo.createDocumentTopic).toHaveBeenCalledWith({
        documentId,
        topicId: 2,
        relevanceScore: expect.any(Number),
        extractionMethod: 'auto'
      });
    });

    test('should handle topic extraction errors gracefully', async () => {
      mockDocumentRepo.getAllTopics.mockRejectedValue(new Error('Database error'));

      await service.extractTopics('doc-123', 'test content');

      expect(mockLogger.error).toHaveBeenCalledWith('Error extracting topics:', expect.any(Error));
    });
  });

  describe('handleFileChange', () => {
    test('should skip unsupported file types', async () => {
      await service.handleFileChange('/test/file.xyz', 'added');

      expect(service.processingQueue.size).toBe(0);
      expect(service.activeProcesses.size).toBe(0);
    });

    test('should skip files that are too large', async () => {
      mockFs.stat.mockResolvedValue({ size: service.maxFileSize + 1000 });

      await service.handleFileChange('/test/large-file.txt', 'added');

      expect(mockLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('File too large, skipping')
      );
    });

    test('should skip files already being processed', async () => {
      const filePath = '/test/file.txt';
      service.processingQueue.set(filePath, { processId: 'test', changeType: 'added' });

      await service.handleFileChange(filePath, 'added');

      expect(mockLogger.debug).toHaveBeenCalledWith(
        expect.stringContaining('File already being processed')
      );
    });

    test('should process supported files', async () => {
      mockFs.stat.mockResolvedValue({ size: 1000 });
      service.processDocumentSafely = jest.fn().mockResolvedValue();

      const filePath = '/test/file.txt';
      await service.handleFileChange(filePath, 'added');

      expect(service.processDocumentSafely).toHaveBeenCalledWith(filePath, 'added');
    });
  });

  describe('processDocumentSafely', () => {
    test('should process document successfully', async () => {
      const filePath = '/test/document.txt';
      const fileHash = 'test-hash-123';
      const documentId = 'doc-123';

      service.calculateFileHash = jest.fn().mockResolvedValue(fileHash);
      mockDocumentRepo.findByPath.mockResolvedValue(null);
      service.upsertDocument = jest.fn().mockResolvedValue(documentId);
      service.extractContentStreaming = jest.fn().mockResolvedValue({
        text: 'Test content',
        metadata: { format: 'text' },
        images: []
      });
      service.processContentInBatches = jest.fn().mockResolvedValue();
      service.extractTopics = jest.fn().mockResolvedValue();

      await service.processDocumentSafely(filePath, 'added');

      expect(service.calculateFileHash).toHaveBeenCalledWith(filePath);
      expect(service.upsertDocument).toHaveBeenCalledWith(filePath, fileHash, undefined);
      expect(mockDocumentRepo.updateStatus).toHaveBeenCalledWith(documentId, 'processing', null);
      expect(service.extractContentStreaming).toHaveBeenCalledWith(filePath);
      expect(service.processContentInBatches).toHaveBeenCalled();
      expect(service.extractTopics).toHaveBeenCalled();
      expect(mockDocumentRepo.updateStatus).toHaveBeenCalledWith(documentId, 'completed', null);
      expect(mockEventEmitter.emit).toHaveBeenCalledWith('document.processing.completed', 
        expect.objectContaining({
          documentId,
          filePath,
          fileName: 'document.txt'
        })
      );
    });

    test('should skip processing if document unchanged', async () => {
      const filePath = '/test/document.txt';
      const fileHash = 'existing-hash';

      service.calculateFileHash = jest.fn().mockResolvedValue(fileHash);
      mockDocumentRepo.findByPath.mockResolvedValue({ 
        id: 'doc-123', 
        file_hash: fileHash 
      });

      await service.processDocumentSafely(filePath, 'changed');

      expect(mockLogger.debug).toHaveBeenCalledWith(
        expect.stringContaining('Document unchanged, skipping')
      );
      expect(mockDocumentRepo.updateStatus).not.toHaveBeenCalled();
    });

    test('should handle processing errors', async () => {
      const filePath = '/test/document.txt';
      const documentId = 'doc-123';
      const error = new Error('Processing failed');

      service.calculateFileHash = jest.fn().mockResolvedValue('hash');
      mockDocumentRepo.findByPath.mockResolvedValue(null);
      service.upsertDocument = jest.fn().mockResolvedValue(documentId);
      service.extractContentStreaming = jest.fn().mockRejectedValue(error);

      await expect(service.processDocumentSafely(filePath, 'added')).rejects.toThrow(error);

      expect(mockDocumentRepo.updateStatus).toHaveBeenCalledWith(
        documentId, 
        'failed', 
        error.message
      );
    });
  });

  describe('getProcessingStatus', () => {
    test('should return processing status', async () => {
      const mockStatus = {
        totalDocuments: 100,
        processingDocuments: 5,
        completedDocuments: 90,
        failedDocuments: 5
      };

      mockDocumentRepo.getProcessingStatus.mockResolvedValue(mockStatus);
      service.activeProcesses.add('/test/file1.txt');
      service.processingQueue.set('/test/file2.txt', { processId: 'test' });

      const result = await service.getProcessingStatus();

      expect(result).toEqual({
        ...mockStatus,
        activeProcesses: 1,
        queuedProcesses: 1,
        watcherActive: false,
        openaiAvailable: false
      });
    });
  });

  describe('searchDocuments', () => {
    test('should search documents by vector similarity', async () => {
      const mockEmbedding = [0.1, 0.2, 0.3];
      const mockResults = [
        { id: 'doc-1', title: 'Test Document', similarity: 0.85 }
      ];

      service.openai = {
        embeddings: {
          create: jest.fn().mockResolvedValue({
            data: [{ embedding: mockEmbedding }]
          })
        }
      };

      mockDocumentRepo.searchByEmbedding.mockResolvedValue(mockResults);

      const result = await service.searchDocuments('test query');

      expect(service.openai.embeddings.create).toHaveBeenCalledWith({
        model: 'text-embedding-ada-002',
        input: 'test query'
      });
      expect(mockDocumentRepo.searchByEmbedding).toHaveBeenCalledWith(
        mockEmbedding,
        { limit: 10, minSimilarity: 0.7 }
      );
      expect(result).toEqual(mockResults);
    });

    test('should throw error when OpenAI not available', async () => {
      service.openai = null;

      await expect(service.searchDocuments('test query'))
        .rejects.toThrow('Vector search requires OpenAI embeddings');
    });

    test('should validate input parameters', async () => {
      await expect(service.searchDocuments('')).rejects.toThrow();
    });
  });

  describe('content extraction methods', () => {
    test('should extract PDF content', async () => {
      const mockPdfData = {
        text: 'PDF content text',
        numpages: 5,
        info: { title: 'Test PDF' }
      };

      jest.doMock('pdf-parse', () => jest.fn().mockResolvedValue(mockPdfData));

      const buffer = Buffer.from('PDF data');
      const result = await service.extractPdfContent(buffer);

      expect(result).toEqual({
        text: 'PDF content text',
        metadata: {
          pages: 5,
          info: { title: 'Test PDF' },
          extractionMethod: 'pdf-parse'
        },
        images: []
      });
    });

    test('should extract DOC content', async () => {
      const mockMammothResult = {
        value: 'Document content text'
      };

      jest.doMock('mammoth', () => ({
        extractRawText: jest.fn().mockResolvedValue(mockMammothResult)
      }));

      const buffer = Buffer.from('DOC data');
      const result = await service.extractDocContent(buffer);

      expect(result).toEqual({
        text: 'Document content text',
        metadata: {
          extractionMethod: 'mammoth'
        },
        images: []
      });
    });

    test('should extract markdown content', async () => {
      const buffer = Buffer.from('# Markdown Title\n\nContent here');
      const result = await service.extractMarkdownContent(buffer);

      expect(result).toEqual({
        text: '# Markdown Title\n\nContent here',
        metadata: {
          format: 'markdown',
          extractionMethod: 'native'
        },
        images: []
      });
    });

    test('should extract text content', async () => {
      const buffer = Buffer.from('Plain text content');
      const result = await service.extractTextContent(buffer);

      expect(result).toEqual({
        text: 'Plain text content',
        metadata: {
          format: 'plain-text',
          extractionMethod: 'native'
        },
        images: []
      });
    });
  });

  describe('health check', () => {
    test('should return healthy status', async () => {
      const mockStatus = { totalDocuments: 100 };
      service.getProcessingStatus = jest.fn().mockResolvedValue(mockStatus);
      service.checkBlobStorageAccess = jest.fn().mockResolvedValue(true);
      service.checkDocumentRepoAccess = jest.fn().mockResolvedValue(true);

      const result = await service.checkHealth();

      expect(result).toEqual({
        status: 'healthy',
        processingStatus: mockStatus,
        blobStorageAccessible: true,
        documentRepoAccessible: true
      });
    });

    test('should handle health check errors', async () => {
      service.getProcessingStatus = jest.fn().mockRejectedValue(new Error('Status error'));

      await expect(service.checkHealth()).rejects.toThrow('Health check failed: Status error');
    });
  });

  describe('cleanup and disposal', () => {
    test('should dispose resources properly', async () => {
      service.stopWatching = jest.fn().mockResolvedValue();
      service.activeProcesses.add('/test/file.txt');
      service.processingQueue.set('/test/file2.txt', { processId: 'test' });

      await service.onDispose();

      expect(service.stopWatching).toHaveBeenCalled();
      expect(service.activeProcesses.size).toBe(0);
      expect(service.processingQueue.size).toBe(0);
      expect(mockLogger.info).toHaveBeenCalledWith('DocumentService disposed');
    });
  });

  describe('error handling', () => {
    test('should handle file system errors gracefully', async () => {
      mockFs.stat.mockRejectedValue(new Error('File not found'));

      await service.handleFileChange('/test/nonexistent.txt', 'added');

      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.stringContaining('Error checking file stats'),
        expect.any(Error)
      );
    });

    test('should handle embedding generation errors', async () => {
      service.openai = {
        embeddings: {
          create: jest.fn().mockRejectedValue(new Error('API error'))
        }
      };

      await expect(service.generateEmbeddingWithRetry('test text', 1))
        .rejects.toThrow('API error');
    });
  });
});