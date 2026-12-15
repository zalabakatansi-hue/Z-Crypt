import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as SecureStore from 'expo-secure-store';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppTheme, DARK_THEME, LIGHT_THEME, ThemeChoice } from '../constants/theme';
import { AuthProvider, useAuth } from '../services/authContext';

const THEME_OVERRIDE_KEY = 'zcrypt_theme_override';

interface ThemeContextValue {
  /** Active effective scheme being rendered ('light' | 'dark') */
  colorScheme: 'light' | 'dark';
  /** True if the user explicitly picked Dark or Light; false if following phone theme */
  isUserOverride: boolean;
  theme: AppTheme;
  setThemeChoice: (choice: ThemeChoice) => void;
  clearThemeOverride: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  colorScheme: 'dark',
  isUserOverride: false,
  theme: DARK_THEME,
  setThemeChoice: () => {},
  clearThemeOverride: () => {},
});

export function useAppTheme() {
  return useContext(ThemeContext);
}

function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [userOverride, setUserOverride] = useState<ThemeChoice | null>(null);

  useEffect(() => {
    SecureStore.getItemAsync(THEME_OVERRIDE_KEY)
      .then((saved) => {
        if (saved === 'light' || saved === 'dark') {
          setUserOverride(saved);
          Appearance.setColorScheme(saved);
        } else {
          Appearance.setColorScheme(null);
        }
      })
      .catch(() => {});
  }, []);

  const setThemeChoice = (choice: ThemeChoice) => {
    setUserOverride(choice);
    SecureStore.setItemAsync(THEME_OVERRIDE_KEY, choice).catch(() => {});
    Appearance.setColorScheme(choice);
  };

  const clearThemeOverride = () => {
    setUserOverride(null);
    SecureStore.deleteItemAsync(THEME_OVERRIDE_KEY).catch(() => {});
    Appearance.setColorScheme(null);
  };

  const effectiveScheme: 'light' | 'dark' =
    userOverride ?? (systemScheme === 'light' ? 'light' : 'dark');

  const value = useMemo(
    () => ({
      colorScheme: effectiveScheme,
      isUserOverride: userOverride !== null,
      theme: effectiveScheme === 'dark' ? DARK_THEME : LIGHT_THEME,
      setThemeChoice,
      clearThemeOverride,
    }),
    [effectiveScheme, userOverride]
  );

  return (
    <ThemeContext.Provider value={value}>
      <StatusBar
        style={effectiveScheme === 'dark' ? 'light' : 'dark'}
        backgroundColor={value.theme.bg}
      />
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
