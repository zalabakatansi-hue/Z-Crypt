// File: components/PairChartCanvas.tsx
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  LayoutChangeEvent,
  PanResponder,
} from 'react-native';
import Svg, {
  Defs,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Circle,
} from 'react-native-svg';
import { AppTheme } from '../constants/theme';
import { ChartMode, QuoteCurrency } from '../constants/chartTheme';
import { CandlePoint, TimeframeKey } from '../services/marketSync';
import {
  buildPolyline,
  formatChartTimestamp,
  formatChartVolume,
  formatQuoteValue,
} from '../utils/chartMath';

interface PairChartCanvasProps {
  symbol: string;
  timeframe: TimeframeKey;
  quoteCurrency: QuoteCurrency;
  chartMode: ChartMode;
  showMA: boolean;
  isLandscapeFull: boolean;
  winW: number;
  winH: number;
  theme: AppTheme;
  colorScheme: 'light' | 'dark';
  candles: CandlePoint[];
  visibleCandles: CandlePoint[];
  ma7Series: (number | null)[];
  ma14Series: (number | null)[];
  ma28Series: (number | null)[];
  chartLoading: boolean;
  chartError: string | null;
  trendColor: string;
  zoomLevel: number;
  panOffset: number;
  maxPanOffset: number;
  scrubIndex: number | null;
  onChangeZoom: (nextZoom: number) => void;
  onChangePanOffset: (nextOffset: number) => void;
  onChangeScrubIndex: (nextIdx: number | null) => void;
  onRetry: () => void;
}

