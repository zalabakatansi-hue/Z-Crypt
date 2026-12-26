function mergeLivePrices(
  primary: LivePrices | null,
  secondary: LivePrices | null
): LivePrices {
  const pickNum = (a?: number | null, b?: number | null): {
    value: number | null;
    from: 'primary' | 'secondary' | null;
  } => {
    if (typeof a === 'number' && Number.isFinite(a) && a > 0) {
      return { value: a, from: 'primary' };
    }
    if (typeof b === 'number' && Number.isFinite(b) && b > 0) {
      return { value: b, from: 'secondary' };
    }
    return { value: null, from: null };
  };

  const pickChange = (
    priceFrom: 'primary' | 'secondary' | null,
    a?: number | null,
    b?: number | null
  ): number | null => {
    if (priceFrom === 'primary' && typeof a === 'number' && Number.isFinite(a)) return a;
    if (priceFrom === 'secondary' && typeof b === 'number' && Number.isFinite(b)) return b;
    if (typeof a === 'number' && Number.isFinite(a)) return a;
    if (typeof b === 'number' && Number.isFinite(b)) return b;
    return null;
  };

  const usdc = pickNum(primary?.usdcUsd, secondary?.usdcUsd);
  const usdt = pickNum(primary?.usdtUsd, secondary?.usdtUsd);
  const btc = pickNum(primary?.btcUsd, secondary?.btcUsd);
  const eth = pickNum(primary?.ethUsd, secondary?.ethUsd);
  const sol = pickNum(primary?.solUsd, secondary?.solUsd);
  const bnb = pickNum(primary?.bnbUsd, secondary?.bnbUsd);
  const ton = pickNum(primary?.tonUsd, secondary?.tonUsd);
  const ngn = pickNum(primary?.ngnPerUsd, secondary?.ngnPerUsd);

  const usedPrimary = [usdc, usdt, btc, eth, sol, bnb, ton, ngn].some(
    (x) => x.from === 'primary'
  );
  const usedSecondary = [usdc, usdt, btc, eth, sol, bnb, ton, ngn].some(
    (x) => x.from === 'secondary'
  );

  const hasAnyLive = usedPrimary || usedSecondary;
  const sources = [
    usedPrimary && primary?.source ? primary.source : null,
    usedSecondary && secondary?.source ? secondary.source : null,
  ].filter(Boolean);

  const timestamps = [
    usedPrimary ? primary?.fetchedAt : null,
    usedSecondary ? secondary?.fetchedAt : null,
  ].filter((t): t is number => typeof t === 'number' && Number.isFinite(t) && t > 0);

  return {
    usdcUsd: usdc.value,
    usdcChange: pickChange(usdc.from, primary?.usdcChange, secondary?.usdcChange),
    usdtUsd: usdt.value,
    usdtChange: pickChange(usdt.from, primary?.usdtChange, secondary?.usdtChange),
    btcUsd: btc.value,
    btcChange: pickChange(btc.from, primary?.btcChange, secondary?.btcChange),
    ethUsd: eth.value,
    ethChange: pickChange(eth.from, primary?.ethChange, secondary?.ethChange),
    solUsd: sol.value,
    solChange: pickChange(sol.from, primary?.solChange, secondary?.solChange),
    bnbUsd: bnb.value,
    bnbChange: pickChange(bnb.from, primary?.bnbChange, secondary?.bnbChange),
    tonUsd: ton.value,
    tonChange: pickChange(ton.from, primary?.tonChange, secondary?.tonChange),
    ngnPerUsd: ngn.value,
    fetchedAt: timestamps.length > 0 ? Math.max(...timestamps) : 0,
    isLive: hasAnyLive,
    source: sources.length > 0 ? Array.from(new Set(sources)).join(' + ') : 'Live Feed Unavailable',
  };
}

export async function fetchLiveMarketPrices(): Promise<LivePrices> {
  const [cgResult, ccResult] = await Promise.allSettled([
    fetchFromCoinGecko(),
    fetchFromCryptoCompare(),
  ]);
  const cg = cgResult.status === 'fulfilled' ? cgResult.value : null;
  const cc = ccResult.status === 'fulfilled' ? ccResult.value : null;
  return mergeLivePrices(cg, cc);
}
