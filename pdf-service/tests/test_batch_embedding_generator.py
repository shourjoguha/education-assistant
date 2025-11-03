"""Tests for batch embedding generation"""

import pytest
import tempfile
import shutil
from pathlib import Path
import numpy as np

from app.extractors.batch_embedding_generator import (
    BatchEmbeddingGenerator,
    EmbeddingJob,
    JobStatus,
    JobPriority,
    BatchConfig
)
from app.extractors.embedding_extractor import EmbeddingExtractor
from app.extractors.text_chunker import TextChunk, ChunkType


@pytest.fixture
def temp_dirs():
    """Create temporary directories"""
    cache_dir = tempfile.mkdtemp()
    checkpoint_dir = tempfile.mkdtemp()
    yield Path(cache_dir), Path(checkpoint_dir)
    shutil.rmtree(cache_dir)
    shutil.rmtree(checkpoint_dir)


@pytest.fixture
def extractor(temp_dirs):
    """Create embedding extractor"""
    cache_dir, _ = temp_dirs
    return EmbeddingExtractor(
        model_name="sentence-transformers/all-MiniLM-L6-v2",
        cache_dir=cache_dir,
        enable_caching=False  # Disable for faster tests
    )


@pytest.fixture
def generator(extractor, temp_dirs):
    """Create batch embedding generator"""
    _, checkpoint_dir = temp_dirs
    config = BatchConfig(
        initial_batch_size=4,
        min_batch_size=2,
        max_batch_size=8,
        save_checkpoints=True,
        checkpoint_interval=5
    )
    return BatchEmbeddingGenerator(extractor, config, checkpoint_dir)


@pytest.fixture
def sample_chunks():
    """Create sample text chunks"""
    texts = [
        "Machine learning is a subset of AI.",
        "Neural networks are inspired by the brain.",
        "Deep learning uses multiple layers.",
        "Supervised learning requires labeled data.",
        "Unsupervised learning finds patterns.",
        "Reinforcement learning uses rewards.",
        "Natural language processing handles text.",
        "Computer vision processes images."
    ]
    
    return [
        TextChunk(
            text=text,
            chunk_type=ChunkType.TEXT,
            start_pos=i*100,
            end_pos=(i+1)*100,
            page_number=1
        )
        for i, text in enumerate(texts)
    ]


