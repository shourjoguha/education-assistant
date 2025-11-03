# Education Assistant - Deployment Guide

## Overview

This guide covers production deployment of the Education Assistant system, including containerization, orchestration, monitoring, and scaling strategies.

## Deployment Architecture

### Production Architecture
```
┌─────────────────────────────────────────────────────────┐
│                    Load Balancer                         │
│                  (Nginx/HAProxy)                        │
└────────────────────┬────────────────────────────────────┘
                     │
        ┌────────────┼────────────┐
        │            │            │
        ▼            ▼            ▼
┌─────────────┐ ┌─────────────┐ ┌─────────────┐
│  Frontend   │ │  Backend    │ │ PDF Service │
│ (React/Nginx│ │ (Node.js)   │ │ (Python)    │
│   Pods)     │ │   Pods)     │ │   Pods)     │
└─────────────┘ └─────────────┘ └─────────────┘
        │            │            │
        └────────────┼────────────┘
                     │
        ┌────────────┼────────────┐
        │            │            │
        ▼            ▼            ▼
┌─────────────┐ ┌─────────────┐ ┌─────────────┐
│ PostgreSQL  │ │    Neo4j    │ │    Redis    │
│  (Primary/  │ │ (Cluster)   │ │ (Cluster)   │
│  Replica)   │ │             │ │             │
└─────────────┘ └─────────────┘ └─────────────┘
```

## Container Images

### Build Production Images

#### Backend Image
```dockerfile
# backend/Dockerfile.production
FROM node:18-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production

COPY . .
RUN npm run build

FROM node:18-alpine AS runtime

RUN addgroup -g 1001 -S nodejs
RUN adduser -S nodejs -u 1001

WORKDIR /app

COPY --from=builder --chown=nodejs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nodejs:nodejs /app/dist ./dist
COPY --from=builder --chown=nodejs:nodejs /app/package.json ./package.json

USER nodejs

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node healthcheck.js

CMD ["node", "dist/server.js"]
```

#### PDF Service Image
```dockerfile
# pdf-service/Dockerfile.production
FROM python:3.10-slim AS builder

# Install system dependencies
RUN apt-get update && apt-get install -y \
    tesseract-ocr \
    poppler-utils \
    libgl1-mesa-glx \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

FROM python:3.10-slim AS runtime

# Install runtime dependencies
RUN apt-get update && apt-get install -y \
    tesseract-ocr \
    poppler-utils \
    libgl1-mesa-glx \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

RUN adduser --disabled-password --gecos '' --uid 1001 appuser

WORKDIR /app

COPY --from=builder /usr/local/lib/python3.10/site-packages /usr/local/lib/python3.10/site-packages
COPY --from=builder --chown=appuser:appuser /app .

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
  CMD python -c "import requests; requests.get('http://localhost:8000/health')"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

#### Frontend Image
```dockerfile
# frontend/Dockerfile.production
FROM node:18-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM nginx:alpine AS runtime

COPY --from=builder /app/build /usr/share/nginx/html
COPY nginx.conf /etc/nginx/nginx.conf

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
```

### Build Commands
```bash
# Build all images
docker build -f backend/Dockerfile.production -t education-assistant-backend:latest ./backend
docker build -f pdf-service/Dockerfile.production -t education-assistant-pdf-service:latest ./pdf-service
docker build -f frontend/Dockerfile.production -t education-assistant-frontend:latest ./frontend

# Tag for registry
docker tag education-assistant-backend:latest your-registry.com/education-assistant-backend:v2.0.0
docker tag education-assistant-pdf-service:latest your-registry.com/education-assistant-pdf-service:v1.0.0
docker tag education-assistant-frontend:latest your-registry.com/education-assistant-frontend:v2.0.0

# Push to registry
docker push your-registry.com/education-assistant-backend:v2.0.0
docker push your-registry.com/education-assistant-pdf-service:v1.0.0
docker push your-registry.com/education-assistant-frontend:v2.0.0
```

## Kubernetes Deployment

### Namespace and ConfigMaps

```yaml
# k8s/namespace.yaml
apiVersion: v1
kind: Namespace
metadata:
  name: education-assistant
  labels:
    name: education-assistant
