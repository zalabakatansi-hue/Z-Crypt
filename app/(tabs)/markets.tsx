// File: app/(tabs)/markets.tsx
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Modal,
  ActivityIndicator,
  LayoutChangeEvent,
  PanResponder,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, {
  Defs,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Circle,
} from 'react-native-svg';
import {
  TrendingUp,
  TrendingDown,
  RefreshCw,
  X,
  ArrowLeftRight,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../_layout';
import { CoinIcon } from '../../components/CoinIcon';
import { SparklineChart } from '../../components/SparklineChart';
import {
  CandlePoint,
  computeSimpleMovingAverage,
  marketSync,
  SyncedMarketToken,
  TimeframeKey,
} from '../../services/marketSync';
import { useAuth } from '../../services/authContext';

type ChartMode = 'candles' | 'line';
type QuoteCurrency = 'USD' | 'NGN';

interface PendingChartReturn {
  symbol: SyncedMarketToken['symbol'];
  landscape: boolean;
}

const TIMEFRAMES: TimeframeKey[] = [
  '1m',
  '5m',
  '15m',
  '30m',
  '1H',
  '1D',
  '7D',
  '1M',
  '1Y',
];

const DARK_FALLBACK: AppTheme = {
  bg: '#060B13',
  card: '#0D1522',
  cardElevated: '#142033',
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  border: '#1E293B',
  neonGreen: '#00E676',
  neonCyan: '#22D3EE',
  darkTextOnNeon: '#04120B',
  danger: '#FF5C7A',
} as AppTheme;

const LIGHT_FALLBACK: AppTheme = {
  bg: '#F8FAFC',
  card: '#FFFFFF',
  cardElevated: '#F1F5F9',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  border: '#E2E8F0',
  neonGreen: '#059669',
  neonCyan: '#0284C7',
  darkTextOnNeon: '#FFFFFF',
  danger: '#E11D48',
} as AppTheme;

function buildPolyline(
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

async function lockDeviceOrientation(mode: 'landscape' | 'portrait'): Promise<void> {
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

export default function MarketsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const {
    theme: appTheme,
    colorScheme: activeScheme,
  } = useAppTheme();
  const { width: winW, height: winH } = useWindowDimensions();

  const effectiveTheme: AppTheme = useMemo(() => {
    const base = activeScheme === 'dark' ? DARK_FALLBACK : LIGHT_FALLBACK;
    return { ...base, ...appTheme };
  }, [activeScheme, appTheme]);

  const gridLineColor =
    activeScheme === 'dark'
      ? 'rgba(148, 163, 184, 0.14)'
      : 'rgba(15, 23, 42, 0.09)';

  const styles = useMemo(
    () => createStyles(effectiveTheme, activeScheme),
    [effectiveTheme, activeScheme]
  );

  const initialSnap = marketSync.getSnapshot();
  const [tokens, setTokens] = useState<SyncedMarketToken[]>(initialSnap.tokens);
  const [ngnRate, setNgnRate] = useState<number>(initialSnap.ngnRate);
  const [refreshing, setRefreshing] = useState<boolean>(initialSnap.isSyncing);
  const [isLive, setIsLive] = useState<boolean>(initialSnap.isLive);

  const [selectedSymbol, setSelectedSymbol] = useState<SyncedMarketToken['symbol'] | null>(null);
  const [isLandscapeFull, setIsLandscapeFull] = useState<boolean>(false);
  const [chartMode, setChartMode] = useState<ChartMode>('candles');
  const [showMA, setShowMA] = useState<boolean>(true);
  const [timeframe, setTimeframe] = useState<TimeframeKey>('15m');
  const [quoteCurrency, setQuoteCurrency] = useState<QuoteCurrency>('USD');
  const [candles, setCandles] = useState<CandlePoint[]>([]);
  const [candleSource, setCandleSource] = useState<string | null>(null);
  const [chartLoading, setChartLoading] = useState<boolean>(false);
  const [chartError, setChartError] = useState<string | null>(null);
  const [chartWidth, setChartWidth] = useState<number>(320);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);

  const pendingReturnRef = useRef<PendingChartReturn | null>(null);
  const scrubIndexRef = useRef<number | null>(null);
  useEffect(() => {
    scrubIndexRef.current = scrubIndex;
  }, [scrubIndex]);

  // Zoom & horizontal pan state
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  // Number of candles shifted backward from the latest candle (0 = anchored at live edge)
  const [panOffset, setPanOffset] = useState<number>(0);

  const pinchStartDistance = useRef<number | null>(null);
  const pinchStartZoom = useRef<number>(1);
  const panStartPageX = useRef<number | null>(null);
  const panStartOffset = useRef<number>(0);
  const didDragMove = useRef<boolean>(false);

  const formattedTag = user?.zcryptTag ? `@${user.zcryptTag.replace(/^@/, '')}` : '';

  const selectedToken = useMemo(
    () => tokens.find((t) => t.symbol === selectedSymbol) ?? null,
    [tokens, selectedSymbol]
  );

  useEffect(() => {
    const unsubscribe = marketSync.subscribe((snap) => {
      setTokens((prevTokens) => {
        const prevBySymbol = new Map(prevTokens.map((t) => [t.symbol, t]));
        return snap.tokens.map((incoming) => {
          const prev = prevBySymbol.get(incoming.symbol);
          const hasValidIncomingPrice =
            typeof incoming.usdPrice === 'number' &&
            Number.isFinite(incoming.usdPrice) &&
            incoming.usdPrice > 0;
          const validPrice = hasValidIncomingPrice
            ? incoming.usdPrice
            : prev?.usdPrice ?? 0;

          const validChange =
            typeof incoming.change24h === 'number' && Number.isFinite(incoming.change24h)
              ? incoming.change24h
              : prev?.change24h ?? 0;

          const baseSparkline =
            Array.isArray(incoming.sparkline) && incoming.sparkline.length >= 2
              ? incoming.sparkline
              : Array.isArray(prev?.sparkline) && prev.sparkline.length >= 2
              ? prev.sparkline
              : [];

          const updatedSparkline =
            baseSparkline.length >= 2 && validPrice > 0
              ? [...baseSparkline.slice(0, -1), validPrice]
              : baseSparkline;

          return {
            ...prev,
            ...incoming,
            usdPrice: validPrice,
            change24h: validChange,
            sparkline: updatedSparkline,
          };
        });
      });

      if (typeof snap.ngnRate === 'number' && Number.isFinite(snap.ngnRate) && snap.ngnRate > 0) {
        setNgnRate(snap.ngnRate);
      }
      setIsLive(snap.isLive);
      setRefreshing(snap.isSyncing);
    });

    marketSync.syncNow(false).catch(() => {});
    return unsubscribe;
  }, []);

  const exitLandscape = useCallback(() => {
    setIsLandscapeFull(false);
    pinchStartDistance.current = null;
    lockDeviceOrientation('portrait').catch(() => {});
  }, []);

  const enterLandscape = useCallback(() => {
    setIsLandscapeFull(true);
    setScrubIndex(null);
    lockDeviceOrientation('landscape').catch(() => {});
  }, []);

  const closeChartModal = useCallback(() => {
    pendingReturnRef.current = null;
    setScrubIndex(null);
    setZoomLevel(1);
    setPanOffset(0);
    setIsLandscapeFull(false);
    pinchStartDistance.current = null;
    lockDeviceOrientation('portrait').catch(() => {});
    setSelectedSymbol(null);
  }, []);

  const navigateFromChart = useCallback(
    (target: Parameters<typeof router.push>[0]) => {
      if (!selectedToken) {
        router.push(target);
        return;
      }
      const sym = selectedToken.symbol;
      const keepLandscape = isLandscapeFull;
      pendingReturnRef.current = { symbol: sym, landscape: keepLandscape };
      setSelectedSymbol(null);
      if (keepLandscape) {
        lockDeviceOrientation('portrait').catch(() => {});
      }
      requestAnimationFrame(() => {
        router.push(target);
      });
    },
    [selectedToken, isLandscapeFull, router]
  );

  useFocusEffect(
    useCallback(() => {
      marketSync.syncNow(false).catch(() => {});
      if (pendingReturnRef.current) {
        const { symbol, landscape } = pendingReturnRef.current;
        pendingReturnRef.current = null;
        setSelectedSymbol(symbol);
        if (landscape) {
          setIsLandscapeFull(true);
          lockDeviceOrientation('landscape').catch(() => {});
        }
      } else if (selectedSymbol && isLandscapeFull) {
        lockDeviceOrientation('landscape').catch(() => {});
      }
    }, [selectedSymbol, isLandscapeFull])
  );

  useEffect(() => {
    return () => {
      lockDeviceOrientation('portrait').catch(() => {});
    };
  }, []);

  const desiredVisibleCount = useMemo(() => {
    if (!candles.length) return 0;
    const minCount = Math.min(10, candles.length);
    return Math.max(minCount, Math.round(candles.length / zoomLevel));
  }, [candles.length, zoomLevel]);

  const maxPanOffset = Math.max(0, candles.length - desiredVisibleCount);

  useEffect(() => {
    if (panOffset > maxPanOffset) {
      setPanOffset(maxPanOffset);
    }
  }, [panOffset, maxPanOffset]);

  const handleZoomIn = useCallback(() => {
    setZoomLevel((z) => Math.min(5, Number((z * 1.4).toFixed(2))));
    setScrubIndex(null);
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoomLevel((z) => {
      const next = Math.max(1, Number((z / 1.4).toFixed(2)));
      if (next <= 1.02) {
        setPanOffset(0);
        return 1;
      }
      return next;
    });
    setScrubIndex(null);
  }, []);

  const handleResetZoom = useCallback(() => {
    setZoomLevel(1);
    setPanOffset(0);
    setScrubIndex(null);
  }, []);

  const loadLiveCandles = useCallback(
    async (
      sym: SyncedMarketToken['symbol'],
      tf: TimeframeKey,
      curr: QuoteCurrency,
      showSpinner = true
    ) => {
      if (showSpinner) {
        setChartLoading(true);
      }
      setChartError(null);
      try {
        const result = await marketSync.fetchCandles(sym, tf, curr);
        setCandles(result.candles);
        setCandleSource(result.source);
      } catch (err: any) {
        setCandles([]);
        setCandleSource(null);
        setChartError(err?.message || `No live chart data available for ${sym}`);
      } finally {
        if (showSpinner) {
          setChartLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!selectedToken || !candles.length) return;
    if (quoteCurrency === 'NGN' && !(ngnRate > 0)) return;
    const liveSpot =
      quoteCurrency === 'NGN'
        ? selectedToken.usdPrice * ngnRate
        : selectedToken.usdPrice;
    if (!Number.isFinite(liveSpot) || liveSpot <= 0) return;

    setCandles((prev) => {
      if (!prev.length) return prev;
      const lastIdx = prev.length - 1;
      const last = prev[lastIdx];
      const updatedLast: CandlePoint = {
        ...last,
        close: liveSpot,
        high: Math.max(last.high, liveSpot),
        low: Math.min(last.low, liveSpot),
      };
      const next = [...prev];
      next[lastIdx] = updatedLast;
      return next;
    });
  }, [selectedToken?.usdPrice, ngnRate, quoteCurrency, selectedSymbol]);

  useEffect(() => {
    if (!selectedSymbol) {
      return;
    }

    loadLiveCandles(selectedSymbol, timeframe, quoteCurrency, candles.length === 0);

    const poll = setInterval(() => {
      marketSync.syncNow(false).catch(() => {});
      loadLiveCandles(selectedSymbol, timeframe, quoteCurrency, false);
    }, 10_000);

    return () => clearInterval(poll);
  }, [selectedSymbol, timeframe, quoteCurrency, loadLiveCandles]);

  const handleOpenToken = (token: SyncedMarketToken) => {
    pendingReturnRef.current = null;
    setScrubIndex(null);
    setZoomLevel(1);
    setPanOffset(0);
    setCandles([]);
    setCandleSource(null);
    setChartError(null);
    setSelectedSymbol(token.symbol);
  };

  const handleManualRefresh = useCallback(() => {
    marketSync.syncNow(true).catch(() => {});
    if (selectedSymbol) {
      loadLiveCandles(selectedSymbol, timeframe, quoteCurrency, true);
    }
  }, [selectedSymbol, timeframe, quoteCurrency, loadLiveCandles]);

  const fullMa7 = useMemo(() => computeSimpleMovingAverage(candles, 7), [candles]);
  const fullMa14 = useMemo(() => computeSimpleMovingAverage(candles, 14), [candles]);
  const fullMa28 = useMemo(() => computeSimpleMovingAverage(candles, 28), [candles]);

  const { visibleCandles, ma7Series, ma14Series, ma28Series } = useMemo(() => {
    if (!candles.length) {
      return {
        visibleCandles: [] as CandlePoint[],
        ma7Series: [] as (number | null)[],
        ma14Series: [] as (number | null)[],
        ma28Series: [] as (number | null)[],
      };
    }
    const clampedOffset = Math.min(maxPanOffset, Math.max(0, panOffset));
    const endIdx = candles.length - clampedOffset;
    const startIdx = Math.max(0, endIdx - desiredVisibleCount);

    return {
      visibleCandles: candles.slice(startIdx, endIdx),
      ma7Series: fullMa7.slice(startIdx, endIdx),
      ma14Series: fullMa14.slice(startIdx, endIdx),
      ma28Series: fullMa28.slice(startIdx, endIdx),
    };
  }, [candles, maxPanOffset, panOffset, desiredVisibleCount, fullMa7, fullMa14, fullMa28]);

  const formatUsd = (val: number) => {
    if (!Number.isFinite(val) || val <= 0) return '—';
    if (val >= 100) {
      return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    if (val >= 1) {
      return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
    }
    return `$${val.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 })}`;
  };

  const formatNgn = (val: number) => {
    if (!Number.isFinite(val) || val <= 0) return '—';
    return `₦${val.toLocaleString('en-NG', {
      minimumFractionDigits: val < 100 ? 2 : 0,
      maximumFractionDigits: val < 100 ? 2 : 0,
    })}`;
  };

  const formatQuotePrice = (val: number) =>
    quoteCurrency === 'NGN' ? formatNgn(val) : formatUsd(val);

  const formatVolume = (vol?: number) => {
    if (!vol || vol <= 0) return '—';
    if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)}B`;
    if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
    if (vol >= 1_000) return `${(vol / 1_000).toFixed(1)}K`;
    return vol.toFixed(2);
  };

  const formatTimestamp = (ts?: number) => {
    if (!ts) return '';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    if (['1m', '5m', '15m', '30m', '1H', '1D'].includes(timeframe)) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const mainHeight = isLandscapeFull ? Math.max(210, Math.min(winW, winH) - 112) : 200;
  const volHeight = isLandscapeFull ? 54 : 82;
  const totalChartHeight = mainHeight + volHeight;
  const padTop = 10;
  const padBottom = 10;
  const usableMainH = mainHeight - padTop - padBottom;

  const {
    minPrice,
    maxPrice,
    q1Price,
    q2Price,
    q3Price,
    stepX,
    maxVol,
    totalWindowVol,
    avgVol,
    bullVolPct,
    bearVolPct,
  } = useMemo(() => {
    if (!visibleCandles.length) {
      return {
        minPrice: 0,
        maxPrice: 1,
        q1Price: 0.75,
        q2Price: 0.5,
        q3Price: 0.25,
        stepX: 1,
        maxVol: 1,
        totalWindowVol: 0,
        avgVol: 0,
        bullVolPct: 50,
        bearVolPct: 50,
      };
    }

    let lo = Infinity;
    let hi = -Infinity;
    let peakVol = 0;
    let sumVol = 0;
    let bullVol = 0;
    let bearVol = 0;
    let volBarsCount = 0;

    for (const c of visibleCandles) {
      if (chartMode === 'line') {
        lo = Math.min(lo, c.close);
        hi = Math.max(hi, c.close);
      } else {
        lo = Math.min(lo, c.low);
        hi = Math.max(hi, c.high);
      }
      if (typeof c.volume === 'number' && c.volume > 0) {
        sumVol += c.volume;
        volBarsCount += 1;
        if (c.volume > peakVol) {
          peakVol = c.volume;
        }
        if (c.close >= c.open) {
          bullVol += c.volume;
        } else {
          bearVol += c.volume;
        }
      }
    }

    if (lo === hi) {
      lo *= 0.99;
      hi *= 1.01;
    }

    const pad = (hi - lo) * 0.04;
    const pLo = Math.max(0, lo - pad);
    const pHi = hi + pad;
    const span = pHi - pLo;
    const totalSideVol = bullVol + bearVol;
    const computedBullPct =
      totalSideVol > 0 ? Math.round((bullVol / totalSideVol) * 100) : 50;
    const computedBearPct = totalSideVol > 0 ? 100 - computedBullPct : 50;

    return {
      minPrice: pLo,
      maxPrice: pHi,
      q1Price: pLo + span * 0.75,
      q2Price: pLo + span * 0.5,
      q3Price: pLo + span * 0.25,
      stepX: chartWidth / Math.max(1, visibleCandles.length),
      maxVol: peakVol > 0 ? peakVol : 1,
      totalWindowVol: sumVol,
      avgVol: volBarsCount > 0 ? sumVol / volBarsCount : 0,
      bullVolPct: computedBullPct,
      bearVolPct: computedBearPct,
    };
  }, [visibleCandles, chartMode, chartWidth]);

  const verticalGridIndices = useMemo(() => {
    if (visibleCandles.length < 4) return [];
    const divisions = 5;
    const indices: number[] = [];
    for (let i = 1; i < divisions; i++) {
      const idx = Math.floor((visibleCandles.length * i) / divisions);
      if (idx > 0 && idx < visibleCandles.length - 1) {
        indices.push(idx);
      }
    }
    return indices;
  }, [visibleCandles.length]);

  const toY = (price: number) => {
    const ratio = (price - minPrice) / (maxPrice - minPrice || 1);
    return padTop + (1 - ratio) * usableMainH;
  };

  const updateScrubFromX = useCallback(
    (xPos: number) => {
      if (!visibleCandles.length || stepX <= 0) return;
      const clamped = Math.max(0, Math.min(chartWidth - 1, xPos));
      const idx = Math.min(
        visibleCandles.length - 1,
        Math.max(0, Math.floor(clamped / stepX))
      );
      setScrubIndex((prev) => (prev === idx ? prev : idx));
    },
    [visibleCandles.length, stepX, chartWidth]
  );

  const getTouchDistance = (touches: any[]) => {
    if (!touches || touches.length < 2) return null;
    const t0 = touches[0];
    const t1 = touches[1];
    const x0 = typeof t0.pageX === 'number' ? t0.pageX : t0.locationX ?? 0;
    const y0 = typeof t0.pageY === 'number' ? t0.pageY : t0.locationY ?? 0;
    const x1 = typeof t1.pageX === 'number' ? t1.pageX : t1.locationX ?? 0;
    const y1 = typeof t1.pageY === 'number' ? t1.pageY : t1.locationY ?? 0;
    return Math.hypot(x0 - x1, y0 - y1);
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          const touches = evt.nativeEvent.touches;
          if (touches && touches.length >= 2) {
            pinchStartDistance.current = getTouchDistance(touches);
            pinchStartZoom.current = zoomLevel;
            panStartPageX.current = null;
            didDragMove.current = true;
            setScrubIndex(null);
            return;
          }
          pinchStartDistance.current = null;
          panStartPageX.current = evt.nativeEvent.pageX;
          panStartOffset.current = panOffset;
          didDragMove.current = false;
          updateScrubFromX(evt.nativeEvent.locationX);
        },
        onPanResponderMove: (evt) => {
          const touches = evt.nativeEvent.touches;
          if (touches && touches.length >= 2) {
            const dist = getTouchDistance(touches);
            if (dist && pinchStartDistance.current && pinchStartDistance.current > 10) {
              const scale = dist / pinchStartDistance.current;
              const nextZoom = Math.max(
                1,
                Math.min(5, Number((pinchStartZoom.current * scale).toFixed(2)))
              );
              setZoomLevel(nextZoom);
              if (nextZoom <= 1.02) setPanOffset(0);
              setScrubIndex(null);
            }
            return;
          }

          const currentPageX = evt.nativeEvent.pageX;
          const deltaPageX =
            panStartPageX.current !== null ? currentPageX - panStartPageX.current : 0;

          if (Math.abs(deltaPageX) > 4) {
            didDragMove.current = true;
          }

          if (zoomLevel > 1 && panStartPageX.current !== null && stepX > 0 && Math.abs(deltaPageX) > 5) {
            setScrubIndex(null);
            const deltaBars = Math.round(deltaPageX / stepX);
            const nextOffset = Math.min(
              maxPanOffset,
              Math.max(0, panStartOffset.current + deltaBars)
            );
            setPanOffset(nextOffset);
          } else {
            updateScrubFromX(evt.nativeEvent.locationX);
          }
        },
        onPanResponderRelease: (evt) => {
          if (!didDragMove.current && pinchStartDistance.current === null) {
            const clamped = Math.max(0, Math.min(chartWidth - 1, evt.nativeEvent.locationX));
            const tappedIdx =
              visibleCandles.length > 0 && stepX > 0
                ? Math.min(
                    visibleCandles.length - 1,
                    Math.max(0, Math.floor(clamped / stepX))
                  )
                : null;
            if (tappedIdx !== null && scrubIndexRef.current === tappedIdx) {
              setScrubIndex(null);
            } else if (tappedIdx !== null) {
              setScrubIndex(tappedIdx);
            }
          }
          pinchStartDistance.current = null;
          panStartPageX.current = null;
          didDragMove.current = false;
        },
        onPanResponderTerminate: () => {
          pinchStartDistance.current = null;
          panStartPageX.current = null;
          didDragMove.current = false;
        },
        onPanResponderTerminationRequest: () => false,
      }),
    [
      visibleCandles.length,
      stepX,
      chartWidth,
      zoomLevel,
      panOffset,
      maxPanOffset,
      updateScrubFromX,
    ]
  );

  const activeIndex =
    scrubIndex !== null && visibleCandles[scrubIndex]
      ? scrubIndex
      : visibleCandles.length - 1;
  const activeCandle = activeIndex >= 0 ? visibleCandles[activeIndex] : null;
  const latestCandle =
    visibleCandles.length > 0 ? visibleCandles[visibleCandles.length - 1] : null;

  const periodReturnPct = useMemo(() => {
    if (visibleCandles.length < 2) return null;
    const firstOpen = visibleCandles[0].open;
    const lastClose = visibleCandles[visibleCandles.length - 1].close;
    if (!firstOpen || firstOpen <= 0) return null;
    return ((lastClose - firstOpen) / firstOpen) * 100;
  }, [visibleCandles]);

  const ma7Path = useMemo(
    () => buildPolyline(ma7Series, stepX, toY),
    [ma7Series, stepX, minPrice, maxPrice]
  );
  const ma14Path = useMemo(
    () => buildPolyline(ma14Series, stepX, toY),
    [ma14Series, stepX, minPrice, maxPrice]
  );
  const ma28Path = useMemo(
    () => buildPolyline(ma28Series, stepX, toY),
    [ma28Series, stepX, minPrice, maxPrice]
  );

  const activeMA7 = activeIndex >= 0 ? ma7Series[activeIndex] : null;
  const activeMA14 = activeIndex >= 0 ? ma14Series[activeIndex] : null;
  const activeMA28 = activeIndex >= 0 ? ma28Series[activeIndex] : null;

  const isTrendPositive = useMemo(() => {
    if (visibleCandles.length < 2) {
      return (selectedToken?.change24h ?? 0) >= 0;
    }
    return visibleCandles[visibleCandles.length - 1].close >= visibleCandles[0].open;
  }, [visibleCandles, selectedToken]);

  const trendColor = isTrendPositive ? effectiveTheme.neonGreen : '#FF5C7A';

  const { linePath, areaPath } = useMemo(() => {
    if (!visibleCandles.length) return { linePath: '', areaPath: '' };
    const pts = visibleCandles.map((c, idx) => {
      const x = idx * stepX + stepX / 2;
      const y = toY(c.close);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const dLine = `M ${pts.join(' L ')}`;
    const firstX = (stepX / 2).toFixed(1);
    const lastX = ((visibleCandles.length - 1) * stepX + stepX / 2).toFixed(1);
    const baseY = (padTop + usableMainH).toFixed(1);
    const dArea = `${dLine} L ${lastX},${baseY} L ${firstX},${baseY} Z`;
    return { linePath: dLine, areaPath: dArea };
  }, [visibleCandles, stepX, minPrice, maxPrice, usableMainH]);

  const candleWidth = Math.max(2.5, Math.min(16, stepX * 0.65));
  const scrubX = scrubIndex !== null ? scrubIndex * stepX + stepX / 2 : null;
  const scrubY = activeCandle ? toY(activeCandle.close) : null;
  const latestY = latestCandle && panOffset === 0 ? toY(latestCandle.close) : null;
  const hasVolume = visibleCandles.some((c) => typeof c.volume === 'number' && c.volume > 0);

  const handleChartLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 0 && w !== chartWidth) {
      setChartWidth(w);
    }
  };

  const renderChartCanvas = () => (
    <View style={[styles.chartCard, isLandscapeFull && styles.landscapeChartCard]}>
      <View
        style={[styles.canvasWrap, { height: totalChartHeight }]}
        onLayout={handleChartLayout}
        {...panResponder.panHandlers}
      >
        <View style={styles.watermarkWrap} pointerEvents="none">
          <Text style={styles.watermarkText}>ZCRYPT</Text>
        </View>

        {panOffset > 0 && (
          <TouchableOpacity
            style={styles.jumpLiveBtn}
            onPress={() => {
              setPanOffset(0);
              setScrubIndex(null);
            }}
          >
            <Text style={styles.jumpLiveText}>Latest →</Text>
          </TouchableOpacity>
        )}

        {chartLoading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="small" color={effectiveTheme.neonGreen} />
            <Text style={styles.stateText}>
              Loading live {selectedToken?.symbol} {timeframe} market feed...
            </Text>
          </View>
        ) : chartError || !visibleCandles.length ? (
          <View style={styles.centerState}>
            <Text style={styles.stateText}>
              {chartError || 'Live chart feed unavailable.'}
            </Text>
            {selectedToken && (
              <TouchableOpacity
                style={styles.retryBtn}
                onPress={() =>
                  loadLiveCandles(selectedToken.symbol, timeframe, quoteCurrency, true)
                }
              >
                <Text style={styles.retryText}>Retry Live Feed</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <>
            <Svg width={chartWidth} height={totalChartHeight} style={{ zIndex: 1 }}>
              <Defs>
                <LinearGradient id="zcryptTermArea" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0%" stopColor={trendColor} stopOpacity="0.24" />
                  <Stop offset="100%" stopColor={trendColor} stopOpacity="0.01" />
                </LinearGradient>
              </Defs>

              {[maxPrice, q1Price, q2Price, q3Price, minPrice].map((lvl, i) => (
                <Line
                  key={`h_${i}`}
                  x1={0}
                  y1={toY(lvl)}
                  x2={chartWidth}
                  y2={toY(lvl)}
                  stroke={gridLineColor}
                  strokeDasharray={i === 0 || i === 4 ? undefined : '3 4'}
                  strokeWidth={1}
                />
              ))}

              {verticalGridIndices.map((idx) => {
                const gx = idx * stepX + stepX / 2;
                return (
                  <Line
                    key={`vgrid_${idx}`}
                    x1={gx}
                    y1={0}
                    x2={gx}
                    y2={totalChartHeight}
                    stroke={gridLineColor}
                    strokeDasharray="3 4"
                    strokeWidth={1}
                  />
                );
              })}

              {latestY !== null && (
                <Line
                  x1={0}
                  y1={latestY}
                  x2={chartWidth}
                  y2={latestY}
                  stroke={trendColor}
                  strokeDasharray="2 3"
                  strokeWidth={1}
                />
              )}

              {chartMode === 'line' ? (
                <>
                  <Path d={areaPath} fill="url(#zcryptTermArea)" />
                  <Path
                    d={linePath}
                    fill="none"
                    stroke={trendColor}
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              ) : (
                visibleCandles.map((c, idx) => {
                  const centerX = idx * stepX + stepX / 2;
                  const yHigh = toY(c.high);
                  const yLow = toY(c.low);
                  const yOpen = toY(c.open);
                  const yClose = toY(c.close);
                  const bullish = c.close >= c.open;
                  const color = bullish ? effectiveTheme.neonGreen : '#FF5C7A';
                  const bodyTop = Math.min(yOpen, yClose);
                  const bodyHeight = Math.max(2, Math.abs(yClose - yOpen));

                  return (
                    <React.Fragment key={c.timestamp ?? idx}>
                      <Line
                        x1={centerX}
                        y1={yHigh}
                        x2={centerX}
                        y2={yLow}
                        stroke={color}
                        strokeWidth={1.3}
                      />
                      <Rect
                        x={centerX - candleWidth / 2}
                        y={bodyTop}
                        width={candleWidth}
                        height={bodyHeight}
                        rx={1}
                        fill={color}
                      />
                    </React.Fragment>
                  );
                })
              )}

              {showMA && (
                <>
                  {ma7Path ? (
                    <Path d={ma7Path} fill="none" stroke="#F59E0B" strokeWidth={1.3} />
                  ) : null}
                  {ma14Path ? (
                    <Path
                      d={ma14Path}
                      fill="none"
                      stroke={effectiveTheme.neonCyan}
                      strokeWidth={1.3}
                    />
                  ) : null}
                  {ma28Path ? (
                    <Path d={ma28Path} fill="none" stroke="#A855F7" strokeWidth={1.3} />
                  ) : null}
                </>
              )}

              <Line
                x1={0}
                y1={mainHeight}
                x2={chartWidth}
                y2={mainHeight}
                stroke={effectiveTheme.border}
                strokeWidth={1.2}
              />

              {hasVolume && (
                <Line
                  x1={0}
                  y1={mainHeight + volHeight * 0.5}
                  x2={chartWidth}
                  y2={mainHeight + volHeight * 0.5}
                  stroke={gridLineColor}
                  strokeDasharray="2 4"
                  strokeWidth={1}
                />
              )}

              {hasVolume &&
                visibleCandles.map((c, idx) => {
                  const vol = c.volume ?? 0;
                  if (vol <= 0) return null;
                  const centerX = idx * stepX + stepX / 2;
                  const usableVolH = volHeight - 10;
                  const barH = Math.max(3, (vol / maxVol) * usableVolH);
                  const bullish = c.close >= c.open;
                  const isSelected = scrubIndex === idx;
                  return (
                    <Rect
                      key={`v_${c.timestamp ?? idx}`}
                      x={centerX - candleWidth / 2}
                      y={totalChartHeight - barH - 3}
                      width={candleWidth}
                      height={barH}
                      rx={1}
                      fill={bullish ? effectiveTheme.neonGreen : '#FF5C7A'}
                      opacity={isSelected ? 0.95 : 0.52}
                    />
                  );
                })}

              {scrubX !== null && scrubY !== null && (
                <>
                  <Line
                    x1={scrubX}
                    y1={2}
                    x2={scrubX}
                    y2={totalChartHeight - 2}
                    stroke={effectiveTheme.neonCyan}
                    strokeWidth={1.25}
                    strokeDasharray="3 3"
                  />
                  <Line
                    x1={0}
                    y1={scrubY}
                    x2={chartWidth}
                    y2={scrubY}
                    stroke={effectiveTheme.neonCyan}
                    strokeWidth={1.25}
                    strokeDasharray="3 3"
                  />
                  <Circle
                    cx={scrubX}
                    cy={scrubY}
                    r={4.5}
                    fill={effectiveTheme.neonCyan}
                    stroke={effectiveTheme.card}
                    strokeWidth={1.5}
                  />
                </>
              )}
            </Svg>

            <View style={[styles.axisRight, { height: mainHeight }]} pointerEvents="none">
              <Text style={styles.boundText}>{formatQuotePrice(maxPrice)}</Text>
              <Text style={styles.boundText}>{formatQuotePrice(q1Price)}</Text>
              <Text style={styles.boundText}>{formatQuotePrice(q2Price)}</Text>
              <Text style={styles.boundText}>{formatQuotePrice(q3Price)}</Text>
              <Text style={styles.boundText}>{formatQuotePrice(minPrice)}</Text>

              {scrubIndex !== null && scrubY !== null && activeCandle && (
                <View
                  style={[
                    styles.scrubPriceBadge,
                    {
                      top: Math.max(2, Math.min(mainHeight - 18, scrubY - 9)),
                    },
                  ]}
                >
                  <Text style={styles.scrubPriceText} numberOfLines={1}>
                    {formatQuotePrice(activeCandle.close)}
                  </Text>
                </View>
              )}
            </View>

            {scrubIndex !== null && scrubX !== null && activeCandle && (
              <View
                style={[
                  styles.scrubTimeBadge,
                  {
                    left: Math.max(4, Math.min(chartWidth - 78, scrubX - 36)),
                    bottom: 2,
                  },
                ]}
                pointerEvents="none"
              >
                <Text style={styles.scrubTimeText} numberOfLines={1}>
                  {formatTimestamp(activeCandle.timestamp)}
                </Text>
              </View>
            )}

            {hasVolume && selectedToken && (
              <View
                style={[
                  styles.volAxisRight,
                  { top: mainHeight + 4, height: volHeight - 8 },
                ]}
                pointerEvents="none"
              >
                <Text style={styles.boundText}>
                  {formatVolume(maxVol)} {selectedToken.symbol}
                </Text>
                <Text style={styles.boundText}>0</Text>
              </View>
            )}
          </>
        )}
      </View>

      {visibleCandles.length > 2 && (
        <View style={styles.timeAxisRow}>
          <Text style={styles.timeAxisTick}>
            {formatTimestamp(visibleCandles[0].timestamp)}
          </Text>
          {verticalGridIndices.map((idx) => (
            <Text key={`t_${idx}`} style={styles.timeAxisTick}>
              {formatTimestamp(visibleCandles[idx]?.timestamp)}
            </Text>
          ))}
          <Text style={styles.timeAxisTick}>
            {formatTimestamp(visibleCandles[visibleCandles.length - 1].timestamp)}
          </Text>
        </View>
      )}

      <View style={styles.volFooterRow}>
        <View style={styles.volMetricsGroup}>
          <Text style={styles.volCaption}>
            {hasVolume && selectedToken
              ? `${scrubIndex !== null ? 'Bar' : 'Last'} Vol: `
              : 'Volume: '}
            <Text style={styles.volStrong}>
              {hasVolume && selectedToken
                ? `${formatVolume(activeCandle?.volume)} ${selectedToken.symbol}`
                : 'Live OHLC feed'}
            </Text>
          </Text>
          {hasVolume && selectedToken && totalWindowVol > 0 ? (
            <Text style={styles.volCaption}>
              Sum:{' '}
              <Text style={styles.volStrong}>
                {formatVolume(totalWindowVol)} {selectedToken.symbol}
              </Text>
            </Text>
          ) : null}
        </View>
        <Text style={styles.volCaption}>
          {zoomLevel > 1 ? 'Drag to pan • Tap bar to pin/clear' : 'Drag or tap • Pinch to zoom'}
        </Text>
      </View>

      <View style={styles.windowSummaryRow}>
        <Text style={styles.windowLabel}>
          {timeframe} • {visibleCandles.length}/{candles.length} bars ({zoomLevel.toFixed(1)}x)
        </Text>
        <Text
          style={[
            styles.windowReturn,
            {
              color:
                periodReturnPct === null
                  ? effectiveTheme.textSecondary
                  : periodReturnPct >= 0
                  ? effectiveTheme.neonGreen
                  : '#FF5C7A',
            },
          ]}
        >
          {periodReturnPct === null
            ? '—'
            : `${periodReturnPct >= 0 ? '+' : ''}${periodReturnPct.toFixed(2)}%`}
        </Text>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleManualRefresh}
            tintColor={effectiveTheme.neonGreen}
          />
        }
      >
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>Live Markets</Text>
            <View style={styles.fxRow}>
              <CoinIcon symbol="NGN" size={16} />
              <Text style={styles.subtitle}>
                {ngnRate > 0 ? `$1 = ₦${ngnRate.toLocaleString('en-NG')}` : 'FX SYNCING'} •{' '}
                {isLive ? 'LIVE FEED' : 'AWAITING LIVE FEED'}
              </Text>
            </View>
          </View>

          <TouchableOpacity style={styles.refreshBtn} onPress={handleManualRefresh}>
            <RefreshCw size={16} color={effectiveTheme.neonCyan} />
          </TouchableOpacity>
        </View>

        {tokens.map((token) => {
          const hasPrice = token.usdPrice > 0;
          const isUp = token.change24h >= 0;
          const ngnPrice = hasPrice && ngnRate > 0 ? token.usdPrice * ngnRate : 0;
          const displayBalance = token.symbol === 'USDC' ? token.balance : 0;

          return (
            <TouchableOpacity
              key={token.symbol}
              style={styles.marketCard}
              activeOpacity={0.78}
              onPress={() => handleOpenToken({ ...token, balance: displayBalance })}
            >
              <View style={styles.leftCol}>
                <CoinIcon symbol={token.symbol} size={38} />
                <View>
                  <Text style={styles.symbolText}>{token.symbol}</Text>
                  <Text style={styles.nameText}>{token.name}</Text>
                </View>
              </View>

              <View style={styles.chartCol}>
                <SparklineChart
                  data={token.sparkline}
                  width={82}
                  height={34}
                  isPositive={isUp}
                />
              </View>

              <View style={styles.rightCol}>
                <Text style={styles.usdText}>{formatUsd(token.usdPrice)}</Text>
                <Text style={styles.ngnText}>{formatNgn(ngnPrice)}</Text>
                <View
                  style={[
                    styles.changeBadge,
                    !hasPrice
                      ? undefined
                      : isUp
                      ? styles.changeBadgeUp
                      : styles.changeBadgeDown,
                  ]}
                >
                  {hasPrice ? (
                    <>
                      {isUp ? (
                        <TrendingUp size={11} color={effectiveTheme.neonGreen} />
                      ) : (
                        <TrendingDown size={11} color="#FF5C7A" />
                      )}
                      <Text
                        style={[
                          styles.changeText,
                          { color: isUp ? effectiveTheme.neonGreen : '#FF5C7A' },
                        ]}
                      >
                        {isUp ? '+' : ''}
                        {token.change24h.toFixed(2)}%
                      </Text>
                    </>
                  ) : (
                    <Text style={[styles.changeText, { color: effectiveTheme.textSecondary }]}>
                      —
                    </Text>
                  )}
                </View>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Modal
        visible={Boolean(selectedToken)}
        animationType="slide"
        presentationStyle="fullScreen"
        supportedOrientations={['portrait', 'landscape-left', 'landscape-right']}
        onRequestClose={closeChartModal}
      >
        <SafeAreaView
          style={styles.fullScreen}
          edges={isLandscapeFull ? ['left', 'right'] : ['top', 'bottom', 'left', 'right']}
        >
          {selectedToken && (
            <>
              <View style={[styles.fsHeader, isLandscapeFull && styles.landscapeHeader]}>
                <View style={styles.leftCol}>
                  <CoinIcon symbol={selectedToken.symbol} size={isLandscapeFull ? 24 : 36} />
                  <View>
                    <Text style={styles.modalTitle} numberOfLines={1}>
                      {selectedToken.symbol}/{quoteCurrency}
                      {isLandscapeFull ? ` • ${timeframe}` : ''}
                    </Text>
                    {!isLandscapeFull && (
                      <Text style={styles.modalSub} numberOfLines={1}>
                        {selectedToken.name}
                        {formattedTag ? ` • ${formattedTag}` : ''}
                      </Text>
                    )}
                  </View>
                </View>

                {isLandscapeFull && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={{ flex: 1 }}
                    contentContainerStyle={styles.landTfRow}
                  >
                    {TIMEFRAMES.map((tf) => (
                      <TouchableOpacity
                        key={tf}
                        style={[styles.tfBtn, tf === timeframe && styles.tfBtnActive]}
                        onPress={() => setTimeframe(tf)}
                      >
                        <Text
                          style={[styles.tfText, tf === timeframe && styles.tfTextActive]}
                        >
                          {tf}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}

                <View style={styles.headerRightGroup}>
                  {!isLandscapeFull && (
                    <TouchableOpacity
                      style={styles.currencyToggle}
                      onPress={() =>
                        setQuoteCurrency((prev) => (prev === 'USD' ? 'NGN' : 'USD'))
                      }
                    >
                      <Text style={styles.currencyToggleText}>{quoteCurrency}</Text>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    style={styles.expandBtn}
                    onPress={isLandscapeFull ? exitLandscape : enterLandscape}
                  >
                    {isLandscapeFull ? (
                      <>
                        <Minimize2 size={13} color={effectiveTheme.neonCyan} />
                        <Text style={styles.expandBtnText}>Portrait</Text>
                      </>
                    ) : (
                      <>
                        <Maximize2 size={13} color={effectiveTheme.neonCyan} />
                        <Text style={styles.expandBtnText}>Landscape</Text>
                      </>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.closeBtn}
                    onPress={closeChartModal}
                  >
                    <X size={18} color={effectiveTheme.textPrimary} />
                  </TouchableOpacity>
                </View>
              </View>

              {isLandscapeFull ? (
                <View style={styles.landscapeBody}>
                  <View style={styles.landSubBar}>
                    <View style={styles.landSubLeft}>
                      <Text style={[styles.landSpotPrice, { color: trendColor }]}>
                        {quoteCurrency === 'NGN'
                          ? formatNgn(selectedToken.usdPrice * ngnRate)
                          : formatUsd(selectedToken.usdPrice)}
                      </Text>
                      {showMA && (
                        <View style={styles.landMaGroup}>
                          <Text style={[styles.maLegendItem, { color: '#F59E0B' }]}>
                            MA7: {activeMA7 ? formatQuotePrice(activeMA7) : '—'}
                          </Text>
                          <Text style={[styles.maLegendItem, { color: effectiveTheme.neonCyan }]}>
                            MA14: {activeMA14 ? formatQuotePrice(activeMA14) : '—'}
                          </Text>
                          <Text style={[styles.maLegendItem, { color: '#A855F7' }]}>
                            MA28: {activeMA28 ? formatQuotePrice(activeMA28) : '—'}
                          </Text>
                        </View>
                      )}
                    </View>

                    <View style={styles.rightControls}>
                      <TouchableOpacity
                        style={[styles.maChip, showMA && styles.maChipActive]}
                        onPress={() => setShowMA((prev) => !prev)}
                      >
                        <Text style={[styles.maChipText, showMA && styles.maChipTextActive]}>
                          MA
                        </Text>
                      </TouchableOpacity>

                      <View style={styles.zoomControls}>
                        <TouchableOpacity style={styles.zoomBtn} onPress={handleZoomOut}>
                          <ZoomOut size={13} color={effectiveTheme.textPrimary} />
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.zoomResetBtn} onPress={handleResetZoom}>
                          <Text style={styles.zoomResetText}>{zoomLevel.toFixed(1)}x</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.zoomBtn} onPress={handleZoomIn}>
                          <ZoomIn size={13} color={effectiveTheme.textPrimary} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>

                  <View style={{ flex: 1, justifyContent: 'center' }}>
                    {renderChartCanvas()}
                  </View>
                </View>
              ) : (
                <ScrollView
                  contentContainerStyle={styles.fsScroll}
                  scrollEnabled={zoomLevel <= 1}
                >
                  <View style={styles.heroStatsRow}>
                    <View style={styles.heroLeft}>
                      <Text
                        style={[
                          styles.heroPrice,
                          {
                            color:
                              selectedToken.change24h >= 0
                                ? effectiveTheme.neonGreen
                                : '#FF5C7A',
                          },
                        ]}
                      >
                        {quoteCurrency === 'NGN'
                          ? formatNgn(selectedToken.usdPrice * ngnRate)
                          : formatUsd(selectedToken.usdPrice)}
                      </Text>
                      <View style={styles.heroSubRow}>
                        <Text style={styles.heroSecondary}>
                          {quoteCurrency === 'NGN'
                            ? `≈ ${formatUsd(selectedToken.usdPrice)}`
                            : `≈ ${formatNgn(selectedToken.usdPrice * ngnRate)}`}
                        </Text>
                        <Text
                          style={[
                            styles.heroPct,
                            {
                              color:
                                selectedToken.change24h >= 0
                                  ? effectiveTheme.neonGreen
                                  : '#FF5C7A',
                            },
                          ]}
                        >
                          {selectedToken.usdPrice > 0
                            ? `${selectedToken.change24h >= 0 ? '+' : ''}${selectedToken.change24h.toFixed(2)}%`
                            : '—'}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.heroRightStats}>
                      <View style={styles.miniStatLine}>
                        <Text style={styles.miniStatLabel}>24h High</Text>
                        <Text style={styles.miniStatVal}>
                          {formatUsd(selectedToken.high24h)}
                        </Text>
                      </View>
                      <View style={styles.miniStatLine}>
                        <Text style={styles.miniStatLabel}>24h Low</Text>
                        <Text style={styles.miniStatVal}>
                          {formatUsd(selectedToken.low24h)}
                        </Text>
                      </View>
                      <View style={styles.miniStatLine}>
                        <Text style={styles.miniStatLabel}>Balance</Text>
                        <Text style={styles.miniStatVal}>
                          {selectedToken.balance} {selectedToken.symbol}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.tfScrollRow}
                  >
                    {TIMEFRAMES.map((tf) => {
                      const active = tf === timeframe;
                      return (
                        <TouchableOpacity
                          key={tf}
                          style={[styles.tfBtn, active && styles.tfBtnActive]}
                          onPress={() => setTimeframe(tf)}
                        >
                          <Text style={[styles.tfText, active && styles.tfTextActive]}>
                            {tf}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  <View style={styles.modeRow}>
                    <View style={styles.rightControls}>
                      <TouchableOpacity
                        style={[styles.maChip, showMA && styles.maChipActive]}
                        onPress={() => setShowMA((prev) => !prev)}
                      >
                        <Text style={[styles.maChipText, showMA && styles.maChipTextActive]}>
                          MA
                        </Text>
                      </TouchableOpacity>

                      <View style={styles.segmentedGroup}>
                        <TouchableOpacity
                          style={[
                            styles.segBtn,
                            chartMode === 'candles' && styles.segBtnActive,
                          ]}
                          onPress={() => setChartMode('candles')}
                        >
                          <Text
                            style={[
                              styles.segBtnText,
                              chartMode === 'candles' && styles.segBtnTextActive,
                            ]}
                          >
                            Candles
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[
                            styles.segBtn,
                            chartMode === 'line' && styles.segBtnActive,
                          ]}
                          onPress={() => setChartMode('line')}
                        >
                          <Text
                            style={[
                              styles.segBtnText,
                              chartMode === 'line' && styles.segBtnTextActive,
                            ]}
                          >
                            Line
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>

                    <View style={styles.zoomControls}>
                      <TouchableOpacity style={styles.zoomBtn} onPress={handleZoomOut}>
                        <ZoomOut size={13} color={effectiveTheme.textPrimary} />
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.zoomResetBtn} onPress={handleResetZoom}>
                        <Text style={styles.zoomResetText}>{zoomLevel.toFixed(1)}x</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.zoomBtn} onPress={handleZoomIn}>
                        <ZoomIn size={13} color={effectiveTheme.textPrimary} />
                      </TouchableOpacity>
                    </View>
                  </View>

                  {showMA && (
                    <View style={styles.maLegendRow}>
                      <Text style={[styles.maLegendItem, { color: '#F59E0B' }]}>
                        MA7: {activeMA7 ? formatQuotePrice(activeMA7) : '—'}
                      </Text>
                      <Text style={[styles.maLegendItem, { color: effectiveTheme.neonCyan }]}>
                        MA14: {activeMA14 ? formatQuotePrice(activeMA14) : '—'}
                      </Text>
                      <Text style={[styles.maLegendItem, { color: '#A855F7' }]}>
                        MA28: {activeMA28 ? formatQuotePrice(activeMA28) : '—'}
                      </Text>
                    </View>
                  )}

                  <View style={styles.ohlcRow}>
                    <View style={styles.ohlcLeft}>
                      {scrubIndex !== null && activeCandle ? (
                        <TouchableOpacity
                          onPress={() => setScrubIndex(null)}
                          style={styles.clearScrubBtn}
                        >
                          <Text style={styles.clearScrubText}>
                            {formatTimestamp(activeCandle.timestamp)} • Clear ×
                          </Text>
                        </TouchableOpacity>
                      ) : (
                        <View style={styles.timeCaptionSlot}>
                          <Text style={styles.timeCaption} numberOfLines={1}>
                            {activeCandle ? formatTimestamp(activeCandle.timestamp) : '—'}
                          </Text>
                        </View>
                      )}

                      {activeCandle ? (
                        chartMode === 'candles' ? (
                          <View style={styles.ohlcValues}>
                            <Text style={styles.ohlcText}>
                              O <Text style={styles.ohlcStrong}>{formatQuotePrice(activeCandle.open)}</Text>
                            </Text>
                            <Text style={styles.ohlcText}>
                              H <Text style={[styles.ohlcStrong, { color: effectiveTheme.neonGreen }]}>{formatQuotePrice(activeCandle.high)}</Text>
                            </Text>
                            <Text style={styles.ohlcText}>
                              L <Text style={[styles.ohlcStrong, { color: '#FF5C7A' }]}>{formatQuotePrice(activeCandle.low)}</Text>
                            </Text>
                            <Text style={styles.ohlcText}>
                              C <Text style={styles.ohlcStrong}>{formatQuotePrice(activeCandle.close)}</Text>
                            </Text>
                          </View>
                        ) : (
                          <Text style={styles.ohlcText}>
                            {scrubIndex !== null ? 'Scrubbed: ' : 'Close: '}
                            <Text style={styles.ohlcStrong}>{formatQuotePrice(activeCandle.close)}</Text>
                          </Text>
                        )
                      ) : (
                        <Text style={styles.ohlcText}>—</Text>
                      )}
                    </View>

                    {candleSource ? (
                      <Text style={styles.sourceBadge}>{candleSource}</Text>
                    ) : null}
                  </View>

                  {renderChartCanvas()}

                  {hasVolume && visibleCandles.length > 0 && (
                    <View style={styles.volWindowCard}>
                      <View style={styles.volWindowHeader}>
                        <Text style={styles.volWindowTitle}>
                          {timeframe} Volume Window ({visibleCandles.length} bars)
                        </Text>
                        <Text style={styles.volWindowTotal}>
                          {formatVolume(totalWindowVol)} {selectedToken.symbol}
                        </Text>
                      </View>

                      <View style={styles.volBiasBar}>
                        <View
                          style={[
                            styles.volBiasBull,
                            {
                              flex: Math.max(4, bullVolPct),
                              backgroundColor: effectiveTheme.neonGreen,
                            },
                          ]}
                        />
                        <View
                          style={[
                            styles.volBiasBear,
                            {
                              flex: Math.max(4, bearVolPct),
                              backgroundColor: '#FF5C7A',
                            },
                          ]}
                        />
                      </View>

                      <View style={styles.volBiasLabels}>
                        <Text
                          style={[
                            styles.volBiasText,
                            { color: effectiveTheme.neonGreen },
                          ]}
                        >
                          Buy Vol {bullVolPct}%
                        </Text>
                        <Text style={styles.volBiasText}>
                          Avg {formatVolume(avgVol)} • Peak {formatVolume(maxVol)}
                        </Text>
                        <Text style={[styles.volBiasText, { color: '#FF5C7A' }]}>
                          Sell Vol {bearVolPct}%
                        </Text>
                      </View>
                    </View>
                  )}
                </ScrollView>
              )}

              {!isLandscapeFull && (
                <View style={styles.fsFooter}>
                  <TouchableOpacity
                    style={styles.buyBtn}
                    onPress={() =>
                      navigateFromChart({
                        pathname: '/buy',
                        params: { coin: selectedToken.symbol },
                      })
                    }
                  >
                    <Text style={styles.buyBtnText}>Buy {selectedToken.symbol}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.sellBtn}
                    onPress={() =>
                      navigateFromChart({
                        pathname: '/offramp',
                        params: { coin: selectedToken.symbol },
                      })
                    }
                  >
                    <Text style={styles.sellBtnText}>Sell {selectedToken.symbol}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.swapBtn}
                    onPress={() => navigateFromChart('/(tabs)/two')}
                  >
                    <ArrowLeftRight size={15} color={effectiveTheme.textPrimary} />
                  </TouchableOpacity>
                </View>
              )}
            </>
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

function createStyles(t: AppTheme, scheme: 'light' | 'dark') {
  const isDark = scheme === 'dark';
  const upBadgeBg = isDark ? '#07291E' : '#DCFCE7';
  const downBadgeBg = isDark ? '#2D0F19' : '#FFE4E6';
  const sellBg = isDark ? '#2D0F19' : '#FFE4E6';
  const axisPillBg = isDark ? 'rgba(11, 20, 32, 0.78)' : 'rgba(255, 255, 255, 0.88)';
  const watermarkColor = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(9, 17, 27, 0.05)';

  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 16, paddingBottom: 40 },
    headerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 16,
    },
    title: { color: t.textPrimary, fontSize: 22, fontWeight: '900' },
    fxRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
    subtitle: { color: t.neonCyan, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
    refreshBtn: {
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: t.card,
      borderWidth: 1,
      borderColor: t.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    marketCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: t.card,
      borderRadius: 18,
      padding: 14,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 10,
    },
    leftCol: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
    symbolText: { color: t.textPrimary, fontSize: 15, fontWeight: '900' },
    nameText: { color: t.textSecondary, fontSize: 11, marginTop: 2 },
    chartCol: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    rightCol: { flex: 1.1, alignItems: 'flex-end' },
    usdText: { color: t.textPrimary, fontSize: 14, fontWeight: '900' },
    ngnText: { color: t.textSecondary, fontSize: 11, marginTop: 2 },
    changeBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: 8,
      marginTop: 4,
    },
    changeBadgeUp: { backgroundColor: upBadgeBg },
    changeBadgeDown: { backgroundColor: downBadgeBg },
    changeText: { fontSize: 11, fontWeight: '800' },

    fullScreen: { flex: 1, backgroundColor: t.bg },
    fsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: t.border,
      backgroundColor: t.card,
      gap: 8,
    },
    landscapeHeader: {
      paddingHorizontal: 8,
      paddingVertical: 5,
      gap: 6,
    },
    headerRightGroup: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
    currencyToggle: {
      paddingHorizontal: 9,
      paddingVertical: 6,
      borderRadius: 10,
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.border,
    },
    currencyToggleText: { color: t.neonCyan, fontSize: 11, fontWeight: '900' },
    closeBtn: {
      width: 32,
      height: 32,
      borderRadius: 10,
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    fsScroll: { padding: 14, paddingBottom: 24 },
    modalTitle: { color: t.textPrimary, fontSize: 14, fontWeight: '900' },
    modalSub: { color: t.textSecondary, fontSize: 11, marginTop: 1 },

    heroStatsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      marginBottom: 10,
    },
    heroLeft: { flex: 1.2 },
    heroPrice: { fontSize: 28, fontWeight: '900', letterSpacing: -0.5 },
    heroSubRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
    heroSecondary: { color: t.textSecondary, fontSize: 12, fontWeight: '700' },
    heroPct: { fontSize: 12, fontWeight: '900' },

    heroRightStats: {
      flex: 1,
      gap: 3,
      backgroundColor: t.card,
      padding: 8,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: t.border,
    },
    miniStatLine: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 6,
    },
    miniStatLabel: { color: t.textSecondary, fontSize: 10, fontWeight: '700' },
    miniStatVal: { color: t.textPrimary, fontSize: 10, fontWeight: '800' },

    tfScrollRow: { gap: 4, paddingBottom: 8 },
    tfBtn: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 7,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    tfBtnActive: { backgroundColor: t.cardElevated, borderColor: t.neonCyan },
    tfText: { color: t.textSecondary, fontSize: 11, fontWeight: '800' },
    tfTextActive: { color: t.neonCyan },

    modeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: 8,
    },
    rightControls: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    maChip: {
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: 7,
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.border,
    },
    maChipActive: { borderColor: '#F59E0B' },
    maChipText: { color: t.textSecondary, fontSize: 10, fontWeight: '900' },
    maChipTextActive: { color: '#F59E0B' },

    segmentedGroup: {
      flexDirection: 'row',
      backgroundColor: t.cardElevated,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: t.border,
      padding: 2,
    },
    segBtn: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7 },
    segBtnActive: { backgroundColor: t.neonGreen },
    segBtnText: { color: t.textSecondary, fontSize: 10, fontWeight: '800' },
    segBtnTextActive: { color: t.darkTextOnNeon },

    zoomControls: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: t.cardElevated,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: t.border,
      overflow: 'hidden',
    },
    zoomBtn: {
      paddingHorizontal: 7,
      paddingVertical: 4,
      alignItems: 'center',
      justifyContent: 'center',
    },
    zoomResetBtn: {
      paddingHorizontal: 6,
      paddingVertical: 4,
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderColor: t.border,
    },
    zoomResetText: {
      color: t.neonCyan,
      fontSize: 10,
      fontWeight: '900',
    },

    expandBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: 9,
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.neonCyan,
    },
    expandBtnText: { color: t.neonCyan, fontSize: 10, fontWeight: '900' },

    maLegendRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 6,
    },
    maLegendItem: { fontSize: 10, fontWeight: '800' },

    ohlcRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 24,
      gap: 6,
      marginBottom: 8,
    },
    ohlcLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
      gap: 7,
    },
    timeCaptionSlot: {
      minWidth: 44,
    },
    timeCaption: { color: t.textSecondary, fontSize: 10, fontWeight: '800' },
    clearScrubBtn: {
      backgroundColor: t.cardElevated,
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: t.neonCyan,
    },
    clearScrubText: { color: t.neonCyan, fontSize: 10, fontWeight: '800' },
    ohlcValues: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, flex: 1 },
    ohlcText: { color: t.textSecondary, fontSize: 10, fontWeight: '700' },
    ohlcStrong: { color: t.textPrimary, fontWeight: '800' },
    sourceBadge: { color: t.neonCyan, fontSize: 10, fontWeight: '800' },

    chartCard: {
      backgroundColor: t.card,
      borderRadius: 18,
      padding: 10,
      borderWidth: 1,
      borderColor: t.border,
      width: '100%',
    },
    landscapeChartCard: {
      backgroundColor: t.bg,
      borderRadius: 0,
      borderWidth: 0,
      padding: 4,
    },
    canvasWrap: { width: '100%', position: 'relative' },
    watermarkWrap: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 0,
    },
    watermarkText: {
      color: watermarkColor,
      fontSize: 36,
      fontWeight: '900',
      letterSpacing: 8,
    },
    jumpLiveBtn: {
      position: 'absolute',
      bottom: 8,
      right: 8,
      zIndex: 4,
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.neonCyan,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 8,
    },
    jumpLiveText: {
      color: t.neonCyan,
      fontSize: 10,
      fontWeight: '900',
    },
    centerState: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      paddingHorizontal: 16,
    },
    stateText: { color: t.textSecondary, fontSize: 12, fontWeight: '700', textAlign: 'center' },
    retryBtn: {
      borderWidth: 1,
      borderColor: t.neonCyan,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    retryText: { color: t.neonCyan, fontSize: 12, fontWeight: '800' },
    axisRight: {
      position: 'absolute',
      top: 0,
      right: 0,
      left: 0,
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      paddingVertical: 4,
      zIndex: 2,
    },
    scrubPriceBadge: {
      position: 'absolute',
      right: 0,
      backgroundColor: t.neonCyan,
      paddingHorizontal: 5,
      paddingVertical: 2,
      borderRadius: 4,
      zIndex: 4,
    },
    scrubPriceText: {
      color: t.darkTextOnNeon,
      fontSize: 9.5,
      fontWeight: '900',
    },
    scrubTimeBadge: {
      position: 'absolute',
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.neonCyan,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 5,
      zIndex: 4,
    },
    scrubTimeText: {
      color: t.textPrimary,
      fontSize: 9.5,
      fontWeight: '800',
    },
    volAxisRight: {
      position: 'absolute',
      right: 0,
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      zIndex: 2,
    },
    boundText: {
      color: t.textSecondary,
      fontSize: 9,
      fontWeight: '700',
      backgroundColor: axisPillBg,
      paddingHorizontal: 4,
      paddingVertical: 1,
      borderRadius: 4,
    },
    timeAxisRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingTop: 4,
      paddingHorizontal: 2,
    },
    timeAxisTick: {
      color: t.textSecondary,
      fontSize: 9,
      fontWeight: '700',
    },
    volFooterRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 5,
      paddingTop: 5,
      borderTopWidth: 1,
      borderTopColor: t.border,
    },
    volMetricsGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 10,
    },
    volCaption: { color: t.textSecondary, fontSize: 10, fontWeight: '700' },
    volStrong: { color: t.textPrimary, fontWeight: '800' },
    windowSummaryRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 5,
      paddingTop: 5,
      borderTopWidth: 1,
      borderTopColor: t.border,
    },
    windowLabel: { color: t.textSecondary, fontSize: 10, fontWeight: '800' },
    windowReturn: { fontSize: 11, fontWeight: '900' },

    volWindowCard: {
      backgroundColor: t.card,
      borderRadius: 16,
      padding: 12,
      borderWidth: 1,
      borderColor: t.border,
      marginTop: 10,
    },
    volWindowHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 8,
    },
    volWindowTitle: {
      color: t.textPrimary,
      fontSize: 12,
      fontWeight: '800',
    },
    volWindowTotal: {
      color: t.neonCyan,
      fontSize: 12,
      fontWeight: '900',
    },
    volBiasBar: {
      flexDirection: 'row',
      height: 7,
      borderRadius: 999,
      overflow: 'hidden',
      backgroundColor: t.cardElevated,
      gap: 2,
    },
    volBiasBull: {
      height: '100%',
      borderRadius: 999,
    },
    volBiasBear: {
      height: '100%',
      borderRadius: 999,
    },
    volBiasLabels: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 7,
      gap: 6,
    },
    volBiasText: {
      color: t.textSecondary,
      fontSize: 10,
      fontWeight: '800',
    },

    fsFooter: {
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderTopWidth: 1,
      borderTopColor: t.border,
      backgroundColor: t.card,
    },
    buyBtn: {
      flex: 1.3,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.neonGreen,
      borderRadius: 12,
      paddingVertical: 13,
    },
    buyBtnText: { color: t.darkTextOnNeon, fontSize: 13, fontWeight: '900' },
    sellBtn: {
      flex: 1.3,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: sellBg,
      borderWidth: 1,
      borderColor: '#FF5C7A',
      borderRadius: 12,
      paddingVertical: 13,
    },
    sellBtnText: { color: '#FF5C7A', fontSize: 13, fontWeight: '900' },
    swapBtn: {
      width: 48,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 12,
      paddingVertical: 13,
    },

    landscapeBody: {
      flex: 1,
      paddingHorizontal: 4,
      paddingBottom: 4,
      width: '100%',
    },
    landSubBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 4,
      paddingVertical: 3,
      gap: 8,
    },
    landSubLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 10,
      flex: 1,
    },
    landMaGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flexWrap: 'wrap',
    },
    landSpotPrice: {
      fontSize: 15,
      fontWeight: '900',
    },
    landTfRow: {
      gap: 2,
      alignItems: 'center',
      paddingHorizontal: 4,
    },
  });
}
