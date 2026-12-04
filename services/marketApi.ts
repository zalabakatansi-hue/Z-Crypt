export interface LivePrices {
  usdcUsd: number;
  usdcChange: number;
  btcUsd: number;
  btcChange: number;
  solUsd: number;
  solChange: number;
  bnbUsd: number;
  bnbChange: number;
  ngnPerUsd: number;
  isLive: boolean;
  source: string;
}

const FALLBACK_PRICES: LivePrices = {
  usdcUsd: 1.0,
  usdcChange: 0.01,
  btcUsd: 92400,
  btcChange: 2.4,
  solUsd: 215.2,
  solChange: 4.8,
  bnbUsd: 645.0,
  bnbChange: 1.2,
  ngnPerUsd: 1620,
  isLive: false,
  source: 'Cached Baseline',
};

async function fetchFromCoinGecko(): Promise<LivePrices | null> {
  const url =
    'https://api.coingecko.com/api/v3/simple/price?ids=usd-coin,bitcoin,solana,binancecoin,tether&vs_currencies=usd,ngn&include_24hr_change=true';
  const res = await fetch(url);
  if (!res.ok) return null;

  const data = await res.json();
  if (!data?.bitcoin?.usd || !data?.solana?.usd || !data?.binancecoin?.usd) {
    return null;
  }

  return {
    usdcUsd: Number(data['usd-coin']?.usd ?? FALLBACK_PRICES.usdcUsd),
    usdcChange: Number((data['usd-coin']?.usd_24h_change ?? FALLBACK_PRICES.usdcChange).toFixed(2)),
    btcUsd: Number(data.bitcoin.usd),
    btcChange: Number((data.bitcoin.usd_24h_change ?? 0).toFixed(2)),
    solUsd: Number(data.solana.usd),
    solChange: Number((data.solana.usd_24h_change ?? 0).toFixed(2)),
    bnbUsd: Number(data.binancecoin.usd),
    bnbChange: Number((data.binancecoin.usd_24h_change ?? 0).toFixed(2)),
    ngnPerUsd: Number(data.tether?.ngn ?? FALLBACK_PRICES.ngnPerUsd),
    isLive: true,
    source: 'CoinGecko Live',
  };
}

async function fetchFromCryptoCompare(): Promise<LivePrices | null> {
  const url =
    'https://min-api.cryptocompare.com/data/pricemultifull?fsyms=USDC,BTC,SOL,BNB,USDT&tsyms=USD,NGN';
  const res = await fetch(url);
  if (!res.ok) return null;

  const json = await res.json();
  const raw = json?.RAW;
  if (!raw?.BTC?.USD || !raw?.SOL?.USD || !raw?.BNB?.USD) {
    return null;
  }

  return {
    usdcUsd: Number(raw.USDC?.USD?.PRICE ?? FALLBACK_PRICES.usdcUsd),
    usdcChange: Number((raw.USDC?.USD?.CHANGEPCT24HOUR ?? FALLBACK_PRICES.usdcChange).toFixed(2)),
    btcUsd: Number(raw.BTC.USD.PRICE),
    btcChange: Number((raw.BTC.USD.CHANGEPCT24HOUR ?? 0).toFixed(2)),
    solUsd: Number(raw.SOL.USD.PRICE),
    solChange: Number((raw.SOL.USD.CHANGEPCT24HOUR ?? 0).toFixed(2)),
    bnbUsd: Number(raw.BNB.USD.PRICE),
    bnbChange: Number((raw.BNB.USD.CHANGEPCT24HOUR ?? 0).toFixed(2)),
    ngnPerUsd: Number(raw.USDT?.NGN?.PRICE ?? FALLBACK_PRICES.ngnPerUsd),
    isLive: true,
    source: 'CryptoCompare Live',
  };
}

export async function fetchLiveMarketPrices(): Promise<LivePrices> {
  try {
    const cg = await fetchFromCoinGecko();
    if (cg) return cg;
  } catch {
    // Try secondary source next
  }

  try {
    const cc = await fetchFromCryptoCompare();
    if (cc) return cc;
  } catch {
    // Fall back to baseline if offline or rate-limited
  }

  return FALLBACK_PRICES;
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

    const res = await fetch(`https://li.quest/v1/quote?${params.toString()}`);
    if (!res.ok) return null;

    const quote = await res.json();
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
