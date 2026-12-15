import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as SecureStore from 'expo-secure-store';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppTheme, DARK_THEME, LIGHT_THEME, ThemeMode } from '../constants/theme';
import { AuthProvider, useAuth } from '../services/authContext';

const THEME_STORAGE_KEY = 'zcrypt_theme_mode';

interface ThemeContextValue {
  mode: ThemeMode;
  colorScheme: 'light' | 'dark';
  theme: AppTheme;
  setMode: (nextMode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'auto',
  colorScheme: 'dark',
  theme: DARK_THEME,
  setMode: () => {},
});

export function useAppTheme() {
  return useContext(ThemeContext);
}

function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('auto');

  useEffect(() => {
    SecureStore.getItemAsync(THEME_STORAGE_KEY)
      .then((saved) => {
        if (saved === 'auto' || saved === 'light' || saved === 'dark') {
          setModeState(saved);
          if (saved === 'auto') {
            Appearance.setColorScheme(null);
          } else {
            Appearance.setColorScheme(saved);
          }
        }
      })
      .catch(() => {});
  }, []);

  const setMode = (nextMode: ThemeMode) => {
    setModeState(nextMode);
    SecureStore.setItemAsync(THEME_STORAGE_KEY, nextMode).catch(() => {});
    if (nextMode === 'auto') {
      Appearance.setColorScheme(null);
    } else {
      Appearance.setColorScheme(nextMode);
    }
  };

  const colorScheme: 'light' | 'dark' =
    mode === 'auto' ? (systemScheme === 'light' ? 'light' : 'dark') : mode;

  const value = useMemo(
    () => ({
      mode,
      colorScheme,
      theme: colorScheme === 'dark' ? DARK_THEME : LIGHT_THEME,
      setMode,
    }),
    [mode, colorScheme]
  );

  return (
    <ThemeContext.Provider value={value}>
      <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} backgroundColor={value.theme.bg} />
      {children}
    </ThemeContext.Provider>
  );
}

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const { isAuthenticated, isLoading } = useAuth();
  const { theme } = useAppTheme();

  useEffect(() => {
    if (!isLoading) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [isLoading]);

  if (isLoading) {
    return null;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.bg },
      }}
    >
      <Stack.Protected guard={!isAuthenticated}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>

      <Stack.Protected guard={isAuthenticated}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="buy" />
        <Stack.Screen name="offramp" />
        <Stack.Screen name="receive" />
        <Stack.Screen name="send" />
        <Stack.Screen name="kyc" />
        <Stack.Screen name="transactions" />
        <Stack.Screen name="legal" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AppThemeProvider>
      <AuthProvider>
        <SafeAreaProvider>
          <RootNavigator />
        </SafeAreaProvider>
      </AuthProvider>
    </AppThemeProvider>
  );
}
