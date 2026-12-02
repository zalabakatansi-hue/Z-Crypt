export interface LiveChainBalances {
  usdc: number;
  usdt: number;
  btc: number;
  sol: number;
  bnb: number;
  isLive: boolean;
}

const DEFAULT_BALANCES: LiveChainBalances = {
  usdc: 420.0,
  usdt: 250.0,
  btc: 0.0085,
  sol: 3.5,
  bnb: 1.2,
  isLive: false,
};

async function fetchEvmNativeBnb(evmAddress: string): Promise<number | null> {
  try {
    const res = await fetch('https://bsc-dataseed.binance.org', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_getBalance',
        params: [evmAddress, 'latest'],
      }),
    });
    const json = await res.json();
    if (!json?.result) return null;
    const wei = BigInt(json.result);
    return Number(wei) / 1e18;
  } catch {
    return null;
  }
}

async function fetchSolanaBalance(solAddress: string): Promise<number | null> {
  try {
    const res = await fetch('https://api.mainnet-beta.solana.com', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getBalance',
        params: [solAddress],
      }),
    });
    const json = await res.json();
    const lamports = json?.result?.value;
    if (typeof lamports !== 'number') return null;
    return lamports / 1e9;
  } catch {
    return null;
  }
}

async function fetchBitcoinBalance(btcAddress: string): Promise<number | null> {
  try {
    const res = await fetch(`https://mempool.space/api/address/${encodeURIComponent(btcAddress)}`);
    if (!res.ok) return null;
    const json = await res.json();
    const funded = Number(json?.chain_stats?.funded_txo_sum || 0);
    const spent = Number(json?.chain_stats?.spent_txo_sum || 0);
    const sats = Math.max(0, funded - spent);
    return sats / 1e8;
  } catch {
    return null;
  }
}

export async function fetchOnChainBalances(addresses?: {
  evm?: string | null;
  solana?: string | null;
  bitcoin?: string | null;
}): Promise<LiveChainBalances> {
  if (!addresses?.evm && !addresses?.solana && !addresses?.bitcoin) {
    return DEFAULT_BALANCES;
  }

  const [bnbLive, solLive, btcLive] = await Promise.all([
    addresses?.evm ? fetchEvmNativeBnb(addresses.evm) : Promise.resolve(null),
    addresses?.solana ? fetchSolanaBalance(addresses.solana) : Promise.resolve(null),
    addresses?.bitcoin ? fetchBitcoinBalance(addresses.bitcoin) : Promise.resolve(null),
  ]);

  const anyFetched = bnbLive !== null || solLive !== null || btcLive !== null;

  return {
    usdc: DEFAULT_BALANCES.usdc,
    usdt: DEFAULT_BALANCES.usdt,
    bnb: bnbLive !== null ? Number(bnbLive.toFixed(4)) : DEFAULT_BALANCES.bnb,
    sol: solLive !== null ? Number(solLive.toFixed(4)) : DEFAULT_BALANCES.sol,
    btc: btcLive !== null ? Number(btcLive.toFixed(6)) : DEFAULT_BALANCES.btc,
    isLive: anyFetched,
  };
}
