import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';

// Components
import Layout from './components/layout/Layout';
import HomePage from './pages/home/HomePage';
import TopicPage from './pages/topic/TopicPage';
import SearchPage from './pages/search/SearchPage';
import AdminPage from './pages/admin/AdminPage';
import DocumentsPage from './pages/documents/DocumentsPage';
import ThemeShowcase from './components/common/ThemeShowcase';

// Theme
import earthyTheme from './theme/earthyTheme';

function App() {
  return (
    <ThemeProvider theme={earthyTheme}>
      <CssBaseline />
      <Router>
        <Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/topic/:topicName" element={<TopicPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/documents" element={<DocumentsPage />} />
            <Route path="/theme" element={<ThemeShowcase />} />
          </Routes>
        </Layout>
      </Router>
    </ThemeProvider>
  );
}

export default App;
