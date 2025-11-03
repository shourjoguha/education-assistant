# Education Assistant - Troubleshooting Guide

## Quick Diagnostics

### System Health Check
```bash
# Check all services
curl http://localhost:3001/api/health
curl http://localhost:8000/health

# Check databases
docker ps | grep -E "(postgres|neo4j|redis)"

# Check processes
ps aux | grep -E "(node|python|uvicorn)"

# Check ports
lsof -i :3000  # Frontend
lsof -i :3001  # Backend
lsof -i :8000  # PDF Service
```

### Log Locations
- **Backend**: `backend/logs/backend.log`
- **PDF Service**: `pdf-service/logs/`
- **Frontend**: Browser developer console
- **Docker**: `docker logs <container_name>`

## Common Issues and Solutions

### Installation and Setup Issues

#### Issue: "ModuleNotFoundError: No module named 'fitz'"
**Symptoms**: PDF processing fails with PyMuPDF import error
**Solution**:
```bash
cd pdf-service
pip install PyMuPDF

# If still failing, try:
pip uninstall PyMuPDF
pip install --no-cache-dir PyMuPDF

# Verify installation
python -c "import fitz; print('PyMuPDF installed successfully')"
```

#### Issue: "TesseractNotFoundError"
**Symptoms**: OCR processing fails, cannot find Tesseract executable
**Solution**:
```bash
# macOS
brew install tesseract

# Ubuntu/Debian
sudo apt install tesseract-ocr

# Windows (via Chocolatey)
choco install tesseract

# Verify installation
tesseract --version

# If still not found, set path manually
export TESSDATA_PREFIX=/usr/local/share/tessdata/  # macOS
export TESSDATA_PREFIX=/usr/share/tesseract-ocr/4.00/tessdata/  # Ubuntu
```

#### Issue: "pdf2image.exceptions.PDFInfoNotInstalledError"
**Symptoms**: PDF to image conversion fails
**Solution**:
```bash
# macOS
brew install poppler

# Ubuntu/Debian
sudo apt install poppler-utils

# Windows
# Download from: https://blog.alivate.com.au/poppler-windows/
# Add to PATH

# Verify installation
pdftoppm -h
```

#### Issue: "Connection refused" to databases
**Symptoms**: Cannot connect to PostgreSQL, Neo4j, or Redis
**Solution**:
```bash
# Check if Docker containers are running
docker ps

# Start databases if not running
npm run docker:up

# Check specific database logs
docker logs education-assistant-postgres-1
docker logs education-assistant-neo4j-1
docker logs education-assistant-redis-1

# Check port conflicts
lsof -i :5432  # PostgreSQL
lsof -i :7687  # Neo4j
lsof -i :6379  # Redis

# If ports are in use, stop conflicting services or change ports
```

### Service Communication Issues

#### Issue: "Python service unavailable"
**Symptoms**: Backend cannot communicate with PDF service
**Diagnosis**:
```bash
# Check if PDF service is running
curl http://localhost:8000/health

# Check PDF service logs
tail -f pdf-service/logs/app.log

# Check backend logs for connection errors
tail -f backend/logs/backend.log | grep -i "python"
```

**Solutions**:
```bash
# 1. Restart PDF service
cd pdf-service
source venv/bin/activate
python app/main.py

# 2. Check configuration
cat pdf-service/.env | grep -E "(HOST|PORT)"
cat backend/.env | grep PDF_SERVICE_URL

# 3. Test direct connection
curl -X POST http://localhost:8000/api/v1/pdf/process \
  -F "file=@test.pdf" \
  -F "options={}"
```

#### Issue: "Service health check failed"
**Symptoms**: Health checks return unhealthy status
**Diagnosis**:
```bash
# Check individual service health
curl http://localhost:3001/api/health/services

# Check resource usage
htop
docker stats

# Check disk space
df -h
```

