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
      <Paper elevation={2} sx={{ p: 4, mb: 4, textAlign: 'center' }}>
        <Typography variant="h3" component="h1" gutterBottom>
          🎓 Education Assistant
        </Typography>
        <Typography variant="h6" color="text.secondary" sx={{ mb: 2 }}>
          Explore interconnected knowledge through interactive visualizations
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Discover learning paths, scrape educational content, and visualize topic relationships
        </Typography>
      </Paper>

      {/* Content Scraper */}
      <Paper elevation={1} sx={{ p: 3, mb: 4 }}>
        <Typography variant="h5" gutterBottom>
          📚 Add Learning Content
        </Typography>
        <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-end' }}>
          <TextField
            fullWidth
            label="URL to scrape"
            placeholder="https://example.com/educational-content"
            value={scrapeUrl}
            onChange={(e) => setScrapeUrl(e.target.value)}
            disabled={scraping}
          />
          <Button
            variant="contained"
            onClick={handleScrapeContent}
            disabled={scraping || !scrapeUrl.trim()}
            sx={{ minWidth: 120 }}
          >
            {scraping ? <CircularProgress size={24} /> : 'Scrape'}
          </Button>
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          Enter a URL to extract and analyze educational content
        </Typography>
      </Paper>

      {/* Error Display */}
      {error && (
        <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Topics Section */}
      <Typography variant="h4" component="h2" gutterBottom>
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
                elevation={2}
                sx={{ 
                  height: '100%', 
                  transition: 'all 0.2s',
                  '&:hover': { 
                    elevation: 4,
                    transform: 'translateY(-2px)'
                  }
                }}
              >
                <CardActionArea 
                  onClick={() => handleTopicClick(topic.name)}
                  sx={{ height: '100%', p: 2 }}
                >
                  <CardContent sx={{ textAlign: 'center' }}>
                    <Box sx={{ fontSize: '2rem', mb: 2 }}>
                      {getCategoryIcon(topic.category)}
                    </Box>
                    
                    <Typography variant="h6" component="h3" gutterBottom>
                      {topic.name}
                    </Typography>
                    
                    <Typography 
                      variant="body2" 
                      color="text.secondary" 
                      sx={{ mb: 2, minHeight: 40 }}
                    >
                      {topic.description}
                    </Typography>
                    
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Chip 
                        label={topic.category} 
                        size="small" 
                        variant="outlined"
                      />
                      <Chip 
                        label={`Level ${topic.difficulty_level}`}
                        size="small"
                        color={getDifficultyColor(topic.difficulty_level)}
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
