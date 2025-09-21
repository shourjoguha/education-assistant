import React, { useState, useEffect } from 'react';
import {
  Typography,
  Paper,
  Box,
  Alert,
  CircularProgress,
  Button,
  Card,
  CardContent,
  Grid,
  List,
  ListItem,
  ListItemText,
  ListItemIcon,
  Chip,
  LinearProgress,
} from '@mui/material';
import {
  Sync as SyncIcon,
  AccountTree as GraphIcon,
  Assessment as StatsIcon,
  CheckCircle as SuccessIcon,
  Error as ErrorIcon,
  Info as InfoIcon,
} from '@mui/icons-material';

import { apiService, handleApiError } from '../../services/api';

const AdminPage = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [stats, setStats] = useState(null);
  const [operations, setOperations] = useState({
    syncing: false,
    initializing: false,
  });

  useEffect(() => {
    fetchStats();
  }, []);

  const fetchStats = async () => {
    try {
      const statsData = await apiService.getSystemStats();
      setStats(statsData.data);
    } catch (err) {
      console.error('Failed to fetch stats:', err);
    }
  };

  const handleSyncTopics = async () => {
    setOperations(prev => ({ ...prev, syncing: true }));
    setError(null);
    setSuccess(null);

    try {
      const result = await apiService.syncTopics();
      setSuccess(`Successfully synced ${result.data.syncedCount} topics and created ${result.data.createdRelationships} relationships!`);
      fetchStats(); // Refresh stats
    } catch (err) {
      const apiError = handleApiError(err);
      setError(`Sync failed: ${apiError.message}`);
    } finally {
      setOperations(prev => ({ ...prev, syncing: false }));
    }
  };

  const handleInitializeGraph = async () => {
    setOperations(prev => ({ ...prev, initializing: true }));
    setError(null);
    setSuccess(null);

    try {
      const result = await apiService.initializeGraph();
      const { sync, relationships, finalStats } = result.data;
      setSuccess(`Graph initialized! Synced ${sync.syncedCount} topics, created ${relationships} relationships. Final stats: ${finalStats.topics} topics, ${finalStats.relationships} connections.`);
      fetchStats(); // Refresh stats
    } catch (err) {
      const apiError = handleApiError(err);
      setError(`Initialization failed: ${apiError.message}`);
    } finally {
      setOperations(prev => ({ ...prev, initializing: false }));
    }
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case 'healthy':
      case 'operational':
        return <SuccessIcon color="success" />;
      case 'degraded':
        return <ErrorIcon color="warning" />;
      case 'failed':
      case 'unhealthy':
        return <ErrorIcon color="error" />;
      default:
        return <InfoIcon color="info" />;
    }
  };

  const isGraphReady = stats && stats.topics > 0 && stats.relationships > 0;

  return (
    <Box>
      {/* Header */}
      <Box sx={{ mb: 4 }}>
        <Typography variant="h4" component="h1" gutterBottom>
          🛠️ Admin Dashboard
        </Typography>
        <Typography variant="h6" color="text.secondary">
          Manage knowledge graph and system operations
        </Typography>
      </Box>

      {/* Status Messages */}
      {error && (
        <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {success && (
        <Alert severity="success" sx={{ mb: 3 }} onClose={() => setSuccess(null)}>
          {success}
        </Alert>
      )}

      <Grid container spacing={3}>
        {/* System Operations */}
        <Grid item xs={12} md={6}>
          <Paper elevation={2} sx={{ p: 3, height: 'fit-content' }}>
            <Typography variant="h5" gutterBottom>
              🔧 System Operations
            </Typography>

            <Box sx={{ mb: 3 }}>
              <Button
                variant="contained"
                startIcon={operations.syncing ? <CircularProgress size={20} /> : <SyncIcon />}
                onClick={handleSyncTopics}
                disabled={operations.syncing || operations.initializing}
                fullWidth
                sx={{ mb: 2 }}
              >
                {operations.syncing ? 'Syncing Topics...' : 'Sync Topics to Neo4j'}
              </Button>

              <Button
                variant="contained"
                color="secondary"
                startIcon={operations.initializing ? <CircularProgress size={20} /> : <GraphIcon />}
                onClick={handleInitializeGraph}
                disabled={operations.syncing || operations.initializing}
                fullWidth
              >
                {operations.initializing ? 'Initializing Graph...' : 'Initialize Knowledge Graph'}
              </Button>
            </Box>

            <Typography variant="body2" color="text.secondary">
              <strong>Sync Topics:</strong> Transfers topics from PostgreSQL to Neo4j and creates basic relationships.
              <br /><br />
              <strong>Initialize Graph:</strong> Complete setup including topic sync and semantic relationship creation.
            </Typography>
          </Paper>
        </Grid>

        {/* System Statistics */}
        <Grid item xs={12} md={6}>
          <Paper elevation={2} sx={{ p: 3 }}>
            <Typography variant="h5" gutterBottom>
              📊 System Statistics
            </Typography>

            {stats ? (
              <Grid container spacing={2}>
                <Grid item xs={6}>
                  <Card variant="outlined">
                    <CardContent sx={{ textAlign: 'center', py: 2 }}>
                      <Typography variant="h4" color="primary">
                        {stats.topics || 0}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Topics
                      </Typography>
                    </CardContent>
                  </Card>
                </Grid>

                <Grid item xs={6}>
                  <Card variant="outlined">
                    <CardContent sx={{ textAlign: 'center', py: 2 }}>
                      <Typography variant="h4" color="secondary">
                        {stats.relationships || 0}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Relationships
                      </Typography>
                    </CardContent>
                  </Card>
                </Grid>

                <Grid item xs={6}>
                  <Card variant="outlined">
                    <CardContent sx={{ textAlign: 'center', py: 2 }}>
                      <Typography variant="h4" color="success.main">
                        {stats.content || 0}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Content Items
                      </Typography>
                    </CardContent>
                  </Card>
                </Grid>

                <Grid item xs={6}>
                  <Card variant="outlined">
                    <CardContent sx={{ textAlign: 'center', py: 2 }}>
                      <Typography variant="h4" color="warning.main">
                        {stats.categories?.length || 0}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Categories
                      </Typography>
                    </CardContent>
                  </Card>
                </Grid>
              </Grid>
            ) : (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                <CircularProgress />
              </Box>
            )}

            {/* Graph Readiness Indicator */}
            <Box sx={{ mt: 3 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                <Typography variant="body2" sx={{ flexGrow: 1 }}>
                  Knowledge Graph Status
                </Typography>
                <Chip 
                  label={isGraphReady ? 'Ready' : 'Not Ready'} 
                  color={isGraphReady ? 'success' : 'warning'}
                  size="small"
                />
              </Box>
              <LinearProgress 
                variant="determinate" 
                value={isGraphReady ? 100 : (stats?.topics > 0 ? 50 : 0)} 
                sx={{ height: 8, borderRadius: 4 }}
              />
            </Box>
          </Paper>
        </Grid>

        {/* Categories */}
        {stats?.categories && (
          <Grid item xs={12}>
            <Paper elevation={2} sx={{ p: 3 }}>
              <Typography variant="h5" gutterBottom>
                📚 Topic Categories
              </Typography>
              
              <List>
                {stats.categories.map((category, index) => (
                  <ListItem key={index}>
                    <ListItemIcon>
                      {getStatusIcon('healthy')}
                    </ListItemIcon>
                    <ListItemText
                      primary={category.category}
                      secondary={
                        <Box sx={{ display: 'flex', gap: 1, mt: 0.5 }}>
                          <Chip 
                            label={`${category.topiccount} topics`} 
                            size="small" 
                            variant="outlined"
                          />
                          <Chip 
                            label={`Avg difficulty: ${Math.round(category.avgdifficulty * 10) / 10}`} 
                            size="small" 
                            color="info"
                          />
                        </Box>
                      }
                    />
                  </ListItem>
                ))}
              </List>
            </Paper>
          </Grid>
        )}

        {/* Quick Actions */}
        <Grid item xs={12}>
          <Paper elevation={1} sx={{ p: 3, bgcolor: 'grey.50' }}>
            <Typography variant="h6" gutterBottom>
              🚀 Quick Start Guide
            </Typography>
            
            <Typography variant="body2" paragraph>
              To get started with the Education Assistant:
            </Typography>
            
            <Box component="ol" sx={{ pl: 2 }}>
              <Typography component="li" variant="body2" sx={{ mb: 1 }}>
                <strong>Initialize the Knowledge Graph</strong> - Click "Initialize Knowledge Graph" to set up topics and relationships
              </Typography>
              <Typography component="li" variant="body2" sx={{ mb: 1 }}>
                <strong>Scrape Educational Content</strong> - Use the content scraper on the home page to add learning materials
              </Typography>
              <Typography component="li" variant="body2" sx={{ mb: 1 }}>
                <strong>Explore Topics</strong> - Navigate through the knowledge graph to discover learning paths
              </Typography>
              <Typography component="li" variant="body2">
                <strong>Get Recommendations</strong> - Use the personalized recommendation system to find related topics
              </Typography>
            </Box>
          </Paper>
        </Grid>
      </Grid>
    </Box>
  );
};

export default AdminPage;
