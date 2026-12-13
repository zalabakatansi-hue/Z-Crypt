import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import React, { createContext, useContext, useEffect, useState } from 'react';

const SESSION_KEY = 'zcrypt.session_token';
const PROFILE_KEY = 'zcrypt.user_profile';

export interface ZCryptUser {
  id: string;
  email: string;
  fullName?: string;
  zcryptTag?: string;
  kycStatus?: 'UNVERIFIED' | 'PENDING' | 'VERIFIED';
}

interface AuthContextValue {
  user: ZCryptUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  signIn: (token: string, user: ZCryptUser) => Promise<void>;
  signOut: () => Promise<void>;
  authenticateBiometric: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<ZCryptUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const storedToken = await SecureStore.getItemAsync(SESSION_KEY);
        const storedProfile = await SecureStore.getItemAsync(PROFILE_KEY);
        if (storedToken && storedProfile) {
          setToken(storedToken);
          setUser(JSON.parse(storedProfile));
        }
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  const signIn = async (newToken: string, newUser: ZCryptUser) => {
    await SecureStore.setItemAsync(SESSION_KEY, newToken, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    await SecureStore.setItemAsync(PROFILE_KEY, JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
  };

  const signOut = async () => {
    await SecureStore.deleteItemAsync(SESSION_KEY);
    await SecureStore.deleteItemAsync(PROFILE_KEY);
    setToken(null);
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
        isAuthenticated: Boolean(token && user),
        isLoading,
        signIn,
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
