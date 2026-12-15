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
  isLive: boolean;
  isSyncing: boolean;
  lastUpdated: number;
}

type Listener = (snapshot: MarketSyncSnapshot) => void;

const DEFAULT_TOKENS: SyncedMarketToken[] = [
  {
    id: 'bitcoin',
    symbol: 'BTC',
    name: 'Bitcoin',
    network: 'Bitcoin Native',
    usdPrice: 92450,
    change24h: 2.45,
    high24h: 93200,
    low24h: 90100,
    sparkline: [89400, 90100, 89850, 90900, 91500, 91200, 92100, 92450],
    balance: 0,
  },
  {
    id: 'ethereum',
    symbol: 'ETH',
    name: 'Ethereum',
    network: 'Ethereum Mainnet',
    usdPrice: 3260,
    change24h: 1.82,
    high24h: 3310,
    low24h: 3180,
    sparkline: [3150, 3190, 3175, 3210, 3240, 3220, 3255, 3260],
    balance: 0,
  },
  {
    id: 'solana',
    symbol: 'SOL',
    name: 'Solana',
    network: 'Solana Mainnet',
    usdPrice: 215.2,
    change24h: 4.8,
    high24h: 219.0,
    low24h: 205.4,
    sparkline: [204, 206.5, 205.8, 209.1, 211.4, 212.8, 214.0, 215.2],
    balance: 0,
  },
  {
    id: 'the-open-network',
    symbol: 'TON',
    name: 'Toncoin',
    network: 'TON Mainnet',
    usdPrice: 5.42,
    change24h: -1.14,
    high24h: 5.58,
    low24h: 5.35,
    sparkline: [5.56, 5.52, 5.54, 5.49, 5.46, 5.48, 5.44, 5.42],
    balance: 0,
  },
  {
    id: 'binancecoin',
    symbol: 'BNB',
    name: 'BNB',
    network: 'BNB Smart Chain',
    usdPrice: 645.0,
    change24h: 1.2,
    high24h: 651.0,
    low24h: 632.0,
    sparkline: [631, 634, 633, 637, 640, 641, 643, 645],
    balance: 0,
  },
  {
    id: 'usd-coin',
    symbol: 'USDC',
    name: 'USD Coin',
    network: 'BNB / Base / SOL',
    usdPrice: 1.0,
    change24h: 0.01,
    high24h: 1.001,
    low24h: 0.999,
    sparkline: [1.0, 1.0002, 0.9998, 1.0001, 1.0, 0.9999, 1.0001, 1.0],
    balance: 0,
  },
  {
    id: 'tether',
    symbol: 'USDT',
    name: 'Tether USD',
    network: 'BNB / Tron / SOL',
    usdPrice: 1.0,
    change24h: 0.0,
    high24h: 1.001,
    low24h: 0.999,
    sparkline: [1.0, 0.9999, 1.0001, 1.0, 1.0001, 0.9999, 1.0, 1.0],
    balance: 0,
  },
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
    case '1m':
      return { interval: '1m', limit: 60 };
    case '5m':
      return { interval: '5m', limit: 72 };
    case '15m':
      return { interval: '15m', limit: 80 };
    case '30m':
      return { interval: '30m', limit: 96 };
    case '1H':
      return { interval: '1m', limit: 60 };
    case '1D':
      return { interval: '15m', limit: 96 };
    case '7D':
      return { interval: '1h', limit: 168 };
    case '1M':
      return { interval: '4h', limit: 180 };
    case '1Y':
      return { interval: '1d', limit: 365 };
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
    case '7D':
      return '7';
    case '1M':
      return '30';
    case '1Y':
      return '365';
  }
}