```

```yaml
# k8s/configmap.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: app-config
  namespace: education-assistant
data:
  NODE_ENV: "production"
  LOG_LEVEL: "info"
  PDF_SERVICE_URL: "http://pdf-service:8000"
  REDIS_URL: "redis://redis-service:6379"
  NEO4J_URI: "bolt://neo4j-service:7687"
```

### Secrets
```yaml
# k8s/secrets.yaml
apiVersion: v1
kind: Secret
metadata:
  name: app-secrets
  namespace: education-assistant
type: Opaque
data:
  DATABASE_URL: <base64-encoded-database-url>
  JWT_SECRET: <base64-encoded-jwt-secret>
  NEO4J_PASSWORD: <base64-encoded-neo4j-password>
```

### Backend Deployment
```yaml
# k8s/backend-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: backend
  namespace: education-assistant
spec:
  replicas: 3
  selector:
    matchLabels:
      app: backend
  template:
    metadata:
      labels:
        app: backend
    spec:
      containers:
      - name: backend
        image: your-registry.com/education-assistant-backend:v2.0.0
        ports:
        - containerPort: 3001
        env:
        - name: NODE_ENV
          valueFrom:
            configMapKeyRef:
              name: app-config
              key: NODE_ENV
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: app-secrets
              key: DATABASE_URL
        - name: JWT_SECRET
          valueFrom:
            secretKeyRef:
              name: app-secrets
              key: JWT_SECRET
        resources:
          requests:
            memory: "512Mi"
            cpu: "250m"
          limits:
            memory: "1Gi"
            cpu: "500m"
        livenessProbe:
          httpGet:
            path: /api/health
            port: 3001
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /api/health/ready
            port: 3001
          initialDelaySeconds: 5
          periodSeconds: 5
---
apiVersion: v1
kind: Service
metadata:
  name: backend-service
  namespace: education-assistant
spec:
  selector:
    app: backend
  ports:
  - port: 3001
    targetPort: 3001
  type: ClusterIP
```

### PDF Service Deployment
```yaml
# k8s/pdf-service-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: pdf-service
  namespace: education-assistant
spec:
  replicas: 2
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
        image: your-registry.com/education-assistant-pdf-service:v1.0.0
        ports:
        - containerPort: 8000
        env:
        - name: LOG_LEVEL
          valueFrom:
            configMapKeyRef:
              name: app-config
              key: LOG_LEVEL
        - name: MAX_WORKERS
          value: "4"
        - name: MAX_BATCH_SIZE
          value: "32"
        resources:
          requests:
            memory: "2Gi"
            cpu: "1"
          limits:
            memory: "4Gi"
            cpu: "2"
        volumeMounts:
        - name: model-cache
          mountPath: /root/.cache/huggingface
        - name: app-cache
          mountPath: /app/cache
        livenessProbe:
          httpGet:
            path: /health
            port: 8000
          initialDelaySeconds: 60
          periodSeconds: 30
        readinessProbe:
          httpGet:
            path: /health/ready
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
  namespace: education-assistant
spec:
  selector:
    app: pdf-service
  ports:
  - port: 8000
    targetPort: 8000
  type: ClusterIP
```

### Database Deployments

#### PostgreSQL
```yaml
# k8s/postgresql-deployment.yaml
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: postgresql
  namespace: education-assistant
spec:
  serviceName: postgresql-service
  replicas: 1
  selector:
    matchLabels:
      app: postgresql
  template:
    metadata:
      labels:
        app: postgresql
    spec:
      containers:
      - name: postgresql
        image: pgvector/pgvector:pg15
        ports:
        - containerPort: 5432
        env:
        - name: POSTGRES_DB
          value: education_assistant
        - name: POSTGRES_USER
          value: postgres
        - name: POSTGRES_PASSWORD
          valueFrom:
            secretKeyRef:
              name: db-secrets
              key: postgres-password
        volumeMounts:
        - name: postgresql-storage
          mountPath: /var/lib/postgresql/data
        resources:
          requests:
            memory: "1Gi"
            cpu: "500m"
          limits:
            memory: "2Gi"
            cpu: "1"
  volumeClaimTemplates:
  - metadata:
      name: postgresql-storage
    spec:
      accessModes: ["ReadWriteOnce"]
      resources:
        requests:
          storage: 50Gi
