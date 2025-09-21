const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

const { connectDatabases } = require('./config/database');
const { initializeDocumentProcessing, shutdownDocumentProcessing } = require('./utils/initDocuments');
const healthRoutes = require('./routes/health');
const topicsRoutes = require('./routes/topics');
const contentRoutes = require('./routes/content');
const graphRoutes = require('./routes/graph');
const searchRoutes = require('./routes/search');
const adminRoutes = require('./routes/admin');
const knowledgeRoutes = require('./routes/knowledge');
const crawlerRoutes = require('./routes/crawler');
const documentsRoutes = require('./routes/documents');

const app = express();
const PORT = process.env.PORT || 3001;

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.NODE_ENV === 'production' 
    ? ['https://your-frontend-domain.com'] 
    : ['http://localhost:3000'],
  credentials: true
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: parseInt(process.env.API_WINDOW_MS) || 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.API_RATE_LIMIT) || 100,
  message: 'Too many requests from this IP, please try again later.'
});
app.use('/api', limiter);

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Logging middleware
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Routes
app.use('/api/health', healthRoutes);
app.use('/api/topics', topicsRoutes);
app.use('/api/content', contentRoutes);
app.use('/api/graph', graphRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/knowledge', knowledgeRoutes);
app.use('/api/crawler', crawlerRoutes);
app.use('/api/documents', documentsRoutes);

// Root route
app.get('/', (req, res) => {
  res.json({
    message: 'Education Assistant API',
    version: '1.0.0',
    status: 'running',
    endpoints: {
      health: '/api/health',
      topics: '/api/topics',
      content: '/api/content',
      graph: '/api/graph',
      search: '/api/search',
      admin: '/api/admin',
      knowledge: '/api/knowledge',
      crawler: '/api/crawler',
      documents: '/api/documents'
    },
    features: [
      'content-scraping',
      'knowledge-graphs',
      'learning-paths',
      'personalized-recommendations',
      'topic-discovery',
      'graph-analysis',
      'google-docs-crawler',
      'document-processing',
      'vector-search',
      'automatic-embedding'
    ]
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Error:', err);
  
  if (err.type === 'validation') {
    return res.status(400).json({
      error: 'Validation Error',
      message: err.message,
      details: err.details
    });
  }
  
  if (err.type === 'database') {
    return res.status(503).json({
      error: 'Database Error',
      message: 'Database connection failed'
    });
  }
  
  res.status(500).json({
    error: 'Internal Server Error',
    message: process.env.NODE_ENV === 'production' 
      ? 'Something went wrong' 
      : err.message
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    error: 'Not Found',
    message: `Route ${req.originalUrl} not found`
  });
});

// Start server with improved error handling
const startServer = async () => {
  let serverStarted = false;
  
  try {
    console.log('🔄 Starting Education Assistant server...');
    
    // Connect to databases with timeout
    try {
      await Promise.race([
        connectDatabases(),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Database connection timeout')), 30000)
        )
      ]);
      console.log('✅ Databases connected successfully');
    } catch (dbError) {
      console.error('❌ Database connection failed:', dbError.message);
      console.log('⚠️  Server will start with limited functionality');
    }
    
    // Initialize document processing (non-blocking)
    try {
      const docService = await initializeDocumentProcessing();
      if (docService) {
        console.log('✅ Document processing enabled');
      } else {
        console.log('⚠️  Document processing disabled');
      }
    } catch (docError) {
      console.log('⚠️  Document processing initialization failed:', docError.message);
      console.log('📄 Server will continue without document processing');
    }
    
    // Start HTTP server (only once)
    if (!serverStarted) {
      const server = app.listen(PORT, () => {
        console.log(`🚀 Education Assistant API server running on port ${PORT}`);
        console.log(`📚 Environment: ${process.env.NODE_ENV}`);
        console.log(`🔗 API Base URL: http://localhost:${PORT}/api`);
        serverStarted = true;
      });

      // Handle server errors
      server.on('error', (error) => {
        if (error.code === 'EADDRINUSE') {
          console.error(`❌ Port ${PORT} is already in use`);
          process.exit(1);
        } else {
          console.error('❌ Server error:', error);
        }
      });
    }
    
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
};

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🛑 Shutting down server gracefully...');
  await shutdownDocumentProcessing();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\n🛑 Shutting down server gracefully...');
  await shutdownDocumentProcessing();
  process.exit(0);
});

startServer();

module.exports = app;
