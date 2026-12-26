import * as MarketApi from './marketApi';

export type MarketSymbol = 'BTC' | 'ETH' | 'SOL' | 'TON' | 'BNB' | 'USDC' | 'USDT';

export interface CandlePoint {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export type TimeframeKey =
  | '1m'
  | '5m'
  | '15m'
  | '30m'
  | '1H'
  | '1D'
  | '7D'
  | '1M'
  | '1Y';

export interface SyncedMarketToken {
  id: string;
  symbol: MarketSymbol;
  name: string;
  network: string;
  usdPrice: number;
  change24h: number;
  high24h: number;
  low24h: number;
  sparkline: number[];
  balance: number;
}

export interface MarketSyncSnapshot {
  tokens: SyncedMarketToken[];
  ngnRate: number;
  ngnRateUpdatedAt: number;
  isLive: boolean;
  isSyncing: boolean;
  lastUpdated: number;
}

type Listener = (snapshot: MarketSyncSnapshot) => void;

const NGN_RATE_MAX_AGE_MS = 5 * 60_000;

const INITIAL_TOKENS: SyncedMarketToken[] = [
  { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', network: 'Bitcoin Native', usdPrice: 0, change24h: 0, high24h: 0, low24h: 0, sparkline: [], balance: 0 },
  { id: 'ethereum', symbol: 'ETH', name: 'Ethereum', network: 'Ethereum Mainnet', usdPrice: 0, change24h: 0, high24h: 0, low24h: 0, sparkline: [], balance: 0 },
  { id: 'solana', symbol: 'SOL', name: 'Solana', network: 'Solana Mainnet', usdPrice: 0, change24h: 0, high24h: 0, low24h: 0, sparkline: [], balance: 0 },
  { id: 'the-open-network', symbol: 'TON', name: 'Toncoin', network: 'TON Mainnet', usdPrice: 0, change24h: 0, high24h: 0, low24h: 0, sparkline: [], balance: 0 },
  { id: 'binancecoin', symbol: 'BNB', name: 'BNB', network: 'BNB Smart Chain', usdPrice: 0, change24h: 0, high24h: 0, low24h: 0, sparkline: [], balance: 0 },
  { id: 'usd-coin', symbol: 'USDC', name: 'USD Coin', network: 'BNB / Base / SOL', usdPrice: 0, change24h: 0, high24h: 0, low24h: 0, sparkline: [], balance: 0 },
  { id: 'tether', symbol: 'USDT', name: 'Tether USD', network: 'BNB / Tron / SOL', usdPrice: 0, change24h: 0, high24h: 0, low24h: 0, sparkline: [], balance: 0 },
];

const BINANCE_PAIR_MAP: Partial<Record<MarketSymbol, string>> = {
  BTC: 'BTCUSDT',
  ETH: 'ETHUSDT',
  SOL: 'SOLUSDT',
  TON: 'TONUSDT',
  BNB: 'BNBUSDT',
};

export function computeSimpleMovingAverage(
  candles: CandlePoint[],
  period: number
): (number | null)[] {
  if (!Array.isArray(candles) || period <= 0) return [];
  return candles.map((_, idx) => {
    if (idx + 1 < period) return null;
    let sum = 0;
    for (let i = idx - period + 1; i <= idx; i++) {
      sum += candles[i].close;
    }
    return sum / period;
  });
}

function timeframeToBinanceQuery(tf: TimeframeKey): { interval: string; limit: number } {
  switch (tf) {
    case '1m': return { interval: '1m', limit: 60 };
    case '5m': return { interval: '5m', limit: 72 };
    case '15m': return { interval: '15m', limit: 80 };
    case '30m': return { interval: '30m', limit: 96 };
    case '1H': return { interval: '1m', limit: 60 };
    case '1D': return { interval: '15m', limit: 96 };
    case '7D': return { interval: '1h', limit: 168 };
    case '1M': return { interval: '4h', limit: 180 };
    case '1Y': return { interval: '1d', limit: 365 };
  }
}

function timeframeToCoinGeckoDays(tf: TimeframeKey): string {
  switch (tf) {
    case '1m':
    case '5m':
    case '15m':
    case '30m':
    case '1H':
    case '1D':
      return '1';
    case '7D': return '7';
    case '1M': return '30';
    case '1Y': return '365';
  }
}

async function fetchJsonLive(url: string, timeoutMs = 8000): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

class MarketSyncStore {
  private tokens: SyncedMarketToken[] = INITIAL_TOKENS.map((t) => ({ ...t, sparkline: [] }));
  private ngnRate = 0;
  private ngnRateUpdatedAt = 0;
  private isLive = false;
  private isSyncing = false;
  private lastUpdated = 0;
  private listeners = new Set<Listener>();
  private inflight: Promise<MarketSyncSnapshot> | null = null;
  private intervalHandle: ReturnType<typeof setInterval> | null = null;

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    this.ensureAutoRefresh();

    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0 && this.intervalHandle) {
        clearInterval(this.intervalHandle);
        this.intervalHandle = null;
      }
    };
  }

  getSnapshot(): MarketSyncSnapshot {
    const ngnFresh =
      this.ngnRate > 0 &&
      this.ngnRateUpdatedAt > 0 &&
      Date.now() - this.ngnRateUpdatedAt <= NGN_RATE_MAX_AGE_MS;

    return {
      tokens: this.tokens.map((t) => ({ ...t, sparkline: [...t.sparkline] })),
      ngnRate: ngnFresh ? this.ngnRate : 0,
      ngnRateUpdatedAt: this.ngnRateUpdatedAt,
      isLive: this.isLive,
      isSyncing: this.isSyncing,
      lastUpdated: this.lastUpdated,
    };
  }

  /**
   * Enforces that ONLY USDC can ever carry a non-zero balance.
   * All non-USDC tokens are strictly locked to balance = 0.
   */
  setUsdcBalance(usdcBalance: number): void {
    const safeUsdc =
      typeof usdcBalance === 'number' && Number.isFinite(usdcBalance) && usdcBalance > 0
        ? Number(usdcBalance.toFixed(6))
        : 0;

    this.tokens = this.tokens.map((item) => ({
      ...item,
      balance: item.symbol === 'USDC' ? safeUsdc : 0,
    }));
    this.emit();
  }

  private ensureAutoRefresh(): void {
    if (this.intervalHandle) return;
    this.intervalHandle = setInterval(() => {
      this.syncNow(false).catch(() => {});
    }, 30_000);
  }

  async fetchCandles(
    symbol: MarketSymbol,
    timeframe: TimeframeKey,
    currency: 'USD' | 'NGN' = 'USD'
  ): Promise<{ candles: CandlePoint[]; source: string }> {
    const sym = symbol.toUpperCase() as MarketSymbol;
    const snap = this.getSnapshot();
    const mult = currency === 'NGN' ? snap.ngnRate : 1;
    if (currency === 'NGN' && !(mult > 0)) {
      throw new Error('Live NGN exchange rate unavailable');
    }

    const binancePair = BINANCE_PAIR_MAP[sym];
    if (binancePair) {
      const { interval, limit } = timeframeToBinanceQuery(timeframe);
      const raw = await fetchJsonLive(
        `https://api.binance.com/api/v3/klines?symbol=${binancePair}&interval=${interval}&limit=${limit}`
      );
      if (Array.isArray(raw) && raw.length > 0) {
        const candles: CandlePoint[] = raw
          .map((row: any[]) => ({
            timestamp: Number(row[0]),
            open: Number(row[1]) * mult,
            high: Number(row[2]) * mult,
            low: Number(row[3]) * mult,
            close: Number(row[4]) * mult,
            volume: Number.isFinite(Number(row[5])) ? Number(row[5]) : 0,
          }))
          .filter(
            (c) =>
              Number.isFinite(c.timestamp) &&
              Number.isFinite(c.open) &&
              Number.isFinite(c.high) &&
              Number.isFinite(c.low) &&
              Number.isFinite(c.close)
          );
        if (candles.length > 0) {
          return { candles, source: 'Binance Live' };
        }
      }
    }

    const token = this.tokens.find((t) => t.symbol === sym);
    const cgId = token?.id;
    if (cgId) {
      const days = timeframeToCoinGeckoDays(timeframe);
      const raw = await fetchJsonLive(
        `https://api.coingecko.com/api/v3/coins/${cgId}/ohlc?vs_currency=usd&days=${days}`
      );
      if (Array.isArray(raw) && raw.length > 0) {
        const candles: CandlePoint[] = raw
          .map((row: number[]) => ({
            timestamp: Number(row[0]),
            open: Number(row[1]) * mult,
            high: Number(row[2]) * mult,
            low: Number(row[3]) * mult,
            close: Number(row[4]) * mult,
          }))
          .filter(
            (c) =>
              Number.isFinite(c.timestamp) &&
              Number.isFinite(c.open) &&
              Number.isFinite(c.high) &&
              Number.isFinite(c.low) &&
              Number.isFinite(c.close)
          );
        if (candles.length > 0) {
          return { candles, source: 'CoinGecko Live' };
        }
      }
    }

    throw new Error(`No live OHLC data available for ${sym}`);
  }

  async syncNow(force = false): Promise<MarketSyncSnapshot> {
    if (this.inflight) {
      return this.inflight;
    }

    if (force) {
      this.isSyncing = true;
      this.emit();
    }

    this.inflight = (async () => {
      try {
        const ids = INITIAL_TOKENS.map((t) => t.id).join(',');
        const [cgRows, fxJson, quickLive] = await Promise.all([
          fetchJsonLive(
            `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids}&sparkline=true&price_change_percentage=24h`
          ),
          fetchJsonLive('https://open.er-api.com/v6/latest/USD'),
          typeof MarketApi.fetchLiveMarketPrices === 'function'
            ? MarketApi.fetchLiveMarketPrices().catch(() => null)
            : Promise.resolve(null),
        ]);

        const fxRate = fxJson?.rates?.NGN;
        if (typeof fxRate === 'number' && Number.isFinite(fxRate) && fxRate > 100) {
          this.ngnRate = Math.round(fxRate);
          this.ngnRateUpdatedAt = Date.now();
        } else if (
          quickLive &&
          typeof quickLive.ngnPerUsd === 'number' &&
          Number.isFinite(quickLive.ngnPerUsd) &&
          quickLive.ngnPerUsd > 100
        ) {
          this.ngnRate = Math.round(quickLive.ngnPerUsd);
          this.ngnRateUpdatedAt = Date.now();
        }

        const hasCgRows = Array.isArray(cgRows) && cgRows.length > 0;
        let anyLiveUpdated = false;

        this.tokens = this.tokens.map((item) => {
          const cgMatch = hasCgRows ? cgRows.find((r: any) => r?.id === item.id) : null;

          let nextPrice = item.usdPrice;
          let nextChange = item.change24h;
          let nextHigh = item.high24h;
          let nextLow = item.low24h;
          let nextSpark = item.sparkline;

          if (cgMatch) {
            if (typeof cgMatch.current_price === 'number' && cgMatch.current_price > 0) {
              nextPrice = cgMatch.current_price;
              anyLiveUpdated = true;
            }
            if (typeof cgMatch.price_change_percentage_24h === 'number') {
              nextChange = Number(cgMatch.price_change_percentage_24h.toFixed(2));
            }
            if (typeof cgMatch.high_24h === 'number' && cgMatch.high_24h > 0) {
              nextHigh = cgMatch.high_24h;
            }
            if (typeof cgMatch.low_24h === 'number' && cgMatch.low_24h > 0) {
              nextLow = cgMatch.low_24h;
            }

            const rawSpark: number[] = Array.isArray(cgMatch?.sparkline_in_7d?.price)
              ? cgMatch.sparkline_in_7d.price.filter(
                  (n: any) => typeof n === 'number' && Number.isFinite(n) && n > 0
                )
              : [];
            if (rawSpark.length >= 2) {
              nextSpark =
                rawSpark.length > 28
                  ? rawSpark.filter((_, idx) => idx % Math.ceil(rawSpark.length / 28) === 0)
                  : rawSpark;
            }
          }

          if (quickLive && quickLive.isLive) {
            if (item.symbol === 'BTC' && typeof quickLive.btcUsd === 'number' && quickLive.btcUsd > 0) {
              nextPrice = quickLive.btcUsd;
              if (typeof quickLive.btcChange === 'number') nextChange = quickLive.btcChange;
              anyLiveUpdated = true;
            } else if (item.symbol === 'ETH' && typeof quickLive.ethUsd === 'number' && quickLive.ethUsd > 0) {
              nextPrice = quickLive.ethUsd;
              if (typeof quickLive.ethChange === 'number') nextChange = quickLive.ethChange;
              anyLiveUpdated = true;
            } else if (item.symbol === 'SOL' && typeof quickLive.solUsd === 'number' && quickLive.solUsd > 0) {
              nextPrice = quickLive.solUsd;
              if (typeof quickLive.solChange === 'number') nextChange = quickLive.solChange;
              anyLiveUpdated = true;
            } else if (item.symbol === 'BNB' && typeof quickLive.bnbUsd === 'number' && quickLive.bnbUsd > 0) {
              nextPrice = quickLive.bnbUsd;
              if (typeof quickLive.bnbChange === 'number') nextChange = quickLive.bnbChange;
              anyLiveUpdated = true;
            } else if (item.symbol === 'USDC' && typeof quickLive.usdcUsd === 'number' && quickLive.usdcUsd > 0) {
              nextPrice = quickLive.usdcUsd;
              if (typeof quickLive.usdcChange === 'number') nextChange = quickLive.usdcChange;
              anyLiveUpdated = true;
            } else if (item.symbol === 'USDT' && typeof quickLive.usdtUsd === 'number' && quickLive.usdtUsd > 0) {
              nextPrice = quickLive.usdtUsd;
              if (typeof quickLive.usdtChange === 'number') nextChange = quickLive.usdtChange;
              anyLiveUpdated = true;
            }
          }

          const updatedSpark =
            nextSpark.length >= 2 && nextPrice > 0
              ? [...nextSpark.slice(0, -1), nextPrice]
              : nextSpark;

          return {
            ...item,
            usdPrice: nextPrice,
            change24h: nextChange,
            high24h: nextHigh,
            low24h: nextLow,
            sparkline: updatedSpark,
            balance: item.symbol === 'USDC' ? item.balance : 0,
          };
        });

        this.isLive = anyLiveUpdated;
        if (anyLiveUpdated) {
          this.lastUpdated = Date.now();
        }
      } finally {
        this.isSyncing = false;
        this.inflight = null;
        this.emit();
      }
      return this.getSnapshot();
    })();

    return this.inflight;
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((listener) => listener(snap));
  }
}

export const marketSync = new MarketSyncStore();
