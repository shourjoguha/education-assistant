import React, { useState, useEffect } from 'react';
import {
  Container,
  Typography,
  Box,
  Card,
  CardContent,
  Button,
  Grid,
  Chip,
  LinearProgress,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  List,
  ListItem,
  ListItemText,
  ListItemSecondaryAction,
  IconButton,
  Divider
} from '@mui/material';
import {
  Refresh,
  Search,
  PlayArrow,
  Stop,
  Visibility,
  Delete,
  Description,
  Image,
  Topic
} from '@mui/icons-material';
import axios from 'axios';

const DocumentsPage = () => {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [watchingStatus, setWatchingStatus] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [selectedDocument, setSelectedDocument] = useState(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [searchDialogOpen, setSearchDialogOpen] = useState(false);
  const [processingStatus, setProcessingStatus] = useState([]);

  const API_BASE = process.env.REACT_APP_API_URL || 'http://localhost:3001/api';

  useEffect(() => {
    fetchDocuments();
    fetchProcessingStatus();
  }, []);

  const fetchDocuments = async () => {
    try {
      setLoading(true);
      const response = await axios.get(`${API_BASE}/documents`);
      setDocuments(response.data.documents || []);
    } catch (error) {
      console.error('Error fetching documents:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchProcessingStatus = async () => {
    try {
      const response = await axios.get(`${API_BASE}/documents/status/processing`);
      setProcessingStatus(response.data.status || []);
    } catch (error) {
      console.error('Error fetching processing status:', error);
    }
  };

  const startWatching = async () => {
    try {
      await axios.post(`${API_BASE}/documents/start-watching`);
      setWatchingStatus(true);
      fetchDocuments();
    } catch (error) {
      console.error('Error starting document watching:', error);
    }
  };

  const stopWatching = async () => {
    try {
      await axios.post(`${API_BASE}/documents/stop-watching`);
      setWatchingStatus(false);
    } catch (error) {
      console.error('Error stopping document watching:', error);
    }
  };

  const scanRepository = async () => {
    try {
      await axios.post(`${API_BASE}/documents/scan`);
      setWatchingStatus(true);
      fetchDocuments();
    } catch (error) {
      console.error('Error scanning repository:', error);
    }
  };

  const searchDocuments = async () => {
    if (!searchQuery.trim()) return;
    
    try {
      const response = await axios.post(`${API_BASE}/documents/search`, {
        query: searchQuery,
        limit: 20
      });
      setSearchResults(response.data.results || []);
      setSearchDialogOpen(true);
    } catch (error) {
      console.error('Error searching documents:', error);
    }
  };

  const viewDocument = async (documentId) => {
    try {
      const response = await axios.get(`${API_BASE}/documents/${documentId}`);
      setSelectedDocument(response.data.document);
      setDialogOpen(true);
    } catch (error) {
      console.error('Error fetching document details:', error);
    }
  };

  const reprocessDocument = async (documentId) => {
    try {
      await axios.post(`${API_BASE}/documents/${documentId}/reprocess`);
      fetchDocuments();
    } catch (error) {
      console.error('Error reprocessing document:', error);
    }
  };

  const deleteDocument = async (documentId) => {
    if (!window.confirm('Are you sure you want to delete this document?')) return;
    
    try {
      await axios.delete(`${API_BASE}/documents/${documentId}`);
      fetchDocuments();
    } catch (error) {
      console.error('Error deleting document:', error);
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'completed': return 'success';
      case 'processing': return 'warning';
      case 'failed': return 'error';
      default: return 'default';
    }
  };

  const formatFileSize = (bytes) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  return (
    <Container maxWidth="lg" sx={{ mt: 4, mb: 4 }}>
      <Box sx={{ mb: 4 }}>
        <Typography 
          variant="h3" 
          component="h1" 
          gutterBottom
          sx={{ 
            color: 'primary.main',
            fontWeight: 700,
            mb: 2
          }}
        >
          📄 Document Management
        </Typography>
        <Typography 
          variant="h6" 
          color="text.secondary" 
          gutterBottom
          sx={{ 
            fontWeight: 400,
            lineHeight: 1.6
          }}
        >
          Manage and search through your document repository with AI-powered embeddings
        </Typography>
      </Box>

      {/* Control Panel */}
      <Card 
        elevation={0}
        sx={{ 
          mb: 3,
          border: '1px solid',
          borderColor: 'earthy.cream',
          backgroundColor: 'background.paper'
        }}
      >
        <CardContent>
          <Grid container spacing={2} alignItems="center">
            <Grid item xs={12} md={6}>
              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                <Button
                  variant={watchingStatus ? "outlined" : "contained"}
                  startIcon={<PlayArrow />}
                  onClick={startWatching}
                  disabled={watchingStatus}
                >
                  Start Watching
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<Stop />}
                  onClick={stopWatching}
                  disabled={!watchingStatus}
                >
                  Stop Watching
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<Refresh />}
                  onClick={scanRepository}
                >
                  Scan Repository
                </Button>
              </Box>
            </Grid>
            <Grid item xs={12} md={6}>
              <Box sx={{ display: 'flex', gap: 1 }}>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Search documents..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && searchDocuments()}
                />
                <Button
                  variant="contained"
                  startIcon={<Search />}
                  onClick={searchDocuments}
                  disabled={!searchQuery.trim()}
                >
                  Search
                </Button>
              </Box>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* Processing Status */}
      {processingStatus.length > 0 && (
        <Card 
          elevation={0}
          sx={{ 
            mb: 3,
            border: '1px solid',
            borderColor: 'earthy.cream',
            backgroundColor: 'background.accent'
          }}
        >
          <CardContent>
            <Typography variant="h6" gutterBottom>Processing Status</Typography>
            <Grid container spacing={2}>
              {processingStatus.map((status) => (
                <Grid item xs={6} md={3} key={status.processing_status}>
                  <Box sx={{ textAlign: 'center' }}>
                    <Typography variant="h4" color={getStatusColor(status.processing_status)}>
                      {status.count}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {status.processing_status}
                    </Typography>
                  </Box>
                </Grid>
              ))}
            </Grid>
          </CardContent>
        </Card>
      )}

      {/* Documents List */}
      {loading ? (
        <LinearProgress />
      ) : (
        <Grid container spacing={3}>
          {documents.map((doc) => (
            <Grid item xs={12} md={6} lg={4} key={doc.id}>
              <Card
                elevation={0}
                sx={{
                  border: '1px solid',
                  borderColor: 'earthy.cream',
                  backgroundColor: 'background.paper',
                  transition: 'all 0.2s ease',
                  '&:hover': {
                    borderColor: 'earthy.sandstone',
                    boxShadow: '0 4px 12px rgba(184, 84, 80, 0.1)'
                  }
                }}
              >
                <CardContent>
                  <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                    <Description sx={{ mr: 1, color: 'text.secondary' }} />
                    <Typography variant="h6" component="div" noWrap>
                      {doc.file_name}
                    </Typography>
                  </Box>
                  
                  <Box sx={{ mb: 2 }}>
                    <Chip 
                      label={doc.processing_status} 
                      color={getStatusColor(doc.processing_status)}
                      size="small"
                      sx={{ mr: 1 }}
                    />
                    <Chip 
                      label={doc.file_type.toUpperCase()} 
                      variant="outlined"
                      size="small"
                    />
                  </Box>

                  <Typography variant="body2" color="text.secondary" gutterBottom>
                    Size: {formatFileSize(doc.file_size)}
                  </Typography>
                  
                  <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                    <Description sx={{ fontSize: 16, mr: 0.5 }} />
                    <Typography variant="body2" color="text.secondary">
                      {doc.chunk_count} chunks
                    </Typography>
                  </Box>
                  
                  {doc.asset_count > 0 && (
                    <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                      <Image sx={{ fontSize: 16, mr: 0.5 }} />
                      <Typography variant="body2" color="text.secondary">
                        {doc.asset_count} assets
                      </Typography>
                    </Box>
                  )}
                  
                  {doc.topic_count > 0 && (
                    <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                      <Topic sx={{ fontSize: 16, mr: 0.5 }} />
                      <Typography variant="body2" color="text.secondary">
                        {doc.topic_count} topics
                      </Typography>
                    </Box>
                  )}

                  <Box sx={{ display: 'flex', gap: 1 }}>
                    <IconButton 
                      size="small" 
                      onClick={() => viewDocument(doc.id)}
                      title="View Details"
                    >
                      <Visibility />
                    </IconButton>
                    <IconButton 
                      size="small" 
                      onClick={() => reprocessDocument(doc.id)}
                      title="Reprocess"
                    >
                      <Refresh />
                    </IconButton>
                    <IconButton 
                      size="small" 
                      onClick={() => deleteDocument(doc.id)}
                      title="Delete"
                      color="error"
                    >
                      <Delete />
                    </IconButton>
                  </Box>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      {documents.length === 0 && !loading && (
        <Alert severity="info">
          No documents found. Add documents to the "document repo" folder and start watching to begin processing.
        </Alert>
      )}

      {/* Document Details Dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>Document Details</DialogTitle>
        <DialogContent>
          {selectedDocument && (
            <Box>
              <Typography variant="h6" gutterBottom>{selectedDocument.file_name}</Typography>
              <Typography variant="body2" color="text.secondary" gutterBottom>
                Path: {selectedDocument.file_path}
              </Typography>
              <Typography variant="body2" color="text.secondary" gutterBottom>
                Size: {formatFileSize(selectedDocument.file_size)}
              </Typography>
              <Typography variant="body2" color="text.secondary" gutterBottom>
                Status: {selectedDocument.processing_status}
              </Typography>
              
              <Divider sx={{ my: 2 }} />
              
              {selectedDocument.topics && selectedDocument.topics.length > 0 && (
                <Box sx={{ mb: 2 }}>
                  <Typography variant="subtitle1" gutterBottom>Related Topics</Typography>
                  <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                    {selectedDocument.topics.map((topic) => (
                      <Chip 
                        key={topic.id}
                        label={`${topic.name} (${(topic.relevance_score * 100).toFixed(1)}%)`}
                        size="small"
                      />
                    ))}
                  </Box>
                </Box>
              )}
              
              {selectedDocument.chunks && selectedDocument.chunks.length > 0 && (
                <Box>
                  <Typography variant="subtitle1" gutterBottom>
                    Content Chunks ({selectedDocument.chunks.length})
                  </Typography>
                  <List dense>
                    {selectedDocument.chunks.slice(0, 5).map((chunk) => (
                      <ListItem key={chunk.id}>
                        <ListItemText
                          primary={`Chunk ${chunk.chunk_index + 1}`}
                          secondary={chunk.content.substring(0, 100) + '...'}
                        />
                      </ListItem>
                    ))}
                  </List>
                </Box>
              )}
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>

      {/* Search Results Dialog */}
      <Dialog open={searchDialogOpen} onClose={() => setSearchDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>Search Results for "{searchQuery}"</DialogTitle>
        <DialogContent>
          <List>
            {searchResults.map((result, index) => (
              <ListItem key={index}>
                <ListItemText
                  primary={result.file_name}
                  secondary={
                    <Box>
                      <Typography variant="body2" color="text.secondary">
                        Similarity: {(result.similarity * 100).toFixed(1)}%
                      </Typography>
                      <Typography variant="body2">
                        {result.content.substring(0, 200)}...
                      </Typography>
                    </Box>
                  }
                />
              </ListItem>
            ))}
          </List>
          {searchResults.length === 0 && (
            <Alert severity="info">No results found for your search query.</Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSearchDialogOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
};

export default DocumentsPage;