export const PairChartCanvas: React.FC<PairChartCanvasProps> = ({
  symbol,
  timeframe,
  quoteCurrency,
  chartMode,
  showMA,
  isLandscapeFull,
  winW,
  winH,
  theme,
  colorScheme,
  candles,
  visibleCandles,
  ma7Series,
  ma14Series,
  ma28Series,
  chartLoading,
  chartError,
  trendColor,
  zoomLevel,
  panOffset,
  maxPanOffset,
  scrubIndex,
  onChangeZoom,
  onChangePanOffset,
  onChangeScrubIndex,
  onRetry,
}) => {
  const [chartWidth, setChartWidth] = useState<number>(320);

  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);
  const gridLineColor =
    colorScheme === 'dark'
      ? 'rgba(148, 163, 184, 0.14)'
      : 'rgba(15, 23, 42, 0.09)';

  const scrubIndexRef = useRef<number | null>(scrubIndex);
  useEffect(() => {
    scrubIndexRef.current = scrubIndex;
  }, [scrubIndex]);

  const pinchStartDistance = useRef<number | null>(null);
  const pinchStartZoom = useRef<number>(1);
  const panStartPageX = useRef<number | null>(null);
  const panStartOffset = useRef<number>(0);
  const didDragMove = useRef<boolean>(false);

  const mainHeight = isLandscapeFull ? Math.max(210, Math.min(winW, winH) - 112) : 200;
  const volHeight = isLandscapeFull ? 54 : 82;
  const totalChartHeight = mainHeight + volHeight;
  const padTop = 10;
  const usableMainH = mainHeight - padTop - 10;

  const {
    minPrice,
    maxPrice,
    q1Price,
    q2Price,
    q3Price,
    stepX,
    maxVol,
    totalWindowVol,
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
      };
    }

    let lo = Infinity;
    let hi = -Infinity;
    let peakVol = 0;
    let sumVol = 0;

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
        if (c.volume > peakVol) {
          peakVol = c.volume;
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

    return {
      minPrice: pLo,
      maxPrice: pHi,
      q1Price: pLo + span * 0.75,
      q2Price: pLo + span * 0.5,
      q3Price: pLo + span * 0.25,
      stepX: chartWidth / Math.max(1, visibleCandles.length),
      maxVol: peakVol > 0 ? peakVol : 1,
      totalWindowVol: sumVol,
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

  const toY = useCallback(
    (price: number) => {
      const ratio = (price - minPrice) / (maxPrice - minPrice || 1);
      return padTop + (1 - ratio) * usableMainH;
    },
    [minPrice, maxPrice, usableMainH]
  );

  const updateScrubFromX = useCallback(
    (xPos: number) => {
      if (!visibleCandles.length || stepX <= 0) return;
      const clamped = Math.max(0, Math.min(chartWidth - 1, xPos));
      const idx = Math.min(
        visibleCandles.length - 1,
        Math.max(0, Math.floor(clamped / stepX))
      );
      if (scrubIndexRef.current !== idx) {
        onChangeScrubIndex(idx);
      }
    },
    [visibleCandles.length, stepX, chartWidth, onChangeScrubIndex]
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
            onChangeScrubIndex(null);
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
              onChangeZoom(nextZoom);
              if (nextZoom <= 1.02) onChangePanOffset(0);
              onChangeScrubIndex(null);
            }
            return;
          }

          const currentPageX = evt.nativeEvent.pageX;
          const deltaPageX =
            panStartPageX.current !== null ? currentPageX - panStartPageX.current : 0;

          if (Math.abs(deltaPageX) > 4) {
            didDragMove.current = true;
          }

          if (
            zoomLevel > 1 &&
            panStartPageX.current !== null &&
            stepX > 0 &&
            Math.abs(deltaPageX) > 5
          ) {
            onChangeScrubIndex(null);
            const deltaBars = Math.round(deltaPageX / stepX);
            const nextOffset = Math.min(
              maxPanOffset,
              Math.max(0, panStartOffset.current + deltaBars)
            );
            onChangePanOffset(nextOffset);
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
              onChangeScrubIndex(null);
            } else if (tappedIdx !== null) {
              onChangeScrubIndex(tappedIdx);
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
      onChangeZoom,
      onChangePanOffset,
      onChangeScrubIndex,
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
    [ma7Series, stepX, toY]
  );
  const ma14Path = useMemo(
    () => buildPolyline(ma14Series, stepX, toY),
    [ma14Series, stepX, toY]
  );
  const ma28Path = useMemo(
    () => buildPolyline(ma28Series, stepX, toY),
    [ma28Series, stepX, toY]
  );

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
  }, [visibleCandles, stepX, toY, usableMainH]);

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

  return (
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
              onChangePanOffset(0);
              onChangeScrubIndex(null);
            }}
          >
            <Text style={styles.jumpLiveText}>Latest →</Text>
          </TouchableOpacity>
        )}

        {chartLoading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="small" color={theme.neonGreen} />
            <Text style={styles.stateText}>
              Loading live {symbol} {timeframe} market feed...
            </Text>
          </View>
        ) : chartError || !visibleCandles.length ? (
          <View style={styles.centerState}>
            <Text style={styles.stateText}>
              {chartError || 'Live chart feed unavailable.'}
            </Text>
            <TouchableOpacity style={styles.retryBtn} onPress={onRetry}>
              <Text style={styles.retryText}>Retry Live Feed</Text>
            </TouchableOpacity>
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
                    <Path d={ma14Path} fill="none" stroke={theme.neonCyan} strokeWidth={1.3} />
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
                stroke={theme.border}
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
                      fill={bullish ? theme.neonGreen : '#FF5C7A'}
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
                    stroke={theme.neonCyan}
                    strokeWidth={1.25}
                    strokeDasharray="3 3"
                  />
                  <Line
                    x1={0}
                    y1={scrubY}
                    x2={chartWidth}
                    y2={scrubY}
                    stroke={theme.neonCyan}
                    strokeWidth={1.25}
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

            <View style={[styles.axisRight, { height: mainHeight }]} pointerEvents="none">
              <Text style={styles.boundText}>{formatQuoteValue(maxPrice, quoteCurrency)}</Text>
              <Text style={styles.boundText}>{formatQuoteValue(q1Price, quoteCurrency)}</Text>
              <Text style={styles.boundText}>{formatQuoteValue(q2Price, quoteCurrency)}</Text>
              <Text style={styles.boundText}>{formatQuoteValue(q3Price, quoteCurrency)}</Text>
              <Text style={styles.boundText}>{formatQuoteValue(minPrice, quoteCurrency)}</Text>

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
                    {formatQuoteValue(activeCandle.close, quoteCurrency)}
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
                  {formatChartTimestamp(activeCandle.timestamp, timeframe)}
                </Text>
              </View>
            )}

            {hasVolume && (
              <View
                style={[
                  styles.volAxisRight,
                  { top: mainHeight + 4, height: volHeight - 8 },
                ]}
                pointerEvents="none"
              >
                <Text style={styles.boundText}>
                  {formatChartVolume(maxVol)} {symbol}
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
            {formatChartTimestamp(visibleCandles[0].timestamp, timeframe)}
          </Text>
          {verticalGridIndices.map((idx) => (
            <Text key={`t_${idx}`} style={styles.timeAxisTick}>
              {formatChartTimestamp(visibleCandles[idx]?.timestamp, timeframe)}
            </Text>
          ))}
          <Text style={styles.timeAxisTick}>
            {formatChartTimestamp(
              visibleCandles[visibleCandles.length - 1].timestamp,
              timeframe
            )}
          </Text>
        </View>
      )}

      <View style={styles.volFooterRow}>
        <View style={styles.volMetricsGroup}>
          <Text style={styles.volCaption}>
            {hasVolume ? `${scrubIndex !== null ? 'Bar' : 'Last'} Vol: ` : 'Volume: '}
            <Text style={styles.volStrong}>
              {hasVolume
                ? `${formatChartVolume(activeCandle?.volume)} ${symbol}`
                : 'Live OHLC feed'}
            </Text>
          </Text>
          {hasVolume && totalWindowVol > 0 ? (
            <Text style={styles.volCaption}>
              Sum:{' '}
              <Text style={styles.volStrong}>
                {formatChartVolume(totalWindowVol)} {symbol}
              </Text>
            </Text>
          ) : null}
        </View>
        <Text style={styles.volCaption}>
          {zoomLevel > 1
            ? 'Drag to pan • Tap bar to pin/clear'
            : 'Drag or tap • Pinch to zoom'}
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
                  ? theme.textSecondary
                  : periodReturnPct >= 0
                  ? theme.neonGreen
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
};

function createStyles(t: AppTheme, scheme: 'light' | 'dark') {
  const isDark = scheme === 'dark';
  const axisPillBg = isDark ? 'rgba(11, 20, 32, 0.78)' : 'rgba(255, 255, 255, 0.88)';
  const watermarkColor = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(9, 17, 27, 0.05)';

  return StyleSheet.create({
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
    stateText: {
      color: t.textSecondary,
      fontSize: 12,
      fontWeight: '700',
      textAlign: 'center',
    },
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
  });
}
