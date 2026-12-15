const FALLBACK_PRICES: LivePrices = {
  usdcUsd: 1.0,
  usdcChange: 0.01,
  btcUsd: 45295,
  btcChange: 0,
  ethUsd: 1383,
  ethChange: 0,
  solUsd: 55,
  solChange: 0,
  bnbUsd: 419,
  bnbChange: 0,
  ngnPerUsd: 1620,
  isLive: false,
  source: 'Cached Baseline',
};

async function fetchJsonWithTimeout(url: string, timeoutMs = 7000): Promise<any | null> {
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
