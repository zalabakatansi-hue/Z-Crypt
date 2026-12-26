import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { clearVerifiedNinProfile } from './kycStorage';
import { fetchNinjaStatus, NinjaVerificationStatus } from './ninjaKycApi';

const SESSION_KEY = 'zcrypt_auth_token_v1';
const LEGACY_SESSION_KEY = 'zcrypt.session_token';
const REFRESH_TOKEN_KEY = 'zcrypt.refresh_token';
const PROFILE_KEY = 'zcrypt.user_profile';
const NIN_CACHE_KEY = 'zcrypt_ninja_status_v1';

export type KycStatus = NinjaVerificationStatus;

export interface ZCryptUser {
  id: string;
  email: string;
  fullName?: string;
  zcryptTag?: string;
  kycStatus?: KycStatus;
}

interface SignInOptions {
  refreshToken?: string | null;
}

interface AuthContextValue {
  user: ZCryptUser | null;
  token: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  signIn: (token: string, user: ZCryptUser, options?: SignInOptions) => Promise<void>;
  updateUser: (patch: Partial<ZCryptUser>) => Promise<void>;
  refreshUser: () => Promise<ZCryptUser | null>;
  signOut: () => Promise<void>;
  authenticateBiometric: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function safeSetSecure(
  key: string,
  value: string,
  options?: SecureStore.SecureStoreOptions
): Promise<void> {
  try {
    if (typeof SecureStore.setItemAsync === 'function') {
      await SecureStore.setItemAsync(key, value, options);
    }
  } catch {
    // Ignore storage write errors in restricted environments
  }
}

async function safeDeleteSecure(key: string): Promise<void> {
  try {
    if (typeof SecureStore.deleteItemAsync === 'function') {
      await SecureStore.deleteItemAsync(key);
    }
  } catch {
    // Ignore storage delete errors
  }
}

async function safeGetSecure(key: string): Promise<string | null> {
  try {
    if (typeof SecureStore.getItemAsync === 'function') {
      return await SecureStore.getItemAsync(key);
    }
  } catch {
    return null;
  }
  return null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);
  const [user, setUser] = useState<ZCryptUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        let storedToken = await safeGetSecure(SESSION_KEY);
        if (!storedToken) {
          const legacyToken = await safeGetSecure(LEGACY_SESSION_KEY);
          if (legacyToken) {
            storedToken = legacyToken;
            await safeSetSecure(SESSION_KEY, legacyToken, {
              keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
            });
            await safeDeleteSecure(LEGACY_SESSION_KEY);
          }
        }

        const storedRefresh = await safeGetSecure(REFRESH_TOKEN_KEY);
        const storedProfile = await safeGetSecure(PROFILE_KEY);

        if (active && storedToken && storedProfile) {
          const parsedUser = JSON.parse(storedProfile) as ZCryptUser;
          setToken(storedToken);
          setRefreshToken(storedRefresh);
          setUser(parsedUser);
        }
      } catch {
        if (active) {
          setToken(null);
          setRefreshToken(null);
          setUser(null);
        }
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(
    async (newToken: string, newUser: ZCryptUser, options?: SignInOptions) => {
      await safeSetSecure(SESSION_KEY, newToken, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
      await safeDeleteSecure(LEGACY_SESSION_KEY);

      if (options?.refreshToken) {
        await safeSetSecure(REFRESH_TOKEN_KEY, options.refreshToken, {
          keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        });
        setRefreshToken(options.refreshToken);
      } else {
        await safeDeleteSecure(REFRESH_TOKEN_KEY);
        setRefreshToken(null);
      }

      await safeSetSecure(PROFILE_KEY, JSON.stringify(newUser));
      setToken(newToken);
      setUser(newUser);
    },
    []
  );

  const updateUser = useCallback(async (patch: Partial<ZCryptUser>) => {
    let nextUser: ZCryptUser | null = null;
    setUser((prev) => {
      if (!prev) return prev;
      nextUser = { ...prev, ...patch };
      return nextUser;
    });
    if (nextUser) {
      await safeSetSecure(PROFILE_KEY, JSON.stringify(nextUser));
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<ZCryptUser | null> => {
    if (!token || !user) return user;

    try {
      const ninjaStatus = await fetchNinjaStatus();
      const nextStatus: KycStatus =
        ninjaStatus.status === 'VERIFIED' ||
        ninjaStatus.status === 'PENDING' ||
        ninjaStatus.status === 'REJECTED' ||
        ninjaStatus.status === 'UNAVAILABLE'
          ? ninjaStatus.status
          : user.kycStatus || 'UNVERIFIED';

      const nextUser: ZCryptUser = {
        ...user,
        fullName: ninjaStatus.fullName || user.fullName,
        kycStatus: nextStatus,
      };

      await safeSetSecure(PROFILE_KEY, JSON.stringify(nextUser));
      setUser(nextUser);
      return nextUser;
    } catch {
      return user;
    }
  }, [token, user]);

  const signOut = useCallback(async () => {
    await Promise.allSettled([
      safeDeleteSecure(SESSION_KEY),
      safeDeleteSecure(LEGACY_SESSION_KEY),
      safeDeleteSecure(REFRESH_TOKEN_KEY),
      safeDeleteSecure(PROFILE_KEY),
      safeDeleteSecure(NIN_CACHE_KEY),
      clearVerifiedNinProfile(),
    ]);
    setToken(null);
    setRefreshToken(null);
    setUser(null);
  }, []);

  const authenticateBiometric = useCallback(async (): Promise<boolean> => {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    if (!hasHardware || !isEnrolled) return true;

    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Authorize Z-Crypt Wallet',
      fallbackLabel: 'Use Device Passcode',
      cancelLabel: 'Cancel',
    });
    return result.success;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        accessToken: token,
        refreshToken,
        isAuthenticated: Boolean(token && user),
        isLoading,
        signIn,
        updateUser,
        refreshUser,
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