class TestBatchEmbeddingGenerator:
    """Test batch embedding generation"""
    
    def test_initialization(self, generator):
        """Test generator initialization"""
        assert generator.extractor is not None
        assert generator.config is not None
        assert generator.checkpoint_dir.exists()
        assert len(generator.jobs) == 0
        assert generator.current_job is None
    
    def test_add_job(self, generator, sample_chunks):
        """Test adding a job to the queue"""
        job = generator.add_job(
            job_id="test_job_1",
            chunks=sample_chunks,
            priority=JobPriority.NORMAL
        )
        
        assert job.job_id == "test_job_1"
        assert len(job.chunks) == len(sample_chunks)
        assert job.status == JobStatus.PENDING
        assert job.priority == JobPriority.NORMAL
        assert len(generator.jobs) == 1
    
    def test_job_priority_sorting(self, generator, sample_chunks):
        """Test that jobs are sorted by priority"""
        # Add jobs with different priorities
        generator.add_job("low", sample_chunks[:2], JobPriority.LOW)
        generator.add_job("urgent", sample_chunks[:2], JobPriority.URGENT)
        generator.add_job("normal", sample_chunks[:2], JobPriority.NORMAL)
        generator.add_job("high", sample_chunks[:2], JobPriority.HIGH)
        
        # Check order
        priorities = [job.priority for job in generator.jobs]
        assert priorities == [
            JobPriority.URGENT,
            JobPriority.HIGH,
            JobPriority.NORMAL,
            JobPriority.LOW
        ]
    
    def test_process_job(self, generator, sample_chunks):
        """Test processing a single job"""
        job = EmbeddingJob(
            job_id="test_job",
            chunks=sample_chunks[:4],  # Small batch for faster test
            priority=JobPriority.NORMAL
        )
        
        completed_job = generator.process_job(job)
        
        assert completed_job.status == JobStatus.COMPLETED
        assert len(completed_job.embeddings) == len(sample_chunks[:4])
        assert completed_job.progress == 1.0
        assert completed_job.started_at is not None
        assert completed_job.completed_at is not None
    
    def test_process_queue(self, generator, sample_chunks):
        """Test processing multiple jobs in queue"""
        # Add multiple jobs
        generator.add_job("job1", sample_chunks[:2], JobPriority.HIGH)
        generator.add_job("job2", sample_chunks[2:4], JobPriority.NORMAL)
        
        # Process queue
        completed_jobs = generator.process_queue()
        
        assert len(completed_jobs) == 2
        assert all(job.status == JobStatus.COMPLETED for job in completed_jobs)
        assert completed_jobs[0].job_id == "job1"  # High priority first
    
    def test_progress_callback(self, generator, sample_chunks):
        """Test progress callback during processing"""
        progress_updates = []
        
        def callback(progress, message):
            progress_updates.append((progress, message))
        
        job = EmbeddingJob(
            job_id="test_job",
            chunks=sample_chunks[:4],
            priority=JobPriority.NORMAL
        )
        
        generator.process_job(job, progress_callback=callback)
        
        # Should have received progress updates
        assert len(progress_updates) > 0
        # Progress should increase
        progresses = [p for p, _ in progress_updates]
        assert progresses == sorted(progresses)
    
    def test_get_job_status(self, generator, sample_chunks):
        """Test getting job status"""
        job = generator.add_job("test_job", sample_chunks[:2])
        
        status = generator.get_job_status("test_job")
        
        assert status is not None
        assert status["job_id"] == "test_job"
        assert status["status"] == JobStatus.PENDING.value
        assert status["total_chunks"] == 2
    
    def test_cancel_queued_job(self, generator, sample_chunks):
        """Test cancelling a queued job"""
        generator.add_job("job1", sample_chunks[:2])
        generator.add_job("job2", sample_chunks[2:4])
        
        # Cancel second job
        result = generator.cancel_job("job2")
        
        assert result is True
        assert len(generator.jobs) == 1
        assert generator.jobs[0].job_id == "job1"
    
    def test_checkpoint_saving(self, generator, sample_chunks):
        """Test checkpoint saving during processing"""
        job = EmbeddingJob(
            job_id="checkpoint_test",
            chunks=sample_chunks,
            priority=JobPriority.NORMAL
        )
        
        generator.process_job(job)
        
        # Check checkpoint files exist
        checkpoint_file = generator.checkpoint_dir / "checkpoint_test.json"
        embeddings_file = generator.checkpoint_dir / "checkpoint_test_embeddings.npy"
        
        assert checkpoint_file.exists()
        assert embeddings_file.exists()
    
    def test_checkpoint_loading(self, generator, sample_chunks):
        """Test resuming from checkpoint"""
        job_id = "resume_test"
        
        # Process partially
        job = EmbeddingJob(
            job_id=job_id,
            chunks=sample_chunks,
            priority=JobPriority.NORMAL
        )
        
        # Process first batch and save checkpoint
        generator.process_job(job)
        
        # Load checkpoint
        checkpoint = generator._load_checkpoint(job_id)
        
        assert checkpoint is not None
        assert "embeddings" in checkpoint
        assert len(checkpoint["embeddings"]) > 0
    
    def test_adaptive_batch_sizing(self, generator):
        """Test adaptive batch size adjustment"""
        initial_size = generator.current_batch_size
        
        # Simulate memory check
        generator._check_memory_and_adjust()
        
        # Batch size should be within limits
        assert generator.current_batch_size >= generator.config.min_batch_size
        assert generator.current_batch_size <= generator.config.max_batch_size
    
    def test_eta_calculation(self, generator):
        """Test ETA calculation"""
        # Add some processing times
        generator.processing_times = [0.1, 0.1, 0.1]
        
        eta = generator._calculate_eta(completed=3, total=10)
        
        assert isinstance(eta, str)
        assert len(eta) > 0
    
    def test_clear_checkpoints(self, generator, sample_chunks):
        """Test clearing checkpoints"""
        job = EmbeddingJob(
            job_id="clear_test",
            chunks=sample_chunks[:2],
            priority=JobPriority.NORMAL
        )
        
        generator.process_job(job)
        
        # Clear checkpoint
        generator.clear_checkpoints("clear_test")
        
        # Check files are removed
        checkpoint_file = generator.checkpoint_dir / "clear_test.json"
        embeddings_file = generator.checkpoint_dir / "clear_test_embeddings.npy"
        
        assert not checkpoint_file.exists()
        assert not embeddings_file.exists()
    
    def test_get_stats(self, generator, sample_chunks):
        """Test getting processing statistics"""
        generator.add_job("job1", sample_chunks[:2])
        
        stats = generator.get_stats()
        
        assert "current_batch_size" in stats
        assert "queued_jobs" in stats
        assert "memory_usage_mb" in stats
        assert stats["queued_jobs"] == 1
    
    def test_job_to_dict(self, sample_chunks):
        """Test job serialization"""
        job = EmbeddingJob(
            job_id="test_job",
            chunks=sample_chunks[:2],
            priority=JobPriority.HIGH,
            metadata={"key": "value"}
        )
        
        job_dict = job.to_dict()
        
        assert job_dict["job_id"] == "test_job"
        assert job_dict["priority"] == JobPriority.HIGH.value
        assert job_dict["status"] == JobStatus.PENDING.value
        assert job_dict["total_chunks"] == 2
        assert job_dict["metadata"]["key"] == "value"
    
    def test_empty_job(self, generator):
        """Test processing job with no chunks"""
        job = EmbeddingJob(
            job_id="empty_job",
            chunks=[],
            priority=JobPriority.NORMAL
        )
        
        completed_job = generator.process_job(job)
        
        assert completed_job.status == JobStatus.COMPLETED
        assert len(completed_job.embeddings) == 0
    
    def test_large_batch(self, generator):
        """Test processing large batch of chunks"""
        # Create many chunks
        large_chunks = [
            TextChunk(
                text=f"Text chunk number {i}",
                chunk_type=ChunkType.TEXT,
                start_pos=i*100,
                end_pos=(i+1)*100
            )
            for i in range(20)
        ]
        
        job = EmbeddingJob(
            job_id="large_job",
            chunks=large_chunks,
            priority=JobPriority.NORMAL
        )
        
        completed_job = generator.process_job(job)
        
        assert completed_job.status == JobStatus.COMPLETED
        assert len(completed_job.embeddings) == 20
    
    def test_embedding_validation(self, generator, sample_chunks):
        """Test that generated embeddings are valid"""
        job = EmbeddingJob(
            job_id="validation_test",
            chunks=sample_chunks[:2],
            priority=JobPriority.NORMAL
        )
        
        completed_job = generator.process_job(job)
        
        # Validate embeddings
        for embedding in completed_job.embeddings:
            assert isinstance(embedding, np.ndarray)
            assert embedding.shape == (generator.extractor.embedding_dim,)
            assert not np.isnan(embedding).any()
            assert not np.isinf(embedding).any()
    
    def test_queue_callback(self, generator, sample_chunks):
        """Test queue processing with callback"""
        updates = []
        
        def callback(job_id, progress, message):
            updates.append((job_id, progress, message))
        
        generator.add_job("job1", sample_chunks[:2])
        generator.add_job("job2", sample_chunks[2:4])
        
        generator.process_queue(progress_callback=callback)
        
        # Should have updates from both jobs
        job_ids = set(job_id for job_id, _, _ in updates)
        assert "job1" in job_ids
        assert "job2" in job_ids


@pytest.mark.parametrize("batch_size,num_chunks", [
    (2, 4),
    (4, 8),
    (8, 16),
])
def test_different_batch_sizes(extractor, temp_dirs, batch_size, num_chunks):
    """Test different batch size configurations"""
    _, checkpoint_dir = temp_dirs
    
    config = BatchConfig(
        initial_batch_size=batch_size,
        min_batch_size=batch_size // 2,
        max_batch_size=batch_size * 2
    )
    
    generator = BatchEmbeddingGenerator(extractor, config, checkpoint_dir)
    
    chunks = [
        TextChunk(
            text=f"Chunk {i}",
            chunk_type=ChunkType.TEXT,
            start_pos=i*100,
            end_pos=(i+1)*100
        )
        for i in range(num_chunks)
    ]
    
    job = EmbeddingJob(job_id=f"test_{batch_size}", chunks=chunks)
    completed_job = generator.process_job(job)
    
    assert completed_job.status == JobStatus.COMPLETED
    assert len(completed_job.embeddings) == num_chunks
