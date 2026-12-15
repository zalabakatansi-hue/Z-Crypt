// File: components/MarketChart.tsx
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, {
  Defs,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import { useAppTheme } from '../app/_layout';
import { CandlePoint, TimeframeKey } from '../services/marketChartApi';

export type ChartStyleMode = 'line' | 'candles';

interface MarketChartProps {
  candles: CandlePoint[];
  loading: boolean;
  error: string | null;
  sourceLabel?: string | null;
  timeframe: TimeframeKey;
  onTimeframeChange: (tf: TimeframeKey) => void;
  onRetry?: () => void;
  currencySymbol?: string;
  height?: number;
  fullScreen?: boolean;
}

const TIMEFRAMES: TimeframeKey[] = ['1H', '1D', '7D', '1M', '1Y'];
const RIGHT_AXIS_W = 64;
const VOL_H = 38;

function computeSma(values: number[], period: number): (number | null)[] {
  if (values.length < period || period <= 1) {
    return values.map(() => null);
  }
  const out: (number | null)[] = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function MarketChart({
  candles,
  loading,
  error,
  sourceLabel,
  timeframe,
  onTimeframeChange,
  onRetry,
  currencySymbol = '$',
  height = 300,
  fullScreen = false,
}: MarketChartProps) {
  const { theme, colorScheme } = useAppTheme();
  const [mode, setMode] = useState<ChartStyleMode>('candles');
  const [showMa, setShowMa] = useState<boolean>(true);
  const [width, setWidth] = useState<number>(360);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);

  const onLayout = (e: LayoutChangeEvent) => {
    const nextW = Math.floor(e.nativeEvent.layout.width);
    if (nextW > 0 && nextW !== width) setWidth(nextW);
  };

  const hasVolume = useMemo(
    () => candles.some((c) => typeof c.volume === 'number' && Number.isFinite(c.volume) && c.volume > 0),
    [candles]
  );

  const plotWidth = Math.max(120, width - RIGHT_AXIS_W);
  const volSectionH = hasVolume ? VOL_H : 0;
  const padTop = fullScreen ? 10 : 12;
  const padBottom = fullScreen ? 10 : 12;
  const mainChartH = Math.max(90, height - padTop - padBottom - volSectionH - (hasVolume ? 8 : 0));

  const { minPrice, maxPrice, stepX, maxVol } = useMemo(() => {
    if (!candles.length) {
      return { minPrice: 0, maxPrice: 1, stepX: 1, maxVol: 0 };
    }

    let lo = Infinity;
    let hi = -Infinity;
    let peakVol = 0;

    for (const c of candles) {
      if (mode === 'line') {
        lo = Math.min(lo, c.close);
        hi = Math.max(hi, c.close);
      } else {
        lo = Math.min(lo, c.low);
        hi = Math.max(hi, c.high);
      }
      if (typeof c.volume === 'number' && Number.isFinite(c.volume)) {
        peakVol = Math.max(peakVol, c.volume);
      }
    }

    if (lo === hi) {
      lo *= 0.99;
      hi *= 1.01;
    } else {
      const pad = (hi - lo) * 0.04;
      lo -= pad;
      hi += pad;
    }

    return {
      minPrice: lo,
      maxPrice: hi,
      stepX: plotWidth / Math.max(1, candles.length),
      maxVol: peakVol,
    };
  }, [candles, mode, plotWidth]);

  const toY = (price: number) => {
    const ratio = (price - minPrice) / (maxPrice - minPrice || 1);
    return padTop + (1 - ratio) * mainChartH;
  };

  const volTop = padTop + mainChartH + 8;

  const updateScrubFromX = (xPos: number) => {
    if (!candles.length || stepX <= 0) return;
    const clamped = Math.max(0, Math.min(plotWidth - 1, xPos));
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
        onPanResponderRelease: () => setScrubIndex(null),
        onPanResponderTerminate: () => setScrubIndex(null),
      }),
    [candles.length, stepX, plotWidth]
  );

  const activeIndex =
    scrubIndex !== null && candles[scrubIndex] ? scrubIndex : candles.length - 1;
  const activeCandle = activeIndex >= 0 ? candles[activeIndex] : null;

  const isPositive = useMemo(() => {
    if (candles.length < 2) return true;
    return candles[candles.length - 1].close >= candles[0].open;
  }, [candles]);

  const bullColor = theme.neonGreen;
  const bearColor = '#EF4444';
  const trendColor = isPositive ? bullColor : bearColor;

  const { ma7, ma14, ma28 } = useMemo(() => {
    const closes = candles.map((c) => c.close);
    return {
      ma7: computeSma(closes, 7),
      ma14: computeSma(closes, 14),
      ma28: computeSma(closes, 28),
    };
  }, [candles]);

  const buildSmaPath = (series: (number | null)[]) => {
    const parts: string[] = [];
    series.forEach((val, idx) => {
      if (val === null || !Number.isFinite(val)) return;
      const x = idx * stepX + stepX / 2;
      const y = toY(val);
      parts.push(`${parts.length === 0 ? 'M' : 'L'} ${x.toFixed(1)},${y.toFixed(1)}`);
    });
    return parts.join(' ');
  };

  const ma7Path = useMemo(() => (showMa ? buildSmaPath(ma7) : ''), [showMa, ma7, stepX, minPrice, maxPrice, mainChartH]);
  const ma14Path = useMemo(() => (showMa ? buildSmaPath(ma14) : ''), [showMa, ma14, stepX, minPrice, maxPrice, mainChartH]);
  const ma28Path = useMemo(() => (showMa ? buildSmaPath(ma28) : ''), [showMa, ma28, stepX, minPrice, maxPrice, mainChartH]);

  const { linePath, areaPath } = useMemo(() => {
    if (!candles.length) return { linePath: '', areaPath: '' };
    const pts = candles.map((c, i) => {
      const x = i * stepX + stepX / 2;
      const y = toY(c.close);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const dLine = `M ${pts.join(' L ')}`;
    const firstX = (stepX / 2).toFixed(1);
    const lastX = ((candles.length - 1) * stepX + stepX / 2).toFixed(1);
    const baseY = (padTop + mainChartH).toFixed(1);
    const dArea = `${dLine} L ${lastX},${baseY} L ${firstX},${baseY} Z`;
    return { linePath: dLine, areaPath: dArea };
  }, [candles, stepX, minPrice, maxPrice, padTop, mainChartH]);

  const candleWidth = Math.max(2, Math.min(11, stepX * 0.64));
  const scrubX = scrubIndex !== null ? scrubIndex * stepX + stepX / 2 : null;
  const lastPriceY = activeCandle ? toY(activeCandle.close) : padTop;
  const gridColor = colorScheme === 'dark' ? 'rgba(148, 163, 184, 0.10)' : 'rgba(15, 23, 42, 0.08)';

  const formatPrice = (val: number) =>
    `${currencySymbol}${val.toLocaleString('en-US', {
      minimumFractionDigits: val < 10 ? 4 : 2,
      maximumFractionDigits: val < 10 ? 4 : 2,
    })}`;

  const formatAxisPrice = (val: number) =>
    val.toLocaleString('en-US', {
      minimumFractionDigits: val < 10 ? 4 : val < 1000 ? 2 : 1,
      maximumFractionDigits: val < 10 ? 4 : val < 1000 ? 2 : 1,
    });

  const gridFractions = [0, 0.25, 0.5, 0.75, 1];
  const latestMa7 = activeIndex >= 0 ? ma7[activeIndex] : null;
  const latestMa14 = activeIndex >= 0 ? ma14[activeIndex] : null;
  const latestMa28 = activeIndex >= 0 ? ma28[activeIndex] : null;

  return (
    <View
      style={[
        styles.container,
        fullScreen ? styles.fullScreenContainer : styles.cardContainer,
        {
          backgroundColor: fullScreen ? theme.bg : theme.card,
          borderColor: theme.border,
        },
      ]}
    >
      <View style={styles.toolbar}>
        <View style={[styles.segmented, { backgroundColor: theme.cardElevated, borderColor: theme.border }]}>
          <TouchableOpacity
            style={[styles.segBtn, mode === 'candles' && { backgroundColor: theme.neonGreen }]}
            onPress={() => setMode('candles')}
          >
            <Text
              style={[
                styles.segText,
                { color: mode === 'candles' ? theme.darkTextOnNeon : theme.textSecondary },
              ]}
            >
              Candles
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.segBtn, mode === 'line' && { backgroundColor: theme.neonGreen }]}
            onPress={() => setMode('line')}
          >
            <Text
              style={[
                styles.segText,
                { color: mode === 'line' ? theme.darkTextOnNeon : theme.textSecondary },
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
                style={[
                  styles.tfBtn,
                  active && { backgroundColor: theme.cardElevated, borderColor: theme.neonCyan },
                ]}
                onPress={() => onTimeframeChange(tf)}
              >
                <Text
                  style={[
                    styles.tfText,
                    { color: active ? theme.neonCyan : theme.textSecondary },
                  ]}
                >
                  {tf}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity
          style={[
            styles.maToggle,
            {
              backgroundColor: showMa ? theme.cardElevated : 'transparent',
              borderColor: showMa ? theme.neonCyan : theme.border,
            },
          ]}
          onPress={() => setShowMa((prev) => !prev)}
        >
          <Text
            style={[
              styles.tfText,
              { color: showMa ? theme.neonCyan : theme.textSecondary },
            ]}
          >
            MA
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.metaRow}>
        {activeCandle ? (
          mode === 'candles' ? (
            <View style={styles.ohlcGroup}>
              <Text style={[styles.ohlcItem, { color: theme.textSecondary }]}>
                O <Text style={{ color: theme.textPrimary }}>{formatPrice(activeCandle.open)}</Text>
              </Text>
              <Text style={[styles.ohlcItem, { color: theme.textSecondary }]}>
                H <Text style={{ color: bullColor }}>{formatPrice(activeCandle.high)}</Text>
              </Text>
              <Text style={[styles.ohlcItem, { color: theme.textSecondary }]}>
                L <Text style={{ color: bearColor }}>{formatPrice(activeCandle.low)}</Text>
              </Text>
              <Text style={[styles.ohlcItem, { color: theme.textSecondary }]}>
                C <Text style={{ color: theme.textPrimary }}>{formatPrice(activeCandle.close)}</Text>
              </Text>
            </View>
          ) : (
            <Text style={[styles.ohlcItem, { color: theme.textSecondary }]}>
              {scrubIndex !== null ? 'Scrubbed: ' : 'Latest: '}
              <Text style={{ color: theme.textPrimary, fontWeight: '800' }}>
                {formatPrice(activeCandle.close)}
              </Text>
            </Text>
          )
        ) : (
          <Text style={[styles.ohlcItem, { color: theme.textSecondary }]}>—</Text>
        )}

        {sourceLabel ? (
          <Text style={[styles.sourceTag, { color: theme.neonCyan }]}>{sourceLabel}</Text>
        ) : null}
      </View>

      {showMa && (latestMa7 !== null || latestMa14 !== null || latestMa28 !== null) && (
        <View style={styles.maLegendRow}>
          {latestMa7 !== null && (
            <Text style={[styles.maLegendText, { color: '#F59E0B' }]}>
              MA7: {formatAxisPrice(latestMa7)}
            </Text>
          )}
          {latestMa14 !== null && (
            <Text style={[styles.maLegendText, { color: '#38BDF8' }]}>
              MA14: {formatAxisPrice(latestMa14)}
            </Text>
          )}
          {latestMa28 !== null && (
            <Text style={[styles.maLegendText, { color: '#C084FC' }]}>
              MA28: {formatAxisPrice(latestMa28)}
            </Text>
          )}
        </View>
      )}

      <View
        style={[styles.canvasWrap, { height }]}
        onLayout={onLayout}
        {...panResponder.panHandlers}
      >
        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="small" color={theme.neonGreen} />
            <Text style={[styles.stateText, { color: theme.textSecondary }]}>
              Loading live {timeframe} market data...
            </Text>
          </View>
        ) : error || !candles.length ? (
          <View style={styles.centerState}>
            <Text style={[styles.stateText, { color: theme.textSecondary }]}>
              {error || 'No live chart data available right now.'}
            </Text>
            {onRetry ? (
              <TouchableOpacity
                style={[styles.retryBtn, { borderColor: theme.neonCyan }]}
                onPress={onRetry}
              >
                <Text style={[styles.retryText, { color: theme.neonCyan }]}>Retry Live Feed</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          <View style={styles.chartBodyRow}>
            <Svg width={plotWidth} height={height}>
              <Defs>
                <LinearGradient id="zcryptLiveArea" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0%" stopColor={trendColor} stopOpacity="0.24" />
                  <Stop offset="100%" stopColor={trendColor} stopOpacity="0.01" />
                </LinearGradient>
              </Defs>

              {gridFractions.map((frac) => {
                const y = padTop + frac * mainChartH;
                return (
                  <Line
                    key={`h-${frac}`}
                    x1={0}
                    y1={y}
                    x2={plotWidth}
                    y2={y}
                    stroke={gridColor}
                    strokeWidth={1}
                  />
                );
              })}

              {[0.25, 0.5, 0.75].map((frac) => {
                const x = frac * plotWidth;
                return (
                  <Line
                    key={`v-${frac}`}
                    x1={x}
                    y1={padTop}
                    x2={x}
                    y2={padTop + mainChartH}
                    stroke={gridColor}
                    strokeWidth={1}
                  />
                );
              })}

              {mode === 'line' ? (
                <>
                  <Path d={areaPath} fill="url(#zcryptLiveArea)" />
                  <Path
                    d={linePath}
                    fill="none"
                    stroke={trendColor}
                    strokeWidth={2}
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
                  const color = bullish ? bullColor : bearColor;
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
                        strokeWidth={1.2}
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

              {showMa && ma7Path ? (
                <Path d={ma7Path} fill="none" stroke="#F59E0B" strokeWidth={1.25} />
              ) : null}
              {showMa && ma14Path ? (
                <Path d={ma14Path} fill="none" stroke="#38BDF8" strokeWidth={1.25} />
              ) : null}
              {showMa && ma28Path ? (
                <Path d={ma28Path} fill="none" stroke="#C084FC" strokeWidth={1.25} />
              ) : null}

              {activeCandle && (
                <Line
                  x1={0}
                  y1={lastPriceY}
                  x2={plotWidth}
                  y2={lastPriceY}
                  stroke={activeCandle.close >= activeCandle.open ? bullColor : bearColor}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
              )}

              {hasVolume &&
                maxVol > 0 &&
                candles.map((c, idx) => {
                  const vol = typeof c.volume === 'number' && Number.isFinite(c.volume) ? c.volume : 0;
                  if (vol <= 0) return null;
                  const barH = Math.max(2, (vol / maxVol) * (volSectionH - 2));
                  const x = idx * stepX + stepX / 2 - candleWidth / 2;
                  const y = volTop + volSectionH - barH;
                  const color = c.close >= c.open ? bullColor : bearColor;
                  return (
                    <Rect
                      key={`vol-${c.timestamp ?? idx}`}
                      x={x}
                      y={y}
                      width={candleWidth}
                      height={barH}
                      rx={1}
                      fill={color}
                      opacity={0.42}
                    />
                  );
                })}

              {scrubX !== null && (
                <Line
                  x1={scrubX}
                  y1={padTop}
                  x2={scrubX}
                  y2={height - padBottom}
                  stroke={theme.neonCyan}
                  strokeWidth={1.25}
                  strokeDasharray="3 3"
                />
              )}
            </Svg>

            <View style={[styles.rightAxis, { width: RIGHT_AXIS_W, borderLeftColor: gridColor }]}>
              <Text style={[styles.axisLabel, { color: theme.textSecondary }]}>
                {formatAxisPrice(maxPrice)}
              </Text>
              <Text style={[styles.axisLabel, { color: theme.textSecondary }]}>
                {formatAxisPrice(minPrice + (maxPrice - minPrice) * 0.5)}
              </Text>
              <Text style={[styles.axisLabel, { color: theme.textSecondary }]}>
                {formatAxisPrice(minPrice)}
              </Text>

              {activeCandle && (
                <View
                  style={[
                    styles.lastPriceBadge,
                    {
                      top: Math.max(
                        0,
                        Math.min(mainChartH - 10, lastPriceY - padTop - 9)
                      ),
                      backgroundColor:
                        activeCandle.close >= activeCandle.open ? bullColor : bearColor,
                    },
                  ]}
                >
                  <Text
                    style={[styles.lastPriceText, { color: theme.darkTextOnNeon }]}
                    numberOfLines={1}
                  >
                    {formatAxisPrice(activeCandle.close)}
                  </Text>
                </View>
              )}
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
  },
  cardContainer: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
  },
  fullScreenContainer: {
    borderRadius: 0,
    borderWidth: 0,
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 8,
  },
  segmented: {
    flexDirection: 'row',
    borderRadius: 9,
    borderWidth: 1,
    padding: 2,
  },
  segBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
  },
  segText: {
    fontSize: 11,
    fontWeight: '800',
  },
  tfRow: {
    flexDirection: 'row',
    gap: 3,
    flexShrink: 1,
  },
  tfBtn: {
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tfText: {
    fontSize: 11,
    fontWeight: '800',
  },
  maToggle: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 4,
  },
  ohlcGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  ohlcItem: {
    fontSize: 11,
    fontWeight: '700',
  },
  sourceTag: {
    fontSize: 10,
    fontWeight: '800',
  },
  maLegendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 4,
  },
  maLegendText: {
    fontSize: 10,
    fontWeight: '700',
  },
  canvasWrap: {
    width: '100%',
    position: 'relative',
  },
  chartBodyRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    flex: 1,
  },
  rightAxis: {
    borderLeftWidth: 1,
    paddingLeft: 4,
    justifyContent: 'space-between',
    paddingVertical: 8,
    position: 'relative',
  },
  axisLabel: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  lastPriceBadge: {
    position: 'absolute',
    left: 2,
    right: 2,
    paddingHorizontal: 3,
    paddingVertical: 2,
    borderRadius: 3,
  },
  lastPriceText: {
    fontSize: 9.5,
    fontWeight: '900',
    textAlign: 'center',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  stateText: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  retryBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  retryText: {
    fontSize: 12,
    fontWeight: '800',
  },
});
