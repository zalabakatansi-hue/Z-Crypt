import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, AppState, useColorScheme } from 'react-native';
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

function getLiveSystemScheme(hookScheme: 'light' | 'dark' | null | undefined): 'light' | 'dark' {
  const nativeScheme = Appearance.getColorScheme();
  if (nativeScheme === 'light' || nativeScheme === 'dark') {
    return nativeScheme;
  }
  return hookScheme === 'light' ? 'light' : 'dark';
}

function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const hookScheme = useColorScheme();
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
      setSystemScheme(getLiveSystemScheme(hookScheme));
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
  }, [hookScheme]);

  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync(THEME_OVERRIDE_KEY)
      .then((saved) => {
        if (!active) return;
        if (saved === 'light' || saved === 'dark') {
          setUserOverride(saved);
        } else {
          setUserOverride(null);
        }
      })
      .catch(() => {
        if (active) {
          setUserOverride(null);
        }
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
    SecureStore.setItemAsync(THEME_OVERRIDE_KEY, choice).catch(() => {});
  }, []);

  const clearThemeOverride = useCallback(() => {
    setUserOverride(null);
    setSystemScheme(getLiveSystemScheme(hookScheme));
    SecureStore.deleteItemAsync(THEME_OVERRIDE_KEY).catch(() => {});
  }, [hookScheme]);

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