class MarketSyncStore {
  private tokens: SyncedMarketToken[] = DEFAULT_TOKENS.map((t) => ({
    ...t,
    sparkline: [...t.sparkline],
  }));
  private ngnRate = 1620;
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
    return {
      tokens: this.tokens.map((t) => ({ ...t, sparkline: [...t.sparkline] })),
      ngnRate: this.ngnRate,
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
    const mult = currency === 'NGN' ? this.ngnRate : 1;

    const binancePair = BINANCE_PAIR_MAP[sym];
    if (binancePair) {
      try {
        const { interval, limit } = timeframeToBinanceQuery(timeframe);
        const res = await fetch(
          `https://api.binance.com/api/v3/klines?symbol=${binancePair}&interval=${interval}&limit=${limit}`
        );
        if (res.ok) {
          const raw = await res.json();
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
      } catch {
        // Fall through to CoinGecko live OHLC
      }
    }

    const token = this.tokens.find((t) => t.symbol === sym);
    const cgId = token?.id;
    if (cgId) {
      const days = timeframeToCoinGeckoDays(timeframe);
      const res = await fetch(
        `https://api.coingecko.com/api/v3/coins/${cgId}/ohlc?vs_currency=usd&days=${days}`
      );
      if (res.ok) {
        const raw = await res.json();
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
    }

    throw new Error(`No live OHLC data available for ${sym}`);
  }

  async syncNow(force = false): Promise<MarketSyncSnapshot> {
    if (this.inflight && !force) {
      return this.inflight;
    }

    this.isSyncing = true;
    this.emit();

    this.inflight = (async () => {
      try {
        const ids = DEFAULT_TOKENS.map((t) => t.id).join(',');
        const [cgRes, fxRes, quickLive] = await Promise.all([
          fetch(
            `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids}&sparkline=true&price_change_percentage=24h`
          ).catch(() => null),
          fetch('https://open.er-api.com/v6/latest/USD').catch(() => null),
          typeof MarketApi.fetchLiveMarketPrices === 'function'
            ? MarketApi.fetchLiveMarketPrices().catch(() => null)
            : Promise.resolve(null),
        ]);

        if (fxRes && fxRes.ok) {
          const fxJson = await fxRes.json().catch(() => null);
          const rate = fxJson?.rates?.NGN;
          if (typeof rate === 'number' && rate > 100) {
            this.ngnRate = Math.round(rate);
          }
        } else if (quickLive && typeof quickLive.ngnPerUsd === 'number' && quickLive.ngnPerUsd > 100) {
          this.ngnRate = Math.round(quickLive.ngnPerUsd);
        }

        let updatedFromCg = false;
        if (cgRes && cgRes.ok) {
          const rows = await cgRes.json().catch(() => null);
          if (Array.isArray(rows) && rows.length > 0) {
            this.tokens = this.tokens.map((item) => {
              const match = rows.find((r: any) => r?.id === item.id);
              if (!match) {
                return { ...item, balance: item.symbol === 'USDC' ? item.balance : 0 };
              }

              const rawSpark: number[] = Array.isArray(match?.sparkline_in_7d?.price)
                ? match.sparkline_in_7d.price
                : [];
              const sampled =
                rawSpark.length > 28
                  ? rawSpark.filter((_, idx) => idx % Math.ceil(rawSpark.length / 28) === 0)
                  : rawSpark;

              const nextPrice =
                typeof match.current_price === 'number' && match.current_price > 0
                  ? match.current_price
                  : item.usdPrice;
              const nextChange =
                typeof match.price_change_percentage_24h === 'number'
                  ? Number(match.price_change_percentage_24h.toFixed(2))
                  : item.change24h;

              return {
                ...item,
                usdPrice: nextPrice,
                change24h: nextChange,
                high24h:
                  typeof match.high_24h === 'number' && match.high_24h > 0
                    ? match.high_24h
                    : Math.max(item.high24h, nextPrice),
                low24h:
                  typeof match.low_24h === 'number' && match.low_24h > 0
                    ? match.low_24h
                    : Math.min(item.low24h, nextPrice),
                sparkline: sampled.length >= 2 ? sampled : item.sparkline,
                balance: item.symbol === 'USDC' ? item.balance : 0,
              };
            });
            this.isLive = true;
            updatedFromCg = true;
          }
        }

        if (!updatedFromCg && quickLive) {
          this.tokens = this.tokens.map((item) => {
            if (item.symbol === 'USDC') {
              return {
                ...item,
                usdPrice: quickLive.usdcUsd > 0 ? quickLive.usdcUsd : item.usdPrice,
                change24h:
                  typeof quickLive.usdcChange === 'number'
                    ? quickLive.usdcChange
                    : item.change24h,
              };
            }
            if (item.symbol === 'USDT') {
              return {
                ...item,
                usdPrice: quickLive.usdcUsd > 0 ? Number(quickLive.usdcUsd.toFixed(4)) : 1.0,
                balance: 0,
              };
            }
            if (item.symbol === 'BTC') {
              return {
                ...item,
                usdPrice: quickLive.btcUsd > 0 ? quickLive.btcUsd : item.usdPrice,
                change24h:
                  typeof quickLive.btcChange === 'number' ? quickLive.btcChange : item.change24h,
                balance: 0,
              };
            }
            if (item.symbol === 'SOL') {
              return {
                ...item,
                usdPrice: quickLive.solUsd > 0 ? quickLive.solUsd : item.usdPrice,
                change24h:
                  typeof quickLive.solChange === 'number' ? quickLive.solChange : item.change24h,
                balance: 0,
              };
            }
            if (item.symbol === 'BNB') {
              return {
                ...item,
                usdPrice: quickLive.bnbUsd > 0 ? quickLive.bnbUsd : item.usdPrice,
                change24h:
                  typeof quickLive.bnbChange === 'number' ? quickLive.bnbChange : item.change24h,
                balance: 0,
              };
            }
            return { ...item, balance: 0 };
          });
          this.isLive = Boolean(quickLive.isLive);
        }

        this.lastUpdated = Date.now();
      } catch {
        // Keep last synced state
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
