#!/bin/bash

# Education Assistant Deployment Script
# Handles deployment to production environment

set -e  # Exit on any error

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
COMPOSE_FILE="docker-compose.production.yml"
ENV_FILE=".env.production"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Logging functions
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Help function
show_help() {
    cat << EOF
Education Assistant Deployment Script

Usage: $0 [OPTIONS] COMMAND

Commands:
    deploy          Deploy the application
    update          Update existing deployment
    rollback        Rollback to previous version
    status          Show deployment status
    logs            Show application logs
    backup          Create database backup
    restore         Restore from backup
    migrate         Run database migrations
    health          Check application health

Options:
    -e, --env FILE      Environment file (default: .env.production)
    -f, --force         Force deployment without confirmation
    -v, --verbose       Verbose output
    -h, --help          Show this help message

Examples:
    $0 deploy                    # Deploy with confirmation
    $0 deploy --force            # Deploy without confirmation
    $0 update                    # Update existing deployment
    $0 rollback                  # Rollback to previous version
    $0 logs backend              # Show backend logs
    $0 backup                    # Create database backup

EOF
}

# Parse command line arguments
FORCE=false
VERBOSE=false

while [[ $# -gt 0 ]]; do
    case $1 in
        -e|--env)
            ENV_FILE="$2"
            shift 2
            ;;
        -f|--force)
            FORCE=true
            shift
            ;;
        -v|--verbose)
            VERBOSE=true
            shift
            ;;
        -h|--help)
            show_help
            exit 0
            ;;
        *)
            COMMAND="$1"
            shift
            break
            ;;
    esac
done

# Set verbose mode
if [ "$VERBOSE" = true ]; then
    set -x
fi

# Change to project root
cd "$PROJECT_ROOT"

# Check if environment file exists
if [ ! -f "$ENV_FILE" ]; then
    log_error "Environment file $ENV_FILE not found!"
    log_info "Please create the environment file with required variables."
    exit 1
fi

# Load environment variables
set -a
source "$ENV_FILE"
set +a