---
apiVersion: v1
kind: Service
metadata:
  name: postgresql-service
  namespace: education-assistant
spec:
  selector:
    app: postgresql
  ports:
  - port: 5432
    targetPort: 5432
  type: ClusterIP
```

#### Neo4j
```yaml
# k8s/neo4j-deployment.yaml
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: neo4j
  namespace: education-assistant
spec:
  serviceName: neo4j-service
  replicas: 1
  selector:
    matchLabels:
      app: neo4j
  template:
    metadata:
      labels:
        app: neo4j
    spec:
      containers:
      - name: neo4j
        image: neo4j:5.13-community
        ports:
        - containerPort: 7474
        - containerPort: 7687
        env:
        - name: NEO4J_AUTH
          valueFrom:
            secretKeyRef:
              name: db-secrets
              key: neo4j-auth
        - name: NEO4J_dbms_memory_heap_initial__size
          value: "2G"
        - name: NEO4J_dbms_memory_heap_max__size
          value: "4G"
        volumeMounts:
        - name: neo4j-data
          mountPath: /data
        - name: neo4j-logs
          mountPath: /logs
        resources:
          requests:
            memory: "2Gi"
            cpu: "500m"
          limits:
            memory: "4Gi"
            cpu: "1"
  volumeClaimTemplates:
  - metadata:
      name: neo4j-data
    spec:
      accessModes: ["ReadWriteOnce"]
      resources:
        requests:
          storage: 20Gi
  - metadata:
      name: neo4j-logs
    spec:
      accessModes: ["ReadWriteOnce"]
      resources:
        requests:
          storage: 5Gi
---
apiVersion: v1
kind: Service
metadata:
  name: neo4j-service
  namespace: education-assistant
spec:
  selector:
    app: neo4j
  ports:
  - name: http
    port: 7474
    targetPort: 7474
  - name: bolt
    port: 7687
    targetPort: 7687
  type: ClusterIP
```

### Auto-Scaling
```yaml
# k8s/hpa.yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: backend-hpa
  namespace: education-assistant
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: backend
  minReplicas: 3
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
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: pdf-service-hpa
  namespace: education-assistant
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: pdf-service
  minReplicas: 2
  maxReplicas: 8
  metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 80
  - type: Resource
    resource:
      name: memory
      target:
        type: Utilization
        averageUtilization: 85
```

### Ingress Configuration
```yaml
# k8s/ingress.yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: education-assistant-ingress
  namespace: education-assistant
  annotations:
    kubernetes.io/ingress.class: nginx
    cert-manager.io/cluster-issuer: letsencrypt-prod
    nginx.ingress.kubernetes.io/ssl-redirect: "true"
    nginx.ingress.kubernetes.io/proxy-body-size: "50m"
spec:
  tls:
  - hosts:
    - your-domain.com
    - api.your-domain.com
    secretName: education-assistant-tls
  rules:
  - host: your-domain.com
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: frontend-service
            port:
              number: 80
  - host: api.your-domain.com
    http:
      paths:
      - path: /api
        pathType: Prefix
        backend:
          service:
            name: backend-service
            port:
              number: 3001
      - path: /pdf-service
        pathType: Prefix
        backend:
          service:
            name: pdf-service
            port:
              number: 8000
```

## Monitoring and Observability

### Prometheus Configuration
```yaml
# k8s/prometheus-config.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: prometheus-config
  namespace: education-assistant
data:
  prometheus.yml: |
    global:
      scrape_interval: 15s
      evaluation_interval: 15s

    scrape_configs:
    - job_name: 'backend'
      static_configs:
      - targets: ['backend-service:3001']
      metrics_path: '/api/metrics'

    - job_name: 'pdf-service'
      static_configs:
      - targets: ['pdf-service:8000']
      metrics_path: '/metrics'

    - job_name: 'kubernetes-pods'
      kubernetes_sd_configs:
      - role: pod
      relabel_configs:
      - source_labels: [__meta_kubernetes_pod_annotation_prometheus_io_scrape]
        action: keep
        regex: true
