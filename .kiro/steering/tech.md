# Technology Stack

## Backend
- **Runtime**: Node.js (v18+)
- **Framework**: Express.js with middleware (helmet, cors, morgan, rate-limiting)
- **Databases**: 
  - Neo4j (graph database for knowledge relationships)
  - PostgreSQL (relational data storage)
  - Redis (caching and session management)
- **Key Libraries**:
  - `neo4j-driver` - Neo4j database connectivity
  - `pg` - PostgreSQL client
  - `redis` - Redis client
  - `axios` - HTTP requests
  - `cheerio` - Web scraping
  - `natural` - NLP processing
  - `compromise` - Text analysis

## Frontend
- **Framework**: React (v19+)
- **UI Library**: Material-UI (@mui/material)
- **Visualization**: D3.js for interactive knowledge graphs
- **Routing**: React Router DOM
- **HTTP Client**: Axios
- **Styling**: Emotion (CSS-in-JS)

## Development & Infrastructure
- **Package Manager**: npm
- **Process Manager**: concurrently for dev servers
- **Containerization**: Docker Compose for databases
- **Development**: nodemon for backend hot reload

## Common Commands

### Setup
```bash
npm run install:all          # Install all dependencies
npm run docker:up            # Start development databases
```

### Development
```bash
npm run dev                  # Start both frontend and backend
npm run backend:dev          # Backend only (port 3001)
npm run frontend:dev         # Frontend only (port 3000)
```

### Database Management
```bash
npm run docker:up            # Start Neo4j, PostgreSQL, Redis
npm run docker:down          # Stop all databases
```

### Production
```bash
npm run build               # Build frontend for production
```

## Database Connections
- **Neo4j**: localhost:7474 (browser), localhost:7687 (bolt)
- **PostgreSQL**: localhost:5432
- **Redis**: localhost:6379

## Environment Variables
Backend uses `.env` file for configuration including database credentials, API keys, and rate limiting settings.