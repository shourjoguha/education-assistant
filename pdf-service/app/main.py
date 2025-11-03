"""Main FastAPI application"""

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import logging
from datetime import datetime
import psutil
import os

from app.config import settings
from app.logging_config import setup_logging
from app.service_registry import model_registry
from app.models import HealthStatus, ErrorResponse
from app.routers import pdf_processing, batch_processing, monitoring
from app.queue import get_queue
from app.monitoring import get_monitor
from app.scheduler import get_scheduler
from app import __version__

# Setup logging
setup_logging(settings.log_level)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan manager"""
    # Startup
    logger.info(f"Starting {settings.service_name} v{__version__}")
    logger.info(f"Configuration: {settings.dict()}")
    
    try:
        # Initialize model registry
        model_registry.initialize_default_models()
        
        # Start processing queue
        queue = get_queue()
        await queue.start()
        
        # Start resource monitor
        monitor = get_monitor()
        await monitor.start()
        
        # Start scheduler
        scheduler = get_scheduler()
        await scheduler.start()
        
        logger.info("Service initialization complete")
        
        yield
        
    finally:
        # Shutdown
        logger.info("Shutting down service...")
        
        # Stop queue
        queue = get_queue()
        await queue.stop()
        
        # Stop monitor
        monitor = get_monitor()
        await monitor.stop()
        
        # Stop scheduler
        scheduler = get_scheduler()
        await scheduler.stop()
        
        logger.info("Service shutdown complete")


# Create FastAPI app
app = FastAPI(
    title="PDF Processing Service",
    description="High-quality PDF processing microservice with ML capabilities",
    version=__version__,
    lifespan=lifespan
)

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Configure appropriately for production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(pdf_processing.router)
app.include_router(batch_processing.router)
app.include_router(monitoring.router)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Global exception handler"""
    logger.error(f"Unhandled exception: {str(exc)}", exc_info=True)
    
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content=ErrorResponse(
            error="InternalServerError",
            message="An unexpected error occurred",
            details={"error": str(exc)} if settings.log_level == "DEBUG" else None
        ).dict()
    )


@app.get("/", tags=["Root"])
async def root():
    """Root endpoint"""
    return {
        "service": settings.service_name,
        "version": __version__,
        "status": "running",
        "docs": "/docs"
    }


@app.get("/health", response_model=HealthStatus, tags=["Health"])
async def health_check():
    """Health check endpoint"""
    try:
        # Get resource usage
        process = psutil.Process(os.getpid())
        memory_info = process.memory_info()
        
        resource_usage = {
            "cpu_percent": process.cpu_percent(interval=0.1),
            "memory_mb": memory_info.rss / 1024 / 1024,
            "memory_percent": process.memory_percent(),
            "threads": process.num_threads()
        }
        
        # Get model status
        models_loaded = model_registry.get_loaded_models()
        
        return HealthStatus(
            status="healthy",
            service=settings.service_name,
            version=__version__,
            timestamp=datetime.utcnow(),
            models_loaded=models_loaded,
            resource_usage=resource_usage
        )
        
    except Exception as e:
        logger.error(f"Health check failed: {str(e)}")
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "status": "unhealthy",
                "error": str(e)
            }
        )


@app.get("/health/ready", tags=["Health"])
async def readiness_check():
    """Readiness check endpoint"""
    try:
        # Check if critical models are loaded or can be loaded
        models_status = model_registry.get_loaded_models()
        
        # Service is ready if at least the embedding model is available
        is_ready = "embedding" in models_status
        
        if is_ready:
            return {"status": "ready", "models": models_status}
        else:
            return JSONResponse(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                content={"status": "not_ready", "reason": "Models not initialized"}
            )
            
    except Exception as e:
        logger.error(f"Readiness check failed: {str(e)}")
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"status": "not_ready", "error": str(e)}
        )


@app.get("/health/live", tags=["Health"])
async def liveness_check():
    """Liveness check endpoint"""
    return {"status": "alive"}


@app.get("/metrics", tags=["Monitoring"])
async def get_metrics():
    """Get service metrics"""
    try:
        process = psutil.Process(os.getpid())
        memory_info = process.memory_info()
        
        # Get queue stats
        queue = get_queue()
        queue_stats = await queue.get_queue_stats()
        
        # Get resource monitor metrics
        monitor = get_monitor()
        resource_metrics = monitor.get_metrics_dict()
        
        metrics = {
            "timestamp": datetime.utcnow().isoformat(),
            "cpu": {
                "percent": process.cpu_percent(interval=0.1),
                "num_threads": process.num_threads()
            },
            "memory": {
                "rss_mb": memory_info.rss / 1024 / 1024,
                "vms_mb": memory_info.vms / 1024 / 1024,
                "percent": process.memory_percent()
            },
            "models": model_registry.get_loaded_models(),
            "queue": queue_stats,
            "resources": resource_metrics,
            "system": {
                "cpu_count": psutil.cpu_count(),
                "total_memory_mb": psutil.virtual_memory().total / 1024 / 1024,
                "available_memory_mb": psutil.virtual_memory().available / 1024 / 1024
            }
        }
        
        return metrics
        
    except Exception as e:
        logger.error(f"Failed to get metrics: {str(e)}")
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"error": str(e)}
        )


@app.post("/models/{model_name}/load", tags=["Models"])
async def load_model(model_name: str):
    """Load a specific model"""
    try:
        model_registry.load_model(model_name)
        return {"status": "success", "model": model_name, "loaded": True}
    except Exception as e:
        logger.error(f"Failed to load model {model_name}: {str(e)}")
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"error": str(e), "model": model_name}
        )


@app.post("/models/{model_name}/unload", tags=["Models"])
async def unload_model(model_name: str):
    """Unload a specific model"""
    try:
        model_registry.unload_model(model_name)
        return {"status": "success", "model": model_name, "loaded": False}
    except Exception as e:
        logger.error(f"Failed to unload model {model_name}: {str(e)}")
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"error": str(e), "model": model_name}
        )


@app.get("/models", tags=["Models"])
async def list_models():
    """List all registered models and their status"""
    return {
        "models": model_registry.get_loaded_models(),
        "config": {
            "embedding_model": settings.embedding_model,
            "document_model": settings.document_model
        }
    }


if __name__ == "__main__":
    import uvicorn
    
    uvicorn.run(
        "app.main:app",
        host=settings.service_host,
        port=settings.service_port,
        reload=settings.log_level == "DEBUG",
        log_level=settings.log_level.lower()
    )
