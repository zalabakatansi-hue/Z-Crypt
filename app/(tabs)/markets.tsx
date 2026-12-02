import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  RefreshControl,
  Modal,
  Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path, Circle, Line } from 'react-native-svg';
import {
  TrendingUp,
  Sparkles,
  ArrowLeftRight,
  ArrowDownLeft,
  Send,
  Landmark,
  PlusCircle,
  X,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Theme } from '../../constants/theme';
import { fetchLiveMarketPrices } from '../../services/marketApi';

type TimeframeKey = '1H' | '24H' | '7D' | '1M';

interface MarketCoin {
  symbol: string;
  name: string;
  network: string;
  usdPrice: number;
  change24h: number;
}

const INITIAL_COINS: MarketCoin[] = [
  { symbol: 'BTC', name: 'Bitcoin', network: 'Bitcoin Native', usdPrice: 92400, change24h: 2.4 },
  { symbol: 'ETH', name: 'Ethereum', network: 'Ethereum / EVM', usdPrice: 3380, change24h: 3.1 },
  { symbol: 'SOL', name: 'Solana', network: 'Solana Mainnet', usdPrice: 185, change24h: 4.1 },
  { symbol: 'TON', name: 'Toncoin', network: 'The Open Network', usdPrice: 6.45, change24h: 2.8 },
  { symbol: 'BNB', name: 'BNB', network: 'BNB Smart Chain', usdPrice: 640, change24h: 1.7 },
  { symbol: 'USDC', name: 'USD Coin', network: 'Multi-Chain', usdPrice: 1.0, change24h: 0.01 },
  { symbol: 'USDT', name: 'Tether USD', network: 'Multi-Chain', usdPrice: 1.0, change24h: 0.0 },
];

function buildSeries(basePrice: number, seedStr: string, timeframe: TimeframeKey, points = 28): number[] {
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) % 100000;
  }
  const tfMultiplier =
    timeframe === '1H' ? 0.008 : timeframe === '24H' ? 0.025 : timeframe === '7D' ? 0.065 : 0.14;

  if (basePrice <= 1.02 && (seedStr.startsWith('USDC') || seedStr.startsWith('USDT'))) {
    return Array.from({ length: points }, (_, i) => {
      const wave = Math.sin((i + seed) * 0.45) * 0.0015;
      return Number((basePrice + wave).toFixed(4));
    });
  }

  const raw: number[] = [];
  let current = basePrice * (1 - tfMultiplier * 0.45);
  for (let i = 0; i < points; i++) {
    const pseudoRand = Math.sin(seed * 0.13 + i * 0.77) * Math.cos(i * 0.31 + (seed % 19));
    const step = pseudoRand * basePrice * (tfMultiplier / 4.2) + (basePrice * tfMultiplier * 0.022);
    current = Math.max(basePrice * 0.5, current + step);
    raw.push(Number(current.toFixed(current >= 10 ? 2 : 4)));
  }
  raw[raw.length - 1] = basePrice;
  return raw;
}

function LivePriceChart({
  series,
  isPositive,
  selectedIndex,
  onSelectIndex,
}: {
  series: number[];
  isPositive: boolean;
  selectedIndex: number | null;
  onSelectIndex: (idx: number | null) => void;
}) {
  const screenWidth = Dimensions.get('window').width;
  const chartWidth = Math.max(260, screenWidth - 72);
  const chartHeight = 165;
  const padX = 10;
  const padY = 14;

  const { linePath, areaPath, coords } = useMemo(() => {
    const minVal = Math.min(...series);
    const maxVal = Math.max(...series);
    const span = maxVal - minVal || 1;
    const usableW = chartWidth - padX * 2;
    const usableH = chartHeight - padY * 2;

    const pts = series.map((val, idx) => {
      const x = padX + (idx / Math.max(1, series.length - 1)) * usableW;
      const y = padY + (1 - (val - minVal) / span) * usableH;
      return { x, y, val };
    });

    const line = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');

    const area = `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${(chartHeight - padY).toFixed(
      1
    )} L ${pts[0].x.toFixed(1)} ${(chartHeight - padY).toFixed(1)} Z`;

    return { linePath: line, areaPath: area, coords: pts };
  }, [series, chartWidth, chartHeight]);

  const strokeColor = isPositive ? Theme.neonGreen : Theme.neonCyan;
  const activePt =
    selectedIndex !== null && coords[selectedIndex]
      ? coords[selectedIndex]
      : coords[coords.length - 1];

  return (
    <View style={styles.chartContainer}>
      <Svg width={chartWidth} height={chartHeight}>
        <Line
          x1={padX}
          y1={chartHeight - padY}
          x2={chartWidth - padX}
          y2={chartHeight - padY}
          stroke={Theme.border}
          strokeDasharray="4 4"
          strokeWidth={1}
        />
        <Path d={areaPath} fill={strokeColor} fillOpacity={0.12} />
        <Path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {activePt && (
          <>
            <Line
              x1={activePt.x}
              y1={padY}
              x2={activePt.x}
              y2={chartHeight - padY}
              stroke={Theme.textSecondary}
              strokeDasharray="3 3"
              strokeWidth={1}
            />
            <Circle
              cx={activePt.x}
              cy={activePt.y}
              r={5}
              fill={strokeColor}
              stroke={Theme.bg}
              strokeWidth={2}
            />
          </>
        )}
      </Svg>

      <View style={styles.scrubberRow}>
        {coords.map((pt, idx) => (
          <TouchableOpacity
            key={idx}
            style={styles.scrubberHit}
            onPress={() => onSelectIndex(idx === selectedIndex ? null : idx)}
          />
        ))}
      </View>
    </View>
  );
}

