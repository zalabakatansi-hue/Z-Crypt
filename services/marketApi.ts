function mergeLivePrices(
  primary: LivePrices | null,
  secondary: LivePrices | null
): LivePrices {
  const pickNum = (a?: number | null, b?: number | null): number | null => {
    if (typeof a === 'number' && Number.isFinite(a) && a > 0) return a;
    if (typeof b === 'number' && Number.isFinite(b) && b > 0) return b;
    return null;
  };

  const pickChange = (a?: number | null, b?: number | null): number | null => {
    if (typeof a === 'number' && Number.isFinite(a)) return a;
    if (typeof b === 'number' && Number.isFinite(b)) return b;
    return null;
  };

  const usdcUsd = pickNum(primary?.usdcUsd, secondary?.usdcUsd);
  const btcUsd = pickNum(primary?.btcUsd, secondary?.btcUsd);
  const ethUsd = pickNum(primary?.ethUsd, secondary?.ethUsd);
  const solUsd = pickNum(primary?.solUsd, secondary?.solUsd);
  const bnbUsd = pickNum(primary?.bnbUsd, secondary?.bnbUsd);
  const tonUsd = pickNum(primary?.tonUsd, secondary?.tonUsd);
  const ngnPerUsd = pickNum(primary?.ngnPerUsd, secondary?.ngnPerUsd);

  const hasAnyLive = Boolean(
    usdcUsd || btcUsd || ethUsd || solUsd || bnbUsd || tonUsd || ngnPerUsd
  );

  const sources = [
    hasAnyLive && primary?.isLive ? primary.source : null,
    hasAnyLive && secondary?.isLive ? secondary.source : null,
  ].filter(Boolean);

  return {
    usdcUsd,
    usdcChange: pickChange(primary?.usdcChange, secondary?.usdcChange),
    btcUsd,
    btcChange: pickChange(primary?.btcChange, secondary?.btcChange),
    ethUsd,
    ethChange: pickChange(primary?.ethChange, secondary?.ethChange),
    solUsd,
    solChange: pickChange(primary?.solChange, secondary?.solChange),
    bnbUsd,
    bnbChange: pickChange(primary?.bnbChange, secondary?.bnbChange),
    tonUsd,
    tonChange: pickChange(primary?.tonChange, secondary?.tonChange),
    ngnPerUsd,
    isLive: hasAnyLive,
    source: sources.length > 0 ? sources.join(' + ') : 'Live Feed Unavailable',
  };
}

export async function fetchLiveMarketPrices(): Promise<LivePrices> {
  const [cg, cc] = await Promise.all([
    fetchFromCoinGecko(),
    fetchFromCryptoCompare(),
  ]);
  return mergeLivePrices(cg, cc);
}
