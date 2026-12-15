export type ThemeChoice = 'light' | 'dark';

export interface AppTheme {
  bg: string;
  bgCard: string;
  bgCardElevated: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderStrong: string;
  emerald: string;
  bright: string;
  cyan: string;
  onAccent: string;

  // Aliases kept so existing screens & tab bar compile cleanly
  card: string;
  cardElevated: string;
  textPrimary: string;
  neonGreen: string;
  neonCyan: string;
  darkTextOnNeon: string;
}

export const DARK_THEME: AppTheme = {
  bg: '#060A12',
  bgCard: '#0B111A',
  bgCardElevated: '#121C29',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  border: 'rgba(255, 255, 255, 0.13)',
  borderStrong: 'rgba(255, 255, 255, 0.24)',
  emerald: '#10B981',
  bright: '#34F59B',
  cyan: '#22D3EE',
  onAccent: '#03150E',

  card: '#0B111A',
  cardElevated: '#121C29',
  textPrimary: '#F8FAFC',
  neonGreen: '#10B981',
  neonCyan: '#22D3EE',
  darkTextOnNeon: '#03150E',
};

export const LIGHT_THEME: AppTheme = {
  bg: '#EBF3EF',
  bgCard: '#FFFFFF',
  bgCardElevated: '#F2F9F5',
  text: '#09111B',
  textSecondary: '#243244',
  textMuted: '#4B5B70',
  border: 'rgba(15, 23, 42, 0.12)',
  borderStrong: 'rgba(15, 23, 42, 0.22)',
  emerald: '#059669',
  bright: '#10B981',
  cyan: '#0284C7',
  onAccent: '#03150E',

  card: '#FFFFFF',
  cardElevated: '#F2F9F5',
  textPrimary: '#09111B',
  neonGreen: '#059669',
  neonCyan: '#0284C7',
  darkTextOnNeon: '#03150E',
};

export const Theme = DARK_THEME;
