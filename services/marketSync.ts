import * as MarketApi from './marketApi';

export type SupportedSymbol = 'USDC' | 'USDT' | 'BTC' | 'SOL' | 'BNB';

export interface SyncedMarketToken {
  symbol: SupportedSymbol;
  name: string;
  network: string;
  usdPrice: number;
  change24h: number;
  balance: number;
}

type Listener = (state: {
  tokens: SyncedMarketToken[];
  ngnPerUsd: number;
  isLive: boolean;
  source: string;
  lastUpdated: number;
  isSyncing: boolean;
}) => void;

const DEFAULT_TOKENS: SyncedMarketToken[] = [
  { symbol: 'USDC', name: 'USD Coin', network: 'BNB / Base / SOL', usdPrice: 1.0, change24h: 0.01, balance: 0 },
  { symbol: 'USDT', name: 'Tether USD', network: 'BNB / Tron / SOL', usdPrice: 1.0, change24h: 0.0, balance: 0 },
  { symbol: 'BTC', name: 'Bitcoin', network: 'Bitcoin Native', usdPrice: 92400, change24h: 2.4, balance: 0 },
  { symbol: 'SOL', name: 'Solana', network: 'Solana Mainnet', usdPrice: 215.2, change24h: 4.8, balance: 0 },
  { symbol: 'BNB', name: 'BNB', network: 'BNB Smart Chain', usdPrice: 645.0, change24h: 1.2, balance: 0 },
];

class MarketSyncStore {
  private tokens: SyncedMarketToken[] = DEFAULT_TOKENS.map((t) => ({ ...t }));
  private ngnPerUsd = 1620;
  private isLive = false;
  private source = 'Cached Baseline';
  private lastUpdated = 0;
  private isSyncing = false;
  private listeners = new Set<Listener>();
  private inflight: Promise<void> | null = null;

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot() {
    return {
      tokens: this.tokens.map((t) => ({ ...t })),
      ngnPerUsd: this.ngnPerUsd,
      isLive: this.isLive,
      source: this.source,
      lastUpdated: this.lastUpdated,
      isSyncing: this.isSyncing,
    };
  }

  setUsdcBalance(usdcBalance: number) {
    const safeUsdc =
      Number.isFinite(usdcBalance) && usdcBalance > 0 ? Number(usdcBalance.toFixed(6)) : 0;
    this.tokens = this.tokens.map((t) => ({
      ...t,
      balance: t.symbol === 'USDC' ? safeUsdc : 0,
    }));
    this.emit();
  }

  async syncNow(force = false): Promise<void> {
    if (this.inflight && !force) return this.inflight;

    this.isSyncing = true;
    this.emit();

    this.inflight = (async () => {
      try {
        if (typeof MarketApi.fetchLiveMarketPrices === 'function') {
          const live = await MarketApi.fetchLiveMarketPrices();
          if (live) {
            if (typeof live.ngnPerUsd === 'number' && live.ngnPerUsd > 0) {
              this.ngnPerUsd = live.ngnPerUsd;
            }
            this.isLive = Boolean(live.isLive);
            this.source = live.source || this.source;

            this.tokens = this.tokens.map((item) => {
              if (item.symbol === 'USDC') {
                return {
                  ...item,
                  usdPrice: live.usdcUsd > 0 ? live.usdcUsd : item.usdPrice,
                  change24h: typeof live.usdcChange === 'number' ? live.usdcChange : item.change24h,
                };
              }
              if (item.symbol === 'USDT') {
                return {
                  ...item,
                  usdPrice: live.usdcUsd > 0 ? Number(live.usdcUsd.toFixed(4)) : 1.0,
                  balance: 0,
                };
              }
              if (item.symbol === 'BTC') {
                return {
                  ...item,
                  usdPrice: live.btcUsd > 0 ? live.btcUsd : item.usdPrice,
                  change24h: typeof live.btcChange === 'number' ? live.btcChange : item.change24h,
                  balance: 0,
                };
              }
              if (item.symbol === 'SOL') {
                return {
                  ...item,
                  usdPrice: live.solUsd > 0 ? live.solUsd : item.usdPrice,
                  change24h: typeof live.solChange === 'number' ? live.solChange : item.change24h,
                  balance: 0,
                };
              }
              if (item.symbol === 'BNB') {
                return {
                  ...item,
                  usdPrice: live.bnbUsd > 0 ? live.bnbUsd : item.usdPrice,
                  change24h: typeof live.bnbChange === 'number' ? live.bnbChange : item.change24h,
                  balance: 0,
                };
              }
              return { ...item, balance: 0 };
            });
          }
        }
        this.lastUpdated = Date.now();
      } catch {
        // Keep last synced figures
      } finally {
        this.isSyncing = false;
        this.inflight = null;
        this.emit();
      }
    })();

    return this.inflight;
  }

  private emit() {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }
}

export const marketSync = new MarketSyncStore();
