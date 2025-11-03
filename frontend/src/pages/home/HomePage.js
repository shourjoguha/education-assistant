import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Typography,
  Grid,
  Card,
  CardContent,
  CardActionArea,
  Chip,
  Box,
  Alert,
  CircularProgress,
  Paper,
  TextField,
  Button,
} from '@mui/material';
import {
  School as SchoolIcon,
  Computer as ComputerIcon,
  Functions as MathIcon,
  Code as CodeIcon,
} from '@mui/icons-material';

import { apiService, handleApiError } from '../../services/api';

const HomePage = () => {
  const [topics, setTopics] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [scrapeUrl, setScrapeUrl] = useState('');
  const [scraping, setScraping] = useState(false);
  const navigate = useNavigate();

  // Icon mapping for topic categories
  const getCategoryIcon = (category) => {
    switch (category?.toLowerCase()) {
      case 'computer science':
        return <ComputerIcon />;
      case 'programming':
        return <CodeIcon />;
      case 'mathematics':
        return <MathIcon />;
      default:
        return <SchoolIcon />;
    }
  };

  // Color mapping for difficulty levels
  const getDifficultyColor = (level) => {
    if (level <= 2) return 'success';
    if (level <= 3) return 'warning';
    return 'error';
  };

  const fetchTopics = async () => {
    try {
      setLoading(true);
      const data = await apiService.getTopics();
      setTopics(data.topics || []);
      setError(null);
    } catch (err) {
      const apiError = handleApiError(err);
      setError(apiError.message);
    } finally {
      setLoading(false);
    }
  };

  const handleTopicClick = (topicName) => {
    navigate(`/topic/${encodeURIComponent(topicName)}`);
  };

  const handleScrapeContent = async () => {
    if (!scrapeUrl.trim()) return;

    try {
      setScraping(true);
      const result = await apiService.scrapeContent(scrapeUrl);
      console.log('Scraped content:', result);
      // Could show a success message or redirect somewhere
      setScrapeUrl('');
    } catch (err) {
      const apiError = handleApiError(err);
      setError(apiError.message);
    } finally {
      setScraping(false);
    }
  };

  useEffect(() => {
    fetchTopics();
  }, []);

  return (
    <Box>
      {/* Welcome Section */}
      <Paper 
        elevation={0} 
        sx={{ 
          p: 5, 
          mb: 4, 
          textAlign: 'center',
          background: 'linear-gradient(135deg, #F5F1EB 0%, #FAF8F5 100%)',
          border: '1px solid',
          borderColor: 'earthy.sandstone',
          borderRadius: 3
        }}
      >
        <Typography 
          variant="h2" 
          component="h1" 
          gutterBottom
          sx={{ 
            color: 'primary.main',
            fontWeight: 700,
            mb: 2
          }}
        >
          🌱 Education Assistant
        </Typography>
        <Typography 
          variant="h5" 
          color="text.secondary" 
          sx={{ 
            mb: 3,
            fontWeight: 400,
            maxWidth: 600,
            mx: 'auto'
          }}
        >
          Explore interconnected knowledge through interactive visualizations
        </Typography>
        <Typography 
          variant="body1" 
          color="text.secondary"
          sx={{ 
            maxWidth: 500,
            mx: 'auto',
            lineHeight: 1.7
          }}
        >
          Discover learning paths, scrape educational content, and visualize topic relationships in a warm, intuitive environment
        </Typography>
      </Paper>

      {/* Content Scraper */}
      <Paper 
        elevation={0} 
        sx={{ 
          p: 4, 
          mb: 4,
          backgroundColor: 'background.paper',
          border: '1px solid',
          borderColor: 'earthy.cream',
          borderRadius: 2
        }}
      >
        <Typography 
          variant="h5" 
          gutterBottom
          sx={{ 
            color: 'secondary.main',
            fontWeight: 600,
            mb: 3
          }}
        >
          📚 Add Learning Content
        </Typography>
        <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-end', mb: 2 }}>
          <TextField
            fullWidth
            label="URL to scrape"
            placeholder="https://example.com/educational-content"
            value={scrapeUrl}
            onChange={(e) => setScrapeUrl(e.target.value)}
            disabled={scraping}
            sx={{
              '& .MuiOutlinedInput-root': {
                backgroundColor: 'background.default',
              }
            }}
          />
          <Button
            variant="contained"
            onClick={handleScrapeContent}
            disabled={scraping || !scrapeUrl.trim()}
            sx={{ 
              minWidth: 120,
              py: 1.5,
              px: 3
            }}
          >
            {scraping ? <CircularProgress size={24} color="inherit" /> : 'Scrape'}
          </Button>
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ fontStyle: 'italic' }}>
          Enter a URL to extract and analyze educational content automatically
        </Typography>
      </Paper>

      {/* Error Display */}
      {error && (
        <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Topics Section */}
      <Typography 
        variant="h4" 
        component="h2" 
        gutterBottom
        sx={{ 
          color: 'primary.main',
          fontWeight: 600,
          mb: 3
        }}
      >
        🔍 Explore Topics
      </Typography>

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
          <CircularProgress />
        </Box>
      ) : topics.length === 0 ? (
        <Alert severity="info">
          No topics available. Start by scraping some educational content!
        </Alert>
      ) : (
        <Grid container spacing={3}>
          {topics.map((topic) => (
            <Grid item xs={12} sm={6} md={4} lg={3} key={topic.id}>
              <Card 
                elevation={0}
                sx={{ 
                  height: '100%', 
                  transition: 'all 0.3s ease',
                  border: '1px solid',
                  borderColor: 'earthy.cream',
                  backgroundColor: 'background.paper',
                  '&:hover': { 
                    transform: 'translateY(-4px)',
                    boxShadow: '0 8px 24px rgba(184, 84, 80, 0.15)',
                    borderColor: 'earthy.sandstone'
                  }
                }}
              >
                <CardActionArea 
                  onClick={() => handleTopicClick(topic.name)}
                  sx={{ height: '100%', p: 0 }}
                >
                  <CardContent sx={{ textAlign: 'center', p: 3 }}>
                    <Box 
                      sx={{ 
                        fontSize: '2.5rem', 
                        mb: 2,
                        color: 'secondary.main'
                      }}
                    >
                      {getCategoryIcon(topic.category)}
                    </Box>
                    
                    <Typography 
                      variant="h6" 
                      component="h3" 
                      gutterBottom
                      sx={{ 
                        fontWeight: 600,
                        color: 'text.primary',
                        mb: 1.5
                      }}
                    >
                      {topic.name}
                    </Typography>
                    
                    <Typography 
                      variant="body2" 
                      color="text.secondary" 
                      sx={{ 
                        mb: 3, 
                        minHeight: 40,
                        lineHeight: 1.5
                      }}
                    >
                      {topic.description}
                    </Typography>
                    
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
                      <Chip 
                        label={topic.category} 
                        size="small" 
                        sx={{
                          backgroundColor: 'earthy.moss',
                          color: 'white',
                          fontWeight: 500
                        }}
                      />
                      <Chip 
                        label={`Level ${topic.difficulty_level}`}
                        size="small"
                        color={getDifficultyColor(topic.difficulty_level)}
                        sx={{ fontWeight: 500 }}
                      />
                    </Box>
                  </CardContent>
                </CardActionArea>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}
    </Box>
  );
};

export default HomePage;
