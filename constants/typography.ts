// File: constants/typography.ts
import { Platform, TextStyle } from 'react-native';

const SANS_FAMILY = Platform.select({
  ios: 'System',
  android: 'sans-serif',
  default: 'System',
});

const MONO_FAMILY = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

export const ZCRYPT_TYPE = {
  screenTitle: {
    fontFamily: SANS_FAMILY,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
  } as TextStyle,
  cardTitle: {
    fontFamily: SANS_FAMILY,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  } as TextStyle,
  body: {
    fontFamily: SANS_FAMILY,
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 20,
  } as TextStyle,
  caption: {
    fontFamily: SANS_FAMILY,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
  } as TextStyle,
  microLabel: {
    fontFamily: SANS_FAMILY,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  } as TextStyle,
  balanceHero: {
    fontFamily: MONO_FAMILY,
    fontSize: 30,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.6,
  } as TextStyle,
  numeric: {
    fontFamily: MONO_FAMILY,
    fontVariant: ['tabular-nums'],
  } as TextStyle,
};
