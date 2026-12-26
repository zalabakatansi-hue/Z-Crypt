// File: app/_layout.tsx
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Appearance, AppState, useColorScheme } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as SecureStore from 'expo-secure-store';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppTheme, DARK_THEME, LIGHT_THEME, ThemeChoice } from '../constants/theme';
import { AuthProvider, useAuth } from '../services/authContext';

const THEME_OVERRIDE_KEY = 'zcrypt_theme_override';
const SPLASH_FALLBACK_MS = 6_000;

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

function getLiveSystemScheme(hookScheme: 'light' | 'dark' | null | undefined): 'light' | 'dark' {
  const nativeScheme = Appearance.getColorScheme();
  if (nativeScheme === 'light' || nativeScheme === 'dark') {
    return nativeScheme;
  }
  return hookScheme === 'light' ? 'light' : 'dark';
}

async function safeGetThemeOverride(): Promise<ThemeChoice | null> {
  try {
    if (typeof SecureStore.getItemAsync !== 'function') return null;
    const saved = await SecureStore.getItemAsync(THEME_OVERRIDE_KEY);
    return saved === 'light' || saved === 'dark' ? saved : null;
  } catch {
    return null;
  }
}

async function safeSetThemeOverride(choice: ThemeChoice): Promise<void> {
  try {
    if (typeof SecureStore.setItemAsync !== 'function') return;
    await SecureStore.setItemAsync(THEME_OVERRIDE_KEY, choice);
  } catch {
    // Ignore storage write errors
  }
}

async function safeDeleteThemeOverride(): Promise<void> {
  try {
    if (typeof SecureStore.deleteItemAsync !== 'function') return;
    await SecureStore.deleteItemAsync(THEME_OVERRIDE_KEY);
  } catch {
    // Ignore storage delete errors
  }
}

function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const hookScheme = useColorScheme();
  const hookSchemeRef = useRef(hookScheme);
  hookSchemeRef.current = hookScheme;

  const [systemScheme, setSystemScheme] = useState<'light' | 'dark'>(() =>
    getLiveSystemScheme(hookScheme)
  );
  const [userOverride, setUserOverride] = useState<ThemeChoice | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setSystemScheme(getLiveSystemScheme(hookScheme));
  }, [hookScheme]);

  useEffect(() => {
    const syncSystemScheme = () => {
      setSystemScheme(getLiveSystemScheme(hookSchemeRef.current));
    };

    syncSystemScheme();

    const appearanceSub = Appearance.addChangeListener(({ colorScheme }) => {
      if (colorScheme === 'light' || colorScheme === 'dark') {
        setSystemScheme(colorScheme);
      } else {
        syncSystemScheme();
      }
    });

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        syncSystemScheme();
      }
    });

    return () => {
      appearanceSub.remove();
      appStateSub.remove();
    };
  }, []);

  useEffect(() => {
    let active = true;
    safeGetThemeOverride()
      .then((saved) => {
        if (!active) return;
        setUserOverride(saved);
      })
      .finally(() => {
        if (active) setHydrated(true);
      });

    return () => {
      active = false;
    };
  }, []);

  const setThemeChoice = useCallback((choice: ThemeChoice) => {
    setUserOverride(choice);
    safeSetThemeOverride(choice).catch(() => {});
  }, []);

  const clearThemeOverride = useCallback(() => {
    setUserOverride(null);
    setSystemScheme(getLiveSystemScheme(hookSchemeRef.current));
    safeDeleteThemeOverride().catch(() => {});
  }, []);

  const effectiveScheme: 'light' | 'dark' = userOverride ?? systemScheme;

  const value = useMemo(
    () => ({
      colorScheme: effectiveScheme,
      isUserOverride: hydrated ? userOverride !== null : false,
      theme: effectiveScheme === 'dark' ? DARK_THEME : LIGHT_THEME,
      setThemeChoice,
      clearThemeOverride,
    }),
    [effectiveScheme, userOverride, hydrated, setThemeChoice, clearThemeOverride]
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
  const hiddenRef = useRef(false);

  const hideSplashOnce = useCallback(() => {
    if (hiddenRef.current) return;
    hiddenRef.current = true;
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  useEffect(() => {
    if (!isLoading) {
      hideSplashOnce();
      return;
    }

    const fallbackTimer = setTimeout(hideSplashOnce, SPLASH_FALLBACK_MS);
    return () => clearTimeout(fallbackTimer);
  }, [isLoading, hideSplashOnce]);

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
        <Stack.Screen name="chart/[symbol]" />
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
