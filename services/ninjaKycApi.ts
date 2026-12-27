// File: services/ninjaKycApi.ts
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
  gender?: string;
  age?: number;
  dob?: string;
  hostedUrl?: string;
  verifiedAt?: string;
  reason?: string;
}

export interface VerifyNinInput {
  nin: string;
  consentGiven: boolean;
  dob?: string;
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

const memoryStore = new Map<string, string>();

async function safeGetItem(key: string): Promise<string | null> {
  try {
    if (typeof SecureStore.getItemAsync === 'function') {
      return await SecureStore.getItemAsync(key);
    }
  } catch {
    // Fallback to memory
  }
  return memoryStore.get(key) ?? null;
}

async function safeSetItem(key: string, value: string): Promise<void> {
  memoryStore.set(key, value);
  try {
    if (typeof SecureStore.setItemAsync === 'function') {
      await SecureStore.setItemAsync(key, value);
    }
  } catch {
    // Keep memory fallback
  }
}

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

function normalizeStatus(raw: unknown): NinjaVerificationStatus {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'VERIFIED' || s === 'APPROVED' || s === 'COMPLETED' || s === 'SUCCESS') {
    return 'VERIFIED';
  }
  if (s === 'PENDING' || s === 'PENDING_REVIEW' || s === 'PROCESSING') {
    return 'PENDING';
  }
  if (s === 'REJECTED' || s === 'FAILED' || s === 'DECLINED' || s === 'INVALID') {
    return 'REJECTED';
  }
  if (s === 'UNAVAILABLE' || s === 'QUOTA_EXCEEDED') {
    return 'UNAVAILABLE';
  }
  return 'UNVERIFIED';
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const token = await safeGetItem(AUTH_TOKEN_KEY);
  if (token) headers.Authorization = `Bearer ${token}`;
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
  const safeSummary: NinjaProfileSummary = {
    status: normalizeStatus(summary.status),
    reference: summary.reference,
    maskedNin: summary.maskedNin,
    fullName: summary.fullName,
    firstName: summary.firstName,
    lastName: summary.lastName,
    gender: summary.gender,
    age: summary.age,
    dob: summary.dob,
    verifiedAt: summary.verifiedAt,
    reason: summary.reason,
  };
  await safeSetItem(NIN_CACHE_KEY, JSON.stringify(safeSummary));
}

export async function getCachedNinjaStatus(): Promise<NinjaProfileSummary | null> {
  const raw = await safeGetItem(NIN_CACHE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as NinjaProfileSummary;
    return {
      ...parsed,
      status: normalizeStatus(parsed.status),
    };
  } catch {
    return null;
  }
}

export async function fetchNinjaStatus(): Promise<NinjaProfileSummary> {
  const headers = await getAuthHeaders();
  const res = await fetchWithTimeout(`${API_BASE_URL}/api/kyc/ninja/status`, {
    method: 'GET',
    headers,
  });

  if (!res.ok) {
    const cached = await getCachedNinjaStatus();
    if (cached) {
      return {
        ...cached,
        reason: cached.reason || `Live status check failed (${res.status}); showing cached status.`,
      };
    }
    return { status: 'UNAVAILABLE', reason: `Status check failed (${res.status})` };
  }

  const payload = (await res.json()) as Record<string, unknown>;
  const summary: NinjaProfileSummary = {
    status: normalizeStatus(payload?.status),
    reference: typeof payload?.reference === 'string' ? payload.reference : undefined,
    maskedNin: typeof payload?.maskedNin === 'string' ? payload.maskedNin : undefined,
    fullName: typeof payload?.fullName === 'string' ? payload.fullName : undefined,
    firstName: typeof payload?.firstName === 'string' ? payload.firstName : undefined,
    lastName: typeof payload?.lastName === 'string' ? payload.lastName : undefined,
    gender: typeof payload?.gender === 'string' ? payload.gender : undefined,
    age: typeof payload?.age === 'number' ? payload.age : undefined,
    dob: typeof payload?.dob === 'string' ? payload.dob : undefined,
    hostedUrl: typeof payload?.hostedUrl === 'string' ? payload.hostedUrl : undefined,
    verifiedAt: typeof payload?.verifiedAt === 'string' ? payload.verifiedAt : undefined,
    reason: typeof payload?.reason === 'string' ? payload.reason : undefined,
  };

  await cacheNinjaStatus(summary);
  return summary;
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
      dob: input.dob || undefined,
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
    status: normalizeStatus(payload?.status ?? 'PENDING'),
    reference: typeof payload?.reference === 'string' ? payload.reference : undefined,
    maskedNin:
      typeof payload?.maskedNin === 'string' ? payload.maskedNin : maskNin(cleanNin),
    fullName: typeof payload?.fullName === 'string' ? payload.fullName : undefined,
    firstName: typeof payload?.firstName === 'string' ? payload.firstName : undefined,
    lastName: typeof payload?.lastName === 'string' ? payload.lastName : undefined,
    gender: typeof payload?.gender === 'string' ? payload.gender : undefined,
    age: typeof payload?.age === 'number' ? payload.age : undefined,
    dob: typeof payload?.dob === 'string' ? payload.dob : undefined,
    hostedUrl: typeof payload?.hostedUrl === 'string' ? payload.hostedUrl : undefined,
    verifiedAt: typeof payload?.verifiedAt === 'string' ? payload.verifiedAt : undefined,
    reason: typeof payload?.reason === 'string' ? payload.reason : undefined,
  };

  await cacheNinjaStatus(summary);
  return summary;
}
