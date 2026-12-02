import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  TrendingUp,
  TrendingDown,
  RefreshCw,
  X,
  PlusCircle,
  Landmark,
  ArrowLeftRight,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Theme } from '../../constants/theme';
import { CoinIcon } from '../../components/CoinIcon';
import { SparklineChart } from '../../components/SparklineChart';

type MarketSymbol = 'BTC' | 'ETH' | 'SOL' | 'TON' | 'BNB' | 'USDC' | 'USDT';

interface MarketToken {
  id: string;
  symbol: MarketSymbol;
  name: string;
  usdPrice: number;
  change24h: number;
  high24h: number;
  low24h: number;
  sparkline: number[];
}

const DEFAULT_TOKENS: MarketToken[] = [
  {
    id: 'bitcoin',
    symbol: 'BTC',
    name: 'Bitcoin',
    usdPrice: 92450,
    change24h: 2.45,
    high24h: 93200,
    low24h: 90100,
    sparkline: [89400, 90100, 89850, 90900, 91500, 91200, 92100, 92450],
  },
  {
    id: 'ethereum',
    symbol: 'ETH',
    name: 'Ethereum',
    usdPrice: 3260,
    change24h: 1.82,
    high24h: 3310,
    low24h: 3180,
    sparkline: [3150, 3190, 3175, 3210, 3240, 3220, 3255, 3260],
  },
  {
    id: 'solana',
    symbol: 'SOL',
    name: 'Solana',
    usdPrice: 186.4,
    change24h: 4.18,
    high24h: 189.0,
    low24h: 177.5,
    sparkline: [176, 178.5, 177.2, 180.4, 182.9, 184.1, 185.7, 186.4],
  },
  {
    id: 'the-open-network',
    symbol: 'TON',
    name: 'Toncoin',
    usdPrice: 5.42,
    change24h: -1.14,
    high24h: 5.58,
    low24h: 5.35,
    sparkline: [5.56, 5.52, 5.54, 5.49, 5.46, 5.48, 5.44, 5.42],
  },
  {
    id: 'binancecoin',
    symbol: 'BNB',
    name: 'BNB',
    usdPrice: 642.0,
    change24h: 1.35,
    high24h: 648.5,
    low24h: 631.0,
    sparkline: [630, 633, 631.5, 636, 639, 638, 641, 642],
  },
  {
    id: 'usd-coin',
    symbol: 'USDC',
    name: 'USD Coin',
    usdPrice: 1.0,
    change24h: 0.01,
    high24h: 1.001,
    low24h: 0.999,
    sparkline: [1.0, 1.0002, 0.9998, 1.0001, 1.0, 0.9999, 1.0001, 1.0],
  },
  {
    id: 'tether',
    symbol: 'USDT',
    name: 'Tether USD',
    usdPrice: 1.0,
    change24h: 0.0,
    high24h: 1.001,
    low24h: 0.999,
    sparkline: [1.0, 0.9999, 1.0001, 1.0, 1.0001, 0.9999, 1.0, 1.0],
  },
];