```

### Grafana Dashboard
```json
{
  "dashboard": {
    "title": "Education Assistant Monitoring",
    "panels": [
      {
        "title": "Document Processing Rate",
        "type": "graph",
        "targets": [
          {
            "expr": "rate(documents_processed_total[5m])",
            "legendFormat": "Documents/sec"
          }
        ]
      },
      {
        "title": "API Response Time",
        "type": "graph",
        "targets": [
          {
            "expr": "histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m]))",
            "legendFormat": "95th percentile"
          }
        ]
      },
      {
        "title": "Memory Usage",
        "type": "graph",
        "targets": [
          {
            "expr": "container_memory_usage_bytes{pod=~\"backend.*|pdf-service.*\"}",
            "legendFormat": "{{pod}}"
          }
        ]
      }
    ]
  }
}
```

### Alerting Rules
```yaml
# k8s/alert-rules.yaml
apiVersion: monitoring.coreos.com/v1
kind: PrometheusRule
metadata:
  name: education-assistant-alerts
  namespace: education-assistant
spec:
  groups:
  - name: education-assistant
    rules:
    - alert: HighMemoryUsage
      expr: container_memory_usage_bytes / container_spec_memory_limit_bytes > 0.9
      for: 5m
      labels:
        severity: warning
      annotations:
        summary: "High memory usage on {{ $labels.pod }}"
        description: "Memory usage is above 90% for 5 minutes"

    - alert: HighErrorRate
      expr: rate(http_requests_total{status=~"5.."}[5m]) > 0.1
      for: 2m
      labels:
        severity: critical
      annotations:
        summary: "High error rate detected"
        description: "Error rate is above 10% for 2 minutes"

    - alert: ServiceDown
      expr: up == 0
      for: 1m
      labels:
        severity: critical
      annotations:
        summary: "Service {{ $labels.job }} is down"
        description: "Service has been down for more than 1 minute"
```

## Security Configuration

### Network Policies
```yaml
# k8s/network-policy.yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: education-assistant-network-policy
  namespace: education-assistant
spec:
  podSelector: {}
  policyTypes:
  - Ingress
  - Egress
  ingress:
  - from:
    - namespaceSelector:
        matchLabels:
          name: ingress-nginx
    - podSelector:
        matchLabels:
          app: backend
    - podSelector:
        matchLabels:
          app: pdf-service
  egress:
  - to:
    - podSelector:
        matchLabels:
          app: postgresql
    ports:
    - protocol: TCP
      port: 5432
  - to:
    - podSelector:
        matchLabels:
          app: neo4j
    ports:
    - protocol: TCP
      port: 7687
  - to:
    - podSelector:
        matchLabels:
          app: redis
    ports:
    - protocol: TCP
      port: 6379
```

### Pod Security Policy
```yaml
# k8s/pod-security-policy.yaml
apiVersion: policy/v1beta1
kind: PodSecurityPolicy
metadata:
  name: education-assistant-psp
spec:
  privileged: false
  allowPrivilegeEscalation: false
  requiredDropCapabilities:
    - ALL
  volumes:
    - 'configMap'
    - 'emptyDir'
    - 'projected'
    - 'secret'
    - 'downwardAPI'
    - 'persistentVolumeClaim'
  runAsUser:
    rule: 'MustRunAsNonRoot'
  seLinux:
    rule: 'RunAsAny'
  fsGroup:
    rule: 'RunAsAny'
```

## Backup and Recovery

### Database Backup Jobs
```yaml
# k8s/backup-cronjob.yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: postgresql-backup
  namespace: education-assistant
spec:
  schedule: "0 2 * * *"  # Daily at 2 AM
  jobTemplate:
    spec:
      template:
        spec:
          containers:
          - name: postgres-backup
            image: postgres:15
            command:
            - /bin/bash
            - -c
            - |
              pg_dump -h postgresql-service -U postgres education_assistant | \
              gzip > /backup/backup-$(date +%Y%m%d-%H%M%S).sql.gz
              # Upload to cloud storage
              aws s3 cp /backup/backup-$(date +%Y%m%d-%H%M%S).sql.gz \
                s3://your-backup-bucket/postgresql/
            env:
            - name: PGPASSWORD
              valueFrom:
                secretKeyRef:
                  name: db-secrets
                  key: postgres-password
            volumeMounts:
            - name: backup-storage
              mountPath: /backup
          volumes:
          - name: backup-storage
            emptyDir: {}
          restartPolicy: OnFailure
