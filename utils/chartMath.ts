// File: utils/chartMath.ts
import * as ScreenOrientation from 'expo-screen-orientation';
import { QuoteCurrency } from '../constants/chartTheme';
import { TimeframeKey } from '../services/marketSync';

export function buildPolyline(
  values: (number | null)[],
  stepX: number,
  toY: (price: number) => number
): string {
  const parts: string[] = [];
  values.forEach((val, idx) => {
    if (val === null || !Number.isFinite(val)) return;
    const x = idx * stepX + stepX / 2;
    const y = toY(val);
    parts.push(`${parts.length === 0 ? 'M' : 'L'} ${x.toFixed(1)},${y.toFixed(1)}`);
  });
  return parts.join(' ');
}

export async function lockDeviceOrientation(
  mode: 'landscape' | 'portrait'
): Promise<void> {
  try {
    if (mode === 'landscape') {
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
    } else {
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    }
  } catch {
    // Fallback if native orientation lock isn't available in current runtime
  }
}

export function formatUsdPrice(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '—';
  if (val >= 100) {
    return `$${val.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (val >= 1) {
    return `$${val.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    })}`;
  }
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 6,
  })}`;
}

export function formatNgnPrice(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '—';
  return `₦${val.toLocaleString('en-NG', {
    minimumFractionDigits: val < 100 ? 2 : 0,
    maximumFractionDigits: val < 100 ? 2 : 0,
  })}`;
}

export function formatQuoteValue(val: number, currency: QuoteCurrency): string {
  return currency === 'NGN' ? formatNgnPrice(val) : formatUsdPrice(val);
}

export function formatUsdFeeAmount(
  usdFee: number,
  options?: { showApprox?: boolean; showPct?: number }
): string {
  const prefix = options?.showApprox === false ? '' : '≈ ';
  const pctSuffix =
    typeof options?.showPct === 'number' && Number.isFinite(options.showPct)
      ? ` (${options.showPct.toFixed(1)}%)`
      : '';

  if (!Number.isFinite(usdFee) || usdFee <= 0) {
    return `—${pctSuffix}`;
  }

  const formattedUsd =
    usdFee < 0.01 ? `$${usdFee.toFixed(4)}` : `$${usdFee.toFixed(2)}`;

  return `${prefix}${formattedUsd}${pctSuffix}`;
}

export function formatLiveNgnFeeAsUsd(
  ngnFee: number,
  ngnRate: number,
  options?: { showApprox?: boolean; showPct?: number }
): string {
  if (
    !Number.isFinite(ngnFee) ||
    ngnFee <= 0 ||
    !Number.isFinite(ngnRate) ||
    ngnRate <= 0
  ) {
    return formatUsdFeeAmount(0, options);
  }
  return formatUsdFeeAmount(ngnFee / ngnRate, options);
}

export function formatLiveTokenFeeAsUsd(
  tokenFee: number,
  tokenUsdPrice: number,
  options?: { showApprox?: boolean; showPct?: number }
): string {
  if (
    !Number.isFinite(tokenFee) ||
    tokenFee <= 0 ||
    !Number.isFinite(tokenUsdPrice) ||
    tokenUsdPrice <= 0
  ) {
    return formatUsdFeeAmount(0, options);
  }
  return formatUsdFeeAmount(tokenFee * tokenUsdPrice, options);
}

export function formatChartVolume(vol?: number): string {
  if (!vol || vol <= 0) return '—';
  if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)}B`;
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(1)}K`;
  return vol.toFixed(2);
}

export function formatChartTimestamp(
  ts: number | undefined,
  timeframe: TimeframeKey
): string {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  if (['1m', '5m', '15m', '30m', '1H', '1D'].includes(timeframe)) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
