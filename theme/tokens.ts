export type AppThemeMode = 'auto' | 'light' | 'dark';

export interface ZCryptColors {
  bgPage: string;
  bgCard: string;
  bgCardElevated: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  borderSubtle: string;
  borderStrong: string;
  accentEmerald: string;
  accentBright: string;
  accentCyan: string;
  onAccentText: string;
}

export const DARK_COLORS: ZCryptColors = {
  bgPage: '#05080C',
  bgCard: '#0B111A',
  bgCardElevated: '#121C29',
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  borderSubtle: 'rgba(255, 255, 255, 0.13)',
  borderStrong: 'rgba(255, 255, 255, 0.24)',
  accentEmerald: '#10B981',
  accentBright: '#34F59B',
  accentCyan: '#22D3EE',
  onAccentText: '#03150E',
};

export const LIGHT_COLORS: ZCryptColors = {
  bgPage: '#EBF3EF',
  bgCard: '#FFFFFF',
  bgCardElevated: '#F2F9F5',
  textPrimary: '#09111B',
  textSecondary: '#243244',
  textMuted: '#4B5B70',
  borderSubtle: 'rgba(15, 23, 42, 0.12)',
  borderStrong: 'rgba(15, 23, 42, 0.22)',
  accentEmerald: '#059669',
  accentBright: '#10B981',
  accentCyan: '#0284C7',
  onAccentText: '#03150E',
};