---
apiVersion: batch/v1
kind: CronJob
metadata:
  name: neo4j-backup
  namespace: education-assistant
spec:
  schedule: "0 3 * * *"  # Daily at 3 AM
  jobTemplate:
    spec:
      template:
        spec:
          containers:
          - name: neo4j-backup
            image: neo4j:5.13-community
            command:
            - /bin/bash
            - -c
            - |
              neo4j-admin database dump neo4j --to-path=/backup
              tar -czf /backup/neo4j-backup-$(date +%Y%m%d-%H%M%S).tar.gz /backup/neo4j.dump
              # Upload to cloud storage
              aws s3 cp /backup/neo4j-backup-$(date +%Y%m%d-%H%M%S).tar.gz \
                s3://your-backup-bucket/neo4j/
            volumeMounts:
            - name: backup-storage
              mountPath: /backup
          volumes:
          - name: backup-storage
            emptyDir: {}
          restartPolicy: OnFailure
```

## Deployment Scripts

### Deployment Automation
```bash
#!/bin/bash
# deploy.sh

set -e

# Configuration
NAMESPACE="education-assistant"
REGISTRY="your-registry.com"
VERSION=${1:-"latest"}

echo "Deploying Education Assistant v${VERSION}"

# Create namespace if it doesn't exist
kubectl create namespace ${NAMESPACE} --dry-run=client -o yaml | kubectl apply -f -

# Apply configurations
kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/secrets.yaml

# Deploy databases
kubectl apply -f k8s/postgresql-deployment.yaml
kubectl apply -f k8s/neo4j-deployment.yaml
kubectl apply -f k8s/redis-deployment.yaml

# Wait for databases to be ready
echo "Waiting for databases to be ready..."
kubectl wait --for=condition=ready pod -l app=postgresql -n ${NAMESPACE} --timeout=300s
kubectl wait --for=condition=ready pod -l app=neo4j -n ${NAMESPACE} --timeout=300s
kubectl wait --for=condition=ready pod -l app=redis -n ${NAMESPACE} --timeout=300s

# Deploy applications
kubectl apply -f k8s/backend-deployment.yaml
kubectl apply -f k8s/pdf-service-deployment.yaml
kubectl apply -f k8s/frontend-deployment.yaml

# Wait for applications to be ready
echo "Waiting for applications to be ready..."
kubectl wait --for=condition=ready pod -l app=backend -n ${NAMESPACE} --timeout=300s
kubectl wait --for=condition=ready pod -l app=pdf-service -n ${NAMESPACE} --timeout=300s
kubectl wait --for=condition=ready pod -l app=frontend -n ${NAMESPACE} --timeout=300s

# Apply ingress
kubectl apply -f k8s/ingress.yaml

# Apply monitoring
kubectl apply -f k8s/prometheus-config.yaml
kubectl apply -f k8s/alert-rules.yaml

# Apply auto-scaling
kubectl apply -f k8s/hpa.yaml

# Apply backup jobs
kubectl apply -f k8s/backup-cronjob.yaml

echo "Deployment completed successfully!"
echo "Services:"
kubectl get services -n ${NAMESPACE}
echo ""
echo "Pods:"
kubectl get pods -n ${NAMESPACE}
```

### Health Check Script
```bash
#!/bin/bash
# health-check.sh

NAMESPACE="education-assistant"

echo "Checking Education Assistant health..."

# Check pod status
echo "Pod Status:"
kubectl get pods -n ${NAMESPACE}

# Check service endpoints
echo -e "\nService Health Checks:"

# Backend health
BACKEND_POD=$(kubectl get pods -n ${NAMESPACE} -l app=backend -o jsonpath='{.items[0].metadata.name}')
if kubectl exec -n ${NAMESPACE} ${BACKEND_POD} -- curl -f http://localhost:3001/api/health > /dev/null 2>&1; then
    echo "✓ Backend: Healthy"
