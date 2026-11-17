/**
 * Form0 React Native Theme System
 *
 * A neutral default palette shared with the web version (form0-react/src/theme.css.js):
 * ink for the primary action, one blue accent for focus and selection. Hosts add brand
 * colour through `customTheme`, which is deep-merged over these values.
 */

/**
 * Default light theme - matches form0-react standardThemeLight
 */
export const lightTheme = {
  color: {
    // Core colors (from web theme.css.js)
    background: '#ffffff',
    foreground: '#14171c',
    border: '#d5dae1',
    primary: '#2356d8',
    error: '#c4291c',

    // Section colors
    section: '#f6f7f9',
    sectionBorder: '#d5dae1',
    sectionHeader: '#14171c',

    // Primary button (Submit) - vivid pink/magenta
    buttonBg: '#14171c',
    buttonFg: '#ffffff',
    buttonBorder: '#14171c',
    buttonHoverBg: '#343941',
    buttonHoverFg: '#ffffff',

    // Cancel button - soft neutral
    cancelBg: '#ffffff',
    cancelFg: '#14171c',
    cancelBorder: '#b4bcc8',
    cancelHoverBg: '#eceef2',

    // Edit button - soft blue
    editBg: '#ffffff',
    editFg: '#2356d8',
    editBorder: '#2356d8',
    editHoverBg: '#e4eaf9',

    // Special button variants (from web)
    drilldownButtonBg: '#ffffff', // vivid cyan
    drilldownButtonFg: '#14171c',
    backButtonBg: '#ffffff', // vivid yellow
    backButtonFg: '#14171c',

    // Icon colors
    icon: '#596373',
    iconHover: '#14171c',

    // Mode banner/header colors (View mode - Amber)
    bannerViewBg: '#fdf3d7',
    bannerViewFg: '#7a4b00',
    bannerViewBorder: '#f0d58a',

    // Mode banner/header colors (Edit mode - Light Blue)
    bannerEditBg: '#e8eefb',
    bannerEditFg: '#1d44a8',
    bannerEditBorder: '#b9c9f2',

    // Field states
    inputBg: '#ffffff',
    inputBorder: '#b4bcc8',
    inputFocusBorder: '#2356d8',
    inputDisabledBg: '#f6f7f9',
    inputDisabledFg: '#596373',

    // Text colors
    label: '#14171c',
    placeholder: '#8b93a0',
    description: '#596373',

    // Quiet surfaces and tints
    fill: '#f6f7f9',
    fillPress: '#e3e6eb',
    borderStrong: '#b4bcc8',
    primarySoft: '#e4eaf9',
    errorSoft: '#f9e9e7',
  },

  // Spacing (in pixels, converted from rem)
  spacing: {
    xs: 2, // 0.125rem
    sm: 4, // 0.25rem
    md: 8, // 0.5rem
    lg: 16, // 1rem
    xl: 24, // 1.5rem
  },

  // Typography
  typography: {
    fontFamily: 'Figtree-Regular',
    fontFamilyItalic: 'Figtree-Italic',
    fontFamilyByWeight: {
      400: 'Figtree-Regular',
      500: 'Figtree-Medium',
      600: 'Figtree-SemiBold',
      700: 'Figtree-Bold',
    },
    fontFamilyByWeightItalic: {
      400: 'Figtree-Italic',
      500: 'Figtree-MediumItalic',
      600: 'Figtree-SemiBoldItalic',
      700: 'Figtree-BoldItalic',
    },
  },

  // Controls: one height for inputs, pickers and yes/no; sized for touch
  control: {
    height: 48,
    paddingX: 14,
  },

  // Border radius
  borderRadius: {
    sm: 4,
    md: 8,
    lg: 12,
    full: 999,
  },

  // Font sizes
  fontSize: {
    xs: 12,
    subtext: 13,
    sm: 14, // 0.875rem (base)
    base: 15,
    md: 16,
    lg: 17,
    section: 18,
    xl: 20,
    xxl: 24,
  },

  // Font weights
  fontWeight: {
    normal: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
  },

  // Line heights
  lineHeight: {
    tight: 1.25,
    normal: 1.5,
    relaxed: 1.625,
  },
};

/**
 * Default dark theme - matches form0-react standardThemeDark
 */
