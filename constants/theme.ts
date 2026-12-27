// File: constants/theme.ts
export type ThemeChoice = 'light' | 'dark';

export interface AppTheme {
  bg: string;
  bgCard: string;
  bgCardElevated: string;
  pillShell: string;
  headerBg: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderStrong: string;
  emerald: string;
  bright: string;
  cyan: string;
  onAccent: string;
  spotlightEmerald: string;
  spotlightCyan: string;
  gridLine: string;
  candleBull: string;
  candleCyan: string;
  backdropOpacity: number;

  // Aliases kept so existing screens & tab bar compile cleanly
  card: string;
  cardElevated: string;
  textPrimary: string;
  neonGreen: string;
  neonCyan: string;
  darkTextOnNeon: string;
}

export const DARK_THEME: AppTheme = {
  bg: '#05080C',
  bgCard: 'rgba(11, 17, 26, 0.54)',
  bgCardElevated: 'rgba(18, 28, 41, 0.68)',
  pillShell: 'rgba(14, 21, 31, 0.62)',
  headerBg: 'rgba(10, 15, 22, 0.62)',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  border: 'rgba(255, 255, 255, 0.13)',
  borderStrong: 'rgba(255, 255, 255, 0.24)',
  emerald: '#10B981',
  bright: '#34F59B',
  cyan: '#22D3EE',
  onAccent: '#03150E',
  spotlightEmerald: 'rgba(16, 185, 129, 0.22)',
  spotlightCyan: 'rgba(34, 211, 238, 0.14)',
  gridLine: 'rgba(16, 185, 129, 0.065)',
  candleBull: 'rgba(16, 185, 129, 0.24)',
  candleCyan: 'rgba(34, 211, 238, 0.22)',
  backdropOpacity: 0.86,

  card: 'rgba(11, 17, 26, 0.54)',
  cardElevated: 'rgba(18, 28, 41, 0.68)',
  textPrimary: '#F8FAFC',
  neonGreen: '#10B981',
  neonCyan: '#22D3EE',
  darkTextOnNeon: '#03150E',
};

export const LIGHT_THEME: AppTheme = {
  bg: '#EBF3EF',
  bgCard: 'rgba(255, 255, 255, 0.72)',
  bgCardElevated: 'rgba(242, 249, 245, 0.86)',
  pillShell: 'rgba(255, 255, 255, 0.78)',
  headerBg: 'rgba(255, 255, 255, 0.76)',
  text: '#09111B',
  textSecondary: '#1E293B',
  textMuted: '#475569',
  border: 'rgba(15, 23, 42, 0.12)',
  borderStrong: 'rgba(15, 23, 42, 0.22)',
  emerald: '#047857',
  bright: '#059669',
  cyan: '#0369A1',
  onAccent: '#03150E',
  spotlightEmerald: 'rgba(16, 185, 129, 0.17)',
  spotlightCyan: 'rgba(2, 132, 199, 0.13)',
  gridLine: 'rgba(5, 150, 105, 0.075)',
  candleBull: 'rgba(5, 150, 105, 0.19)',
  candleCyan: 'rgba(2, 132, 199, 0.17)',
  backdropOpacity: 0.72,

  card: 'rgba(255, 255, 255, 0.72)',
  cardElevated: 'rgba(242, 249, 245, 0.86)',
  textPrimary: '#09111B',
  neonGreen: '#047857',
  neonCyan: '#0369A1',
  darkTextOnNeon: '#03150E',
};

export const Theme = DARK_THEME;
