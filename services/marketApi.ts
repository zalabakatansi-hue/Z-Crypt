export interface LivePrices {
  usdcUsd: number | null;
  usdcChange: number | null;
  btcUsd: number | null;
  btcChange: number | null;
  ethUsd: number | null;
  ethChange: number | null;
  solUsd: number | null;
  solChange: number | null;
  bnbUsd: number | null;
  bnbChange: number | null;
  tonUsd: number | null;
  tonChange: number | null;
  ngnPerUsd: number | null;
  isLive: boolean;
  source: string;
}

export interface CandlePoint {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export type TimeframeKey = '1H' | '1D' | '7D' | '1M' | '1Y';

async function fetchJsonStrict(url: string, timeoutMs = 8000): Promise<any | null> {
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

async function fetchFromCoinGecko(): Promise<LivePrices | null> {
  const url =
    'https://api.coingecko.com/api/v3/simple/price?ids=usd-coin,bitcoin,ethereum,solana,binancecoin,the-open-network,tether&vs_currencies=usd,ngn&include_24hr_change=true';
  const data = await fetchJsonStrict(url);
  if (!data) return null;

  const hasAny =
    data?.bitcoin?.usd ||
    data?.ethereum?.usd ||
    data?.solana?.usd ||
    data?.binancecoin?.usd ||
    data?.['the-open-network']?.usd;
  if (!hasAny) return null;

  return {
    usdcUsd: typeof data['usd-coin']?.usd === 'number' ? data['usd-coin'].usd : null,
    usdcChange:
      typeof data['usd-coin']?.usd_24h_change === 'number'
        ? Number(data['usd-coin'].usd_24h_change.toFixed(2))
        : null,
    btcUsd: typeof data.bitcoin?.usd === 'number' ? data.bitcoin.usd : null,
    btcChange:
      typeof data.bitcoin?.usd_24h_change === 'number'
        ? Number(data.bitcoin.usd_24h_change.toFixed(2))
        : null,
    ethUsd: typeof data.ethereum?.usd === 'number' ? data.ethereum.usd : null,
    ethChange:
      typeof data.ethereum?.usd_24h_change === 'number'
        ? Number(data.ethereum.usd_24h_change.toFixed(2))
        : null,
    solUsd: typeof data.solana?.usd === 'number' ? data.solana.usd : null,
    solChange:
      typeof data.solana?.usd_24h_change === 'number'
        ? Number(data.solana.usd_24h_change.toFixed(2))
        : null,
    bnbUsd: typeof data.binancecoin?.usd === 'number' ? data.binancecoin.usd : null,
    bnbChange:
      typeof data.binancecoin?.usd_24h_change === 'number'
        ? Number(data.binancecoin.usd_24h_change.toFixed(2))
        : null,
    tonUsd:
      typeof data['the-open-network']?.usd === 'number'
        ? data['the-open-network'].usd
        : null,
    tonChange:
      typeof data['the-open-network']?.usd_24h_change === 'number'
        ? Number(data['the-open-network'].usd_24h_change.toFixed(2))
        : null,
    ngnPerUsd: typeof data.tether?.ngn === 'number' ? data.tether.ngn : null,
    isLive: true,
    source: 'CoinGecko Live',
  };
}

async function fetchFromCryptoCompare(): Promise<LivePrices | null> {
  const url =
    'https://min-api.cryptocompare.com/data/pricemultifull?fsyms=USDC,BTC,ETH,SOL,BNB,TON,USDT&tsyms=USD,NGN';
  const json = await fetchJsonStrict(url);
  const raw = json?.RAW;
  if (!raw) return null;

  const hasAny =
    raw?.BTC?.USD?.PRICE ||
    raw?.ETH?.USD?.PRICE ||
    raw?.SOL?.USD?.PRICE ||
    raw?.BNB?.USD?.PRICE ||
    raw?.TON?.USD?.PRICE;
  if (!hasAny) return null;

  return {
    usdcUsd: typeof raw.USDC?.USD?.PRICE === 'number' ? raw.USDC.USD.PRICE : null,
    usdcChange:
      typeof raw.USDC?.USD?.CHANGEPCT24HOUR === 'number'
        ? Number(raw.USDC.USD.CHANGEPCT24HOUR.toFixed(2))
        : null,
    btcUsd: typeof raw.BTC?.USD?.PRICE === 'number' ? raw.BTC.USD.PRICE : null,
    btcChange:
      typeof raw.BTC?.USD?.CHANGEPCT24HOUR === 'number'
        ? Number(raw.BTC.USD.CHANGEPCT24HOUR.toFixed(2))
        : null,
    ethUsd: typeof raw.ETH?.USD?.PRICE === 'number' ? raw.ETH.USD.PRICE : null,
    ethChange:
      typeof raw.ETH?.USD?.CHANGEPCT24HOUR === 'number'
        ? Number(raw.ETH.USD.CHANGEPCT24HOUR.toFixed(2))
        : null,
    solUsd: typeof raw.SOL?.USD?.PRICE === 'number' ? raw.SOL.USD.PRICE : null,
    solChange:
      typeof raw.SOL?.USD?.CHANGEPCT24HOUR === 'number'
        ? Number(raw.SOL.USD.CHANGEPCT24HOUR.toFixed(2))
        : null,
    bnbUsd: typeof raw.BNB?.USD?.PRICE === 'number' ? raw.BNB.USD.PRICE : null,
    bnbChange:
      typeof raw.BNB?.USD?.CHANGEPCT24HOUR === 'number'
        ? Number(raw.BNB.USD.CHANGEPCT24HOUR.toFixed(2))
        : null,
    tonUsd: typeof raw.TON?.USD?.PRICE === 'number' ? raw.TON.USD.PRICE : null,
    tonChange:
      typeof raw.TON?.USD?.CHANGEPCT24HOUR === 'number'
        ? Number(raw.TON.USD.CHANGEPCT24HOUR.toFixed(2))
        : null,
    ngnPerUsd: typeof raw.USDT?.NGN?.PRICE === 'number' ? raw.USDT.NGN.PRICE : null,
    isLive: true,
    source: 'CryptoCompare Live',
  };
}

export async function fetchLiveMarketPrices(): Promise<LivePrices> {
  const cg = await fetchFromCoinGecko();
  if (cg) return cg;

  const cc = await fetchFromCryptoCompare();
  if (cc) return cc;

  return {
    usdcUsd: null,
    usdcChange: null,
    btcUsd: null,
    btcChange: null,
    ethUsd: null,
    ethChange: null,
    solUsd: null,
    solChange: null,
    bnbUsd: null,
    bnbChange: null,
    tonUsd: null,
    tonChange: null,
    ngnPerUsd: null,
    isLive: false,
    source: 'Live Feed Unavailable',
  };
}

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

export async function fetchLiveMarketCandles(
  symbol: string,
  timeframe: TimeframeKey,
  multiplier = 1
): Promise<{ candles: CandlePoint[]; source: string }> {
  const sym = symbol.toUpperCase();
  const mult = multiplier > 0 ? multiplier : 1;

  const binancePair = BINANCE_PAIR_MAP[sym];
  if (binancePair) {
    const { interval, limit } = timeframeToBinanceQuery(timeframe);
    const raw = await fetchJsonStrict(
      `https://api.binance.com/api/v3/klines?symbol=${binancePair}&interval=${interval}&limit=${limit}`
    );
    if (Array.isArray(raw) && raw.length > 0) {
      const candles = raw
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

  const cgId = COINGECKO_ID_MAP[sym];
  if (cgId) {
    const days = timeframeToCoinGeckoDays(timeframe);
    const raw = await fetchJsonStrict(
      `https://api.coingecko.com/api/v3/coins/${cgId}/ohlc?vs_currency=usd&days=${days}`
    );
    if (Array.isArray(raw) && raw.length > 0) {
      const candles = raw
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

  throw new Error(`No live candle data available for ${sym}`);
}

const CHAIN_MAP: Record<string, { chainId: string; token: string; decimals: number }> = {
  BNB: {
    chainId: '56',
    token: '0x0000000000000000000000000000000000000000',
    decimals: 18,
  },
  'USDC (BSC)': {
    chainId: '56',
    token: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d',
    decimals: 18,
  },
  SOL: {
    chainId: '1151111081099710',
    token: '11111111111111111111111111111111',
    decimals: 9,
  },
  'USDC (SOL)': {
    chainId: '1151111081099710',
    token: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    decimals: 6,
  },
};

export async function fetchLiveSwapQuote(
  fromSymbol: string,
  toSymbol: string,
  amount: number,
  userAddress = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
): Promise<{ estimatedOut: number; routeTool: string } | null> {
  const from = CHAIN_MAP[fromSymbol];
  const to = CHAIN_MAP[toSymbol];
  if (!from || !to || amount <= 0) return null;

  try {
    const rawAmount = BigInt(Math.floor(amount * 10 ** from.decimals)).toString();
    const params = new URLSearchParams({
      fromChain: from.chainId,
      toChain: to.chainId,
      fromToken: from.token,
      toToken: to.token,
      fromAmount: rawAmount,
      fromAddress: userAddress,
      slippage: '0.005',
    });

    const quote = await fetchJsonStrict(`https://li.quest/v1/quote?${params.toString()}`);
    if (!quote) return null;

    const toAmountRaw = Number(quote.estimate?.toAmount || 0);
    const estimatedOut = toAmountRaw / 10 ** to.decimals;

    return {
      estimatedOut,
      routeTool: quote.toolDetails?.name || 'LI.FI Aggregator',
    };
  } catch {
    return null;
  }
}