**Solutions**:
```bash
# 1. Restart unhealthy services
npm run restart:backend
npm run restart:pdf-service

# 2. Clear cache if memory issues
redis-cli FLUSHALL
rm -rf pdf-service/cache/*

# 3. Check and fix configuration
npm run config:validate
```

### Document Processing Issues

#### Issue: Low OCR accuracy
**Symptoms**: Poor text extraction from scanned PDFs
**Solutions**:
```bash
# 1. Increase DPI in PDF service config
echo "IMAGE_DPI=600" >> pdf-service/.env

# 2. Enable image preprocessing
echo "ENABLE_PREPROCESSING=true" >> pdf-service/.env

# 3. Try different OCR language
echo "OCR_LANGUAGE=eng+fra" >> pdf-service/.env  # Multiple languages

# 4. Test with sample document
curl -X POST http://localhost:8000/api/v1/pdf/process \
  -F "file=@scanned.pdf" \
  -F "options={\"ocr_enabled\":true,\"image_dpi\":600}"
```

#### Issue: Tables not detected
**Symptoms**: Table extraction returns empty results
**Solutions**:
```bash
# 1. Try different table detection strategy
curl -X POST http://localhost:8000/api/v1/pdf/process \
  -F "file=@document.pdf" \
  -F "options={\"table_strategy\":\"text\"}"

# 2. Adjust table detection settings
echo "TABLE_MIN_ROWS=2" >> pdf-service/.env
echo "TABLE_MIN_COLS=2" >> pdf-service/.env

# 3. Check PDF structure manually
python -c "
import pdfplumber
with pdfplumber.open('document.pdf') as pdf:
    page = pdf.pages[0]
    print('Tables found:', len(page.find_tables()))
    print('Text:', page.extract_text()[:200])
"
```

#### Issue: High memory usage during processing
**Symptoms**: System runs out of memory, processes killed
**Solutions**:
```bash
# 1. Reduce batch sizes
echo "MAX_BATCH_SIZE=8" >> pdf-service/.env
echo "MAX_WORKERS=2" >> pdf-service/.env

# 2. Enable memory monitoring
echo "ENABLE_MEMORY_MONITORING=true" >> pdf-service/.env
echo "MEMORY_LIMIT_MB=4096" >> pdf-service/.env

# 3. Process documents individually
curl -X POST http://localhost:3001/api/documents/upload \
  -F "file=@large.pdf" \
  -F "options={\"processing_mode\":\"memory_efficient\"}"

# 4. Monitor memory usage
watch -n 1 'ps aux --sort=-%mem | head -10'
```

### Performance Issues

#### Issue: Slow document processing
**Symptoms**: Documents take too long to process
**Diagnosis**:
```bash
# Check processing times
curl http://localhost:3001/api/metrics | jq '.application.documents'

# Check resource usage
curl http://localhost:8000/metrics | jq '.system'

# Profile specific document
time curl -X POST http://localhost:8000/api/v1/pdf/process \
  -F "file=@test.pdf" \
  -F "options={}"
```

**Solutions**:
```bash
# 1. Enable GPU acceleration (M3 Mac)
echo "ENABLE_GPU=true" >> pdf-service/.env
echo "USE_MPS=true" >> pdf-service/.env

# 2. Optimize batch processing
echo "MAX_WORKERS=8" >> pdf-service/.env
echo "MAX_BATCH_SIZE=32" >> pdf-service/.env

# 3. Use speed mode for less critical documents
curl -X POST http://localhost:3001/api/documents/upload \
  -F "file=@document.pdf" \
  -F "options={\"processing_mode\":\"speed\"}"

# 4. Enable caching
echo "ENABLE_EMBEDDING_CACHE=true" >> pdf-service/.env
echo "CACHE_MAX_SIZE_GB=10" >> pdf-service/.env
```