export default function MarketsScreen() {
  const router = useRouter();
  const [tokens, setTokens] = useState<MarketToken[]>(DEFAULT_TOKENS);
  const [ngnRate, setNgnRate] = useState<number>(1580);
  const [refreshing, setRefreshing] = useState(false);
  const [isLive, setIsLive] = useState(false);
  const [selectedToken, setSelectedToken] = useState<MarketToken | null>(null);

  const loadLiveCharts = useCallback(async () => {
    setRefreshing(true);
    try {
      const ids = DEFAULT_TOKENS.map((t) => t.id).join(',');
      const [cgRes, fxRes] = await Promise.all([
        fetch(
          `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids}&sparkline=true&price_change_percentage=24h`
        ),
        fetch('https://open.er-api.com/v6/latest/USD').catch(() => null),
      ]);

      if (fxRes && fxRes.ok) {
        const fxJson = await fxRes.json();
        const rate = fxJson?.rates?.NGN;
        if (typeof rate === 'number' && rate > 100) {
          setNgnRate(Math.round(rate));
        }
      }

      if (cgRes.ok) {
        const rows = await cgRes.json();
        if (Array.isArray(rows) && rows.length > 0) {
          setTokens((prev) =>
            prev.map((item) => {
              const match = rows.find((r: any) => r.id === item.id);
              if (!match) return item;
              const rawSpark: number[] = match?.sparkline_in_7d?.price || [];
              // Downsample 168 hourly points to ~28 points for crisp rendering
              const sampled =
                rawSpark.length > 28
                  ? rawSpark.filter((_, idx) => idx % Math.ceil(rawSpark.length / 28) === 0)
                  : rawSpark;

              return {
                ...item,
                usdPrice:
                  typeof match.current_price === 'number' ? match.current_price : item.usdPrice,
                change24h:
                  typeof match.price_change_percentage_24h === 'number'
                    ? match.price_change_percentage_24h
                    : item.change24h,
                high24h: typeof match.high_24h === 'number' ? match.high_24h : item.high24h,
                low24h: typeof match.low_24h === 'number' ? match.low_24h : item.low24h,
                sparkline: sampled.length >= 2 ? sampled : item.sparkline,
              };
            })
          );
          setIsLive(true);
        }
      }
    } catch {
      // Retain cached/default chart data gracefully
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadLiveCharts();
    const interval = setInterval(loadLiveCharts, 45_000);
    return () => clearInterval(interval);
  }, [loadLiveCharts]);

  const formatUsd = (val: number) =>
    val >= 100
      ? `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={loadLiveCharts}
            tintColor={Theme.neonGreen}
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

          <TouchableOpacity style={styles.refreshBtn} onPress={loadLiveCharts}>
            <RefreshCw size={16} color={Theme.neonCyan} />
          </TouchableOpacity>
        </View>

        {tokens.map((token) => {
          const isUp = token.change24h >= 0;
          const ngnPrice = token.usdPrice * ngnRate;

          return (
            <TouchableOpacity
              key={token.symbol}
              style={styles.marketCard}
              activeOpacity={0.78}
              onPress={() => setSelectedToken(token)}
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
                <Text style={styles.ngnText}>
                  ₦{Math.round(ngnPrice).toLocaleString('en-NG')}
                </Text>
                <View
                  style={[
                    styles.changeBadge,
                    { backgroundColor: isUp ? '#07291E' : '#2D0F19' },
                  ]}
                >
                  {isUp ? (
                    <TrendingUp size={11} color={Theme.neonGreen} />
                  ) : (
                    <TrendingDown size={11} color="#FF5C7A" />
                  )}
                  <Text
                    style={[
                      styles.changeText,
                      { color: isUp ? Theme.neonGreen : '#FF5C7A' },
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
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedToken(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {selectedToken && (
              <>
                <View style={styles.modalHeader}>
                  <View style={styles.leftCol}>
                    <CoinIcon symbol={selectedToken.symbol} size={38} />
                    <View>
                      <Text style={styles.modalTitle}>
                        {selectedToken.name} ({selectedToken.symbol})
                      </Text>
                      <Text style={styles.modalSub}>7-Day Live Trend • NGN & USD</Text>
                    </View>
                  </View>
                  <TouchableOpacity onPress={() => setSelectedToken(null)}>
                    <X size={20} color={Theme.textSecondary} />
                  </TouchableOpacity>
                </View>

                <View style={styles.modalPriceRow}>
                  <Text style={styles.modalUsd}>{formatUsd(selectedToken.usdPrice)}</Text>
                  <Text style={styles.modalNgn}>
                    ₦{Math.round(selectedToken.usdPrice * ngnRate).toLocaleString('en-NG')}
                  </Text>
                </View>

                <View style={styles.bigChartBox}>
                  <SparklineChart
                    data={selectedToken.sparkline}
                    width={300}
                    height={110}
                    isPositive={selectedToken.change24h >= 0}
                  />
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
                        { color: selectedToken.change24h >= 0 ? Theme.neonGreen : '#FF5C7A' },
                      ]}
                    >
                      {selectedToken.change24h >= 0 ? '+' : ''}
                      {selectedToken.change24h.toFixed(2)}%
                    </Text>
                  </View>
                </View>

                <View style={styles.modalActions}>
                  <TouchableOpacity
                    style={styles.buyBtn}
                    onPress={() => {
                      const coin = selectedToken.symbol;
                      setSelectedToken(null);
                      router.push({ pathname: '/buy', params: { coin } });
                    }}
                  >
                    <PlusCircle size={15} color={Theme.darkTextOnNeon} />
                    <Text style={styles.buyBtnText}>Buy {selectedToken.symbol}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.sellBtn}
                    onPress={() => {
                      const coin = selectedToken.symbol;
                      setSelectedToken(null);
                      router.push({ pathname: '/offramp', params: { coin } });
                    }}
                  >
                    <Landmark size={15} color={Theme.neonCyan} />
                    <Text style={styles.sellBtnText}>Sell</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.swapBtn}
                    onPress={() => {
                      setSelectedToken(null);
                      router.push('/(tabs)/two');
                    }}
                  >
                    <ArrowLeftRight size={15} color={Theme.textPrimary} />
                    <Text style={styles.swapBtnText}>Swap</Text>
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
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: { color: Theme.textPrimary, fontSize: 22, fontWeight: '900' },
  fxRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  subtitle: { color: Theme.neonCyan, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: Theme.card,
    borderWidth: 1,
    borderColor: Theme.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  marketCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Theme.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 10,
  },
  leftCol: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1.1 },
  symbolText: { color: Theme.textPrimary, fontSize: 15, fontWeight: '900' },
  nameText: { color: Theme.textSecondary, fontSize: 11, marginTop: 2 },
  chartCol: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  rightCol: { flex: 1.1, alignItems: 'flex-end' },
  usdText: { color: Theme.textPrimary, fontSize: 14, fontWeight: '900' },
  ngnText: { color: Theme.textSecondary, fontSize: 11, marginTop: 2 },
  changeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    marginTop: 4,
  },
  changeText: { fontSize: 11, fontWeight: '800' },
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
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: { color: Theme.textPrimary, fontSize: 17, fontWeight: '900' },
  modalSub: { color: Theme.textSecondary, fontSize: 12, marginTop: 2 },
  modalPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  modalUsd: { color: Theme.textPrimary, fontSize: 28, fontWeight: '900' },
  modalNgn: { color: Theme.neonGreen, fontSize: 16, fontWeight: '800' },
  bigChartBox: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#071F29',
    borderRadius: 16,
    paddingVertical: 14,
    marginTop: 14,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  statsRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  statBox: {
    flex: 1,
    backgroundColor: Theme.cardElevated,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  statLabel: { color: Theme.textSecondary, fontSize: 10, fontWeight: '800' },
  statValue: { color: Theme.textPrimary, fontSize: 12, fontWeight: '800', marginTop: 4 },
  modalActions: { flexDirection: 'row', gap: 8, marginTop: 18, marginBottom: 8 },
  buyBtn: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Theme.neonGreen,
    borderRadius: 14,
    paddingVertical: 13,
  },
  buyBtnText: { color: Theme.darkTextOnNeon, fontSize: 13, fontWeight: '900' },
  sellBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    borderRadius: 14,
    paddingVertical: 13,
  },
  sellBtnText: { color: Theme.neonCyan, fontSize: 13, fontWeight: '900' },
  swapBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
    borderRadius: 14,
    paddingVertical: 13,
  },
  swapBtnText: { color: Theme.textPrimary, fontSize: 13, fontWeight: '800' },
});
