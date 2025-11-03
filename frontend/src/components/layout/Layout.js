import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  AppBar,
  Toolbar,
  Typography,
  Container,
  Box,
  IconButton,
  InputBase,
  Paper,
  alpha,
  styled,
} from '@mui/material';
import {
  Search as SearchIcon,
  Home as HomeIcon,
  AccountTree as GraphIcon,
  AdminPanelSettings as AdminIcon,
} from '@mui/icons-material';

const Search = styled('div')(({ theme }) => ({
  position: 'relative',
  borderRadius: 8,
  backgroundColor: alpha(theme.palette.common.white, 0.2),
  border: `1px solid ${alpha(theme.palette.common.white, 0.3)}`,
  '&:hover': {
    backgroundColor: alpha(theme.palette.common.white, 0.3),
  },
  '&:focus-within': {
    backgroundColor: alpha(theme.palette.common.white, 0.35),
    border: `1px solid ${alpha(theme.palette.common.white, 0.5)}`,
  },
  marginLeft: 0,
  width: '100%',
  [theme.breakpoints.up('sm')]: {
    marginLeft: theme.spacing(1),
    width: 'auto',
  },
}));

const SearchIconWrapper = styled('div')(({ theme }) => ({
  padding: theme.spacing(0, 2),
  height: '100%',
  position: 'absolute',
  pointerEvents: 'none',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
}));

const StyledInputBase = styled(InputBase)(({ theme }) => ({
  color: 'inherit',
  width: '100%',
  '& .MuiInputBase-input': {
    padding: theme.spacing(1, 1, 1, 0),
    paddingLeft: `calc(1em + ${theme.spacing(4)})`,
    transition: theme.transitions.create('width'),
    [theme.breakpoints.up('sm')]: {
      width: '20ch',
      '&:focus': {
        width: '30ch',
      },
    },
  },
}));

const Layout = ({ children }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const navigate = useNavigate();
  const location = useLocation();

  const handleSearch = (event) => {
    event.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const handleSearchChange = (event) => {
    setSearchQuery(event.target.value);
  };

  const handleHomeClick = () => {
    navigate('/');
  };

  return (
    <Box sx={{ flexGrow: 1 }}>
      <AppBar position="static" elevation={2}>
        <Toolbar>
          <IconButton
            size="large"
            edge="start"
            color="inherit"
            aria-label="home"
            onClick={handleHomeClick}
            sx={{ mr: 2 }}
          >
            <GraphIcon />
          </IconButton>
          
          <Typography
            variant="h6"
            component="div"
            sx={{ 
              flexGrow: 1, 
              cursor: 'pointer',
              '&:hover': { opacity: 0.8 }
            }}
            onClick={handleHomeClick}
          >
            Education Assistant
          </Typography>

          <Search>
            <SearchIconWrapper>
              <SearchIcon />
            </SearchIconWrapper>
            <form onSubmit={handleSearch}>
              <StyledInputBase
                placeholder="Search topics, content..."
                inputProps={{ 'aria-label': 'search' }}
                value={searchQuery}
                onChange={handleSearchChange}
              />
            </form>
          </Search>

          <IconButton
            size="large"
            color="inherit"
            aria-label="home"
            onClick={handleHomeClick}
            sx={{ ml: 1 }}
          >
            <HomeIcon />
          </IconButton>
          
          <IconButton
            size="large"
            color="inherit"
            aria-label="admin"
            onClick={() => navigate('/admin')}
            sx={{ ml: 1 }}
          >
            <AdminIcon />
          </IconButton>
        </Toolbar>
      </AppBar>

      {/* Breadcrumbs or current path indicator */}
      <Paper 
        elevation={0} 
        sx={{ 
          backgroundColor: 'background.accent', 
          px: 3, 
          py: 1.5,
          borderBottom: 1,
          borderColor: 'earthy.stone'
        }}
      >
        <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>
          {location.pathname === '/' && '🏠 Home'}
          {location.pathname.startsWith('/topic/') && `📚 Topic: ${decodeURIComponent(location.pathname.split('/topic/')[1])}`}
          {location.pathname.startsWith('/search') && '🔍 Search Results'}
          {location.pathname === '/admin' && '⚙️ Admin Dashboard'}
          {location.pathname === '/documents' && '📄 Document Management'}
        </Typography>
      </Paper>

      {/* Main content area */}
      <Container maxWidth="xl" sx={{ mt: 4, mb: 4 }}>
        {children}
      </Container>
    </Box>
  );
};

export default Layout;
