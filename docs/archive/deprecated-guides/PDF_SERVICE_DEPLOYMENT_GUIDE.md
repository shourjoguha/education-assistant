# PDF Service Deployment Guide

## Table of Contents
- [Production Deployment](#production-deployment)
- [Scaling and Load Balancing](#scaling-and-load-balancing)
- [Monitoring and Alerting](#monitoring-and-alerting)
- [Security Best Practices](#security-best-practices)
- [Disaster Recovery](#disaster-recovery)

## Production Deployment

### Prerequisites

**Infrastructure Requirements**:
- Linux server (Ubuntu 20.04+ or similar)
- Minimum 16GB RAM (32GB recommended)
- 50GB disk space
- Docker and Docker Compose installed
- SSL certificate for HTTPS
- Reverse proxy (Nginx or similar)

**Network Requirements**:
- Open ports: 8000 (API), 9090 (metrics)
- Firewall configured
- Load balancer (optional, for scaling)

### Deployment Steps

#### 1. Server Setup

```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh

# Install Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose

# Install system dependencies
sudo apt install -y tesseract-ocr poppler-utils
```

#### 2. Application Deployment

```bash
# Clone repository
git clone https://github.com/your-org/education-assistant.git
cd education-assistant/pdf-service

# Create production environment file
cp .env.example .env.production

# Edit configuration
nano .env.production
```

**Production .env Configuration**:
```bash
# Server
HOST=0.0.0.0
PORT=8000
LOG_LEVEL=INFO
ENVIRONMENT=production

# Models
EMBEDDING_MODEL=sentence-transformers/all-MiniLM-L6-v2
DOCUMENT_MODEL=microsoft/layoutlmv3-base
MODEL_CACHE_DIR=/var/cache/models

# Resources
MAX_BATCH_SIZE=32
MAX_MEMORY_MB=16384
MAX_WORKERS=8
ENABLE_GPU=false

# Security
API_KEY_REQUIRED=true
ALLOWED_ORIGINS=https://yourdomain.com
RATE_LIMIT_PER_MINUTE=100

# Monitoring
ENABLE_METRICS=true
METRICS_PORT=9090
```

#### 3. Build and Deploy

```bash
# Build Docker image
docker build -t pdf-service:production .

# Start services
docker-compose -f docker-compose.production.yml up -d

# Verify deployment
curl http://localhost:8000/health
```

**docker-compose.production.yml**:
```yaml
version: '3.8'

services:
  pdf-service:
    image: pdf-service:production
    container_name: pdf-service
    restart: unless-stopped
    ports:
      - "8000:8000"
      - "9090:9090"
    volumes:
      - /var/cache/models:/root/.cache/huggingface
      - /var/lib/pdf-service/cache:/app/cache
      - /var/log/pdf-service:/app/logs
    environment:
      - HOST=0.0.0.0
      - PORT=8000
      - LOG_LEVEL=INFO
      - ENVIRONMENT=production
    deploy:
      resources:
        limits:
          cpus: '8'
          memory: 16G
        reservations:
          cpus: '4'
          memory: 8G
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8000/health"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 40s
    logging:
      driver: "json-file"
      options:
        max-size: "10m"
        max-file: "3"
```

#### 4. Nginx Reverse Proxy

```nginx
# /etc/nginx/sites-available/pdf-service

upstream pdf_service {
    least_conn;
    server localhost:8000 max_fails=3 fail_timeout=30s;
}

server {
    listen 80;
    server_name pdf.yourdomain.com;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name pdf.yourdomain.com;

    ssl_certificate /etc/letsencrypt/live/pdf.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/pdf.yourdomain.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;

    client_max_body_size 100M;
    client_body_timeout 300s;

    location / {
        proxy_pass http://pdf_service;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        
        proxy_connect_timeout 300s;
        proxy_send_timeout 300s;
        proxy_read_timeout 300s;
    }

    location /metrics {
        proxy_pass http://localhost:9090;
        allow 10.0.0.0/8;  # Internal network only
        deny all;
    }
}
```

Enable and restart Nginx:
```bash
sudo ln -s /etc/nginx/sites-available/pdf-service /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

#### 5. SSL Certificate

```bash
# Install Certbot
sudo apt install certbot python3-certbot-nginx

# Obtain certificate
sudo certbot --nginx -d pdf.yourdomain.com

# Auto-renewal
sudo certbot renew --dry-run
```

## Scaling and Load Balancing

### Horizontal Scaling

#### Docker Swarm Deployment

```bash
# Initialize swarm
docker swarm init

# Create service
docker service create \
  --name pdf-service \
  --replicas 3 \
  --publish 8000:8000 \
  --mount type=bind,source=/var/cache/models,target=/root/.cache/huggingface \
  pdf-service:production

# Scale service
docker service scale pdf-service=5

# Check status
docker service ps pdf-service
```

#### Kubernetes Deployment

**deployment.yaml**:
```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: pdf-service
spec:
  replicas: 3
  selector:
    matchLabels:
      app: pdf-service
  template:
    metadata:
      labels:
        app: pdf-service
    spec:
      containers:
      - name: pdf-service
        image: pdf-service:production
        ports:
        - containerPort: 8000
        - containerPort: 9090
        resources:
          requests:
            memory: "8Gi"
            cpu: "4"
          limits:
            memory: "16Gi"
            cpu: "8"
        volumeMounts:
        - name: model-cache
          mountPath: /root/.cache/huggingface
        - name: app-cache
          mountPath: /app/cache
        env:
        - name: MAX_WORKERS
          value: "8"
        - name: MAX_BATCH_SIZE
          value: "32"
        livenessProbe:
          httpGet:
            path: /health
            port: 8000
          initialDelaySeconds: 60
          periodSeconds: 30
        readinessProbe:
          httpGet:
            path: /health
            port: 8000
          initialDelaySeconds: 30
          periodSeconds: 10
      volumes:
      - name: model-cache
        persistentVolumeClaim:
          claimName: model-cache-pvc
      - name: app-cache
        persistentVolumeClaim:
          claimName: app-cache-pvc
---
apiVersion: v1
kind: Service
metadata:
  name: pdf-service
spec:
  selector:
    app: pdf-service
  ports:
  - name: http
    port: 8000
    targetPort: 8000
  - name: metrics
    port: 9090
    targetPort: 9090
  type: LoadBalancer
```

Deploy:
```bash
kubectl apply -f deployment.yaml
kubectl get pods
kubectl get services
```

### Load Balancing Strategies

#### Round Robin (Default)
```nginx
upstream pdf_service {
    server pdf-service-1:8000;
    server pdf-service-2:8000;
    server pdf-service-3:8000;
}
```

#### Least Connections (Recommended)
```nginx
upstream pdf_service {
    least_conn;
    server pdf-service-1:8000;
    server pdf-service-2:8000;
    server pdf-service-3:8000;
}
```

#### IP Hash (Session Affinity)
```nginx
upstream pdf_service {
    ip_hash;
    server pdf-service-1:8000;
    server pdf-service-2:8000;
    server pdf-service-3:8000;
}
```

### Auto-Scaling

#### Kubernetes HPA

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: pdf-service-hpa
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: pdf-service
  minReplicas: 2
  maxReplicas: 10
  metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 70
  - type: Resource
    resource:
      name: memory
      target:
        type: Utilization
        averageUtilization: 80
```

## Monitoring and Alerting

### Prometheus Setup

**prometheus.yml**:
```yaml
global:
  scrape_interval: 15s
  evaluation_interval: 15s

scrape_configs:
  - job_name: 'pdf-service'
    static_configs:
      - targets: ['pdf-service:9090']
    metrics_path: '/metrics'

  - job_name: 'node-exporter'
    static_configs:
      - targets: ['node-exporter:9100']

alerting:
  alertmanagers:
    - static_configs:
        - targets: ['alertmanager:9093']

rule_files:
  - 'alerts.yml'
```

**alerts.yml**:
```yaml
groups:
  - name: pdf_service_alerts
    interval: 30s
    rules:
      - alert: HighMemoryUsage
        expr: memory_usage_percent > 90
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "High memory usage on {{ $labels.instance }}"
          description: "Memory usage is {{ $value }}%"

      - alert: HighErrorRate
        expr: rate(http_requests_total{status=~"5.."}[5m]) > 0.05
        for: 5m
        labels:
          severity: critical
        annotations:
          summary: "High error rate detected"
          description: "Error rate is {{ $value }}"

      - alert: ServiceDown
        expr: up{job="pdf-service"} == 0
        for: 2m
        labels:
          severity: critical
        annotations:
          summary: "PDF Service is down"
          description: "Service has been down for more than 2 minutes"

      - alert: LargeProcessingQueue
        expr: queue_size > 100
        for: 10m
        labels:
          severity: warning
        annotations:
          summary: "Processing queue is backing up"
          description: "Queue size: {{ $value }} documents"
```

### Grafana Dashboard

```bash
# Start Grafana
docker run -d -p 3000:3000 --name=grafana grafana/grafana

# Access: http://localhost:3000
# Default credentials: admin/admin

# Add Prometheus data source
# URL: http://prometheus:9090

# Import dashboard
# Use dashboard ID: 1860 (Node Exporter Full)
# Create custom dashboard for PDF service metrics
```

### Log Aggregation

#### ELK Stack

```yaml
# docker-compose.elk.yml
version: '3.8'

services:
  elasticsearch:
    image: docker.elastic.co/elasticsearch/elasticsearch:8.5.0
    environment:
      - discovery.type=single-node
      - "ES_JAVA_OPTS=-Xms512m -Xmx512m"
    ports:
      - "9200:9200"

  logstash:
    image: docker.elastic.co/logstash/logstash:8.5.0
    volumes:
      - ./logstash.conf:/usr/share/logstash/pipeline/logstash.conf
    ports:
      - "5000:5000"

  kibana:
    image: docker.elastic.co/kibana/kibana:8.5.0
    ports:
      - "5601:5601"
    environment:
      - ELASTICSEARCH_HOSTS=http://elasticsearch:9200
```

## Security Best Practices

### API Authentication

```python
# app/middleware/auth.py
from fastapi import Security, HTTPException
from fastapi.security import APIKeyHeader

API_KEY_HEADER = APIKeyHeader(name="X-API-Key")

async def verify_api_key(api_key: str = Security(API_KEY_HEADER)):
    if api_key not in VALID_API_KEYS:
        raise HTTPException(status_code=403, detail="Invalid API key")
    return api_key
```

### Rate Limiting

```python
# app/middleware/rate_limit.py
from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)

@app.post("/api/v1/process")
@limiter.limit("10/minute")
async def process_pdf(request: Request):
    pass
```

### Input Validation

```python
# Validate file uploads
MAX_FILE_SIZE = 100 * 1024 * 1024  # 100MB
ALLOWED_EXTENSIONS = {'.pdf'}

def validate_upload(file: UploadFile):
    # Check file size
    if file.size > MAX_FILE_SIZE:
        raise HTTPException(400, "File too large")
    
    # Check extension
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(400, "Invalid file type")
    
    # Check magic bytes
    header = file.file.read(4)
    file.file.seek(0)
    if header != b'%PDF':
        raise HTTPException(400, "Not a valid PDF")
```

### Network Security

```bash
# Firewall rules
sudo ufw allow 22/tcp    # SSH
sudo ufw allow 80/tcp    # HTTP
sudo ufw allow 443/tcp   # HTTPS
sudo ufw deny 8000/tcp   # Block direct access
sudo ufw enable

# Only allow internal access to metrics
sudo ufw allow from 10.0.0.0/8 to any port 9090
```

### Secrets Management

```bash
# Use environment variables
export API_KEY=$(openssl rand -hex 32)

# Or use secrets manager
# AWS Secrets Manager
aws secretsmanager create-secret \
  --name pdf-service/api-key \
  --secret-string $API_KEY

# Kubernetes secrets
kubectl create secret generic pdf-service-secrets \
  --from-literal=api-key=$API_KEY
```

## Disaster Recovery

### Backup Strategy

#### Automated Backups

```bash
#!/bin/bash
# backup.sh

BACKUP_DIR="/var/backups/pdf-service"
DATE=$(date +%Y%m%d_%H%M%S)

# Backup cache
tar -czf "$BACKUP_DIR/cache-$DATE.tar.gz" /var/lib/pdf-service/cache

# Backup models
tar -czf "$BACKUP_DIR/models-$DATE.tar.gz" /var/cache/models

# Backup configuration
cp .env.production "$BACKUP_DIR/env-$DATE.backup"

# Backup logs
tar -czf "$BACKUP_DIR/logs-$DATE.tar.gz" /var/log/pdf-service

# Clean old backups (keep 30 days)
find "$BACKUP_DIR" -name "*.tar.gz" -mtime +30 -delete

echo "Backup completed: $DATE"
```

Schedule with cron:
```bash
# Run daily at 2 AM
0 2 * * * /opt/pdf-service/backup.sh
```

### Recovery Procedures

#### Service Recovery

```bash
# Stop service
docker-compose down

# Restore from backup
tar -xzf /var/backups/pdf-service/cache-latest.tar.gz -C /
tar -xzf /var/backups/pdf-service/models-latest.tar.gz -C /

# Restore configuration
cp /var/backups/pdf-service/env-latest.backup .env.production

# Restart service
docker-compose up -d

# Verify
curl http://localhost:8000/health
```

#### Database Recovery

```bash
# If using PostgreSQL for metadata
pg_restore -d pdf_service /var/backups/pdf-service/db-latest.dump

# Verify data
psql -d pdf_service -c "SELECT COUNT(*) FROM documents;"
```

### High Availability Setup

#### Active-Passive Failover

```bash
# Primary server
keepalived configuration for automatic failover

# /etc/keepalived/keepalived.conf
vrrp_instance VI_1 {
    state MASTER
    interface eth0
    virtual_router_id 51
    priority 100
    advert_int 1
    authentication {
        auth_type PASS
        auth_pass secret
    }
    virtual_ipaddress {
        192.168.1.100
    }
}
```

#### Active-Active with Load Balancer

```nginx
# Nginx load balancer with health checks
upstream pdf_service {
    least_conn;
    server pdf-service-1:8000 max_fails=3 fail_timeout=30s;
    server pdf-service-2:8000 max_fails=3 fail_timeout=30s backup;
}
```

### Monitoring and Alerts

```yaml
# Alert on service failure
- alert: ServiceFailure
  expr: up{job="pdf-service"} == 0
  for: 1m
  labels:
    severity: critical
  annotations:
    summary: "PDF Service is down"
    description: "Immediate action required"
```

## Deployment Checklist

### Pre-Deployment
- [ ] Review and test all configuration
- [ ] Backup current production environment
- [ ] Schedule maintenance window
- [ ] Notify stakeholders
- [ ] Prepare rollback plan

### Deployment
- [ ] Deploy to staging environment
- [ ] Run integration tests
- [ ] Deploy to production
- [ ] Verify health checks
- [ ] Monitor metrics and logs
- [ ] Test critical functionality

### Post-Deployment
- [ ] Monitor for 24 hours
- [ ] Review error logs
- [ ] Check performance metrics
- [ ] Verify backups
- [ ] Document any issues
- [ ] Update runbooks

## Next Steps

- [Setup Guide](./SETUP_GUIDE.md)
- [API Documentation](./API_DOCUMENTATION.md)
- [Operational Guide](./OPERATIONAL_GUIDE.md)
- [Troubleshooting Guide](./TROUBLESHOOTING_GUIDE.md)