export const darkTheme = {
  color: {
    // Core colors (from web theme.css.js)
    background: '#171a1f',
    foreground: '#e9ecf1',
    border: '#2f353e',
    primary: '#8aabff',
    error: '#ff8f80',

    // Section colors
    section: '#1d2127',
    sectionBorder: '#2f353e',
    sectionHeader: '#e9ecf1',

    // Primary button (Submit) - vivid green
    buttonBg: '#e9ecf1',
    buttonFg: '#14171c',
    buttonBorder: '#e9ecf1',
    buttonHoverBg: '#cdd2da',
    buttonHoverFg: '#14171c',

    // Cancel button - dark neutral
    cancelBg: '#171a1f',
    cancelFg: '#e9ecf1',
    cancelBorder: '#4b5462',
    cancelHoverBg: '#272c34',

    // Edit button - blue accent
    editBg: '#171a1f',
    editFg: '#8aabff',
    editBorder: '#8aabff',
    editHoverBg: '#1f2a44',

    // Special button variants (from web)
    drilldownButtonBg: '#171a1f', // vivid orange
    drilldownButtonFg: '#e9ecf1',
    backButtonBg: '#171a1f', // vivid magenta
    backButtonFg: '#e9ecf1',

    // Icon colors
    icon: '#9aa4b2',
    iconHover: '#e9ecf1',

    // Mode banner/header colors (View mode - Amber with transparency)
    bannerViewBg: '#3a2e10',
    bannerViewFg: '#f5d98a',
    bannerViewBorder: '#6b5518',

    // Mode banner/header colors (Edit mode - Blue)
    bannerEditBg: '#1a2540',
    bannerEditFg: '#a9c1ff',
    bannerEditBorder: '#33487a',

    // Field states
    inputBg: '#171a1f',
    inputBorder: '#4b5462',
    inputFocusBorder: '#8aabff',
    inputDisabledBg: '#1d2127',
    inputDisabledFg: '#9aa4b2',

    // Text colors
    label: '#e9ecf1',
    placeholder: '#7d8795',
    description: '#9aa4b2',

    // Quiet surfaces and tints
    fill: '#1d2127',
    fillPress: '#2a3038',
    borderStrong: '#4b5462',
    primarySoft: '#1f2a44',
    errorSoft: '#3a1f1c',
  },

  // Spacing (same as light theme)
  spacing: {
    xs: 2,
    sm: 4,
    md: 8,
    lg: 16,
    xl: 24,
  },

  // Typography
  typography: {
    fontFamily: 'Figtree-Regular',
    fontFamilyItalic: 'Figtree-Italic',
    fontFamilyByWeight: {
      400: 'Figtree-Regular',
      500: 'Figtree-Medium',
      600: 'Figtree-SemiBold',
      700: 'Figtree-Bold',
    },
    fontFamilyByWeightItalic: {
      400: 'Figtree-Italic',
      500: 'Figtree-MediumItalic',
      600: 'Figtree-SemiBoldItalic',
      700: 'Figtree-BoldItalic',
    },
  },

  // Controls: one height for inputs, pickers and yes/no; sized for touch
  control: {
    height: 48,
    paddingX: 14,
  },

  // Border radius
  borderRadius: {
    sm: 4,
    md: 8,
    lg: 12,
    full: 999,
  },

  // Font sizes
  fontSize: {
    xs: 12,
    subtext: 13,
    sm: 14,
    base: 15,
    md: 16,
    lg: 17,
    section: 18,
    xl: 20,
    xxl: 24,
  },

  // Font weights
  fontWeight: {
    normal: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
  },

  // Line heights
  lineHeight: {
    tight: 1.25,
    normal: 1.5,
    relaxed: 1.625,
  },
};

/**
 * Deep merge utility for theme customization
 */
export function mergeThemes(base, override) {
  if (!override) return base;

  const result = { ...base };

  for (const key of Object.keys(override)) {
    if (
      override[key] &&
      typeof override[key] === 'object' &&
      !Array.isArray(override[key]) &&
      base[key] &&
      typeof base[key] === 'object'
    ) {
      result[key] = mergeThemes(base[key], override[key]);
    } else if (override[key] !== undefined) {
      result[key] = override[key];
    }
  }

  return result;
}

/**
 * Get theme by name
 */
export function getThemeByName(name) {
  switch (name) {
    case 'dark':
      return darkTheme;
    case 'light':
    default:
      return lightTheme;
  }
}
