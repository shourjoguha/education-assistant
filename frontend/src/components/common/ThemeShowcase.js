import {
  Box,
  Typography,
  Button,
  Card,
  CardContent,
  Chip,
  TextField,
  Paper,
  Grid,
  Alert,
  LinearProgress,
} from '@mui/material';
import {
  Favorite as HeartIcon,
  Nature as NatureIcon,
  Park as EcoIcon,
} from '@mui/icons-material';

const ThemeShowcase = () => {
  return (
    <Box sx={{ p: 4 }}>
      <Typography variant="h3" gutterBottom sx={{ color: 'primary.main', fontWeight: 700 }}>
        🌱 Earthy Theme Showcase
      </Typography>
      
      <Typography variant="body1" sx={{ mb: 4, color: 'text.secondary' }}>
        A warm, natural color palette with easy-to-read typography designed for comfortable learning experiences.
      </Typography>

      <Grid container spacing={4}>
        {/* Color Palette */}
        <Grid item xs={12} md={6}>
          <Paper elevation={0} sx={{ p: 3, border: '1px solid', borderColor: 'earthy.cream' }}>
            <Typography variant="h5" gutterBottom sx={{ color: 'secondary.main', fontWeight: 600 }}>
              Color Palette
            </Typography>
            
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, mb: 3 }}>
              <Box sx={{ textAlign: 'center' }}>
                <Box sx={{ width: 60, height: 60, backgroundColor: 'primary.main', borderRadius: 2, mb: 1 }} />
                <Typography variant="caption">Primary</Typography>
              </Box>
              <Box sx={{ textAlign: 'center' }}>
                <Box sx={{ width: 60, height: 60, backgroundColor: 'secondary.main', borderRadius: 2, mb: 1 }} />
                <Typography variant="caption">Secondary</Typography>
              </Box>
              <Box sx={{ textAlign: 'center' }}>
                <Box sx={{ width: 60, height: 60, backgroundColor: 'earthy.sandstone', borderRadius: 2, mb: 1 }} />
                <Typography variant="caption">Sandstone</Typography>
              </Box>
              <Box sx={{ textAlign: 'center' }}>
                <Box sx={{ width: 60, height: 60, backgroundColor: 'earthy.moss', borderRadius: 2, mb: 1 }} />
                <Typography variant="caption">Moss</Typography>
              </Box>
              <Box sx={{ textAlign: 'center' }}>
                <Box sx={{ width: 60, height: 60, backgroundColor: 'earthy.clay', borderRadius: 2, mb: 1 }} />
                <Typography variant="caption">Clay</Typography>
              </Box>
            </Box>
          </Paper>
        </Grid>

        {/* Typography */}
        <Grid item xs={12} md={6}>
          <Paper elevation={0} sx={{ p: 3, border: '1px solid', borderColor: 'earthy.cream' }}>
            <Typography variant="h5" gutterBottom sx={{ color: 'secondary.main', fontWeight: 600 }}>
              Typography
            </Typography>
            
            <Typography variant="h4" gutterBottom>Heading 4 - Inter Font</Typography>
            <Typography variant="h6" gutterBottom>Heading 6 - Easy to Read</Typography>
            <Typography variant="body1" gutterBottom>
              Body text with improved line height for better readability and comfortable reading experience.
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Secondary text with warm gray color that's easy on the eyes.
            </Typography>
          </Paper>
        </Grid>

        {/* Components */}
        <Grid item xs={12}>
          <Paper elevation={0} sx={{ p: 3, border: '1px solid', borderColor: 'earthy.cream' }}>
            <Typography variant="h5" gutterBottom sx={{ color: 'secondary.main', fontWeight: 600 }}>
              Component Examples
            </Typography>
            
            <Grid container spacing={3}>
              <Grid item xs={12} md={4}>
                <Card elevation={0} sx={{ border: '1px solid', borderColor: 'earthy.cream' }}>
                  <CardContent>
                    <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                      <NatureIcon sx={{ color: 'secondary.main', mr: 1 }} />
                      <Typography variant="h6">Natural Learning</Typography>
                    </Box>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                      Experience learning in a warm, natural environment designed for focus and comfort.
                    </Typography>
                    <Chip label="Featured" sx={{ backgroundColor: 'earthy.moss', color: 'white' }} />
                  </CardContent>
                </Card>
              </Grid>

              <Grid item xs={12} md={4}>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <Button variant="contained" startIcon={<HeartIcon />}>
                    Primary Button
                  </Button>
                  <Button variant="outlined" startIcon={<EcoIcon />}>
                    Secondary Button
                  </Button>
                  <TextField 
                    label="Search topics..." 
                    variant="outlined" 
                    size="small"
                    sx={{ '& .MuiOutlinedInput-root': { backgroundColor: 'background.default' } }}
                  />
                </Box>
              </Grid>

              <Grid item xs={12} md={4}>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <Alert severity="success">Success message with earthy colors</Alert>
                  <Alert severity="info">Information with natural tones</Alert>
                  <LinearProgress sx={{ borderRadius: 2 }} />
                  <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                    <Chip label="Beginner" color="success" size="small" />
                    <Chip label="Intermediate" color="warning" size="small" />
                    <Chip label="Advanced" color="error" size="small" />
                  </Box>
                </Box>
              </Grid>
            </Grid>
          </Paper>
        </Grid>
      </Grid>
    </Box>
  );
};

export default ThemeShowcase;