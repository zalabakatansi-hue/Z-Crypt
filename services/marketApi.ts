export interface LivePrices {
  btcUsd: number;
  btcChange: number;
  solUsd: number;
  solChange: number;
  bnbUsd: number;
  bnbChange: number;
  ngnPerUsd: number;
}

const FALLBACK_PRICES: LivePrices = {
  btcUsd: 92400,
  btcChange: 2.4,
  solUsd: 215.2,
  solChange: 4.8,
  bnbUsd: 645.0,
  bnbChange: 1.2,
  ngnPerUsd: 1620,
};

export async function fetchLiveMarketPrices(): Promise<LivePrices> {
  try {
    const url =
      'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,solana,binancecoin,tether&vs_currencies=usd,ngn&include_24hr_change=true';
    const res = await fetch(url);
    if (!res.ok) return FALLBACK_PRICES;

    const data = await res.json();
    return {
      btcUsd: data.bitcoin?.usd ?? FALLBACK_PRICES.btcUsd,
      btcChange: Number((data.bitcoin?.usd_24h_change ?? 2.4).toFixed(2)),
      solUsd: data.solana?.usd ?? FALLBACK_PRICES.solUsd,
      solChange: Number((data.solana?.usd_24h_change ?? 4.8).toFixed(2)),
      bnbUsd: data.binancecoin?.usd ?? FALLBACK_PRICES.bnbUsd,
      bnbChange: Number((data.binancecoin?.usd_24h_change ?? 1.2).toFixed(2)),
      ngnPerUsd: data.tether?.ngn ?? FALLBACK_PRICES.ngnPerUsd,
    };
  } catch {
    return FALLBACK_PRICES;
  }
}

// LI.FI Chain IDs & Token Addresses for Live Quotes
const CHAIN_MAP: Record<string, { chainId: string; token: string; decimals: number }> = {
  BNB: {
    chainId: '56', // BNB Smart Chain
    token: '0x0000000000000000000000000000000000000000',
    decimals: 18,
  },
  'USDC (BSC)': {
    chainId: '56',
    token: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d',
    decimals: 18,
  },
  SOL: {
    chainId: '1151111081099710', // Solana in LI.FI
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
