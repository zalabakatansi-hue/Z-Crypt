// Update this base URL once you deploy `server/` (e.g. to Render or Railway)
export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000';

export interface NinVerifyResponse {
  verified: boolean;
  kycTier: string;
  fullName: string;
  message: string;
}

export interface BankResolveResponse {
  matched: boolean;
  bankCode: string;
  accountNumber: string;
  accountName: string;
}

export async function verifyNinWithBackend(params: {
  userId: string;
  nin: string;
  selfieBase64: string;
  declaredFullName?: string;
}): Promise<NinVerifyResponse> {
  const res = await fetch(`${API_BASE_URL}/api/kyc/verify-nin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'NIN verification failed.');
  }
  return data;
}

export async function resolveBankWithNinCheck(params: {
  userId: string;
  bankCode: string;
  accountNumber: string;
  mockAccountName?: string;
}): Promise<BankResolveResponse> {
  const res = await fetch(`${API_BASE_URL}/api/bank/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Bank account name verification failed.');
  }
  return data;
}

export async function createNgNairaPayout(params: {
  userId: string;
  amountUsdc: number;
  rateNgn: number;
  bankCode: string;
  accountNumber: string;
  accountName: string;
}) {
  const res = await fetch(`${API_BASE_URL}/api/offramp/payout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Failed to create NGN payout order.');
  }
  return data;
}