#### Issue: Slow search queries
**Symptoms**: Search takes too long to return results
**Solutions**:
```bash
# 1. Check database indexes
psql education_assistant -c "
SELECT schemaname, tablename, indexname, idx_tup_read, idx_tup_fetch 
FROM pg_stat_user_indexes 
ORDER BY idx_tup_read DESC;
"

# 2. Optimize vector search
echo "VECTOR_SEARCH_LIMIT=1000" >> backend/.env
echo "MIN_SIMILARITY_THRESHOLD=0.7" >> backend/.env

# 3. Enable search caching
redis-cli CONFIG SET maxmemory 1gb
redis-cli CONFIG SET maxmemory-policy allkeys-lru

# 4. Test search performance
time curl -X POST http://localhost:3001/api/search \
  -H "Content-Type: application/json" \
  -d '{"query":"test","options":{"limit":10}}'
```

### Database Issues

#### Issue: PostgreSQL connection errors
**Symptoms**: "Connection terminated unexpectedly"
**Solutions**:
```bash
# 1. Check PostgreSQL status
docker logs education-assistant-postgres-1

# 2. Increase connection limits
docker exec -it education-assistant-postgres-1 psql -U postgres -c "
ALTER SYSTEM SET max_connections = 200;
SELECT pg_reload_conf();
"

# 3. Check connection pool settings
cat backend/.env | grep -E "(DB_POOL|CONNECTION)"

# 4. Reset connections
docker restart education-assistant-postgres-1
npm run backend:restart
```

#### Issue: Neo4j memory errors
**Symptoms**: "OutOfMemoryError" in Neo4j logs
**Solutions**:
```bash
# 1. Increase Neo4j memory
docker exec -it education-assistant-neo4j-1 \
  neo4j-admin server memory-recommendation

# 2. Update Neo4j configuration
echo "NEO4J_dbms_memory_heap_initial__size=2G" >> .env
echo "NEO4J_dbms_memory_heap_max__size=4G" >> .env

# 3. Restart with new settings
docker-compose down
docker-compose up -d neo4j

# 4. Check memory usage
docker exec -it education-assistant-neo4j-1 \
  cypher-shell "CALL dbms.listQueries() YIELD query, elapsedTimeMillis"
```

#### Issue: Redis memory warnings
**Symptoms**: Redis evicting keys, memory warnings
**Solutions**:
```bash
# 1. Check Redis memory usage
redis-cli INFO memory

# 2. Increase Redis memory limit
redis-cli CONFIG SET maxmemory 2gb

# 3. Optimize cache strategy
redis-cli CONFIG SET maxmemory-policy allkeys-lru

# 4. Clear old cache entries
redis-cli EVAL "
for i=1,redis.call('DBSIZE') do
  local key = redis.call('RANDOMKEY')
  if key and redis.call('TTL', key) == -1 then
    redis.call('EXPIRE', key, 3600)
  end
end
" 0
```

### Model and ML Issues

#### Issue: Models not downloading
**Symptoms**: "Model not found" errors, download failures
**Solutions**:
```bash
# 1. Check internet connectivity
ping huggingface.co
curl -I https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2

# 2. Check disk space
df -h ~/.cache/huggingface

# 3. Manual model download
cd pdf-service
python -c "
from sentence_transformers import SentenceTransformer
model = SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')
print('Model downloaded successfully')
"

# 4. Set proxy if needed
export HF_HUB_OFFLINE=0
export TRANSFORMERS_OFFLINE=0
```

#### Issue: Poor embedding quality
**Symptoms**: Search results not relevant, low similarity scores
**Solutions**:
```bash
# 1. Test embedding generation
curl -X POST http://localhost:8000/api/v1/embeddings/generate \
  -H "Content-Type: application/json" \
  -d '{"texts":["machine learning","artificial intelligence"]}'

# 2. Try different embedding model
echo "EMBEDDING_MODEL=sentence-transformers/all-mpnet-base-v2" >> pdf-service/.env

# 3. Adjust similarity threshold
echo "MIN_SIMILARITY=0.6" >> backend/.env

# 4. Regenerate embeddings for existing documents
curl -X POST http://localhost:3001/api/documents/reprocess-embeddings
```

### Frontend Issues

