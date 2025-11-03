import { createTheme } from '@mui/material/styles';

// Warm earthy color palette
const earthyColors = {
  // Primary - warm terracotta/clay
  primary: {
    main: '#B85450', // Terracotta
    light: '#D4756F',
    dark: '#8B3A36',
    contrastText: '#FFFFFF',
  },
  // Secondary - sage green
  secondary: {
    main: '#7A8471', // Sage green
    light: '#9BA08F',
    dark: '#5C6354',
    contrastText: '#FFFFFF',
  },
  // Background colors
  background: {
    default: '#FAF8F5', // Warm off-white
    paper: '#FFFFFF',
    accent: '#F5F1EB', // Light cream
  },
  // Text colors
  text: {
    primary: '#3C3C3C', // Warm dark gray
    secondary: '#6B6B6B', // Medium gray
    disabled: '#9E9E9E',
  },
  // Additional earthy colors
  earthy: {
    sandstone: '#D4B896',
    clay: '#C4956C',
    moss: '#8B9A5B',
    bark: '#8B4513',
    cream: '#F5F1EB',
    stone: '#A8A8A8',
  },
  // Status colors with earthy tones
  success: {
    main: '#7A8471', // Sage green
    light: '#9BA08F',
    dark: '#5C6354',
  },
  warning: {
    main: '#D4B896', // Sandstone
    light: '#E5C9A7',
    dark: '#B8A082',
  },
  error: {
    main: '#B85450', // Terracotta (same as primary)
    light: '#D4756F',
    dark: '#8B3A36',
  },
  info: {
    main: '#8B9A5B', // Moss green
    light: '#A4B373',
    dark: '#6B7A44',
  },
};

// Easy-to-read typography
const typography = {
  fontFamily: [
    'Inter',
    'Source Sans Pro',
    'system-ui',
    '-apple-system',
    'BlinkMacSystemFont',
    'Segoe UI',
    'Roboto',
    'Helvetica Neue',
    'Arial',
    'sans-serif',
  ].join(','),
  
  // Headings
  h1: {
    fontSize: '2.5rem',
    fontWeight: 600,
    lineHeight: 1.2,
    letterSpacing: '-0.01em',
    color: earthyColors.text.primary,
  },
  h2: {
    fontSize: '2rem',
    fontWeight: 600,
    lineHeight: 1.3,
    letterSpacing: '-0.01em',
    color: earthyColors.text.primary,
  },
  h3: {
    fontSize: '1.75rem',
    fontWeight: 600,
    lineHeight: 1.3,
    color: earthyColors.text.primary,
  },
  h4: {
    fontSize: '1.5rem',
    fontWeight: 600,
    lineHeight: 1.4,
    color: earthyColors.text.primary,
  },
  h5: {
    fontSize: '1.25rem',
    fontWeight: 600,
    lineHeight: 1.4,
    color: earthyColors.text.primary,
  },
  h6: {
    fontSize: '1.125rem',
    fontWeight: 600,
    lineHeight: 1.4,
    color: earthyColors.text.primary,
  },
  
  // Body text
  body1: {
    fontSize: '1rem',
    lineHeight: 1.6,
    color: earthyColors.text.primary,
  },
  body2: {
    fontSize: '0.875rem',
    lineHeight: 1.6,
    color: earthyColors.text.secondary,
  },
  
  // UI text
  button: {
    fontSize: '0.875rem',
    fontWeight: 500,
    textTransform: 'none', // Remove uppercase
    letterSpacing: '0.02em',
  },
  caption: {
    fontSize: '0.75rem',
    lineHeight: 1.5,
    color: earthyColors.text.secondary,
  },
  overline: {
    fontSize: '0.75rem',
    fontWeight: 500,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    color: earthyColors.text.secondary,
  },
};

// Component customizations
const components = {
  MuiCssBaseline: {
    styleOverrides: {
      body: {
        backgroundColor: earthyColors.background.default,
        color: earthyColors.text.primary,
      },
    },
  },
  
  MuiAppBar: {
    styleOverrides: {
      root: {
        backgroundColor: earthyColors.primary.main,
        boxShadow: '0 2px 8px rgba(184, 84, 80, 0.15)',
      },
    },
  },
  
  MuiCard: {
    styleOverrides: {
      root: {
        borderRadius: 12,
        boxShadow: '0 2px 12px rgba(0, 0, 0, 0.08)',
        border: `1px solid ${earthyColors.background.accent}`,
      },
    },
  },
  
  MuiButton: {
    styleOverrides: {
      root: {
        borderRadius: 8,
        textTransform: 'none',
        fontWeight: 500,
        padding: '8px 16px',
      },
      contained: {
        boxShadow: '0 2px 8px rgba(184, 84, 80, 0.25)',
        '&:hover': {
          boxShadow: '0 4px 12px rgba(184, 84, 80, 0.35)',
        },
      },
    },
  },
  
  MuiChip: {
    styleOverrides: {
      root: {
        borderRadius: 6,
        fontWeight: 500,
      },
      colorPrimary: {
        backgroundColor: earthyColors.earthy.sandstone,
        color: earthyColors.text.primary,
      },
      colorSecondary: {
        backgroundColor: earthyColors.earthy.moss,
        color: '#FFFFFF',
      },
    },
  },
  
  MuiTextField: {
    styleOverrides: {
      root: {
        '& .MuiOutlinedInput-root': {
          borderRadius: 8,
          backgroundColor: '#FFFFFF',
          '& fieldset': {
            borderColor: earthyColors.earthy.stone,
          },
          '&:hover fieldset': {
            borderColor: earthyColors.primary.light,
          },
          '&.Mui-focused fieldset': {
            borderColor: earthyColors.primary.main,
          },
        },
      },
    },
  },
  
  MuiPaper: {
    styleOverrides: {
      root: {
        borderRadius: 8,
      },
    },
  },
  
  MuiLinearProgress: {
    styleOverrides: {
      root: {
        borderRadius: 4,
        backgroundColor: earthyColors.background.accent,
      },
      bar: {
        backgroundColor: earthyColors.primary.main,
      },
    },
  },
};

// Create the theme
const earthyTheme = createTheme({
  palette: {
    mode: 'light',
    ...earthyColors,
  },
  typography,
  components,
  shape: {
    borderRadius: 8,
  },
  spacing: 8,
});

export default earthyTheme;