import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TrendingUp, ArrowLeftRight, Sparkles } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Theme } from '../../constants/theme';
import { fetchLiveMarketPrices } from '../../services/marketApi';

interface MarketCoin {
  symbol: string;
  name: string;
  network: string;
  usdPrice: number;
  change24h: number;
}

export default function MarketsScreen() {
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);
  const [ngnRate, setNgnRate] = useState(1620);
  const [coins, setCoins] = useState<MarketCoin[]>([
    { symbol: 'BTC', name: 'Bitcoin', network: 'Bitcoin Native', usdPrice: 92400, change24h: 2.4 },
    { symbol: 'SOL', name: 'Solana', network: 'Solana Mainnet', usdPrice: 185, change24h: 4.1 },
    { symbol: 'BNB', name: 'BNB', network: 'BNB Smart Chain', usdPrice: 640, change24h: 1.7 },
    { symbol: 'USDC', name: 'USD Coin', network: 'Multi-Chain', usdPrice: 1.0, change24h: 0.01 },
    { symbol: 'USDT', name: 'Tether USD', network: 'Multi-Chain', usdPrice: 1.0, change24h: 0.0 },
  ]);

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

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Theme.neonGreen} />}
      >
        <View style={styles.headerRow}>
          <TrendingUp size={22} color={Theme.neonGreen} />
          <Text style={styles.headerTitle}>Live Markets</Text>
        </View>

        <View style={styles.fxBanner}>
          <Sparkles size={15} color={Theme.neonCyan} />
          <Text style={styles.fxText}>
            Live FX Rate: $1.00 = ₦{ngnRate.toLocaleString('en-NG')} NGN
          </Text>
        </View>

        {coins.map((coin) => {
          const ngnPrice = Math.round(coin.usdPrice * ngnRate);
          return (
            <TouchableOpacity
              key={coin.symbol}
              style={styles.coinCard}
              onPress={() => router.push('/two')}
            >
              <View>
                <Text style={styles.symbol}>
                  {coin.symbol} <Text style={styles.name}>• {coin.name}</Text>
                </Text>
                <Text style={styles.network}>{coin.network}</Text>
              </View>

              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.usdPrice}>
                  ${coin.usdPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </Text>
                <Text style={styles.ngnPrice}>
                  ₦{ngnPrice.toLocaleString('en-NG')}
                </Text>
                <View style={styles.tradeRow}>
                  <ArrowLeftRight size={11} color={Theme.neonGreen} />
                  <Text style={styles.tradeLabel}>Swap</Text>
                </View>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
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
  fxText: { color: Theme.textPrimary, fontSize: 13, fontWeight: '700' },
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
  tradeRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  tradeLabel: { color: Theme.neonGreen, fontSize: 11, fontWeight: '800' },
});
