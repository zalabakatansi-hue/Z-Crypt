import * as SecureStore from 'expo-secure-store';
import { ZCryptUser } from './authContext';

const RAW_API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || 'https://z-crypt-server.onrender.com'
).replace(/\/+$/, '');

const API_BASE_URL = RAW_API_BASE_URL.endsWith('/api')
  ? RAW_API_BASE_URL.slice(0, -4)
  : RAW_API_BASE_URL;

const BIOMETRIC_ENABLED_KEY = 'zcrypt.biometric_enabled';
const REFRESH_TOKEN_KEY = 'zcrypt.refresh_token';

export interface AuthResponse {
  ok?: boolean;
  token: string;
  refreshToken?: string;
  user: ZCryptUser;
  requiresOtp?: boolean;
  emailSent?: boolean;
  devOtp?: string;
}

function isMissingFaceIdCapability(err: unknown): boolean {
  const msg = String((err as any)?.message || '');
  return (
    msg.includes('NSFaceIDUsageDescription') ||
    msg.includes('not available') ||
    msg.includes('biometry') ||
    msg.includes('authentication')
  );
}

async function postJson<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE_URL}${normalizedPath}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.warn(`[Auth API ${res.status}] POST ${url}`, data);
    throw new Error(data?.message || data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function loginWithEmail(email: string, password: string): Promise<AuthResponse> {
  return postJson<AuthResponse>('/api/auth/login', {
    email: email.trim().toLowerCase(),
    password,
  });
}

export async function registerUser(payload: {
  fullName: string;
  lastName?: string;
  middleName?: string;
  firstName?: string;
  zcryptTag: string;
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const cleanLast = payload.lastName?.trim();
  const cleanMiddle = payload.middleName?.trim();
  const cleanFirst = payload.firstName?.trim();

  return postJson<AuthResponse>('/api/auth/register', {
    fullName: payload.fullName.trim(),
    ...(cleanLast ? { lastName: cleanLast } : {}),
    ...(cleanMiddle !== undefined ? { middleName: cleanMiddle } : {}),
    ...(cleanFirst ? { firstName: cleanFirst } : {}),
    zcryptTag: `${payload.zcryptTag.trim().toLowerCase().replace(/\.zc$/, '')}.zc`,
    email: payload.email.trim().toLowerCase(),
    password: payload.password,
  });
}

export async function verifyEmailOtp(email: string, code: string): Promise<AuthResponse> {
  return postJson<AuthResponse>('/api/auth/verify-otp', {
    email: email.trim().toLowerCase(),
    code: code.trim(),
  });
}

export async function resendEmailOtp(
  email: string
): Promise<{ ok: boolean; emailSent?: boolean; message?: string }> {
  return postJson<{ ok: boolean; emailSent?: boolean; message?: string }>(
    '/api/auth/resend-otp',
    {
      email: email.trim().toLowerCase(),
    }
  );
}

export async function requestPasswordReset(email: string): Promise<{ message: string }> {
  return postJson<{ message: string }>('/api/auth/forgot-password', {
    email: email.trim().toLowerCase(),
  });
}

export async function saveBiometricSession(refreshToken: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken, {
      requireAuthentication: true,
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  } catch (err) {
    if (!isMissingFaceIdCapability(err)) {
      throw err;
    }
    // Fallback when running in Expo Go or an iOS build without NSFaceIDUsageDescription
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  }
  await SecureStore.setItemAsync(BIOMETRIC_ENABLED_KEY, 'true');
}

export async function isBiometricSessionAvailable(): Promise<boolean> {
  const flag = await SecureStore.getItemAsync(BIOMETRIC_ENABLED_KEY);
  return flag === 'true';
}

export async function refreshWithBiometrics(): Promise<AuthResponse> {
  let refreshToken: string | null = null;

  try {
    refreshToken = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY, {
      requireAuthentication: true,
    });
  } catch (err) {
    if (!isMissingFaceIdCapability(err)) {
      throw err;
    }
    refreshToken = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
  }

  if (!refreshToken) {
    throw new Error('Biometric session expired. Please sign in with your password.');
  }

  return postJson<AuthResponse>('/api/auth/refresh', { refreshToken });
}