else
    echo "✗ Backend: Unhealthy"
fi

# PDF Service health
PDF_POD=$(kubectl get pods -n ${NAMESPACE} -l app=pdf-service -o jsonpath='{.items[0].metadata.name}')
if kubectl exec -n ${NAMESPACE} ${PDF_POD} -- curl -f http://localhost:8000/health > /dev/null 2>&1; then
    echo "✓ PDF Service: Healthy"
else
    echo "✗ PDF Service: Unhealthy"
fi

# Database connectivity
POSTGRES_POD=$(kubectl get pods -n ${NAMESPACE} -l app=postgresql -o jsonpath='{.items[0].metadata.name}')
if kubectl exec -n ${NAMESPACE} ${POSTGRES_POD} -- pg_isready > /dev/null 2>&1; then
    echo "✓ PostgreSQL: Ready"
else
    echo "✗ PostgreSQL: Not Ready"
fi

# Check ingress
echo -e "\nIngress Status:"
kubectl get ingress -n ${NAMESPACE}

# Check HPA
echo -e "\nAuto-scaling Status:"
kubectl get hpa -n ${NAMESPACE}
```

## Performance Optimization

### Resource Tuning
```yaml
# Production resource recommendations
resources:
  backend:
    requests:
      memory: "512Mi"
      cpu: "250m"
    limits:
      memory: "1Gi"
      cpu: "500m"
  
  pdf-service:
    requests:
      memory: "2Gi"
      cpu: "1"
    limits:
      memory: "4Gi"
      cpu: "2"
  
  postgresql:
    requests:
      memory: "2Gi"
      cpu: "1"
    limits:
      memory: "4Gi"
      cpu: "2"
  
  neo4j:
    requests:
      memory: "2Gi"
      cpu: "500m"
    limits:
      memory: "4Gi"
      cpu: "1"
```

### Database Optimization
```sql
-- PostgreSQL optimization
ALTER SYSTEM SET shared_buffers = '1GB';
ALTER SYSTEM SET effective_cache_size = '3GB';
ALTER SYSTEM SET maintenance_work_mem = '256MB';
ALTER SYSTEM SET checkpoint_completion_target = 0.9;
ALTER SYSTEM SET wal_buffers = '16MB';
ALTER SYSTEM SET default_statistics_target = 100;
SELECT pg_reload_conf();
```

## Disaster Recovery

### Backup Strategy
1. **Database Backups**: Daily automated backups to cloud storage
2. **Configuration Backups**: Version-controlled Kubernetes manifests
3. **Application State**: Stateless applications, no local state to backup
4. **Persistent Volumes**: Regular snapshots of PVCs

### Recovery Procedures
```bash
# Restore PostgreSQL from backup
kubectl exec -it postgresql-0 -n education-assistant -- \
  psql -U postgres -c "DROP DATABASE IF EXISTS education_assistant;"
kubectl exec -it postgresql-0 -n education-assistant -- \
  psql -U postgres -c "CREATE DATABASE education_assistant;"
kubectl exec -i postgresql-0 -n education-assistant -- \
  psql -U postgres education_assistant < backup.sql

# Restore Neo4j from backup
kubectl exec -it neo4j-0 -n education-assistant -- \
  neo4j-admin database load neo4j --from-path=/backup/neo4j.dump --overwrite-destination
```

## Maintenance

### Rolling Updates
```bash
# Update backend
kubectl set image deployment/backend backend=your-registry.com/education-assistant-backend:v2.1.0 -n education-assistant

# Update PDF service
kubectl set image deployment/pdf-service pdf-service=your-registry.com/education-assistant-pdf-service:v1.1.0 -n education-assistant

# Monitor rollout
kubectl rollout status deployment/backend -n education-assistant
kubectl rollout status deployment/pdf-service -n education-assistant
```

### Scaling Operations
```bash
# Scale backend
kubectl scale deployment backend --replicas=5 -n education-assistant

# Scale PDF service
kubectl scale deployment pdf-service --replicas=4 -n education-assistant

# Check scaling status
kubectl get hpa -n education-assistant
```

---

**Last Updated**: November 3, 2025  
**Guide Version**: 2.0.0  
**Kubernetes Version**: 1.28+