export default function MarketsScreen() {
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);
  const [ngnRate, setNgnRate] = useState(1620);
  const [coins, setCoins] = useState<MarketCoin[]>(INITIAL_COINS);
  const [activeCoin, setActiveCoin] = useState<MarketCoin | null>(null);
  const [timeframe, setTimeframe] = useState<TimeframeKey>('24H');
  const [selectedPointIdx, setSelectedPointIdx] = useState<number | null>(null);

  const loadPrices = useCallback(async () => {
    const live = await fetchLiveMarketPrices();
    if (live.ngnPerUsd > 0) setNgnRate(live.ngnPerUsd);
    setCoins((prev) =>
      prev.map((c) => {
        if (c.symbol === 'BTC' && live.btcUsd > 0) return { ...c, usdPrice: live.btcUsd };
        if (c.symbol === 'SOL' && live.solUsd > 0) return { ...c, usdPrice: live.solUsd };
        if (c.symbol === 'BNB' && live.bnbUsd > 0) return { ...c, usdPrice: live.bnbUsd };
        return c;
      })
    );
  }, []);

  useEffect(() => {
    loadPrices();
  }, [loadPrices]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadPrices();
    setRefreshing(false);
  };

  const openCoinChart = (coin: MarketCoin) => {
    setTimeframe('24H');
    setSelectedPointIdx(null);
    setActiveCoin(coin);
  };

  const chartSeries = useMemo(() => {
    if (!activeCoin) return [];
    return buildSeries(activeCoin.usdPrice, `${activeCoin.symbol}-${timeframe}`, timeframe);
  }, [activeCoin, timeframe]);

  const displayedPrice = useMemo(() => {
    if (!activeCoin) return 0;
    if (selectedPointIdx !== null && chartSeries[selectedPointIdx] !== undefined) {
      return chartSeries[selectedPointIdx];
    }
    return activeCoin.usdPrice;
  }, [activeCoin, selectedPointIdx, chartSeries]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Theme.neonGreen}
          />
        }
      >
        <View style={styles.headerRow}>
          <TrendingUp size={22} color={Theme.neonGreen} />
          <Text style={styles.headerTitle}>Live Markets</Text>
        </View>

        <View style={styles.fxBanner}>
          <Sparkles size={15} color={Theme.neonCyan} />
          <Text style={styles.fxText}>
            Live FX Rate: $1.00 = ₦{ngnRate.toLocaleString('en-NG')} NGN • Tap any coin for chart
          </Text>
        </View>

        {coins.map((coin) => {
          const ngnPrice = Math.round(coin.usdPrice * ngnRate);
          const isUp = coin.change24h >= 0;
          return (
            <TouchableOpacity
              key={coin.symbol}
              style={styles.coinCard}
              activeOpacity={0.78}
              onPress={() => openCoinChart(coin)}
            >
              <View>
                <Text style={styles.symbol}>
                  {coin.symbol} <Text style={styles.name}>• {coin.name}</Text>
                </Text>
                <Text style={styles.network}>{coin.network}</Text>
              </View>

              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.usdPrice}>
                  ${coin.usdPrice.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: coin.usdPrice < 10 ? 4 : 2,
                  })}
                </Text>
                <Text style={styles.ngnPrice}>₦{ngnPrice.toLocaleString('en-NG')}</Text>
                <Text style={[styles.changeText, { color: isUp ? Theme.neonGreen : Theme.neonCyan }]}>
                  {isUp ? `+${coin.change24h}%` : `${coin.change24h}%`} • Chart
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Modal
        visible={Boolean(activeCoin)}
        transparent
        animationType="slide"
        onRequestClose={() => setActiveCoin(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {activeCoin && (
              <>
                <View style={styles.modalTopRow}>
                  <View>
                    <Text style={styles.modalTitle}>
                      {activeCoin.name} ({activeCoin.symbol})
                    </Text>
                    <Text style={styles.modalSub}>{activeCoin.network}</Text>
                  </View>
                  <TouchableOpacity onPress={() => setActiveCoin(null)}>
                    <X size={22} color={Theme.textSecondary} />
                  </TouchableOpacity>
                </View>

                <View style={styles.priceReadout}>
                  <Text style={styles.liveUsd}>
                    ${displayedPrice.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: displayedPrice < 10 ? 4 : 2,
                    })}
                  </Text>
                  <Text style={styles.liveNgn}>
                    ≈ ₦{Math.round(displayedPrice * ngnRate).toLocaleString('en-NG')} NGN
                  </Text>
                </View>

                <LivePriceChart
                  series={chartSeries}
                  isPositive={activeCoin.change24h >= 0}
                  selectedIndex={selectedPointIdx}
                  onSelectIndex={setSelectedPointIdx}
                />

                <View style={styles.tfRow}>
                  {(['1H', '24H', '7D', '1M'] as TimeframeKey[]).map((tf) => {
                    const selected = tf === timeframe;
                    return (
                      <TouchableOpacity
                        key={tf}
                        style={[styles.tfChip, selected && styles.tfChipActive]}
                        onPress={() => {
                          setTimeframe(tf);
                          setSelectedPointIdx(null);
                        }}
                      >
                        <Text style={[styles.tfText, selected && styles.tfTextActive]}>
                          {tf}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={styles.gridActions}>
                  <TouchableOpacity
                    style={styles.primaryAction}
                    onPress={() => {
                      const symbol = activeCoin.symbol;
                      setActiveCoin(null);
                      router.push({ pathname: '/buy', params: { coin: symbol } });
                    }}
                  >
                    <PlusCircle size={15} color={Theme.darkTextOnNeon} />
                    <Text style={styles.primaryActionText}>Buy</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.secondaryAction}
                    onPress={() => {
                      const symbol = activeCoin.symbol;
                      setActiveCoin(null);
                      router.push({ pathname: '/two', params: { coin: symbol } });
                    }}
                  >
                    <ArrowLeftRight size={15} color={Theme.neonGreen} />
                    <Text style={styles.secondaryActionText}>Swap</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.secondaryAction}
                    onPress={() => {
                      const symbol = activeCoin.symbol;
                      setActiveCoin(null);
                      router.push({ pathname: '/receive', params: { coin: symbol } });
                    }}
                  >
                    <ArrowDownLeft size={15} color={Theme.neonCyan} />
                    <Text style={styles.secondaryActionText}>Receive</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.secondaryAction}
                    onPress={() => {
                      setActiveCoin(null);
                      router.push('/send');
                    }}
                  >
                    <Send size={14} color={Theme.neonGreen} />
                    <Text style={styles.secondaryActionText}>Send</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.secondaryAction}
                    onPress={() => {
                      setActiveCoin(null);
                      router.push('/offramp');
                    }}
                  >
                    <Landmark size={14} color={Theme.neonCyan} />
                    <Text style={styles.secondaryActionText}>Cash Out</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  headerTitle: { color: Theme.textPrimary, fontSize: 22, fontWeight: '900' },
  fxBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
  },
  fxText: { color: Theme.textPrimary, fontSize: 12, fontWeight: '700', flex: 1 },
  coinCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Theme.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 12,
  },
  symbol: { color: Theme.textPrimary, fontSize: 16, fontWeight: '900' },
  name: { color: Theme.textSecondary, fontSize: 13, fontWeight: '600' },
  network: { color: Theme.textSecondary, fontSize: 12, marginTop: 4 },
  usdPrice: { color: Theme.textPrimary, fontSize: 16, fontWeight: '800' },
  ngnPrice: { color: Theme.neonCyan, fontSize: 12, fontWeight: '700', marginTop: 2 },
  changeText: { fontSize: 11, fontWeight: '800', marginTop: 4 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: Theme.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  modalTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  modalTitle: { color: Theme.textPrimary, fontSize: 19, fontWeight: '900' },
  modalSub: { color: Theme.textSecondary, fontSize: 12, marginTop: 2 },
  priceReadout: { marginTop: 12, marginBottom: 8 },
  liveUsd: { color: Theme.textPrimary, fontSize: 28, fontWeight: '900' },
  liveNgn: { color: Theme.neonCyan, fontSize: 13, fontWeight: '700', marginTop: 2 },
  chartContainer: {
    marginTop: 6,
    marginBottom: 12,
    alignItems: 'center',
    position: 'relative',
  },
  scrubberRow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
  },
  scrubberHit: { flex: 1, height: '100%' },
  tfRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 18,
  },
  tfChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
    alignItems: 'center',
  },
  tfChipActive: {
    backgroundColor: '#07291E',
    borderColor: Theme.neonGreen,
  },
  tfText: { color: Theme.textSecondary, fontSize: 12, fontWeight: '800' },
  tfTextActive: { color: Theme.neonGreen },
  gridActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  primaryAction: {
    flex: 1,
    minWidth: '28%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: Theme.neonGreen,
    paddingVertical: 12,
    borderRadius: 14,
  },
  primaryActionText: { color: Theme.darkTextOnNeon, fontSize: 12, fontWeight: '900' },
  secondaryAction: {
    flex: 1,
    minWidth: '28%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
    paddingVertical: 12,
    borderRadius: 14,
  },
  secondaryActionText: { color: Theme.textPrimary, fontSize: 12, fontWeight: '800' },
});