#### Issue: "Network Error" in frontend
**Symptoms**: API calls failing from React app
**Solutions**:
```bash
# 1. Check API URL configuration
cat frontend/.env | grep REACT_APP_API_URL

# 2. Test API directly
curl http://localhost:3001/api/health

# 3. Check CORS settings
curl -H "Origin: http://localhost:3000" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: X-Requested-With" \
  -X OPTIONS http://localhost:3001/api/documents

# 4. Check browser console for detailed errors
# Open browser dev tools -> Console tab
```

#### Issue: Knowledge graph not rendering
**Symptoms**: Empty or broken graph visualization
**Solutions**:
```bash
# 1. Check graph data API
curl http://localhost:3001/api/graph/topics

# 2. Check browser console for D3.js errors
# Look for JavaScript errors in browser dev tools

# 3. Verify D3.js version compatibility
cd frontend
npm list d3

# 4. Test with sample data
curl -X POST http://localhost:3001/api/graph/relationships \
  -H "Content-Type: application/json" \
  -d '{"sourceTopicId":1,"targetTopicId":2,"relationshipType":"prerequisite"}'
```

## Advanced Troubleshooting

### Performance Profiling

#### Backend Performance
```bash
# Enable Node.js profiling
NODE_OPTIONS="--prof" npm run backend:dev

# Generate profile report
node --prof-process isolate-*.log > profile.txt

# Monitor with clinic.js
npm install -g clinic
clinic doctor -- node backend/src/server.js
```

#### PDF Service Performance
```bash
# Enable Python profiling
cd pdf-service
pip install py-spy

# Profile running service
py-spy top --pid $(pgrep -f "python app/main.py")

# Generate flame graph
py-spy record -o profile.svg --pid $(pgrep -f "python app/main.py")
```

#### Database Performance
```bash
# PostgreSQL query analysis
psql education_assistant -c "
SELECT query, calls, total_time, mean_time
FROM pg_stat_statements
ORDER BY total_time DESC
LIMIT 10;
"

# Neo4j query profiling
cypher-shell "
PROFILE MATCH (n:Topic)-[r:PREREQUISITE]->(m:Topic)
RETURN n.name, m.name
LIMIT 10;
"
```

### Memory Leak Detection

#### Node.js Memory Leaks
```bash
# Monitor memory usage
node --inspect backend/src/server.js

# Use Chrome DevTools
# Open chrome://inspect
# Click "inspect" next to your Node.js process
# Go to Memory tab and take heap snapshots

# Use clinic.js bubbleprof
clinic bubbleprof -- node backend/src/server.js
```

#### Python Memory Leaks
```bash
# Install memory profiler
pip install memory-profiler psutil

# Profile memory usage
python -m memory_profiler pdf-service/app/main.py

# Monitor with tracemalloc
python -c "
import tracemalloc
tracemalloc.start()
# Your code here
current, peak = tracemalloc.get_traced_memory()
print(f'Current: {current / 1024 / 1024:.1f} MB')
print(f'Peak: {peak / 1024 / 1024:.1f} MB')
"
```

### Network Debugging

#### API Request Tracing
```bash
# Enable request logging
export DEBUG=express:*
npm run backend:dev

# Use tcpdump for network analysis
sudo tcpdump -i lo0 port 3001

# Monitor with netstat
netstat -an | grep -E "(3000|3001|8000)"
```

#### Service Discovery Issues
```bash
# Check DNS resolution
nslookup localhost
dig localhost

# Test service connectivity
telnet localhost 3001
telnet localhost 8000

# Check routing
traceroute localhost
```

## Environment-Specific Issues

### macOS Issues

#### Issue: "Operation not permitted" errors
**Solution**:
```bash
# Grant full disk access to Terminal
# System Preferences -> Security & Privacy -> Privacy -> Full Disk Access

# Or use sudo for specific operations
sudo chown -R $(whoami) ~/.cache/huggingface
```

