import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import React, { createContext, useContext, useEffect, useState } from 'react';

const SESSION_KEY = 'zcrypt.session_token';
const REFRESH_TOKEN_KEY = 'zcrypt.refresh_token';
const PROFILE_KEY = 'zcrypt.user_profile';

export interface ZCryptUser {
  id: string;
  email: string;
  fullName?: string;
  zcryptTag?: string;
  kycStatus?: 'UNVERIFIED' | 'PENDING' | 'VERIFIED';
}

interface SignInOptions {
  refreshToken?: string | null;
}

interface AuthContextValue {
  user: ZCryptUser | null;
  token: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  signIn: (token: string, user: ZCryptUser, options?: SignInOptions) => Promise<void>;
  updateUser: (patch: Partial<ZCryptUser>) => Promise<void>;
  signOut: () => Promise<void>;
  authenticateBiometric: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);
  const [user, setUser] = useState<ZCryptUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const storedToken = await SecureStore.getItemAsync(SESSION_KEY);
        const storedRefresh = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
        const storedProfile = await SecureStore.getItemAsync(PROFILE_KEY);
        if (storedToken && storedProfile) {
          setToken(storedToken);
          setRefreshToken(storedRefresh);
          setUser(JSON.parse(storedProfile));
        }
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  const signIn = async (
    newToken: string,
    newUser: ZCryptUser,
    options?: SignInOptions
  ) => {
    await SecureStore.setItemAsync(SESSION_KEY, newToken, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    if (options?.refreshToken) {
      await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, options.refreshToken, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
      setRefreshToken(options.refreshToken);
    } else {
      await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
      setRefreshToken(null);
    }
    await SecureStore.setItemAsync(PROFILE_KEY, JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
  };

  const updateUser = async (patch: Partial<ZCryptUser>) => {
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      SecureStore.setItemAsync(PROFILE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  const signOut = async () => {
    await SecureStore.deleteItemAsync(SESSION_KEY);
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
    await SecureStore.deleteItemAsync(PROFILE_KEY);
    setToken(null);
    setRefreshToken(null);
    setUser(null);
  };

  const authenticateBiometric = async (): Promise<boolean> => {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    if (!hasHardware || !isEnrolled) return true;

    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Authorize Z-Crypt Wallet',
      fallbackLabel: 'Use Device Passcode',
      cancelLabel: 'Cancel',
    });
    return result.success;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        refreshToken,
        isAuthenticated: Boolean(token && user),
        isLoading,
        signIn,
        updateUser,
        signOut,
        authenticateBiometric,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
