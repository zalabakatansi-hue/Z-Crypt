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

const API_BASE_URL = RAW_BASE.endsWith('/api/v1')
  ? RAW_BASE.replace(/\/+$/, '')
  : `${RAW_BASE.replace(/\/+$/, '')}/api/v1`;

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

async function apiRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  });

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

const FALLBACK_USD_PRICES: Record<string, number> = {
  USDC: 1,
  USDT: 1,
  BTC: 90000,
  SOL: 135,
  BNB: 620,
  ETH: 2050,
  TON: 3.5,
};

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
    const res = await fetch(
      `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids)}&vs_currencies=usd`
    );
    if (!res.ok) throw new Error('CoinGecko spot fetch failed');
    const data = await res.json();

    const liveMap: Record<string, number> = { ...FALLBACK_USD_PRICES };
    let updatedCount = 0;

    for (const [symbol, cgId] of Object.entries(COINGECKO_IDS)) {
      const usdVal = Number(data?.[cgId]?.usd);
      if (Number.isFinite(usdVal) && usdVal > 0) {
        liveMap[symbol] = usdVal;
        updatedCount++;
      }
    }

    if (updatedCount > 0) {
      cachedSpotPrices = liveMap;
      cachedSpotFetchedAt = now;
      return { prices: liveMap, isLive: true };
    }
  } catch {
    // Fall through to cached or static fallback prices
  }

  if (cachedSpotPrices) {
    return { prices: cachedSpotPrices, isLive: true };
  }

  return { prices: FALLBACK_USD_PRICES, isLive: false };
}

export const quidaxApi = {
  /**
   * 1. Get live Buy quote (NGN -> Crypto) with Z-Crypt spread baked in
   */
  async getBuyQuote(ngnAmount: number, asset: SupportedAsset): Promise<QuoteBreakdown> {
    try {
      const { baseAskRate } = await apiRequest<{ baseAskRate: number }>(
        `/rates/ask?asset=${asset.toLowerCase()}`
      );
      return calculateBuyQuote(ngnAmount, baseAskRate, asset);
    } catch {
      const fallbackNgnRates: Record<SupportedAsset, number> = {
        USDC: 1620,
        USDT: 1620,
        BTC: 155000000,
        SOL: 340000,
        BNB: 1050000,
      };
      return calculateBuyQuote(ngnAmount, fallbackNgnRates[asset], asset);
    }
  },

  /**
   * 2. Initiate NGN On-Ramp / Buy Order via backend
   */
  async initiateBuy(params: {
    userId: string;
    ngnAmount: number;
    asset: SupportedAsset;
  }) {
    return apiRequest<{ reference: string; paymentInstructions: unknown; quote: QuoteBreakdown }>(
      '/ramps/buy',
      {
        method: 'POST',
        body: JSON.stringify(params),
      }
    );
  },

  /**
   * 3. Get live Sell quote (Crypto -> NGN Bank Payout)
   */
  async getSellQuote(cryptoAmount: number, asset: SupportedAsset): Promise<QuoteBreakdown> {
    try {
      const { baseBidRate } = await apiRequest<{ baseBidRate: number }>(
        `/rates/bid?asset=${asset.toLowerCase()}`
      );
      return calculateSellQuote(cryptoAmount, baseBidRate);
    } catch {
      const fallbackBidRates: Record<SupportedAsset, number> = {
        USDC: 1595,
        USDT: 1595,
        BTC: 152500000,
        SOL: 334000,
        BNB: 1030000,
      };
      return calculateSellQuote(cryptoAmount, fallbackBidRates[asset]);
    }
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
  }) {
    return apiRequest<{ payoutId: string; status: string; quote: QuoteBreakdown }>(
      '/ramps/sell',
      {
        method: 'POST',
        body: JSON.stringify(params),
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
    try {
      const serverQuote = await apiRequest<SwapQuotationResponse>('/swaps/quote', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      if (serverQuote?.quotationId && serverQuote?.breakdown) {
        return { ...serverQuote, isLiveMarket: true };
      }
      throw new Error('Incomplete swap quote from server');
    } catch {
      const { prices, isLive } = await fetchLiveUsdPrices();
      const fromUsd = prices[params.fromAsset] || 1;
      const toUsd = prices[params.toAsset] || 1;
      const marketRate = fromUsd / toUsd;
      return {
        quotationId: `${isLive ? 'live_spot' : 'local_quote'}_${Date.now()}`,
        expiresInSeconds: 15,
        breakdown: calculateSwapQuote(
          params.fromAmount,
          marketRate,
          params.toAsset as SupportedAsset
        ),
        isLiveMarket: isLive,
      };
    }
  },

  /**
   * 6. Confirm Instant Swap before the 15-second timer expires
   */
  async confirmSwap(params: { userId: string; quotationId: string }) {
    return apiRequest<{ swapId: string; status: string }>('/swaps/confirm', {
      method: 'POST',
      body: JSON.stringify(params),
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
  }) {
    return apiRequest<{ withdrawalId: string; status: string }>('/withdrawals/send', {
      method: 'POST',
      body: JSON.stringify(params),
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
  async syncKycStatus(payload: Record<string, unknown>) {
    return apiRequest<{ ok: boolean; status: string }>('/kyc/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
