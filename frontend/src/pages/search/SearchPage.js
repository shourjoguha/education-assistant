import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Typography,
  Box,
  Alert,
  CircularProgress,
  Paper,
  List,
  ListItem,
  ListItemText,
  ListItemButton,
  Chip,
  Divider,
  Tabs,
  Tab,
} from '@mui/material';
import {
  Search as SearchIcon,
  Topic as TopicIcon,
  Article as ArticleIcon,
} from '@mui/icons-material';

import { apiService, handleApiError } from '../../services/api';

const SearchPage = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState(0);

  const query = searchParams.get('q') || '';

  const performSearch = async (searchQuery) => {
    if (!searchQuery.trim()) return;

    try {
      setLoading(true);
      const data = await apiService.search(searchQuery);
      setResults(data);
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

  const handleContentClick = (url) => {
    // Open content in new tab
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleTabChange = (event, newValue) => {
    setActiveTab(newValue);
  };

  useEffect(() => {
    if (query) {
      performSearch(query);
    }
  }, [query]);

  const topicsCount = results?.results?.topics?.length || 0;
  const contentCount = results?.results?.content?.length || 0;
  const totalCount = topicsCount + contentCount;

  return (
    <Box>
      {/* Search Header */}
      <Box sx={{ display: 'flex', alignItems: 'center', mb: 3 }}>
        <SearchIcon sx={{ mr: 2, fontSize: 32, color: 'primary.main' }} />
        <Box>
          <Typography variant="h4" component="h1">
            Search Results
          </Typography>
          {query && (
            <Typography variant="h6" color="text.secondary">
              "{query}"
            </Typography>
          )}
        </Box>
      </Box>

      {/* Error Display */}
      {error && (
        <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Loading State */}
      {loading && (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
          <CircularProgress />
        </Box>
      )}

      {/* Results Summary */}
      {results && !loading && (
        <Paper elevation={1} sx={{ p: 2, mb: 3 }}>
          <Typography variant="body1" color="text.secondary">
            Found {totalCount} result{totalCount !== 1 ? 's' : ''} for "{query}"
          </Typography>
          {totalCount > 0 && (
            <Box sx={{ mt: 1 }}>
              <Chip 
                label={`${topicsCount} topic${topicsCount !== 1 ? 's' : ''}`} 
                size="small" 
                sx={{ mr: 1 }}
              />
              <Chip 
                label={`${contentCount} content item${contentCount !== 1 ? 's' : ''}`} 
                size="small" 
              />
            </Box>
          )}
        </Paper>
      )}

      {/* Results Tabs */}
      {results && !loading && totalCount > 0 && (
        <Paper elevation={2}>
          <Tabs value={activeTab} onChange={handleTabChange} sx={{ borderBottom: 1, borderColor: 'divider' }}>
            <Tab 
              label={`Topics (${topicsCount})`} 
              icon={<TopicIcon />} 
              iconPosition="start"
            />
            <Tab 
              label={`Content (${contentCount})`} 
              icon={<ArticleIcon />} 
              iconPosition="start"
            />
          </Tabs>

          {/* Topics Tab */}
          {activeTab === 0 && (
            <List>
              {results.results.topics.length === 0 ? (
                <ListItem>
                  <ListItemText 
                    primary="No topics found"
                    secondary="Try searching with different keywords"
                  />
                </ListItem>
              ) : (
                results.results.topics.map((topic) => (
                  <React.Fragment key={topic.id}>
                    <ListItemButton onClick={() => handleTopicClick(topic.name)}>
                      <ListItemText
                        primary={
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                            <Typography variant="h6">
                              {topic.name}
                            </Typography>
                            <Chip 
                              label={topic.category} 
                              size="small" 
                              variant="outlined"
                            />
                            <Chip 
                              label={`Level ${topic.difficulty_level}`} 
                              size="small" 
                              color={topic.difficulty_level <= 2 ? 'success' : topic.difficulty_level <= 3 ? 'warning' : 'error'}
                            />
                          </Box>
                        }
                        secondary={topic.description}
                      />
                    </ListItemButton>
                    <Divider />
                  </React.Fragment>
                ))
              )}
            </List>
          )}

          {/* Content Tab */}
          {activeTab === 1 && (
            <List>
              {results.results.content.length === 0 ? (
                <ListItem>
                  <ListItemText 
                    primary="No content found"
                    secondary="Try searching with different keywords or scrape some content first"
                  />
                </ListItem>
              ) : (
                results.results.content.map((content) => (
                  <React.Fragment key={content.id}>
                    <ListItemButton onClick={() => handleContentClick(content.url)}>
                      <ListItemText
                        primary={
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                            <Typography variant="h6">
                              {content.title}
                            </Typography>
                            <Chip 
                              label={content.content_type} 
                              size="small" 
                              variant="outlined"
                            />
                          </Box>
                        }
                        secondary={
                          <Box>
                            <Typography variant="body2" sx={{ mb: 1 }}>
                              {content.description}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {content.url} • Scraped: {new Date(content.scraped_at).toLocaleDateString()}
                            </Typography>
                          </Box>
                        }
                      />
                    </ListItemButton>
                    <Divider />
                  </React.Fragment>
                ))
              )}
            </List>
          )}
        </Paper>
      )}

      {/* No Results */}
      {results && !loading && totalCount === 0 && (
        <Paper elevation={1} sx={{ p: 4, textAlign: 'center' }}>
          <SearchIcon sx={{ fontSize: 64, color: 'text.secondary', mb: 2 }} />
          <Typography variant="h6" gutterBottom>
            No results found for "{query}"
          </Typography>
          <Typography variant="body1" color="text.secondary">
            Try different keywords or scrape some educational content to build your knowledge base.
          </Typography>
        </Paper>
      )}
    </Box>
  );
};

export default SearchPage;
