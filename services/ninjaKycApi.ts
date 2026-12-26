import * as SecureStore from 'expo-secure-store';

export type NinjaVerificationStatus =
  | 'UNVERIFIED'
  | 'PENDING'
  | 'VERIFIED'
  | 'REJECTED'
  | 'UNAVAILABLE';

export interface NinjaProfileSummary {
  status: NinjaVerificationStatus;
  reference?: string;
  maskedNin?: string;
  fullName?: string;
  firstName?: string;
  lastName?: string;
  hostedUrl?: string;
  verifiedAt?: string;
  reason?: string;
}

export interface VerifyNinInput {
  nin: string;
  consentGiven: boolean;
  selfieBase64?: string;
  idempotencyKey: string;
}

const API_BASE_URL = (process.env.EXPO_PUBLIC_API_BASE_URL || 'https://zcrypt.ng').replace(
  /\/+$/,
  ''
);
const AUTH_TOKEN_KEY = 'zcrypt_auth_token_v1';
const NIN_CACHE_KEY = 'zcrypt_ninja_status_v1';
const REQUEST_TIMEOUT_MS = 12_000;

export function normalizeNin(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 11);
}

export function isValidNin(raw: string): boolean {
  return /^\d{11}$/.test(normalizeNin(raw));
}

export function maskNin(nin: string): string {
  const clean = normalizeNin(nin);
  if (clean.length < 4) return '***********';
  return `*******${clean.slice(-4)}`;
}

export function createIdempotencyKey(prefix = 'nin'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  try {
    if (typeof SecureStore.getItemAsync === 'function') {
      const token = await SecureStore.getItemAsync(AUTH_TOKEN_KEY);
      if (token) headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Ignore storage read errors
  }
  return headers;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function cacheNinjaStatus(summary: NinjaProfileSummary): Promise<void> {
  try {
    if (typeof SecureStore.setItemAsync === 'function') {
      const safeSummary: NinjaProfileSummary = {
        status: summary.status,
        reference: summary.reference,
        maskedNin: summary.maskedNin,
        fullName: summary.fullName,
        firstName: summary.firstName,
        lastName: summary.lastName,
        verifiedAt: summary.verifiedAt,
        reason: summary.reason,
      };
      await SecureStore.setItemAsync(NIN_CACHE_KEY, JSON.stringify(safeSummary));
    }
  } catch {
    // Ignore cache write errors
  }
}

export async function getCachedNinjaStatus(): Promise<NinjaProfileSummary | null> {
  try {
    if (typeof SecureStore.getItemAsync === 'function') {
      const raw = await SecureStore.getItemAsync(NIN_CACHE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as NinjaProfileSummary;
    }
  } catch {
    return null;
  }
  return null;
}

export async function fetchNinjaStatus(): Promise<NinjaProfileSummary> {
  const headers = await getAuthHeaders();
  const res = await fetchWithTimeout(`${API_BASE_URL}/api/kyc/ninja/status`, {
    method: 'GET',
    headers,
  });

  if (!res.ok) {
    const cached = await getCachedNinjaStatus();
    if (cached) return { ...cached, status: cached.status || 'UNAVAILABLE' };
    return { status: 'UNAVAILABLE', reason: `Status check failed (${res.status})` };
  }

  const data = (await res.json()) as NinjaProfileSummary;
  await cacheNinjaStatus(data);
  return data;
}

export async function createNinjaHostedLink(
  idempotencyKey = createIdempotencyKey('nin_link')
): Promise<{ hostedUrl: string; reference?: string }> {
  const headers = await getAuthHeaders();
  const res = await fetchWithTimeout(`${API_BASE_URL}/api/kyc/ninja/hosted-link`, {
    method: 'POST',
    headers: { ...headers, 'Idempotency-Key': idempotencyKey },
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload?.hostedUrl) {
    throw new Error(payload?.message || 'Unable to start hosted NIN verification.');
  }
  return { hostedUrl: String(payload.hostedUrl), reference: payload.reference };
}

export async function submitNinVerification(
  input: VerifyNinInput
): Promise<NinjaProfileSummary> {
  const cleanNin = normalizeNin(input.nin);
  if (!isValidNin(cleanNin)) {
    throw new Error('Enter a valid 11-digit NIN.');
  }
  if (!input.consentGiven) {
    throw new Error('Consent is required to verify your NIN.');
  }

  const headers = await getAuthHeaders();
  const res = await fetchWithTimeout(`${API_BASE_URL}/api/kyc/ninja/verify`, {
    method: 'POST',
    headers: {
      ...headers,
      'Idempotency-Key': input.idempotencyKey,
    },
    body: JSON.stringify({
      nin: cleanNin,
      consentGiven: true,
      selfieBase64: input.selfieBase64,
    }),
  });

  const payload = await res.json().catch(() => ({}));
  if (res.status === 429) {
    return {
      status: 'UNAVAILABLE',
      maskedNin: maskNin(cleanNin),
      reason: payload?.message || 'Daily verification quota reached. Try hosted verification.',
    };
  }
  if (!res.ok) {
    throw new Error(payload?.message || 'NIN verification failed.');
  }

  const summary: NinjaProfileSummary = {
    status: payload.status || 'PENDING',
    reference: payload.reference,
    maskedNin: payload.maskedNin || maskNin(cleanNin),
    fullName: payload.fullName,
    firstName: payload.firstName,
    lastName: payload.lastName,
    hostedUrl: payload.hostedUrl,
    verifiedAt: payload.verifiedAt,
    reason: payload.reason,
  };

  await cacheNinjaStatus(summary);
  return summary;
}