#### Issue: M3 Mac performance issues
**Solution**:
```bash
# Enable Apple Silicon optimizations
echo "USE_MPS=true" >> pdf-service/.env
echo "PYTORCH_ENABLE_MPS_FALLBACK=1" >> pdf-service/.env

# Check Rosetta usage
arch
# Should return "arm64" for native execution
```

### Ubuntu/Linux Issues

#### Issue: Permission denied for Docker
**Solution**:
```bash
# Add user to docker group
sudo usermod -aG docker $USER
newgrp docker

# Or use sudo for docker commands
sudo docker ps
```

#### Issue: "libGL.so.1: cannot open shared object file"
**Solution**:
```bash
# Install OpenGL libraries
sudo apt install libgl1-mesa-glx libglib2.0-0

# For headless servers
sudo apt install xvfb
export DISPLAY=:99
Xvfb :99 -screen 0 1024x768x24 &
```

### Windows Issues

#### Issue: Path length limitations
**Solution**:
```powershell
# Enable long paths in Windows
New-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem" -Name "LongPathsEnabled" -Value 1 -PropertyType DWORD -Force

# Or use WSL2 for development
wsl --install -d Ubuntu-22.04
```

#### Issue: Line ending issues
**Solution**:
```bash
# Configure Git to handle line endings
git config --global core.autocrlf true

# Convert existing files
find . -name "*.js" -o -name "*.py" | xargs dos2unix
```

## Monitoring and Alerting

### Set Up Monitoring
```bash
# Install monitoring tools
npm install -g pm2
pip install prometheus-client

# Start services with PM2
pm2 start ecosystem.config.js
pm2 monit

# Set up Prometheus metrics
curl http://localhost:3001/metrics
curl http://localhost:8000/metrics
```

### Health Check Scripts
```bash
#!/bin/bash
# health-check.sh

# Check all services
services=("3001" "8000" "5432" "7687" "6379")
for port in "${services[@]}"; do
  if ! nc -z localhost $port; then
    echo "Service on port $port is down!"
    # Send alert or restart service
  fi
done

# Check disk space
if [ $(df / | tail -1 | awk '{print $5}' | sed 's/%//') -gt 90 ]; then
  echo "Disk space critical!"
fi

# Check memory usage
if [ $(free | grep Mem | awk '{print ($3/$2) * 100.0}' | cut -d. -f1) -gt 90 ]; then
  echo "Memory usage critical!"
fi
```

## Getting Help

### Diagnostic Information to Collect

When reporting issues, please include:

1. **System Information**:
   ```bash
   uname -a
   node --version
   python --version
   docker --version
   ```

2. **Service Status**:
   ```bash
   curl http://localhost:3001/api/health
   curl http://localhost:8000/health
   docker ps
   ```

3. **Error Logs**:
   ```bash
   tail -50 backend/logs/backend.log
   tail -50 pdf-service/logs/app.log
   docker logs education-assistant-postgres-1 --tail 50
   ```

4. **Configuration**:
   ```bash
   cat backend/.env | grep -v SECRET
   cat pdf-service/.env | grep -v SECRET
   ```

5. **Resource Usage**:
   ```bash
   htop -n 1
   df -h
   free -h
   ```

### Support Channels

1. **Documentation**: Check other guides first
   - [SETUP_GUIDE.md](./SETUP_GUIDE.md)
   - [API_DOCUMENTATION.md](./API_DOCUMENTATION.md)
   - [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md)

2. **Self-Diagnosis**: Run diagnostic scripts
   ```bash
   npm run diagnose
   python pdf-service/diagnose_tests.py
   ```

3. **Community Support**: 
   - GitHub Issues for bugs
   - GitHub Discussions for questions
   - Stack Overflow with tag `education-assistant`

4. **Professional Support**: 
   - Commercial support available
   - Custom deployment assistance
   - Performance optimization consulting

---

**Last Updated**: November 3, 2025  
**Guide Version**: 2.0.0  
**Covers**: Backend v2.0.0, PDF Service v1.0.0