# Validate required environment variables
validate_env() {
    local required_vars=(
        "POSTGRES_PASSWORD"
        "NEO4J_PASSWORD"
        "JWT_SECRET"
    )
    
    local missing_vars=()
    
    for var in "${required_vars[@]}"; do
        if [ -z "${!var}" ]; then
            missing_vars+=("$var")
        fi
    done
    
    if [ ${#missing_vars[@]} -ne 0 ]; then
        log_error "Missing required environment variables:"
        for var in "${missing_vars[@]}"; do
            log_error "  - $var"
        done
        exit 1
    fi
}

# Pre-deployment checks
pre_deployment_checks() {
    log_info "Running pre-deployment checks..."
    
    # Check Docker and Docker Compose
    if ! command -v docker &> /dev/null; then
        log_error "Docker is not installed or not in PATH"
        exit 1
    fi
    
    if ! command -v docker-compose &> /dev/null; then
        log_error "Docker Compose is not installed or not in PATH"
        exit 1
    fi
    
    # Check if Docker daemon is running
    if ! docker info &> /dev/null; then
        log_error "Docker daemon is not running"
        exit 1
    fi
    
    # Validate environment variables
    validate_env
    
    # Check disk space (require at least 5GB free)
    local available_space=$(df . | awk 'NR==2 {print $4}')
    local required_space=5242880  # 5GB in KB
    
    if [ "$available_space" -lt "$required_space" ]; then
        log_warning "Low disk space: $(($available_space / 1024 / 1024))GB available, 5GB recommended"
        if [ "$FORCE" = false ]; then
            read -p "Continue anyway? (y/N): " -n 1 -r
            echo
            if [[ ! $REPLY =~ ^[Yy]$ ]]; then
                exit 1
            fi
        fi
    fi
    
    log_success "Pre-deployment checks passed"
}

# Create backup
create_backup() {
    log_info "Creating database backup..."
    
    local backup_dir="backups/$(date +%Y%m%d_%H%M%S)"
    mkdir -p "$backup_dir"
    
    # Backup PostgreSQL
    docker-compose -f "$COMPOSE_FILE" exec -T postgres pg_dump \
        -U "${POSTGRES_USER:-education_user}" \
        -d "${POSTGRES_DB:-education_db}" \
        --no-password > "$backup_dir/postgres_backup.sql"
    
    # Backup Neo4j (if running)
    if docker-compose -f "$COMPOSE_FILE" ps neo4j | grep -q "Up"; then
        docker-compose -f "$COMPOSE_FILE" exec -T neo4j neo4j-admin dump \
            --database=education --to=/backups/neo4j_backup.dump
        docker cp "$(docker-compose -f "$COMPOSE_FILE" ps -q neo4j):/backups/neo4j_backup.dump" \
            "$backup_dir/neo4j_backup.dump"
    fi
    
    # Create metadata file
    cat > "$backup_dir/metadata.json" << EOF
{
    "timestamp": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
    "version": "$(git rev-parse HEAD 2>/dev/null || echo 'unknown')",
    "environment": "production",
    "databases": ["postgres", "neo4j"]
}
EOF
    
    log_success "Backup created in $backup_dir"
    echo "$backup_dir"
}

# Run database migrations
run_migrations() {
    log_info "Running database migrations..."
    
    # Wait for database to be ready
    docker-compose -f "$COMPOSE_FILE" exec backend \
        node -e "
        const { Pool } = require('pg');
        const pool = new Pool({
            host: process.env.POSTGRES_HOST,
            port: process.env.POSTGRES_PORT,
            database: process.env.POSTGRES_DB,
            user: process.env.POSTGRES_USER,
            password: process.env.POSTGRES_PASSWORD
        });
        
        async function waitForDb() {
            let retries = 30;
            while (retries > 0) {
                try {
                    const client = await pool.connect();
                    await client.query('SELECT 1');
                    client.release();
                    console.log('Database is ready');
                    process.exit(0);
                } catch (error) {
                    console.log('Waiting for database...', retries);
                    retries--;
                    await new Promise(resolve => setTimeout(resolve, 2000));
                }
            }
            console.error('Database connection timeout');
            process.exit(1);
        }
        
        waitForDb();
        "
    
    # Run migrations
    docker-compose -f "$COMPOSE_FILE" exec backend \
        node -e "
        const MigrationService = require('./src/services/infrastructure/MigrationService');
        const { db } = require('./src/config/database');
        const Logger = require('./src/utils/Logger');
        
        async function runMigrations() {
            const logger = new Logger('migration');
            const migrationService = new MigrationService(db, logger, {});
            
            try {
                await migrationService.initialize();
                const result = await migrationService.runMigrations();
                console.log('Migrations completed:', result);
                process.exit(0);
            } catch (error) {
                console.error('Migration failed:', error);
                process.exit(1);
            }
        }
        
        runMigrations();
        "
    
    log_success "Database migrations completed"
}

# Deploy application
deploy() {
    log_info "Starting deployment..."
    
    # Run pre-deployment checks
    pre_deployment_checks
    
    # Confirmation prompt
    if [ "$FORCE" = false ]; then
        log_warning "This will deploy the Education Assistant to production."
        read -p "Are you sure you want to continue? (y/N): " -n 1 -r
        echo
        if [[ ! $REPLY =~ ^[Yy]$ ]]; then
            log_info "Deployment cancelled"
            exit 0
        fi
    fi
    
    # Create backup before deployment
    local backup_path=$(create_backup)
    
    # Pull latest images
    log_info "Pulling latest Docker images..."
    docker-compose -f "$COMPOSE_FILE" pull
    
    # Build application images
    log_info "Building application images..."
    docker-compose -f "$COMPOSE_FILE" build --no-cache
    
    # Start services
    log_info "Starting services..."
    docker-compose -f "$COMPOSE_FILE" up -d
    
    # Wait for services to be healthy
    log_info "Waiting for services to be healthy..."
    local max_attempts=60
    local attempt=0
    
    while [ $attempt -lt $max_attempts ]; do
        if docker-compose -f "$COMPOSE_FILE" ps | grep -q "unhealthy"; then
            log_info "Waiting for services to become healthy... ($((attempt + 1))/$max_attempts)"
            sleep 10
            ((attempt++))
        else
            break
        fi
    done
    
    if [ $attempt -eq $max_attempts ]; then
        log_error "Services failed to become healthy within timeout"
        log_info "Rolling back..."
        docker-compose -f "$COMPOSE_FILE" down
        exit 1
    fi
    
    # Run database migrations
    run_migrations
    
    # Final health check
    log_info "Performing final health check..."
    if ! curl -f http://localhost:3001/api/health >/dev/null 2>&1; then
        log_error "Health check failed"
        exit 1
    fi
    
    log_success "Deployment completed successfully!"
    log_info "Backup created at: $backup_path"
    log_info "Application is available at: http://localhost"
}

# Update existing deployment
update() {
    log_info "Updating deployment..."
    
    # Pull latest images
    docker-compose -f "$COMPOSE_FILE" pull
    
    # Recreate services with new images
    docker-compose -f "$COMPOSE_FILE" up -d --force-recreate
    
    # Run migrations
    run_migrations
    
    log_success "Update completed"
}

# Rollback deployment
rollback() {
    log_info "Rolling back deployment..."
    
    # List available backups
    if [ ! -d "backups" ] || [ -z "$(ls -A backups)" ]; then
        log_error "No backups found"
        exit 1
    fi
    
    log_info "Available backups:"
    ls -la backups/ | grep "^d" | awk '{print $9}' | grep -v "^\.$\|^\.\.$" | sort -r | head -5
    
    read -p "Enter backup directory name to restore from: " backup_name
    
    if [ ! -d "backups/$backup_name" ]; then
        log_error "Backup directory not found: $backup_name"
        exit 1
    fi
    
    # Stop services
    docker-compose -f "$COMPOSE_FILE" down
    
    # Restore databases
    log_info "Restoring databases..."
    
    # Start only database services
    docker-compose -f "$COMPOSE_FILE" up -d postgres redis neo4j
    
    # Wait for databases
    sleep 30
    
    # Restore PostgreSQL
    if [ -f "backups/$backup_name/postgres_backup.sql" ]; then
        docker-compose -f "$COMPOSE_FILE" exec -T postgres psql \
            -U "${POSTGRES_USER:-education_user}" \
            -d "${POSTGRES_DB:-education_db}" \
            < "backups/$backup_name/postgres_backup.sql"
    fi
    
    # Restore Neo4j
    if [ -f "backups/$backup_name/neo4j_backup.dump" ]; then
        docker cp "backups/$backup_name/neo4j_backup.dump" \
            "$(docker-compose -f "$COMPOSE_FILE" ps -q neo4j):/backups/restore.dump"
        docker-compose -f "$COMPOSE_FILE" exec neo4j neo4j-admin load \
            --from=/backups/restore.dump --database=education --force
    fi
    
    # Start all services
    docker-compose -f "$COMPOSE_FILE" up -d
    
    log_success "Rollback completed"
}

# Show deployment status
show_status() {
    log_info "Deployment Status:"
    echo
    
    # Show service status
    docker-compose -f "$COMPOSE_FILE" ps
    echo
    
    # Show resource usage
    log_info "Resource Usage:"
    docker stats --no-stream --format "table {{.Container}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.NetIO}}\t{{.BlockIO}}"
    echo
    
    # Show health status
    log_info "Health Status:"
    if curl -s http://localhost:3001/api/health/detailed | jq -r '.checks | to_entries[] | "\(.key): \(.value.status)"' 2>/dev/null; then
        :
    else
        log_warning "Could not retrieve health status"
    fi
}

# Show logs
show_logs() {
    local service="${1:-}"
    
    if [ -n "$service" ]; then
        docker-compose -f "$COMPOSE_FILE" logs -f "$service"
    else
        docker-compose -f "$COMPOSE_FILE" logs -f
    fi
}

# Check application health
check_health() {
    log_info "Checking application health..."
    
    if curl -s http://localhost:3001/api/health/detailed | jq . 2>/dev/null; then
        log_success "Health check completed"
    else
        log_error "Health check failed"
        exit 1
    fi
}

# Main command dispatcher
case "${COMMAND:-}" in
    deploy)
        deploy
        ;;
    update)
        update
        ;;
    rollback)
        rollback
        ;;
    status)
        show_status
        ;;
    logs)
        show_logs "$@"
        ;;
    backup)
        create_backup
        ;;
    migrate)
        run_migrations
        ;;
    health)
        check_health
        ;;
    *)
        log_error "Unknown command: ${COMMAND:-}"
        echo
        show_help
        exit 1
        ;;
esac