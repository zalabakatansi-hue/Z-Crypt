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
}

const TIMEFRAMES: TimeframeKey[] = ['1H', '1D', '7D', '1M', '1Y'];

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
}: MarketChartProps) {
  const { theme } = useAppTheme();
  const [mode, setMode] = useState<ChartStyleMode>('candles');
  const [width, setWidth] = useState<number>(320);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);

  const onLayout = (e: LayoutChangeEvent) => {
    const nextW = Math.floor(e.nativeEvent.layout.width);
    if (nextW > 0 && nextW !== width) setWidth(nextW);
  };

  const { minPrice, maxPrice, stepX, padTop, padBottom, chartH } = useMemo(() => {
    const padTopVal = 14;
    const padBottomVal = 16;
    const usableH = Math.max(80, height - padTopVal - padBottomVal);

    if (!candles.length) {
      return {
        minPrice: 0,
        maxPrice: 1,
        stepX: 1,
        padTop: padTopVal,
        padBottom: padBottomVal,
        chartH: usableH,
      };
    }

    let lo = Infinity;
    let hi = -Infinity;
    for (const c of candles) {
      if (mode === 'line') {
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

    const count = Math.max(1, candles.length);
    return {
      minPrice: lo,
      maxPrice: hi,
      stepX: width / count,
      padTop: padTopVal,
      padBottom: padBottomVal,
      chartH: usableH,
    };
  }, [candles, height, mode, width]);

  const toY = (price: number) => {
    const ratio = (price - minPrice) / (maxPrice - minPrice || 1);
    return padTop + (1 - ratio) * chartH;
  };

  const updateScrubFromX = (xPos: number) => {
    if (!candles.length || stepX <= 0) return;
    const clamped = Math.max(0, Math.min(width - 1, xPos));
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
    [candles.length, stepX, width]
  );

  const activeCandle =
    scrubIndex !== null && candles[scrubIndex]
      ? candles[scrubIndex]
      : candles[candles.length - 1] || null;

  const isPositive = useMemo(() => {
    if (candles.length < 2) return true;
    return candles[candles.length - 1].close >= candles[0].open;
  }, [candles]);

  const trendColor = isPositive ? theme.neonGreen : '#EF4444';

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
    const baseY = (padTop + chartH).toFixed(1);
    const dArea = `${dLine} L ${lastX},${baseY} L ${firstX},${baseY} Z`;
    return { linePath: dLine, areaPath: dArea };
  }, [candles, stepX, minPrice, maxPrice, padTop, chartH]);

  const candleWidth = Math.max(2, Math.min(12, stepX * 0.62));
  const scrubX = scrubIndex !== null ? scrubIndex * stepX + stepX / 2 : null;

  const formatMoney = (val: number) =>
    `${currencySymbol}${val.toLocaleString('en-US', {
      minimumFractionDigits: val < 10 ? 4 : 2,
      maximumFractionDigits: val < 10 ? 4 : 2,
    })}`;

  return (
    <View style={[styles.container, { backgroundColor: theme.card, borderColor: theme.border }]}>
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
      </View>

      <View style={styles.metaRow}>
        {activeCandle ? (
          mode === 'candles' ? (
            <View style={styles.ohlcGroup}>
              <Text style={[styles.ohlcItem, { color: theme.textSecondary }]}>
                O <Text style={{ color: theme.textPrimary }}>{formatMoney(activeCandle.open)}</Text>
              </Text>
              <Text style={[styles.ohlcItem, { color: theme.textSecondary }]}>
                H <Text style={{ color: theme.neonGreen }}>{formatMoney(activeCandle.high)}</Text>
              </Text>
              <Text style={[styles.ohlcItem, { color: theme.textSecondary }]}>
                L <Text style={{ color: '#EF4444' }}>{formatMoney(activeCandle.low)}</Text>
              </Text>
              <Text style={[styles.ohlcItem, { color: theme.textSecondary }]}>
                C <Text style={{ color: theme.textPrimary }}>{formatMoney(activeCandle.close)}</Text>
              </Text>
            </View>
          ) : (
            <Text style={[styles.ohlcItem, { color: theme.textSecondary }]}>
              {scrubIndex !== null ? 'Scrubbed: ' : 'Latest: '}
              <Text style={{ color: theme.textPrimary, fontWeight: '800' }}>
                {formatMoney(activeCandle.close)}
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
          <>
            <Svg width={width} height={height}>
              <Defs>
                <LinearGradient id="zcryptLiveArea" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0%" stopColor={trendColor} stopOpacity="0.28" />
                  <Stop offset="100%" stopColor={trendColor} stopOpacity="0.01" />
                </LinearGradient>
              </Defs>

              <Line
                x1={0}
                y1={padTop}
                x2={width}
                y2={padTop}
                stroke={theme.border}
                strokeDasharray="4 4"
                strokeWidth={1}
              />
              <Line
                x1={0}
                y1={padTop + chartH}
                x2={width}
                y2={padTop + chartH}
                stroke={theme.border}
                strokeDasharray="4 4"
                strokeWidth={1}
              />

              {mode === 'line' ? (
                <>
                  <Path d={areaPath} fill="url(#zcryptLiveArea)" />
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
                  const color = bullish ? theme.neonGreen : '#EF4444';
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

              {scrubX !== null && (
                <Line
                  x1={scrubX}
                  y1={4}
                  x2={scrubX}
                  y2={height - 4}
                  stroke={theme.neonCyan}
                  strokeWidth={1.5}
                  strokeDasharray="3 3"
                />
              )}
            </Svg>

            <View style={styles.boundsOverlay} pointerEvents="none">
              <Text style={[styles.boundText, { color: theme.textSecondary }]}>
                {formatMoney(maxPrice)}
              </Text>
              <Text style={[styles.boundText, { color: theme.textSecondary }]}>
                {formatMoney(minPrice)}
              </Text>
            </View>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  segmented: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    padding: 2,
  },
  segBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  segText: {
    fontSize: 12,
    fontWeight: '800',
  },
  tfRow: {
    flexDirection: 'row',
    gap: 4,
  },
  tfBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tfText: {
    fontSize: 11,
    fontWeight: '800',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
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
  canvasWrap: {
    width: '100%',
    position: 'relative',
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
  boundsOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  boundText: {
    fontSize: 10,
    fontWeight: '700',
  },
});
