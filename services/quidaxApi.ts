import * as SecureStore from 'expo-secure-store';
import {
  calculateBuyQuote,
  calculateSellQuote,
  calculateSendQuote,
  calculateSwapQuote,
  QuoteBreakdown,
  SupportedAsset,
} from './feeEngine';

const RAW_BASE =
  process.env.EXPO_PUBLIC_API_BASE_URL ||
  process.env.EXPO_PUBLIC_API_URL ||
  'https://z-crypt-server.onrender.com';

const CLEAN_ROOT = RAW_BASE.replace(/\/+$/, '').replace(/\/api(\/v1)?$/, '');
const API_BASE_URL = `${CLEAN_ROOT}/api/v1`;

const SESSION_KEY = 'zcrypt_auth_token_v1';
const LEGACY_SESSION_KEY = 'zcrypt.session_token';
const REQUEST_TIMEOUT_MS = 12_000;

export interface SwapQuotationResponse {
  quotationId: string;
  expiresInSeconds: number; // Quidax instant swap quotes expire in 15s
  breakdown: QuoteBreakdown;
  isLiveMarket?: boolean;
}

export interface DepositAddressResponse {
  asset: string;
  address: string;
  network?: string;
  memo?: string | null;
}

function createIdempotencyKey(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

async function getAuthToken(): Promise<string | null> {
  try {
    if (typeof SecureStore.getItemAsync !== 'function') return null;
    const token = await SecureStore.getItemAsync(SESSION_KEY);
    if (token) return token;
    return await SecureStore.getItemAsync(LEGACY_SESSION_KEY);
  } catch {
    return null;
  }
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

async function apiRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const token = await getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((options?.headers as Record<string, string>) || {}),
  };

  let response: Response;
  try {
    response = await fetchWithTimeout(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error('Request timed out. Check your connection and try again.');
    }
    throw err;
  }

  const text = await response.text();
  let payload: any = {};
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error(`Invalid JSON from Z-Crypt API (HTTP ${response.status})`);
    }
  }

  if (!response.ok) {
    throw new Error(payload?.message || payload?.error || 'Z-Crypt API request failed');
  }
  return payload as T;
}

const COINGECKO_IDS: Record<string, string> = {
  USDC: 'usd-coin',
  USDT: 'tether',
  BTC: 'bitcoin',
  SOL: 'solana',
  BNB: 'binancecoin',
  ETH: 'ethereum',
  TON: 'the-open-network',
};

let cachedSpotPrices: Record<string, number> | null = null;
let cachedSpotFetchedAt = 0;

async function fetchLiveUsdPrices(): Promise<{
  prices: Record<string, number>;
  isLive: boolean;
}> {
  const now = Date.now();
  if (cachedSpotPrices && now - cachedSpotFetchedAt < 12_000) {
    return { prices: cachedSpotPrices, isLive: true };
  }

  try {
    const ids = Object.values(COINGECKO_IDS).join(',');
    const res = await fetchWithTimeout(
      `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids)}&vs_currencies=usd`,
      { headers: { Accept: 'application/json' } }
    );
    if (!res.ok) throw new Error('CoinGecko spot fetch failed');
    const data = await res.json();

    const liveMap: Record<string, number> = {};
    for (const [symbol, cgId] of Object.entries(COINGECKO_IDS)) {
      const usdVal = Number(data?.[cgId]?.usd);
      if (Number.isFinite(usdVal) && usdVal > 0) {
        liveMap[symbol] = usdVal;
      }
    }

    if (Object.keys(liveMap).length > 0) {
      cachedSpotPrices = liveMap;
      cachedSpotFetchedAt = now;
      return { prices: liveMap, isLive: true };
    }
  } catch {
    // Fall through to cached live prices or live-unavailable state
  }

  if (cachedSpotPrices) {
    return { prices: cachedSpotPrices, isLive: true };
  }

  return { prices: {}, isLive: false };
}

function assertPositiveFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid ${label}.`);
  }
}

export const quidaxApi = {
  /**
   * 1. Get live Buy quote (NGN -> Crypto) with Z-Crypt spread baked in
   */
  async getBuyQuote(ngnAmount: number, asset: SupportedAsset): Promise<QuoteBreakdown> {
    assertPositiveFinite(ngnAmount, 'NGN amount');
    const { baseAskRate } = await apiRequest<{ baseAskRate: number }>(
      `/rates/ask?asset=${encodeURIComponent(asset.toLowerCase())}`
    );
    assertPositiveFinite(Number(baseAskRate), 'live ask rate');
    return calculateBuyQuote(ngnAmount, Number(baseAskRate), asset);
  },

  /**
   * 2. Initiate NGN On-Ramp / Buy Order via backend
   */
  async initiateBuy(params: {
    userId: string;
    ngnAmount: number;
    asset: SupportedAsset;
    idempotencyKey?: string;
  }) {
    assertPositiveFinite(params.ngnAmount, 'NGN amount');
    return apiRequest<{ reference: string; paymentInstructions: unknown; quote: QuoteBreakdown }>(
      '/ramps/buy',
      {
        method: 'POST',
        headers: {
          'Idempotency-Key': params.idempotencyKey || createIdempotencyKey('buy'),
        },
        body: JSON.stringify({
          userId: params.userId,
          ngnAmount: params.ngnAmount,
          asset: params.asset,
        }),
      }
    );
  },

  /**
   * 3. Get live Sell quote (Crypto -> NGN Bank Payout)
   */
  async getSellQuote(cryptoAmount: number, asset: SupportedAsset): Promise<QuoteBreakdown> {
    assertPositiveFinite(cryptoAmount, 'crypto amount');
    const { baseBidRate } = await apiRequest<{ baseBidRate: number }>(
      `/rates/bid?asset=${encodeURIComponent(asset.toLowerCase())}`
    );
    assertPositiveFinite(Number(baseBidRate), 'live bid rate');
    return calculateSellQuote(cryptoAmount, Number(baseBidRate));
  },

  /**
   * 4. Initiate Crypto -> NGN Off-Ramp Payout to user's Nigerian bank account
   */
  async initiateSellPayout(params: {
    userId: string;
    asset: SupportedAsset;
    cryptoAmount: number;
    bankCode: string;
    accountNumber: string;
    accountName: string;
    idempotencyKey?: string;
  }) {
    assertPositiveFinite(params.cryptoAmount, 'crypto amount');
    return apiRequest<{ payoutId: string; status: string; quote: QuoteBreakdown }>(
      '/ramps/sell',
      {
        method: 'POST',
        headers: {
          'Idempotency-Key': params.idempotencyKey || createIdempotencyKey('sell'),
        },
        body: JSON.stringify({
          userId: params.userId,
          asset: params.asset,
          cryptoAmount: params.cryptoAmount,
          bankCode: params.bankCode,
          accountNumber: params.accountNumber,
          accountName: params.accountName,
        }),
      }
    );
  },

  /**
   * 5. Create 15-second Instant Swap quotation via backend (with live CoinGecko spot fallback)
   */
  async createSwapQuote(params: {
    userId: string;
    fromAsset: SupportedAsset | string;
    toAsset: SupportedAsset | string;
    fromAmount: number;
  }): Promise<SwapQuotationResponse> {
    assertPositiveFinite(params.fromAmount, 'swap amount');
    const fromSymbol = String(params.fromAsset).toUpperCase();
    const toSymbol = String(params.toAsset).toUpperCase();

    try {
      const serverQuote = await apiRequest<SwapQuotationResponse>('/swaps/quote', {
        method: 'POST',
        body: JSON.stringify({
          userId: params.userId,
          fromAsset: fromSymbol,
          toAsset: toSymbol,
          fromAmount: params.fromAmount,
        }),
      });
      if (serverQuote?.quotationId && serverQuote?.breakdown) {
        return { ...serverQuote, isLiveMarket: true };
      }
      throw new Error('Incomplete swap quote from server');
    } catch {
      const { prices, isLive } = await fetchLiveUsdPrices();
      const fromUsd = prices[fromSymbol];
      const toUsd = prices[toSymbol];
      if (!isLive || !fromUsd || !toUsd) {
        throw new Error('Live market pricing is unavailable right now. Please try again.');
      }
      const marketRate = fromUsd / toUsd;
      return {
        quotationId: `live_spot_${Date.now()}`,
        expiresInSeconds: 15,
        breakdown: calculateSwapQuote(
          params.fromAmount,
          marketRate,
          toSymbol as SupportedAsset
        ),
        isLiveMarket: true,
      };
    }
  },

  /**
   * 6. Confirm Instant Swap before the 15-second timer expires
   */
  async confirmSwap(params: {
    userId: string;
    quotationId: string;
    idempotencyKey?: string;
  }) {
    return apiRequest<{ swapId: string; status: string }>('/swaps/confirm', {
      method: 'POST',
      headers: {
        'Idempotency-Key': params.idempotencyKey || createIdempotencyKey('swap_confirm'),
      },
      body: JSON.stringify({
        userId: params.userId,
        quotationId: params.quotationId,
      }),
    });
  },

  /**
   * 7. Preview & Execute External Crypto Withdrawal
   */
  previewSend(
    sendAmount: number,
    asset: SupportedAsset,
    assetUsdPrice: number
  ): QuoteBreakdown {
    const quidaxNetworkFees: Record<SupportedAsset, number> = {
      USDC: 1,
      USDT: 1,
      BTC: 0.0001,
      SOL: 0.002,
      BNB: 0.0035,
    };
    return calculateSendQuote(
      sendAmount,
      quidaxNetworkFees[asset],
      assetUsdPrice,
      asset
    );
  },

  async withdrawCrypto(params: {
    userId: string;
    asset: SupportedAsset;
    amount: number;
    destinationAddress: string;
    network?: string;
    memo?: string;
    idempotencyKey?: string;
  }) {
    assertPositiveFinite(params.amount, 'withdrawal amount');
    return apiRequest<{ withdrawalId: string; status: string }>('/withdrawals/send', {
      method: 'POST',
      headers: {
        'Idempotency-Key': params.idempotencyKey || createIdempotencyKey('withdraw'),
      },
      body: JSON.stringify({
        userId: params.userId,
        asset: params.asset,
        amount: params.amount,
        destinationAddress: params.destinationAddress,
        network: params.network,
        memo: params.memo,
      }),
    });
  },

  /**
   * 8. Fetch Quidax deposit wallet address for Receive screen
   */
  async getDepositAddress(
    asset: SupportedAsset | string,
    network?: string
  ): Promise<DepositAddressResponse> {
    const query = network ? `?network=${encodeURIComponent(network)}` : '';
    return apiRequest<DepositAddressResponse>(
      `/wallets/${encodeURIComponent(asset.toLowerCase())}/address${query}`
    );
  },

  /**
   * 9. Sync verified NIN + biometric KYC status with backend / Quidax sub-account
   */
  async syncKycStatus(payload: Record<string, unknown>, idempotencyKey?: string) {
    return apiRequest<{ ok: boolean; status: string }>('/kyc/sync', {
      method: 'POST',
      headers: {
        'Idempotency-Key': idempotencyKey || createIdempotencyKey('kyc_sync'),
      },
      body: JSON.stringify(payload),
    });
  },
};
