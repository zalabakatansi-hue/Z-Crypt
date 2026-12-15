import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
  PlusCircle,
  Landmark,
  ArrowLeftRight,
} from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../_layout';
import { CoinIcon } from '../../components/CoinIcon';
import { SparklineChart } from '../../components/SparklineChart';
import {
  CandlePoint,
  marketSync,
  SyncedMarketToken,
  TimeframeKey,
} from '../../services/marketSync';
import { useAuth } from '../../services/authContext';

type ChartMode = 'candles' | 'line';
type QuoteCurrency = 'USD' | 'NGN';

const TIMEFRAMES: TimeframeKey[] = ['1H', '1D', '7D', '1M', '1Y'];

export default function MarketsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { theme, colorScheme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);

  const initialSnap = marketSync.getSnapshot();
  const [tokens, setTokens] = useState<SyncedMarketToken[]>(initialSnap.tokens);
  const [ngnRate, setNgnRate] = useState<number>(initialSnap.ngnRate);
  const [refreshing, setRefreshing] = useState<boolean>(initialSnap.isSyncing);
  const [isLive, setIsLive] = useState<boolean>(initialSnap.isLive);

  const [selectedSymbol, setSelectedSymbol] = useState<SyncedMarketToken['symbol'] | null>(null);
  const [chartMode, setChartMode] = useState<ChartMode>('candles');
  const [timeframe, setTimeframe] = useState<TimeframeKey>('1D');
  const [quoteCurrency, setQuoteCurrency] = useState<QuoteCurrency>('USD');
  const [candles, setCandles] = useState<CandlePoint[]>([]);
  const [candleSource, setCandleSource] = useState<string | null>(null);
  const [chartLoading, setChartLoading] = useState<boolean>(false);
  const [chartError, setChartError] = useState<string | null>(null);
  const [chartWidth, setChartWidth] = useState<number>(320);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);

  const formattedTag = user?.zcryptTag ? `@${user.zcryptTag.replace(/^@/, '')}` : '';

  const selectedToken = useMemo(
    () => tokens.find((t) => t.symbol === selectedSymbol) ?? null,
    [tokens, selectedSymbol]
  );

  useEffect(() => {
    const unsubscribe = marketSync.subscribe((snap) => {
      setTokens(snap.tokens);
      setNgnRate(snap.ngnRate);
      setIsLive(snap.isLive);
      setRefreshing(snap.isSyncing);
    });

    marketSync.syncNow(false).catch(() => {});
    return unsubscribe;
  }, []);

  useFocusEffect(
    useCallback(() => {
      marketSync.syncNow(false).catch(() => {});
    }, [])
  );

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
        if (!candles.length) {
          setChartError(err?.message || `No live chart data available for ${sym}`);
        }
      } finally {
        if (showSpinner) {
          setChartLoading(false);
        }
      }
    },
    [candles.length]
  );

  // Reflect latest live spot tick into the active candle when tokens/ngnRate update
  useEffect(() => {
    if (!selectedToken || !candles.length) return;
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
      setScrubIndex(null);
      return;
    }

    loadLiveCandles(selectedSymbol, timeframe, quoteCurrency, true);

    const poll = setInterval(() => {
      marketSync.syncNow(false).catch(() => {});
      loadLiveCandles(selectedSymbol, timeframe, quoteCurrency, false);
    }, 15_000);

    return () => clearInterval(poll);
  }, [selectedSymbol, timeframe, quoteCurrency, loadLiveCandles]);

  const handleOpenToken = (token: SyncedMarketToken) => {
    setScrubIndex(null);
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

  const formatUsd = (val: number) => {
    if (val >= 100) {
      return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    if (val >= 1) {
      return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
    }
    return `$${val.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 })}`;
  };

  const formatNgn = (val: number) =>
    `₦${val.toLocaleString('en-NG', {
      minimumFractionDigits: val < 100 ? 2 : 0,
      maximumFractionDigits: val < 100 ? 2 : 0,
    })}`;

  const formatQuotePrice = (val: number) =>
    quoteCurrency === 'NGN' ? formatNgn(val) : formatUsd(val);

  const formatTimestamp = (ts?: number) => {
    if (!ts) return '';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    if (timeframe === '1H' || timeframe === '1D') {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const chartHeight = 320;
  const padTop = 18;
  const padBottom = 20;
  const usableChartH = chartHeight - padTop - padBottom;

  const { minPrice, maxPrice, midPrice, stepX } = useMemo(() => {
    if (!candles.length) {
      return { minPrice: 0, maxPrice: 1, midPrice: 0.5, stepX: 1 };
    }

    let lo = Infinity;
    let hi = -Infinity;
    for (const c of candles) {
      if (chartMode === 'line') {
        lo = Math.min(lo, c.close);
        hi = Math.max(hi, c.close);
      } else {
        lo = Math.min(lo, c.low);
        hi = Math.max(hi, c.high);
      }
    }

    if (lo === hi) {
      lo *= 0.99;
      hi *= 1.01;
    }

    const pad = (hi - lo) * 0.04;
    const paddedLo = Math.max(0, lo - pad);
    const paddedHi = hi + pad;

    return {
      minPrice: paddedLo,
      maxPrice: paddedHi,
      midPrice: (paddedLo + paddedHi) / 2,
      stepX: chartWidth / Math.max(1, candles.length),
    };
  }, [candles, chartMode, chartWidth]);

  const toY = (price: number) => {
    const ratio = (price - minPrice) / (maxPrice - minPrice || 1);
    return padTop + (1 - ratio) * usableChartH;
  };

  const updateScrubFromX = (xPos: number) => {
    if (!candles.length || stepX <= 0) return;
    const clamped = Math.max(0, Math.min(chartWidth - 1, xPos));
    const idx = Math.min(candles.length - 1, Math.max(0, Math.floor(clamped / stepX)));
    setScrubIndex(idx);
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => updateScrubFromX(evt.nativeEvent.locationX),
        onPanResponderMove: (evt) => updateScrubFromX(evt.nativeEvent.locationX),
        onPanResponderTerminationRequest: () => false,
      }),
    [candles.length, stepX, chartWidth]
  );

  const activeCandle =
    scrubIndex !== null && candles[scrubIndex]
      ? candles[scrubIndex]
      : candles[candles.length - 1] || null;

  const isTrendPositive = useMemo(() => {
    if (candles.length < 2) {
      return (selectedToken?.change24h ?? 0) >= 0;
    }
    return candles[candles.length - 1].close >= candles[0].open;
  }, [candles, selectedToken]);

  const trendColor = isTrendPositive ? theme.neonGreen : '#FF5C7A';

  const { linePath, areaPath } = useMemo(() => {
    if (!candles.length) return { linePath: '', areaPath: '' };
    const pts = candles.map((c, idx) => {
      const x = idx * stepX + stepX / 2;
      const y = toY(c.close);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const dLine = `M ${pts.join(' L ')}`;
    const firstX = (stepX / 2).toFixed(1);
    const lastX = ((candles.length - 1) * stepX + stepX / 2).toFixed(1);
    const baseY = (padTop + usableChartH).toFixed(1);
    const dArea = `${dLine} L ${lastX},${baseY} L ${firstX},${baseY} Z`;
    return { linePath: dLine, areaPath: dArea };
  }, [candles, stepX, minPrice, maxPrice, usableChartH]);

  const candleWidth = Math.max(2.5, Math.min(13, stepX * 0.65));
  const scrubX = scrubIndex !== null ? scrubIndex * stepX + stepX / 2 : null;
  const scrubY = activeCandle ? toY(activeCandle.close) : null;

  const handleChartLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 0 && w !== chartWidth) {
      setChartWidth(w);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleManualRefresh}
            tintColor={theme.neonGreen}
          />
        }
      >
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>Live Markets</Text>
            <View style={styles.fxRow}>
              <CoinIcon symbol="NGN" size={16} />
              <Text style={styles.subtitle}>
                $1 = ₦{ngnRate.toLocaleString('en-NG')} • {isLive ? 'LIVE 7D CHARTS' : 'SYNCING'}
              </Text>
            </View>
          </View>

          <TouchableOpacity style={styles.refreshBtn} onPress={handleManualRefresh}>
            <RefreshCw size={16} color={theme.neonCyan} />
          </TouchableOpacity>
        </View>

        {tokens.map((token) => {
          const isUp = token.change24h >= 0;
          const ngnPrice = token.usdPrice * ngnRate;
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
                    isUp ? styles.changeBadgeUp : styles.changeBadgeDown,
                  ]}
                >
                  {isUp ? (
                    <TrendingUp size={11} color={theme.neonGreen} />
                  ) : (
                    <TrendingDown size={11} color="#FF5C7A" />
                  )}
                  <Text
                    style={[
                      styles.changeText,
                      { color: isUp ? theme.neonGreen : '#FF5C7A' },
                    ]}
                  >
                    {isUp ? '+' : ''}
                    {token.change24h.toFixed(2)}%
                  </Text>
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
        onRequestClose={() => setSelectedSymbol(null)}
      >
        <SafeAreaView style={styles.fullScreen}>
          {selectedToken && (
            <>
              <View style={styles.fsHeader}>
                <View style={styles.leftCol}>
                  <CoinIcon symbol={selectedToken.symbol} size={40} />
                  <View>
                    <Text style={styles.modalTitle}>
                      {selectedToken.name} ({selectedToken.symbol})
                    </Text>
                    <Text style={styles.modalSub}>
                      {formattedTag ? `${formattedTag} • ` : ''}
                      {selectedToken.network} • Bal: {selectedToken.balance} {selectedToken.symbol}
                    </Text>
                  </View>
                </View>

                <View style={styles.headerRightGroup}>
                  <TouchableOpacity
                    style={styles.currencyToggle}
                    onPress={() =>
                      setQuoteCurrency((prev) => (prev === 'USD' ? 'NGN' : 'USD'))
                    }
                  >
                    <Text style={styles.currencyToggleText}>{quoteCurrency}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.closeBtn}
                    onPress={() => setSelectedSymbol(null)}
                  >
                    <X size={20} color={theme.textPrimary} />
                  </TouchableOpacity>
                </View>
              </View>

              <ScrollView contentContainerStyle={styles.fsScroll}>
                <View style={styles.modalPriceRow}>
                  <View>
                    <Text style={styles.modalUsd}>{formatUsd(selectedToken.usdPrice)}</Text>
                    <Text style={styles.modalNgn}>
                      {formatNgn(selectedToken.usdPrice * ngnRate)}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.heroChangePill,
                      selectedToken.change24h >= 0
                        ? styles.changeBadgeUp
                        : styles.changeBadgeDown,
                    ]}
                  >
                    {selectedToken.change24h >= 0 ? (
                      <TrendingUp size={13} color={theme.neonGreen} />
                    ) : (
                      <TrendingDown size={13} color="#FF5C7A" />
                    )}
                    <Text
                      style={[
                        styles.heroChangeText,
                        { color: selectedToken.change24h >= 0 ? theme.neonGreen : '#FF5C7A' },
                      ]}
                    >
                      {selectedToken.change24h >= 0 ? '+' : ''}
                      {selectedToken.change24h.toFixed(2)}%
                    </Text>
                  </View>
                </View>

                <View style={styles.chartCard}>
                  <View style={styles.chartToolbar}>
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

                    <View style={styles.tfRow}>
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
                    </View>
                  </View>

                  <View style={styles.ohlcRow}>
                    {activeCandle ? (
                      <View style={styles.ohlcLeft}>
                        {scrubIndex !== null ? (
                          <TouchableOpacity
                            onPress={() => setScrubIndex(null)}
                            style={styles.clearScrubBtn}
                          >
                            <Text style={styles.clearScrubText}>
                              {formatTimestamp(activeCandle.timestamp)} • Reset
                            </Text>
                          </TouchableOpacity>
                        ) : (
                          <Text style={styles.timeCaption}>
                            {formatTimestamp(activeCandle.timestamp)}
                          </Text>
                        )}

                        {chartMode === 'candles' ? (
                          <View style={styles.ohlcValues}>
                            <Text style={styles.ohlcText}>
                              O <Text style={styles.ohlcStrong}>{formatQuotePrice(activeCandle.open)}</Text>
                            </Text>
                            <Text style={styles.ohlcText}>
                              H <Text style={[styles.ohlcStrong, { color: theme.neonGreen }]}>{formatQuotePrice(activeCandle.high)}</Text>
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
                            {scrubIndex !== null ? 'Scrubbed: ' : 'Latest: '}
                            <Text style={styles.ohlcStrong}>{formatQuotePrice(activeCandle.close)}</Text>
                          </Text>
                        )}
                      </View>
                    ) : (
                      <Text style={styles.ohlcText}>—</Text>
                    )}

                    {candleSource ? (
                      <Text style={styles.sourceBadge}>{candleSource}</Text>
                    ) : null}
                  </View>

                  <View
                    style={[styles.canvasWrap, { height: chartHeight }]}
                    onLayout={handleChartLayout}
                    {...panResponder.panHandlers}
                  >
                    {chartLoading ? (
                      <View style={styles.centerState}>
                        <ActivityIndicator size="small" color={theme.neonGreen} />
                        <Text style={styles.stateText}>
                          Fetching live {selectedToken.symbol} {timeframe} candles...
                        </Text>
                      </View>
                    ) : chartError || !candles.length ? (
                      <View style={styles.centerState}>
                        <Text style={styles.stateText}>
                          {chartError || 'No live candle feed available right now.'}
                        </Text>
                        <TouchableOpacity
                          style={styles.retryBtn}
                          onPress={() =>
                            loadLiveCandles(selectedToken.symbol, timeframe, quoteCurrency, true)
                          }
                        >
                          <Text style={styles.retryText}>Retry Live Feed</Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <>
                        <Svg width={chartWidth} height={chartHeight}>
                          <Defs>
                            <LinearGradient id="zcryptFullArea" x1="0" y1="0" x2="0" y2="1">
                              <Stop offset="0%" stopColor={trendColor} stopOpacity="0.28" />
                              <Stop offset="100%" stopColor={trendColor} stopOpacity="0.01" />
                            </LinearGradient>
                          </Defs>

                          <Line
                            x1={0}
                            y1={padTop}
                            x2={chartWidth}
                            y2={padTop}
                            stroke={theme.border}
                            strokeDasharray="4 4"
                            strokeWidth={1}
                          />
                          <Line
                            x1={0}
                            y1={padTop + usableChartH / 2}
                            x2={chartWidth}
                            y2={padTop + usableChartH / 2}
                            stroke={theme.border}
                            strokeDasharray="2 5"
                            strokeWidth={1}
                          />
                          <Line
                            x1={0}
                            y1={padTop + usableChartH}
                            x2={chartWidth}
                            y2={padTop + usableChartH}
                            stroke={theme.border}
                            strokeDasharray="4 4"
                            strokeWidth={1}
                          />

                          {chartMode === 'line' ? (
                            <>
                              <Path d={areaPath} fill="url(#zcryptFullArea)" />
                              <Path
                                d={linePath}
                                fill="none"
                                stroke={trendColor}
                                strokeWidth={2.5}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </>
                          ) : (
                            candles.map((c, idx) => {
                              const centerX = idx * stepX + stepX / 2;
                              const yHigh = toY(c.high);
                              const yLow = toY(c.low);
                              const yOpen = toY(c.open);
                              const yClose = toY(c.close);
                              const bullish = c.close >= c.open;
                              const color = bullish ? theme.neonGreen : '#FF5C7A';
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
                                    strokeWidth={1.5}
                                  />
                                  <Rect
                                    x={centerX - candleWidth / 2}
                                    y={bodyTop}
                                    width={candleWidth}
                                    height={bodyHeight}
                                    rx={1.5}
                                    fill={color}
                                  />
                                </React.Fragment>
                              );
                            })
                          )}

                          {scrubX !== null && scrubY !== null && (
                            <>
                              <Line
                                x1={scrubX}
                                y1={4}
                                x2={scrubX}
                                y2={chartHeight - 4}
                                stroke={theme.neonCyan}
                                strokeWidth={1.2}
                                strokeDasharray="3 3"
                              />
                              <Line
                                x1={0}
                                y1={scrubY}
                                x2={chartWidth}
                                y2={scrubY}
                                stroke={theme.neonCyan}
                                strokeWidth={1.2}
                                strokeDasharray="3 3"
                              />
                              <Circle
                                cx={scrubX}
                                cy={scrubY}
                                r={4.5}
                                fill={theme.neonCyan}
                                stroke={theme.card}
                                strokeWidth={1.5}
                              />
                            </>
                          )}
                        </Svg>

                        <View style={styles.axisRight} pointerEvents="none">
                          <Text style={styles.boundText}>{formatQuotePrice(maxPrice)}</Text>
                          <Text style={styles.boundText}>{formatQuotePrice(midPrice)}</Text>
                          <Text style={styles.boundText}>{formatQuotePrice(minPrice)}</Text>
                        </View>
                      </>
                    )}
                  </View>
                </View>

                <View style={styles.statsRow}>
                  <View style={styles.statBox}>
                    <Text style={styles.statLabel}>24H LOW</Text>
                    <Text style={styles.statValue}>{formatUsd(selectedToken.low24h)}</Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={styles.statLabel}>24H HIGH</Text>
                    <Text style={styles.statValue}>{formatUsd(selectedToken.high24h)}</Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={styles.statLabel}>24H CHANGE</Text>
                    <Text
                      style={[
                        styles.statValue,
                        { color: selectedToken.change24h >= 0 ? theme.neonGreen : '#FF5C7A' },
                      ]}
                    >
                      {selectedToken.change24h >= 0 ? '+' : ''}
                      {selectedToken.change24h.toFixed(2)}%
                    </Text>
                  </View>
                </View>
              </ScrollView>

              <View style={styles.fsFooter}>
                <TouchableOpacity
                  style={styles.buyBtn}
                  onPress={() => {
                    const coin = selectedToken.symbol;
                    setSelectedSymbol(null);
                    router.push({ pathname: '/buy', params: { coin } });
                  }}
                >
                  <PlusCircle size={15} color={theme.darkTextOnNeon} />
                  <Text style={styles.buyBtnText}>Buy {selectedToken.symbol}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.sellBtn}
                  onPress={() => {
                    const coin = selectedToken.symbol;
                    setSelectedSymbol(null);
                    router.push({ pathname: '/offramp', params: { coin } });
                  }}
                >
                  <Landmark size={15} color={theme.neonCyan} />
                  <Text style={styles.sellBtnText}>Sell</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.swapBtn}
                  onPress={() => {
                    setSelectedSymbol(null);
                    router.push('/(tabs)/two');
                  }}
                >
                  <ArrowLeftRight size={15} color={theme.textPrimary} />
                  <Text style={styles.swapBtnText}>Swap</Text>
                </TouchableOpacity>
              </View>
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
  const sellBg = isDark ? '#071F29' : '#E0F2FE';
  const axisPillBg = isDark ? 'rgba(11, 20, 32, 0.72)' : 'rgba(255, 255, 255, 0.82)';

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
    leftCol: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1.2 },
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
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: t.border,
      backgroundColor: t.card,
    },
    headerRightGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    currencyToggle: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 10,
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.border,
    },
    currencyToggleText: { color: t.neonCyan, fontSize: 11, fontWeight: '900' },
    closeBtn: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    fsScroll: { padding: 16, paddingBottom: 28 },
    modalTitle: { color: t.textPrimary, fontSize: 16, fontWeight: '900' },
    modalSub: { color: t.textSecondary, fontSize: 11, marginTop: 2 },
    modalPriceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14,
    },
    modalUsd: { color: t.textPrimary, fontSize: 30, fontWeight: '900' },
    modalNgn: { color: t.neonGreen, fontSize: 16, fontWeight: '800', marginTop: 2 },
    heroChangePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 12,
    },
    heroChangeText: { fontSize: 13, fontWeight: '900' },

    chartCard: {
      backgroundColor: t.card,
      borderRadius: 20,
      padding: 14,
      borderWidth: 1,
      borderColor: t.border,
    },
    chartToolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: 10,
    },
    segmentedGroup: {
      flexDirection: 'row',
      backgroundColor: t.cardElevated,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: t.border,
      padding: 2,
    },
    segBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
    segBtnActive: { backgroundColor: t.neonGreen },
    segBtnText: { color: t.textSecondary, fontSize: 11, fontWeight: '800' },
    segBtnTextActive: { color: t.darkTextOnNeon },
    tfRow: { flexDirection: 'row', gap: 4 },
    tfBtn: {
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    tfBtnActive: { backgroundColor: t.cardElevated, borderColor: t.neonCyan },
    tfText: { color: t.textSecondary, fontSize: 11, fontWeight: '800' },
    tfTextActive: { color: t.neonCyan },

    ohlcRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 6,
      marginBottom: 8,
    },
    ohlcLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 8,
    },
    timeCaption: { color: t.neonCyan, fontSize: 10, fontWeight: '800' },
    clearScrubBtn: {
      backgroundColor: t.cardElevated,
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: t.neonCyan,
    },
    clearScrubText: { color: t.neonCyan, fontSize: 10, fontWeight: '800' },
    ohlcValues: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    ohlcText: { color: t.textSecondary, fontSize: 11, fontWeight: '700' },
    ohlcStrong: { color: t.textPrimary, fontWeight: '800' },
    sourceBadge: { color: t.neonCyan, fontSize: 10, fontWeight: '800' },

    canvasWrap: { width: '100%', position: 'relative' },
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
      ...StyleSheet.absoluteFillObject,
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      paddingVertical: 4,
    },
    boundText: {
      color: t.textSecondary,
      fontSize: 10,
      fontWeight: '700',
      backgroundColor: axisPillBg,
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: 4,
    },

    statsRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
    statBox: {
      flex: 1,
      backgroundColor: t.card,
      borderRadius: 14,
      padding: 12,
      borderWidth: 1,
      borderColor: t.border,
    },
    statLabel: { color: t.textSecondary, fontSize: 10, fontWeight: '800' },
    statValue: { color: t.textPrimary, fontSize: 12, fontWeight: '800', marginTop: 4 },

    fsFooter: {
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderTopWidth: 1,
      borderTopColor: t.border,
      backgroundColor: t.card,
    },
    buyBtn: {
      flex: 1.4,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: t.neonGreen,
      borderRadius: 14,
      paddingVertical: 13,
    },
    buyBtnText: { color: t.darkTextOnNeon, fontSize: 13, fontWeight: '900' },
    sellBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      backgroundColor: sellBg,
      borderWidth: 1,
      borderColor: t.neonCyan,
      borderRadius: 14,
      paddingVertical: 13,
    },
    sellBtnText: { color: t.neonCyan, fontSize: 13, fontWeight: '900' },
    swapBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 14,
      paddingVertical: 13,
    },
    swapBtnText: { color: t.textPrimary, fontSize: 13, fontWeight: '800' },
  });
}
