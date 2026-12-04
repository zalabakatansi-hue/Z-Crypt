import * as MarketApi from './marketApi';

export type SupportedSymbol = 'USDC' | 'USDT' | 'BTC' | 'SOL' | 'BNB' | 'ETH' | 'TON';

export interface SyncedMarketToken {
  symbol: SupportedSymbol;
  name: string;
  network: string;
  usdPrice: number;
  change24h: number;
  balance: number; // Only USDC holds a balance by default; others stay 0
}

type Listener = (state: {
  tokens: SyncedMarketToken[];
  ngnPerUsd: number;
  lastUpdated: number;
  isSyncing: boolean;
}) => void;

const DEFAULT_TOKENS: SyncedMarketToken[] = [
  { symbol: 'USDC', name: 'USD Coin', network: 'BNB / Base / SOL', usdPrice: 0.9991, change24h: -0.02, balance: 0 },
  { symbol: 'USDT', name: 'Tether USD', network: 'BNB / Tron / SOL', usdPrice: 0.9986, change24h: -0.02, balance: 0 },
  { symbol: 'BTC', name: 'Bitcoin', network: 'Bitcoin Native', usdPrice: 51652.0, change24h: -8.73, balance: 0 },
  { symbol: 'ETH', name: 'Ethereum', network: 'Ethereum Mainnet', usdPrice: 1551.42, change24h: -1.84, balance: 0 },
  { symbol: 'SOL', name: 'Solana', network: 'Solana Mainnet', usdPrice: 66.91, change24h: -1.09, balance: 0 },
  { symbol: 'TON', name: 'Toncoin', network: 'TON Mainnet', usdPrice: 0.8406, change24h: -7.41, balance: 0 },
  { symbol: 'BNB', name: 'BNB', network: 'BNB Smart Chain', usdPrice: 507.15, change24h: -6.12, balance: 0 },
];

class MarketSyncStore {
  private tokens: SyncedMarketToken[] = DEFAULT_TOKENS.map((t) => ({ ...t }));
  private ngnPerUsd = 1366;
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
      lastUpdated: this.lastUpdated,
      isSyncing: this.isSyncing,
    };
  }

  /**
   * Enforces: ONLY USDC has a non-zero balance unless explicitly overridden for USDC.
   * Non-USDC tokens are forced to 0 balance so market/portfolio views never show stray balances on them.
   */
  setUsdcBalance(usdcBalance: number) {
    const safeUsdc = Number.isFinite(usdcBalance) && usdcBalance > 0 ? Number(usdcBalance.toFixed(6)) : 0;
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
          const live: any = await MarketApi.fetchLiveMarketPrices();
          if (live) {
            if (typeof live.ngnPerUsd === 'number' && live.ngnPerUsd > 0) {
              this.ngnPerUsd = live.ngnPerUsd;
            }

            this.tokens = this.tokens.map((item) => {
              const lower = item.symbol.toLowerCase();
              const priceKey = `${lower}Usd`;
              const changeKey = `${lower}Change24h`;

              const nextPrice =
                typeof live[priceKey] === 'number' && live[priceKey] > 0
                  ? live[priceKey]
                  : item.symbol === 'BTC' && live.btcUsd > 0
                  ? live.btcUsd
                  : item.symbol === 'SOL' && live.solUsd > 0
                  ? live.solUsd
                  : item.symbol === 'BNB' && live.bnbUsd > 0
                  ? live.bnbUsd
                  : item.usdPrice;

              const nextChange =
                typeof live[changeKey] === 'number'
                  ? live[changeKey]
                  : item.symbol === 'BTC' && typeof live.btcChange24h === 'number'
                  ? live.btcChange24h
                  : item.symbol === 'SOL' && typeof live.solChange24h === 'number'
                  ? live.solChange24h
                  : item.symbol === 'BNB' && typeof live.bnbChange24h === 'number'
                  ? live.bnbChange24h
                  : item.change24h;

              return {
                ...item,
                usdPrice: nextPrice,
                change24h: nextChange,
                balance: item.symbol === 'USDC' ? item.balance : 0,
              };
            });
          }
        }
        this.lastUpdated = Date.now();
      } catch {
        // Keep last good figures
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
