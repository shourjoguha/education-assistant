import axios from 'axios';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:3001/api';

// Create axios instance with default config
const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor
api.interceptors.request.use(
  (config) => {
    console.log(`🚀 API Request: ${config.method?.toUpperCase()} ${config.url}`);
    return config;
  },
  (error) => {
    console.error('❌ API Request Error:', error);
    return Promise.reject(error);
  }
);

// Response interceptor
api.interceptors.response.use(
  (response) => {
    console.log(`✅ API Response: ${response.config.method?.toUpperCase()} ${response.config.url} - ${response.status}`);
    return response;
  },
  (error) => {
    console.error('❌ API Response Error:', {
      url: error.config?.url,
      status: error.response?.status,
      message: error.response?.data?.message || error.message
    });
    return Promise.reject(error);
  }
);

// API functions
export const apiService = {
  // Health check
  getHealth: async () => {
    const response = await api.get('/health');
    return response.data;
  },

  // Topics
  getTopics: async (query = '') => {
    const params = query ? { q: query } : {};
    const response = await api.get('/topics', { params });
    return response.data;
  },

  // Content scraping
  scrapeContent: async (url) => {
    const response = await api.post('/content/scrape', { url });
    return response.data;
  },

  // Knowledge graph
  getTopicGraph: async (topicName) => {
    const response = await api.get(`/graph/${encodeURIComponent(topicName)}`);
    return response.data;
  },

  // Search
  search: async (query, type = 'all') => {
    const response = await api.get('/search', {
      params: { q: query, type }
    });
    return response.data;
  },

  // Knowledge Graph APIs
  generateLearningPath: async (fromTopic, toTopic, depth = 5) => {
    const response = await api.get(`/knowledge/learning-path/${encodeURIComponent(fromTopic)}/${encodeURIComponent(toTopic)}`, {
      params: { depth }
    });
    return response.data;
  },

  getTopicRecommendations: async (topicName, limit = 5) => {
    const response = await api.get(`/knowledge/recommendations/${encodeURIComponent(topicName)}`, {
      params: { limit }
    });
    return response.data;
  },

  discoverByCategory: async (category, includeRelated = true) => {
    const response = await api.get(`/knowledge/discover/category/${encodeURIComponent(category)}`, {
      params: { includeRelated }
    });
    return response.data;
  },

  analyzeKnowledgeGraph: async () => {
    const response = await api.get('/knowledge/analysis');
    return response.data;
  },

  getTopicSimilarity: async (topicName, limit = 10) => {
    const response = await api.get(`/knowledge/similarity/${encodeURIComponent(topicName)}`, {
      params: { limit }
    });
    return response.data;
  },

  // Admin APIs
  syncTopics: async () => {
    const response = await api.post('/admin/sync-topics');
    return response.data;
  },

  initializeGraph: async () => {
    const response = await api.post('/admin/initialize-graph');
    return response.data;
  },

  getSystemStats: async () => {
    const response = await api.get('/admin/stats');
    return response.data;
  },
};

// Error handling helper
export const handleApiError = (error) => {
  if (error.response) {
    // Server responded with error status
    return {
      message: error.response.data?.message || 'Server error occurred',
      status: error.response.status,
      details: error.response.data?.details
    };
  } else if (error.request) {
    // Network error
    return {
      message: 'Unable to connect to server. Please check if the backend is running.',
      status: 0,
      details: 'Network Error'
    };
  } else {
    // Other error
    return {
      message: error.message || 'An unexpected error occurred',
      status: -1,
      details: 'Unknown Error'
    };
  }
};

export default api;
