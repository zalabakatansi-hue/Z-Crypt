// File: constants/chartTheme.ts
import { AppTheme } from './theme';
import { TimeframeKey } from '../services/marketSync';

export type ChartMode = 'candles' | 'line';
export type QuoteCurrency = 'USD' | 'NGN';

export const TIMEFRAMES: TimeframeKey[] = [
  '1m',
  '5m',
  '15m',
  '30m',
  '1H',
  '1D',
  '7D',
  '1M',
  '1Y',
];

export const DARK_CHART_FALLBACK: AppTheme = {
  bg: '#060B13',
  card: '#0D1522',
  cardElevated: '#142033',
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  border: '#1E293B',
  neonGreen: '#00E676',
  neonCyan: '#22D3EE',
  darkTextOnNeon: '#04120B',
  danger: '#FF5C7A',
} as AppTheme;

export const LIGHT_CHART_FALLBACK: AppTheme = {
  bg: '#F8FAFC',
  card: '#FFFFFF',
  cardElevated: '#F1F5F9',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  border: '#E2E8F0',
  neonGreen: '#059669',
  neonCyan: '#0284C7',
  darkTextOnNeon: '#FFFFFF',
  danger: '#E11D48',
} as AppTheme;
