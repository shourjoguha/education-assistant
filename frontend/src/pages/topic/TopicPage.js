import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Typography,
  Paper,
  Box,
  Alert,
  CircularProgress,
  Button,
  Chip,
  Grid,
  Card,
  CardContent,
  CardActionArea,
  List,
  ListItem,
  ListItemText,
  ListItemIcon,
  Divider,
  Tabs,
  Tab,
} from '@mui/material';
import {
  ArrowBack as ArrowBackIcon,
  Lightbulb as RecommendationIcon,
  TrendingUp as LearningIcon,
  Analytics as InsightsIcon,
} from '@mui/icons-material';

import { apiService, handleApiError } from '../../services/api';
import KnowledgeGraph from '../../components/graph/KnowledgeGraph';

const TopicPage = () => {
  const { topicName } = useParams();
  const navigate = useNavigate();
  const [graphData, setGraphData] = useState(null);
  const [recommendations, setRecommendations] = useState(null);
  const [similarity, setSimilarity] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState(0);

  const fetchTopicData = useCallback(async () => {
    try {
      setLoading(true);
      
      // Fetch all data in parallel
      const [graphData, recommendationsData, similarityData] = await Promise.allSettled([
        apiService.getTopicGraph(topicName),
        apiService.getTopicRecommendations(topicName, 8),
        apiService.getTopicSimilarity(topicName, 6)
      ]);
      
      // Handle graph data
      if (graphData.status === 'fulfilled') {
        setGraphData(graphData.value);
      }
      
      // Handle recommendations
      if (recommendationsData.status === 'fulfilled') {
        setRecommendations(recommendationsData.value.data);
      }
      
      // Handle similarity
      if (similarityData.status === 'fulfilled') {
        setSimilarity(similarityData.value.data);
      }
      
      setError(null);
    } catch (err) {
      const apiError = handleApiError(err);
      setError(apiError.message);
    } finally {
      setLoading(false);
    }
  }, [topicName]);

  useEffect(() => {
    if (topicName) {
      fetchTopicData();
    }
  }, [topicName, fetchTopicData]);

  const handleBackClick = () => {
    navigate('/');
  };

  const handleTabChange = (event, newValue) => {
    setActiveTab(newValue);
  };

  const handleTopicClick = (selectedTopicName) => {
    navigate(`/topic/${encodeURIComponent(selectedTopicName)}`);
  };

  const getDifficultyColor = (level) => {
    if (level <= 2) return 'success';
    if (level <= 3) return 'warning';
    return 'error';
  };

  const getScoreColor = (score) => {
    if (score >= 0.8) return 'success';
    if (score >= 0.6) return 'warning';
    return 'default';
  };

  const decodedTopicName = decodeURIComponent(topicName || '');

  return (
    <Box>
      {/* Header */}
      <Box sx={{ display: 'flex', alignItems: 'center', mb: 3 }}>
        <Button
          startIcon={<ArrowBackIcon />}
          onClick={handleBackClick}
          sx={{ mr: 2 }}
        >
          Back to Topics
        </Button>
        <Typography variant="h4" component="h1">
          {decodedTopicName}
        </Typography>
      </Box>

      {/* Error Display */}
      {error && (
        <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Main Content Tabs */}
      <Paper elevation={2} sx={{ mb: 4 }}>
        <Tabs 
          value={activeTab} 
          onChange={handleTabChange} 
          sx={{ borderBottom: 1, borderColor: 'divider' }}
        >
          <Tab 
            label="Knowledge Graph" 
            icon={<InsightsIcon />} 
            iconPosition="start" 
          />
          <Tab 
            label="Recommendations" 
            icon={<RecommendationIcon />} 
            iconPosition="start" 
          />
          <Tab 
            label="Similar Topics" 
            icon={<LearningIcon />} 
            iconPosition="start" 
          />
        </Tabs>

        {/* Tab Content */}
        <Box sx={{ p: 3 }}>
          {/* Knowledge Graph Tab */}
          {activeTab === 0 && (
            <Box>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
                <Typography variant="h5" component="h2">
                  🕸️ Interactive Knowledge Graph
                </Typography>
                <Chip label="Interactive" color="primary" size="small" />
              </Box>

              {loading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
                  <CircularProgress />
                </Box>
              ) : graphData ? (
                <KnowledgeGraph 
                  data={graphData} 
                  topicName={decodedTopicName}
                  onNodeClick={(nodeName) => {
                    if (nodeName !== decodedTopicName) {
                      handleTopicClick(nodeName);
                    }
                  }}
                />
              ) : (
                <Alert severity="info">
                  No graph data available for this topic yet.
                </Alert>
              )}
            </Box>
          )}

          {/* Recommendations Tab */}
          {activeTab === 1 && (
            <Box>
              <Typography variant="h5" component="h2" gutterBottom>
                💡 Personalized Recommendations
              </Typography>
              
              {loading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                  <CircularProgress />
                </Box>
              ) : recommendations?.recommendations?.length > 0 ? (
                <Grid container spacing={2}>
                  {recommendations.recommendations.map((rec, index) => (
                    <Grid item xs={12} sm={6} md={4} key={index}>
                      <Card 
                        elevation={1}
                        sx={{ 
                          height: '100%',
                          transition: 'elevation 0.2s',
                          '&:hover': { elevation: 3 }
                        }}
                      >
                        <CardActionArea 
                          onClick={() => handleTopicClick(rec.name)}
                          sx={{ height: '100%', p: 2 }}
                        >
                          <CardContent>
                            <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                              <Chip 
                                label={`#${rec.rank}`} 
                                size="small" 
                                color="primary" 
                                sx={{ mr: 1 }}
                              />
                              <Chip 
                                label={rec.score} 
                                size="small" 
                                color={getScoreColor(rec.score)}
                              />
                            </Box>
                            
                            <Typography variant="h6" gutterBottom>
                              {rec.name}
                            </Typography>
                            
                            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                              {rec.description}
                            </Typography>
                            
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                              <Chip 
                                label={rec.category} 
                                size="small" 
                                variant="outlined"
                              />
                              <Chip 
                                label={`Level ${rec.difficulty}`}
                                size="small"
                                color={getDifficultyColor(rec.difficulty)}
                              />
                            </Box>
                            
                            <Typography variant="caption" color="text.secondary">
                              {rec.reason}
                            </Typography>
                          </CardContent>
                        </CardActionArea>
                      </Card>
                    </Grid>
                  ))}
                </Grid>
              ) : (
                <Alert severity="info">
                  No recommendations available yet.
                </Alert>
              )}
            </Box>
          )}

          {/* Similar Topics Tab */}
          {activeTab === 2 && (
            <Box>
              <Typography variant="h5" component="h2" gutterBottom>
                🔗 Similar Topics
              </Typography>
              
              {loading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                  <CircularProgress />
                </Box>
              ) : similarity?.similarities?.length > 0 ? (
                <List>
                  {similarity.similarities.map((sim, index) => (
                    <React.Fragment key={index}>
                      <ListItem 
                        button 
                        onClick={() => handleTopicClick(sim.topic)}
                        sx={{ py: 2 }}
                      >
                        <ListItemIcon>
                          <Chip 
                            label={Math.round(sim.similarity * 100) + '%'} 
                            size="small" 
                            color={getScoreColor(sim.similarity)}
                          />
                        </ListItemIcon>
                        <ListItemText
                          primary={
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                              <Typography variant="h6">{sim.topic}</Typography>
                              <Chip label={sim.category} size="small" variant="outlined" />
                            </Box>
                          }
                          secondary={
                            <Box>
                              <Typography variant="body2" sx={{ mb: 0.5 }}>
                                {sim.reason}
                              </Typography>
                              <Typography variant="caption" color="text.secondary">
                                Relationship: {sim.relationshipType?.replace('_', ' ')}
                              </Typography>
                            </Box>
                          }
                        />
                      </ListItem>
                      {index < similarity.similarities.length - 1 && <Divider />}
                    </React.Fragment>
                  ))}
                </List>
              ) : (
                <Alert severity="info">
                  No similar topics found.
                </Alert>
              )}
            </Box>
          )}
        </Box>
      </Paper>
    </Box>
  );
};

export default TopicPage;
