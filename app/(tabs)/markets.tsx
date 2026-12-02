import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  StatusBar,
  RefreshControl,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TrendingUp } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Theme } from '../../constants/theme';
import { CoinIcon } from '../../components/CoinIcon';
import { fetchLiveMarketPrices } from '../../services/marketApi';

interface MarketCoin {
  symbol: 'BTC' | 'ETH' | 'SOL' | 'TON' | 'BNB' | 'USDC' | 'USDT';
  name: string;
  priceUsd: number;
  change24h: number;
}

export default function MarketsScreen() {
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);
  const [ngnRate, setNgnRate] = useState(1620);
  const [coins, setCoins] = useState<MarketCoin[]>([
    { symbol: 'BTC', name: 'Bitcoin', priceUsd: 92400, change24h: 2.4 },
    { symbol: 'ETH', name: 'Ethereum', priceUsd: 3320, change24h: 1.9 },
    { symbol: 'SOL', name: 'Solana', priceUsd: 185, change24h: 4.1 },
    { symbol: 'TON', name: 'Toncoin', priceUsd: 5.4, change24h: 1.2 },
    { symbol: 'BNB', name: 'BNB', priceUsd: 640, change24h: 1.7 },
    { symbol: 'USDC', name: 'USD Coin', priceUsd: 1.0, change24h: 0.01 },
    { symbol: 'USDT', name: 'Tether USD', priceUsd: 1.0, change24h: 0.0 },
  ]);

  const loadMarkets = useCallback(async () => {
    setRefreshing(true);
    try {
      const live = await fetchLiveMarketPrices();
      if (live.ngnPerUsd > 0) setNgnRate(live.ngnPerUsd);
      setCoins((prev) =>
        prev.map((c) => {
          if (c.symbol === 'BTC' && live.btcUsd > 0) return { ...c, priceUsd: live.btcUsd };
          if (c.symbol === 'SOL' && live.solUsd > 0) return { ...c, priceUsd: live.solUsd };
          if (c.symbol === 'BNB' && live.bnbUsd > 0) return { ...c, priceUsd: live.bnbUsd };
          return c;
        })
      );
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadMarkets();
  }, [loadMarkets]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={loadMarkets}
            tintColor={Theme.neonGreen}
          />
        }
      >
        <View style={styles.headerRow}>
          <TrendingUp size={20} color={Theme.neonGreen} />
          <Text style={styles.headerTitle}>Markets</Text>
        </View>
        <Text style={styles.subTitle}>Live USD & NGN rates • Tap any token to buy</Text>

        {coins.map((coin) => {
          const ngnPrice = Math.round(coin.priceUsd * ngnRate);
          const positive = coin.change24h >= 0;
          return (
            <TouchableOpacity
              key={coin.symbol}
              style={styles.rowCard}
              onPress={() => router.push({ pathname: '/buy', params: { coin: coin.symbol } })}
            >
              <View style={styles.leftRow}>
                <CoinIcon symbol={coin.symbol} size={38} />
                <View>
                  <Text style={styles.coinName}>{coin.name}</Text>
                  <Text style={styles.coinSymbol}>{coin.symbol}</Text>
                </View>
              </View>

              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.priceUsd}>
                  ${coin.priceUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </Text>
                <View style={styles.ngnPriceRow}>
                  <CoinIcon symbol="NGN" size={14} />
                  <Text style={styles.priceNgn}>₦{ngnPrice.toLocaleString('en-NG')}</Text>
                </View>
                <Text style={[styles.changeText, { color: positive ? Theme.neonGreen : '#FF6B6B' }]}>
                  {positive ? '+' : ''}
                  {coin.change24h.toFixed(2)}%
                </Text>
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
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerTitle: { color: Theme.textPrimary, fontSize: 22, fontWeight: '900' },
  subTitle: { color: Theme.textSecondary, fontSize: 12, marginTop: 4, marginBottom: 16 },
  rowCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Theme.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 10,
  },
  leftRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  coinName: { color: Theme.textPrimary, fontSize: 15, fontWeight: '800' },
  coinSymbol: { color: Theme.textSecondary, fontSize: 12, fontWeight: '700', marginTop: 2 },
  priceUsd: { color: Theme.textPrimary, fontSize: 15, fontWeight: '800' },
  ngnPriceRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  priceNgn: { color: Theme.neonCyan, fontSize: 12, fontWeight: '700' },
  changeText: { fontSize: 11, fontWeight: '800', marginTop: 2 },
});
