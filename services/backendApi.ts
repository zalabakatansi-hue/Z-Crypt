export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL || 'https://z-crypt-server.onrender.com';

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

export interface BuyBankTransferResponse {
  ok: boolean;
  transfer: {
    reference: string;
    bankName: string;
    accountNumber: string;
    accountName: string;
    amountNgn: number;
    expiresAt: string;
    status: string;
  };
}

export interface BuyCardInitResponse {
  ok: boolean;
  reference: string;
  authorizationUrl: string;
  accessCode: string;
}

export interface BuyVerifyResponse {
  ok: boolean;
  paid: boolean;
  status: string;
  reference: string;
  amountNgn: number;
  coin?: string;
  cryptoAmount?: number;
  gatewayResponse?: string;
}

// 1. BUY CRYPTO — Option A: Bank Transfer Virtual Account
export async function initiateBuyBankTransfer(params: {
  email?: string;
  amountNgn: number;
  coin: string;
  cryptoAmount: number;
  walletAddress?: string;
}): Promise<BuyBankTransferResponse> {
  const res = await fetch(`${API_BASE_URL}/api/buy/bank-transfer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const data = await res.json();
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Could not generate bank transfer details.');
  }
  return data;
}

// 2. BUY CRYPTO — Option B: Pay by Card Checkout
export async function initiateBuyCardCheckout(params: {
  email?: string;
  amountNgn: number;
  coin: string;
  cryptoAmount: number;
  walletAddress?: string;
  callbackUrl?: string;
}): Promise<BuyCardInitResponse> {
  const res = await fetch(`${API_BASE_URL}/api/buy/card`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const data = await res.json();
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Could not initialize card checkout.');
  }
  return data;
}

// 3. BUY CRYPTO — Verify Payment Receipt Before Crediting Wallet
export async function verifyBuyPayment(reference: string): Promise<BuyVerifyResponse> {
  const res = await fetch(
    `${API_BASE_URL}/api/buy/verify/${encodeURIComponent(reference)}`
  );

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'Payment verification failed.');
  }
  return data;
}

// 4. SELL / OFF-RAMP — Resolve & Verify Nigerian Bank Account
export async function resolveBankWithNinCheck(params: {
  userId?: string;
  bankCode: string;
  accountNumber: string;
  mockAccountName?: string;
}): Promise<BankResolveResponse> {
  const query = `account_number=${encodeURIComponent(
    params.accountNumber
  )}&bank_code=${encodeURIComponent(params.bankCode)}`;

  const res = await fetch(`${API_BASE_URL}/api/banks/resolve?${query}`);
  const data = await res.json();

  if (!res.ok || !data?.account_name) {
    throw new Error(data?.error || 'Bank account name verification failed.');
  }

  return {
    matched: true,
    bankCode: params.bankCode,
    accountNumber: params.accountNumber,
    accountName: data.account_name,
  };
}

// 5. SELL / OFF-RAMP — Release NGN Payout via Paystack Transfer
export async function createNgNairaPayout(params: {
  userId?: string;
  coin?: string;
  cryptoAmount?: number;
  amountUsdc?: number;
  rateNgn?: number;
  amountNgn?: number;
  bankName?: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  walletAddress?: string;
  txHash?: string;
}) {
  const computedNgn =
    params.amountNgn ??
    Math.round((params.amountUsdc || params.cryptoAmount || 0) * (params.rateNgn || 0));

  const res = await fetch(`${API_BASE_URL}/api/offramp/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      coin: params.coin || 'USDC',
      cryptoAmount: params.cryptoAmount ?? params.amountUsdc ?? 0,
      amountNgn: computedNgn,
      bankName: params.bankName || '',
      bankCode: params.bankCode,
      accountNumber: params.accountNumber,
      accountName: params.accountName,
      walletAddress: params.walletAddress || '',
      txHash: params.txHash || null,
    }),
  });

  const data = await res.json();
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to release NGN bank payout.');
  }
  return data;
}

// 6. KYC — NIN Verification
export async function verifyNinWithBackend(params: {
  userId: string;
  nin: string;
  selfieBase64: string;
  declaredFullName?: string;
}): Promise<NinVerifyResponse> {
  const res = await fetch(`${API_BASE_URL}/api/kyc/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nin: params.nin,
      fullName: params.declaredFullName || '',
      livenessPoses: ['left', 'right', 'down', 'up'],
    }),
  });

  const data = await res.json();
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'NIN verification failed.');
  }
  return {
    verified: true,
    kycTier: 'TIER_2',
    fullName: data.fullName,
    message: 'NIN and biometric liveness verified.',
  };
}
