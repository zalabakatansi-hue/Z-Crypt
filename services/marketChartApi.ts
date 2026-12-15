export interface CandlePoint {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export type TimeframeKey = '1H' | '1D' | '7D' | '1M' | '1Y';

const BINANCE_PAIR_MAP: Record<string, string> = {
  BTC: 'BTCUSDT',
  ETH: 'ETHUSDT',
  SOL: 'SOLUSDT',
  BNB: 'BNBUSDT',
  TON: 'TONUSDT',
};

const COINGECKO_ID_MAP: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  BNB: 'binancecoin',
  TON: 'the-open-network',
  USDC: 'usd-coin',
  USDT: 'tether',
};

function timeframeToBinanceQuery(tf: TimeframeKey): { interval: string; limit: number } {
  switch (tf) {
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

export async function fetchLiveCandles(
  symbol: string,
  timeframe: TimeframeKey,
  fxMultiplier = 1
): Promise<{ candles: CandlePoint[]; source: string }> {
  const sym = symbol.toUpperCase();
  const safeMult = fxMultiplier > 0 ? fxMultiplier : 1;

  // 1. Real Binance klines when available
  const binanceSymbol = BINANCE_PAIR_MAP[sym];
  if (binanceSymbol) {
    const { interval, limit } = timeframeToBinanceQuery(timeframe);
    const url = `https://api.binance.com/api/v3/klines?symbol=${binanceSymbol}&interval=${interval}&limit=${limit}`;
    const res = await fetch(url);
    if (res.ok) {
      const raw: unknown = await res.json();
      if (Array.isArray(raw) && raw.length > 0) {
        const candles: CandlePoint[] = raw
          .map((row: any[]) => ({
            timestamp: Number(row[0]),
            open: Number(row[1]) * safeMult,
            high: Number(row[2]) * safeMult,
            low: Number(row[3]) * safeMult,
            close: Number(row[4]) * safeMult,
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
  }

  // 2. Real CoinGecko OHLC fallback
  const cgId = COINGECKO_ID_MAP[sym];
  if (cgId) {
    const days = timeframeToCoinGeckoDays(timeframe);
    const url = `https://api.coingecko.com/api/v3/coins/${cgId}/ohlc?vs_currency=usd&days=${days}`;
    const res = await fetch(url);
    if (res.ok) {
      const raw: unknown = await res.json();
      if (Array.isArray(raw) && raw.length > 0) {
        const candles: CandlePoint[] = raw
          .map((row: number[]) => ({
            timestamp: Number(row[0]),
            open: Number(row[1]) * safeMult,
            high: Number(row[2]) * safeMult,
            low: Number(row[3]) * safeMult,
            close: Number(row[4]) * safeMult,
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

  throw new Error(`No live OHLC data returned for ${sym}`);
}
