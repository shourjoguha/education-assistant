# Earthy Theme Guide

## Overview
The Education Assistant now features a warm, earthy color palette designed to create a comfortable and natural learning environment. The theme emphasizes readability, accessibility, and a calming aesthetic that promotes focus and learning.

## Color Palette

### Primary Colors
- **Terracotta** (`#B85450`) - Main brand color, warm and inviting
- **Sage Green** (`#7A8471`) - Secondary color, natural and calming

### Earthy Accent Colors
- **Sandstone** (`#D4B896`) - Warm neutral for highlights
- **Clay** (`#C4956C`) - Rich earth tone for accents
- **Moss** (`#8B9A5B`) - Natural green for success states
- **Bark** (`#8B4513`) - Deep brown for emphasis
- **Cream** (`#F5F1EB`) - Light warm background
- **Stone** (`#A8A8A8`) - Neutral gray for borders

### Background Colors
- **Default Background** (`#FAF8F5`) - Warm off-white
- **Paper Background** (`#FFFFFF`) - Pure white for cards
- **Accent Background** (`#F5F1EB`) - Light cream for sections

### Text Colors
- **Primary Text** (`#3C3C3C`) - Warm dark gray for main content
- **Secondary Text** (`#6B6B6B`) - Medium gray for supporting text
- **Disabled Text** (`#9E9E9E`) - Light gray for inactive elements

## Typography

### Font Family
- **Primary**: Inter (Google Fonts)
- **Fallback**: Source Sans Pro, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif

### Font Weights
- **Light**: 300 (rarely used)
- **Regular**: 400 (body text)
- **Medium**: 500 (buttons, labels)
- **Semi-bold**: 600 (headings)
- **Bold**: 700 (main headings)

### Typography Scale
- **H1**: 2.5rem, weight 600
- **H2**: 2rem, weight 600
- **H3**: 1.75rem, weight 600
- **H4**: 1.5rem, weight 600
- **H5**: 1.25rem, weight 600
- **H6**: 1.125rem, weight 600
- **Body1**: 1rem, line-height 1.6
- **Body2**: 0.875rem, line-height 1.6
- **Button**: 0.875rem, weight 500, no text-transform
- **Caption**: 0.75rem, line-height 1.5

## Component Styling

### Cards
- **Border Radius**: 12px
- **Shadow**: Subtle warm shadows using terracotta color
- **Border**: 1px solid cream color
- **Hover Effects**: Lift animation with enhanced shadow

### Buttons
- **Border Radius**: 8px
- **No Text Transform**: Maintains natural capitalization
- **Contained Buttons**: Warm shadows with terracotta tint
- **Font Weight**: 500 for better readability

### Form Elements
- **Border Radius**: 8px
- **Background**: White with warm border colors
- **Focus States**: Terracotta outline for accessibility

### Chips
- **Border Radius**: 6px
- **Custom Colors**: Sandstone for primary, moss for secondary
- **Font Weight**: 500 for better readability

## Usage Guidelines

### When to Use Each Color
- **Terracotta**: Primary actions, main headings, brand elements
- **Sage Green**: Secondary actions, icons, supporting elements
- **Sandstone**: Highlights, selected states, warm accents
- **Moss**: Success states, nature-related content
- **Clay**: Rich accents, important callouts
- **Cream**: Section backgrounds, subtle divisions

### Accessibility
- All color combinations meet WCAG AA contrast requirements
- Focus states use high-contrast terracotta outline
- Text colors provide sufficient contrast on all backgrounds

### Best Practices
1. Use the theme's built-in color tokens (e.g., `primary.main`, `earthy.sandstone`)
2. Maintain consistent spacing using the 8px grid system
3. Apply hover effects consistently across interactive elements
4. Use the Inter font for all text elements
5. Leverage the warm shadows for depth and hierarchy

## Implementation

### Using Theme Colors in Components
```jsx
// Primary color
sx={{ color: 'primary.main' }}

// Earthy accent colors
sx={{ backgroundColor: 'earthy.sandstone' }}
sx={{ borderColor: 'earthy.cream' }}

// Background colors
sx={{ backgroundColor: 'background.accent' }}
```

### Custom Styling Examples
```jsx
// Warm card with earthy styling
<Card 
  elevation={0}
  sx={{
    border: '1px solid',
    borderColor: 'earthy.cream',
    backgroundColor: 'background.paper',
    '&:hover': {
      borderColor: 'earthy.sandstone',
      boxShadow: '0 4px 12px rgba(184, 84, 80, 0.1)'
    }
  }}
>

// Earthy button with custom styling
<Button
  variant="contained"
  sx={{
    backgroundColor: 'earthy.moss',
    color: 'white',
    '&:hover': {
      backgroundColor: 'earthy.clay'
    }
  }}
>
```

## Theme Showcase
Visit `/theme` in the application to see all theme elements in action, including color swatches, typography examples, and component demonstrations.

## Files Modified
- `frontend/src/theme/earthyTheme.js` - Main theme configuration
- `frontend/src/App.js` - Theme provider setup
- `frontend/src/index.css` - Global styles and Inter font import
- `frontend/src/App.css` - Utility classes and animations
- Various component files updated with new styling

The earthy theme creates a warm, welcoming environment that encourages learning and exploration while maintaining professional aesthetics and excellent usability.