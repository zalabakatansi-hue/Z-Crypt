import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { AppThemeMode, DARK_COLORS, LIGHT_COLORS, ZCryptColors } from './tokens';

const STORAGE_KEY = 'zcrypt_theme_mode';

interface ThemeContextValue {
  mode: AppThemeMode;
  colorScheme: 'light' | 'dark';
  colors: ZCryptColors;
  setMode: (nextMode: AppThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'auto',
  colorScheme: 'dark',
  colors: DARK_COLORS,
  setMode: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<AppThemeMode>('auto');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (saved === 'auto' || saved === 'light' || saved === 'dark') {
          setModeState(saved);
        }
      })
      .catch(() => {});
  }, []);

  const setMode = (nextMode: AppThemeMode) => {
    setModeState(nextMode);
    AsyncStorage.setItem(STORAGE_KEY, nextMode).catch(() => {});
    if (nextMode === 'auto') {
      Appearance.setColorScheme(null);
    } else {
      Appearance.setColorScheme(nextMode);
    }
  };

  const resolvedScheme: 'light' | 'dark' =
    mode === 'auto' ? (systemScheme === 'light' ? 'light' : 'dark') : mode;

  const value = useMemo(
    () => ({
      mode,
      colorScheme: resolvedScheme,
      colors: resolvedScheme === 'dark' ? DARK_COLORS : LIGHT_COLORS,
      setMode,
    }),
    [mode, resolvedScheme]
  );

  return (
    <ThemeContext.Provider value={value}>
      <StatusBar style={resolvedScheme === 'dark' ? 'light' : 'dark'} animated />
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme() {
  return useContext(ThemeContext);
}
