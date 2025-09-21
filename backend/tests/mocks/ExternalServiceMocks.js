// Jest is available globally in test environment

class ExternalServiceMocks {
  static createMockAxios() {
    return {
      get: jest.fn(),
      post: jest.fn(),
      put: jest.fn(),
      delete: jest.fn(),
      patch: jest.fn(),
      request: jest.fn(),
      create: jest.fn().mockReturnThis(),
      defaults: {
        headers: {},
        timeout: 5000
      },
      interceptors: {
        request: { use: jest.fn() },
        response: { use: jest.fn() }
      }
    };
  }
  
  static createMockOpenAI() {
    return {
      chat: {
        completions: {
          create: jest.fn()
        }
      },
      embeddings: {
        create: jest.fn()
      },
      models: {
        list: jest.fn()
      }
    };
  }
  
  static createMockCheerio() {
    const mockElement = {
      text: jest.fn().mockReturnValue('Mock text content'),
      html: jest.fn().mockReturnValue('<div>Mock HTML</div>'),
      attr: jest.fn(),
      find: jest.fn().mockReturnThis(),
      each: jest.fn(),
      length: 1
    };
    
    return {
      load: jest.fn().mockReturnValue(mockElement),
      html: jest.fn().mockReturnValue('<html>Mock HTML</html>')
    };
  }
  
  static createMockNatural() {
    return {
      WordTokenizer: jest.fn().mockImplementation(() => ({
        tokenize: jest.fn().mockReturnValue(['mock', 'tokens'])
      })),
      SentenceTokenizer: jest.fn().mockImplementation(() => ({
        tokenize: jest.fn().mockReturnValue(['Mock sentence.'])
      })),
      PorterStemmer: {
        stem: jest.fn().mockImplementation(word => word.toLowerCase())
      },
      JaroWinklerDistance: jest.fn().mockReturnValue(0.8),
      LevenshteinDistance: jest.fn().mockReturnValue(2),
      TfIdf: jest.fn().mockImplementation(() => ({
        addDocument: jest.fn(),
        tfidfs: jest.fn().mockReturnValue([0.5, 0.3, 0.2])
      }))
    };
  }
  
  static createMockCompromise() {
    const mockDoc = {
      topics: jest.fn().mockReturnThis(),
      people: jest.fn().mockReturnThis(),
      places: jest.fn().mockReturnThis(),
      organizations: jest.fn().mockReturnThis(),
      nouns: jest.fn().mockReturnThis(),
      verbs: jest.fn().mockReturnThis(),
      adjectives: jest.fn().mockReturnThis(),
      text: jest.fn().mockReturnValue('mock text'),
      json: jest.fn().mockReturnValue([{ text: 'mock', tags: ['Noun'] }]),
      out: jest.fn().mockReturnValue(['mock', 'output'])
    };
    
    return jest.fn().mockReturnValue(mockDoc);
  }
  
  static setupSuccessfulHttpMocks(mockAxios, responses = {}) {
    mockAxios.get.mockImplementation((url) => {
      const response = responses[url] || responses.default || {
        data: { message: 'Mock response' },
        status: 200,
        statusText: 'OK',
        headers: {}
      };
      return Promise.resolve(response);
    });
    
    mockAxios.post.mockImplementation((url, data) => {
      const response = responses[url] || responses.default || {
        data: { id: 'mock-id', ...data },
        status: 201,
        statusText: 'Created',
        headers: {}
      };
      return Promise.resolve(response);
    });
    
    mockAxios.put.mockResolvedValue({
      data: { message: 'Updated successfully' },
      status: 200
    });
    
    mockAxios.delete.mockResolvedValue({
      data: { message: 'Deleted successfully' },
      status: 204
    });
  }
  
  static setupFailingHttpMocks(mockAxios, error = new Error('Network error')) {
    mockAxios.get.mockRejectedValue(error);
    mockAxios.post.mockRejectedValue(error);
    mockAxios.put.mockRejectedValue(error);
    mockAxios.delete.mockRejectedValue(error);
  }
  
  static setupOpenAIMocks(mockOpenAI, responses = {}) {
    mockOpenAI.chat.completions.create.mockImplementation((params) => {
      return Promise.resolve({
        id: 'mock-completion-id',
        object: 'chat.completion',
        created: Date.now(),
        model: params.model || 'gpt-3.5-turbo',
        choices: [{
          index: 0,
          message: {
            role: 'assistant',
            content: responses.chatCompletion || 'Mock AI response'
          },
          finish_reason: 'stop'
        }],
        usage: {
          prompt_tokens: 10,
          completion_tokens: 20,
          total_tokens: 30
        }
      });
    });
    
    mockOpenAI.embeddings.create.mockImplementation((params) => {
      const dimensions = 1536; // Default OpenAI embedding dimensions
      return Promise.resolve({
        object: 'list',
        data: [{
          object: 'embedding',
          embedding: Array.from({ length: dimensions }, () => Math.random() * 2 - 1),
          index: 0
        }],
        model: params.model || 'text-embedding-ada-002',
        usage: {
          prompt_tokens: params.input.length,
          total_tokens: params.input.length
        }
      });
    });
  }
  
  static setupScrapingMocks(mockCheerio, mockContent = {}) {
    const mockElement = {
      text: jest.fn().mockReturnValue(mockContent.text || 'Mock scraped text'),
      html: jest.fn().mockReturnValue(mockContent.html || '<div>Mock HTML</div>'),
      attr: jest.fn().mockImplementation((attr) => {
        const attrs = mockContent.attributes || {};
        return attrs[attr] || `mock-${attr}`;
      }),
      find: jest.fn().mockReturnThis(),
      each: jest.fn().mockImplementation((callback) => {
        // Simulate iterating over elements
        callback.call(mockElement, 0, mockElement);
      }),
      length: mockContent.length || 1
    };
    
    mockCheerio.load.mockReturnValue(mockElement);
    return mockElement;
  }
  
  // Helper methods for common test scenarios
  static mockGoogleDocsAPI(mockAxios) {
    mockAxios.get.mockImplementation((url) => {
      if (url.includes('docs.google.com')) {
        return Promise.resolve({
          data: {
            title: 'Mock Google Doc',
            body: {
              content: [{
                paragraph: {
                  elements: [{
                    textRun: {
                      content: 'Mock Google Docs content'
                    }
                  }]
                }
              }]
            }
          },
          status: 200
        });
      }
      return Promise.reject(new Error('Unknown URL'));
    });
  }
  
  static mockWebScraping(mockAxios, mockCheerio) {
    this.setupSuccessfulHttpMocks(mockAxios, {
      default: {
        data: '<html><body><h1>Mock Title</h1><p>Mock content</p></body></html>',
        status: 200
      }
    });
    
    this.setupScrapingMocks(mockCheerio, {
      text: 'Mock Title Mock content',
      html: '<h1>Mock Title</h1><p>Mock content</p>'
    });
  }
}

module.exports = ExternalServiceMocks;