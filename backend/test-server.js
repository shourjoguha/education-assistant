// Minimal test server to isolate the hanging issue
const express = require('express');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3002;

console.log('🔄 Starting minimal test server...');

// Basic middleware
app.use(express.json());

// Simple health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Test database connection without full initialization
app.get('/test-db', async (req, res) => {
  try {
    const { Pool } = require('pg');
    const pool = new Pool({
      host: process.env.POSTGRES_HOST,
      port: process.env.POSTGRES_PORT,
      database: process.env.POSTGRES_DB,
      user: process.env.POSTGRES_USER,
      password: process.env.POSTGRES_PASSWORD,
      connectionTimeoutMillis: 5000,
    });
    
    const client = await pool.connect();
    await client.query('SELECT 1');
    client.release();
    await pool.end();
    
    res.json({ database: 'connected' });
  } catch (error) {
    res.status(500).json({ database: 'failed', error: error.message });
  }
});

// Start server with timeout
const server = app.listen(PORT, () => {
  console.log(`✅ Test server running on port ${PORT}`);
  console.log(`🔗 Test health: http://localhost:${PORT}/health`);
  console.log(`🔗 Test DB: http://localhost:${PORT}/test-db`);
});

server.on('error', (error) => {
  console.error('❌ Server error:', error.message);
  process.exit(1);
});

// Timeout to detect hanging
setTimeout(() => {
  console.log('✅ Server started successfully - no hanging detected');
}, 5000);