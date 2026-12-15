// File: app/chart/[symbol].tsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  X,
  ArrowLeftRight,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../_layout';
import {
  ChartMode,
  DARK_CHART_FALLBACK,
  LIGHT_CHART_FALLBACK,
  QuoteCurrency,
  TIMEFRAMES,
} from '../../constants/chartTheme';
import { CoinIcon } from '../../components/CoinIcon';
import { PairChartCanvas } from '../../components/PairChartCanvas';
import {
  CandlePoint,
  computeSimpleMovingAverage,
  marketSync,
  SyncedMarketToken,
  TimeframeKey,
} from '../../services/marketSync';
import { useAuth } from '../../services/authContext';
import {
  formatChartTimestamp,
  formatChartVolume,
  formatNgnPrice,
  formatQuoteValue,
  formatUsdPrice,
  lockDeviceOrientation,
} from '../../utils/chartMath';

export default function PairChartScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ symbol?: string; balance?: string }>();
  const { user } = useAuth();
  const { theme: appTheme, colorScheme: activeScheme } = useAppTheme();
  const { width: winW, height: winH } = useWindowDimensions();

  const effectiveTheme: AppTheme = useMemo(() => {
    const base = activeScheme === 'dark' ? DARK_CHART_FALLBACK : LIGHT_CHART_FALLBACK;
    return { ...base, ...appTheme };
  }, [activeScheme, appTheme]);

  const styles = useMemo(
    () => createStyles(effectiveTheme, activeScheme),
    [effectiveTheme, activeScheme]
  );

  const initialSnap = marketSync.getSnapshot();
  const [tokens, setTokens] = useState<SyncedMarketToken[]>(initialSnap.tokens);
  const [ngnRate, setNgnRate] = useState<number>(initialSnap.ngnRate);

  const [isLandscapeFull, setIsLandscapeFull] = useState<boolean>(false);
  const [chartMode, setChartMode] = useState<ChartMode>('candles');
  const [showMA, setShowMA] = useState<boolean>(true);
  const [timeframe, setTimeframe] = useState<TimeframeKey>('15m');
  const [quoteCurrency, setQuoteCurrency] = useState<QuoteCurrency>('USD');
  const [candles, setCandles] = useState<CandlePoint[]>([]);
  const [candleSource, setCandleSource] = useState<string | null>(null);
  const [chartLoading, setChartLoading] = useState<boolean>(true);
  const [chartError, setChartError] = useState<string | null>(null);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<number>(0);

  const formattedTag = user?.zcryptTag ? `@${user.zcryptTag.replace(/^@/, '')}` : '';
  const targetSymbol = (params.symbol || 'BTC').toUpperCase() as SyncedMarketToken['symbol'];

  const selectedToken = useMemo(() => {
    const found = tokens.find((t) => t.symbol === targetSymbol);
    if (!found) return null;
    const parsedBal = params.balance !== undefined ? Number(params.balance) : found.balance;
    return {
      ...found,
      balance: Number.isFinite(parsedBal) ? parsedBal : found.balance,
    };
  }, [tokens, targetSymbol, params.balance]);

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

          return {
            ...prev,
            ...incoming,
            usdPrice: validPrice,
            change24h: validChange,
          };
        });
      });

      if (typeof snap.ngnRate === 'number' && Number.isFinite(snap.ngnRate) && snap.ngnRate > 0) {
        setNgnRate(snap.ngnRate);
      }
    });

    marketSync.syncNow(false).catch(() => {});
    return unsubscribe;
  }, []);

  const exitLandscape = useCallback(() => {
    setIsLandscapeFull(false);
    lockDeviceOrientation('portrait').catch(() => {});
  }, []);

  const enterLandscape = useCallback(() => {
    setIsLandscapeFull(true);
    setScrubIndex(null);
    lockDeviceOrientation('landscape').catch(() => {});
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (isLandscapeFull) {
        lockDeviceOrientation('landscape').catch(() => {});
      } else {
        lockDeviceOrientation('portrait').catch(() => {});
      }
    }, [isLandscapeFull])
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
  }, [selectedToken?.usdPrice, ngnRate, quoteCurrency, targetSymbol]);

  useEffect(() => {
    loadLiveCandles(targetSymbol, timeframe, quoteCurrency, candles.length === 0);

    const poll = setInterval(() => {
      marketSync.syncNow(false).catch(() => {});
      loadLiveCandles(targetSymbol, timeframe, quoteCurrency, false);
    }, 10_000);

    return () => clearInterval(poll);
  }, [targetSymbol, timeframe, quoteCurrency, loadLiveCandles]);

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

  const activeIndex =
    scrubIndex !== null && visibleCandles[scrubIndex]
      ? scrubIndex
      : visibleCandles.length - 1;
  const activeCandle = activeIndex >= 0 ? visibleCandles[activeIndex] : null;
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

  const volumeSummary = useMemo(() => {
    let peakVol = 0;
    let sumVol = 0;
    let bullVol = 0;
    let bearVol = 0;
    let volBarsCount = 0;

    for (const c of visibleCandles) {
      if (typeof c.volume === 'number' && c.volume > 0) {
        sumVol += c.volume;
        volBarsCount += 1;
        if (c.volume > peakVol) peakVol = c.volume;
        if (c.close >= c.open) bullVol += c.volume;
        else bearVol += c.volume;
      }
    }

    const totalSideVol = bullVol + bearVol;
    const bullPct = totalSideVol > 0 ? Math.round((bullVol / totalSideVol) * 100) : 50;
    const bearPct = totalSideVol > 0 ? 100 - bullPct : 50;

    return {
      hasVolume: sumVol > 0,
      totalWindowVol: sumVol,
      avgVol: volBarsCount > 0 ? sumVol / volBarsCount : 0,
      maxVol: peakVol > 0 ? peakVol : 1,
      bullVolPct: bullPct,
      bearVolPct: bearPct,
    };
  }, [visibleCandles]);

  const handleCloseToMarkets = useCallback(() => {
    exitLandscape();
    router.back();
  }, [exitLandscape, router]);

  const spotUsd = selectedToken?.usdPrice ?? 0;
  const change24h = selectedToken?.change24h ?? 0;
  const displayName = selectedToken?.name ?? targetSymbol;
  const displayBalance = selectedToken?.balance ?? 0;

  const renderCanvas = () => (
    <PairChartCanvas
      symbol={targetSymbol}
      timeframe={timeframe}
      quoteCurrency={quoteCurrency}
      chartMode={chartMode}
      showMA={showMA}
      isLandscapeFull={isLandscapeFull}
      winW={winW}
      winH={winH}
      theme={effectiveTheme}
      colorScheme={activeScheme}
      candles={candles}
      visibleCandles={visibleCandles}
      ma7Series={ma7Series}
      ma14Series={ma14Series}
      ma28Series={ma28Series}
      chartLoading={chartLoading}
      chartError={chartError}
      trendColor={trendColor}
      zoomLevel={zoomLevel}
      panOffset={panOffset}
      maxPanOffset={maxPanOffset}
      scrubIndex={scrubIndex}
      onChangeZoom={setZoomLevel}
      onChangePanOffset={setPanOffset}
      onChangeScrubIndex={setScrubIndex}
      onRetry={() => loadLiveCandles(targetSymbol, timeframe, quoteCurrency, true)}
    />
  );

  return (
    <SafeAreaView
      style={styles.fullScreen}
      edges={isLandscapeFull ? ['left', 'right'] : ['top', 'bottom', 'left', 'right']}
    >
      <View style={[styles.fsHeader, isLandscapeFull && styles.landscapeHeader]}>
        <View style={styles.leftCol}>
          <CoinIcon symbol={targetSymbol} size={isLandscapeFull ? 24 : 36} />
          <View>
            <Text style={styles.modalTitle} numberOfLines={1}>
              {targetSymbol}/{quoteCurrency}
              {isLandscapeFull ? ` • ${timeframe}` : ''}
            </Text>
            {!isLandscapeFull && (
              <Text style={styles.modalSub} numberOfLines={1}>
                {displayName}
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
                <Text style={[styles.tfText, tf === timeframe && styles.tfTextActive]}>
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
              onPress={() => setQuoteCurrency((prev) => (prev === 'USD' ? 'NGN' : 'USD'))}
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

          <TouchableOpacity style={styles.closeBtn} onPress={handleCloseToMarkets}>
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
                  ? formatNgnPrice(spotUsd * ngnRate)
                  : formatUsdPrice(spotUsd)}
              </Text>
              {showMA && (
                <View style={styles.landMaGroup}>
                  <Text style={[styles.maLegendItem, { color: '#F59E0B' }]}>
                    MA7: {activeMA7 ? formatQuoteValue(activeMA7, quoteCurrency) : '—'}
                  </Text>
                  <Text style={[styles.maLegendItem, { color: effectiveTheme.neonCyan }]}>
                    MA14: {activeMA14 ? formatQuoteValue(activeMA14, quoteCurrency) : '—'}
                  </Text>
                  <Text style={[styles.maLegendItem, { color: '#A855F7' }]}>
                    MA28: {activeMA28 ? formatQuoteValue(activeMA28, quoteCurrency) : '—'}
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

          <View style={{ flex: 1, justifyContent: 'center' }}>{renderCanvas()}</View>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.fsScroll} scrollEnabled={zoomLevel <= 1}>
          <View style={styles.heroStatsRow}>
            <View style={styles.heroLeft}>
              <Text
                style={[
                  styles.heroPrice,
                  { color: change24h >= 0 ? effectiveTheme.neonGreen : '#FF5C7A' },
                ]}
              >
                {quoteCurrency === 'NGN'
                  ? formatNgnPrice(spotUsd * ngnRate)
                  : formatUsdPrice(spotUsd)}
              </Text>
              <View style={styles.heroSubRow}>
                <Text style={styles.heroSecondary}>
                  {quoteCurrency === 'NGN'
                    ? `≈ ${formatUsdPrice(spotUsd)}`
                    : `≈ ${formatNgnPrice(spotUsd * ngnRate)}`}
                </Text>
                <Text
                  style={[
                    styles.heroPct,
                    { color: change24h >= 0 ? effectiveTheme.neonGreen : '#FF5C7A' },
                  ]}
                >
                  {spotUsd > 0
                    ? `${change24h >= 0 ? '+' : ''}${change24h.toFixed(2)}%`
                    : '—'}
                </Text>
              </View>
            </View>

            <View style={styles.heroRightStats}>
              <View style={styles.miniStatLine}>
                <Text style={styles.miniStatLabel}>24h High</Text>
                <Text style={styles.miniStatVal}>
                  {formatUsdPrice(selectedToken?.high24h ?? 0)}
                </Text>
              </View>
              <View style={styles.miniStatLine}>
                <Text style={styles.miniStatLabel}>24h Low</Text>
                <Text style={styles.miniStatVal}>
                  {formatUsdPrice(selectedToken?.low24h ?? 0)}
                </Text>
              </View>
              <View style={styles.miniStatLine}>
                <Text style={styles.miniStatLabel}>Balance</Text>
                <Text style={styles.miniStatVal}>
                  {displayBalance} {targetSymbol}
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
                  <Text style={[styles.tfText, active && styles.tfTextActive]}>{tf}</Text>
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
                <Text style={[styles.maChipText, showMA && styles.maChipTextActive]}>MA</Text>
              </TouchableOpacity>

              <View style={styles.segmentedGroup}>
                <TouchableOpacity
                  style={[styles.segBtn, chartMode === 'candles' && styles.segBtnActive]}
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
                  style={[styles.segBtn, chartMode === 'line' && styles.segBtnActive]}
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
                MA7: {activeMA7 ? formatQuoteValue(activeMA7, quoteCurrency) : '—'}
              </Text>
              <Text style={[styles.maLegendItem, { color: effectiveTheme.neonCyan }]}>
                MA14: {activeMA14 ? formatQuoteValue(activeMA14, quoteCurrency) : '—'}
              </Text>
              <Text style={[styles.maLegendItem, { color: '#A855F7' }]}>
                MA28: {activeMA28 ? formatQuoteValue(activeMA28, quoteCurrency) : '—'}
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
                    {formatChartTimestamp(activeCandle.timestamp, timeframe)} • Clear ×
                  </Text>
                </TouchableOpacity>
              ) : (
                <View style={styles.timeCaptionSlot}>
                  <Text style={styles.timeCaption} numberOfLines={1}>
                    {activeCandle
                      ? formatChartTimestamp(activeCandle.timestamp, timeframe)
                      : '—'}
                  </Text>
                </View>
              )}

              {activeCandle ? (
                chartMode === 'candles' ? (
                  <View style={styles.ohlcValues}>
                    <Text style={styles.ohlcText}>
                      O{' '}
                      <Text style={styles.ohlcStrong}>
                        {formatQuoteValue(activeCandle.open, quoteCurrency)}
                      </Text>
                    </Text>
                    <Text style={styles.ohlcText}>
                      H{' '}
                      <Text style={[styles.ohlcStrong, { color: effectiveTheme.neonGreen }]}>
                        {formatQuoteValue(activeCandle.high, quoteCurrency)}
                      </Text>
                    </Text>
                    <Text style={styles.ohlcText}>
                      L{' '}
                      <Text style={[styles.ohlcStrong, { color: '#FF5C7A' }]}>
                        {formatQuoteValue(activeCandle.low, quoteCurrency)}
                      </Text>
                    </Text>
                    <Text style={styles.ohlcText}>
                      C{' '}
                      <Text style={styles.ohlcStrong}>
                        {formatQuoteValue(activeCandle.close, quoteCurrency)}
                      </Text>
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.ohlcText}>
                    {scrubIndex !== null ? 'Scrubbed: ' : 'Close: '}
                    <Text style={styles.ohlcStrong}>
                      {formatQuoteValue(activeCandle.close, quoteCurrency)}
                    </Text>
                  </Text>
                )
              ) : (
                <Text style={styles.ohlcText}>—</Text>
              )}
            </View>

            {candleSource ? <Text style={styles.sourceBadge}>{candleSource}</Text> : null}
          </View>

          {renderCanvas()}

          {volumeSummary.hasVolume && visibleCandles.length > 0 && (
            <View style={styles.volWindowCard}>
              <View style={styles.volWindowHeader}>
                <Text style={styles.volWindowTitle}>
                  {timeframe} Volume Window ({visibleCandles.length} bars)
                </Text>
                <Text style={styles.volWindowTotal}>
                  {formatChartVolume(volumeSummary.totalWindowVol)} {targetSymbol}
                </Text>
              </View>

              <View style={styles.volBiasBar}>
                <View
                  style={[
                    styles.volBiasBull,
                    {
                      flex: Math.max(4, volumeSummary.bullVolPct),
                      backgroundColor: effectiveTheme.neonGreen,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.volBiasBear,
                    {
                      flex: Math.max(4, volumeSummary.bearVolPct),
                      backgroundColor: '#FF5C7A',
                    },
                  ]}
                />
              </View>

              <View style={styles.volBiasLabels}>
                <Text style={[styles.volBiasText, { color: effectiveTheme.neonGreen }]}>
                  Buy Vol {volumeSummary.bullVolPct}%
                </Text>
                <Text style={styles.volBiasText}>
                  Avg {formatChartVolume(volumeSummary.avgVol)} • Peak{' '}
                  {formatChartVolume(volumeSummary.maxVol)}
                </Text>
                <Text style={[styles.volBiasText, { color: '#FF5C7A' }]}>
                  Sell Vol {volumeSummary.bearVolPct}%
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
              router.push({
                pathname: '/buy',
                params: { coin: targetSymbol },
              })
            }
          >
            <Text style={styles.buyBtnText}>Buy {targetSymbol}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.sellBtn}
            onPress={() =>
              router.push({
                pathname: '/offramp',
                params: { coin: targetSymbol },
              })
            }
          >
            <Text style={styles.sellBtnText}>Sell {targetSymbol}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.swapBtn}
            onPress={() =>
              router.push({
                pathname: '/(tabs)/two',
                params: { from: targetSymbol },
              })
            }
          >
            <ArrowLeftRight size={15} color={effectiveTheme.textPrimary} />
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}

function createStyles(t: AppTheme, scheme: 'light' | 'dark') {
  const sellBg = scheme === 'dark' ? '#2D0F19' : '#FFE4E6';

  return StyleSheet.create({
    fullScreen: { flex: 1, backgroundColor: t.bg },
    leftCol: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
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
