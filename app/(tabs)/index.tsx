import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Repeat,
  Landmark,
  ShieldCheck,
  Eye,
  EyeOff,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Theme } from '../../constants/theme';
import { fetchLiveMarketPrices, LivePrices } from '../../services/marketApi';

export default function HomeScreen() {
  const router = useRouter();
  const [hideBalance, setHideBalance] = useState(false);

  const [prices, setPrices] = useState<LivePrices>({
    btcUsd: 92400,
    btcChange: 2.4,
    solUsd: 215.2,
    solChange: 4.8,
    bnbUsd: 645.0,
    bnbChange: 1.2,
    ngnPerUsd: 1620,
    isLive: false,
    source: 'Cached Baseline',
  });

  const loadPrices = () => {
    fetchLiveMarketPrices().then(setPrices);
  };

  useEffect(() => {
    loadPrices();
  }, []);

  const usdcBalance = 965.5;

  const liveAssets = [
    {
      id: 'btc',
      name: 'Bitcoin',
      symbol: 'BTC',
      balance: 0.042,
      priceUsd: prices.btcUsd,
      change24h: `${prices.btcChange >= 0 ? '+' : ''}${prices.btcChange}%`,
      accent: '#F7931A',
    },
    {
      id: 'sol',
      name: 'Solana',
      symbol: 'SOL',
      balance: 14.5,
      priceUsd: prices.solUsd,
      change24h: `${prices.solChange >= 0 ? '+' : ''}${prices.solChange}%`,
      accent: '#00F59B',
    },
    {
      id: 'bnb',
      name: 'BNB Chain',
      symbol: 'BNB',
      balance: 2.15,
      priceUsd: prices.bnbUsd,
      change24h: `${prices.bnbChange >= 0 ? '+' : ''}${prices.bnbChange}%`,
      accent: '#00D8FF',
    },
  ];

  const totalUsd =
    usdcBalance +
    liveAssets.reduce((sum, item) => sum + item.balance * item.priceUsd, 0);

  const totalNgn = totalUsd * prices.ngnPerUsd;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Top Bar */}
        <View style={styles.topBar}>
          <View>
            <Text style={styles.brand}>Z-CRYPT</Text>
            <TouchableOpacity
              style={styles.verifiedRow}
              onPress={() => router.push('/kyc')}
            >
              <ShieldCheck size={14} color={Theme.neonCyan} />
              <Text style={styles.verifiedText}>
                NIN Verified • Passkey Active
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Portfolio Card */}
        <View style={styles.portfolioCard}>
          <View style={styles.cardTopRow}>
            <Text style={styles.portfolioLabel}>SELF-CUSTODY PORTFOLIO</Text>
            <TouchableOpacity onPress={() => setHideBalance(!hideBalance)}>
              {hideBalance ? (
                <EyeOff size={18} color={Theme.neonGreen} />
              ) : (
                <Eye size={18} color={Theme.neonGreen} />
              )}
            </TouchableOpacity>
          </View>

          <Text style={styles.totalUsd}>
            {hideBalance
              ? '••••••••'
              : `$${totalUsd.toLocaleString('en-US', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}`}
          </Text>

          <Text style={styles.totalNgn}>
            {hideBalance
              ? '••••••••'
              : `≈ ₦${Math.round(totalNgn).toLocaleString('en-NG')} NGN`}
          </Text>

          <TouchableOpacity onPress={loadPrices} style={styles.feedRow}>
            <Text
              style={[
                styles.feedText,
                { color: prices.isLive ? Theme.neonGreen : Theme.neonCyan },
              ]}
            >
              {prices.source} • Tap to Refresh
            </Text>
          </TouchableOpacity>

          {/* Quick Actions */}
          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={styles.actionItem}
              onPress={() => router.push('/receive')}
            >
              <View style={styles.actionIconBox}>
                <ArrowDownLeft size={20} color={Theme.neonGreen} />
              </View>
              <Text style={styles.actionLabel}>Receive</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionItem}
              onPress={() => router.push('/receive')}
            >
              <View style={styles.actionIconBox}>
                <ArrowUpRight size={20} color={Theme.neonCyan} />
              </View>
              <Text style={styles.actionLabel}>Send</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionItem}
              onPress={() => router.push('/(tabs)/two')}
            >
              <View style={styles.actionIconBox}>
                <Repeat size={20} color={Theme.neonGreen} />
              </View>
              <Text style={styles.actionLabel}>Swap</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionItem}
              onPress={() => router.push('/offramp')}
            >
              <View style={styles.actionIconBox}>
                <Landmark size={20} color={Theme.neonCyan} />
              </View>
              <Text style={styles.actionLabel}>Cash Out</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Multi-Chain Stablecoins */}
        <Text style={styles.sectionHeader}>STABLECOINS // MULTI-CHAIN</Text>
        <View style={styles.assetCard}>
          <View style={[styles.tokenBadge, { borderColor: Theme.neonCyan }]}>
            <Text style={[styles.tokenLetter, { color: Theme.neonCyan }]}>$</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.assetName}>USDC Unified</Text>
            <Text style={styles.assetSub}>BSC • Solana • Base • Arbitrum</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.assetUsd}>${usdcBalance.toFixed(2)}</Text>
            <Text style={styles.chainTag}>4 Chains</Text>
          </View>
        </View>

        {/* Spot Assets */}
        <Text style={styles.sectionHeader}>SPOT & SWAP ASSETS</Text>
        {liveAssets.map((asset) => {
          const val = asset.balance * asset.priceUsd;
          return (
            <View key={asset.id} style={styles.assetCard}>
              <View style={[styles.tokenBadge, { borderColor: asset.accent }]}>
                <Text style={[styles.tokenLetter, { color: asset.accent }]}>
                  {asset.symbol[0]}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.assetName}>{asset.name}</Text>
                <Text style={styles.assetSub}>
                  {asset.balance} {asset.symbol}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.assetUsd}>
                  ${val.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </Text>
                <Text style={styles.changeText}>{asset.change24h}</Text>
              </View>
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  brand: {
    color: Theme.textPrimary,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 1,
  },
  verifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 3,
  },
  verifiedText: { color: Theme.neonCyan, fontSize: 12, fontWeight: '600' },
  portfolioCard: {
    backgroundColor: '#0A1918',
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: Theme.neonGreen,
    marginBottom: 22,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  portfolioLabel: {
    color: Theme.neonGreen,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  totalUsd: {
    color: Theme.textPrimary,
    fontSize: 34,
    fontWeight: '900',
    marginTop: 8,
  },
  totalNgn: {
    color: Theme.textSecondary,
    fontSize: 14,
    fontWeight: '600',
    marginTop: 4,
  },
  feedRow: {
    marginTop: 6,
  },
  feedText: {
    fontSize: 11,
    fontWeight: '700',
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 22,
  },
  actionItem: { alignItems: 'center', gap: 6 },
  actionIconBox: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionLabel: { color: Theme.textPrimary, fontSize: 12, fontWeight: '700' },
  sectionHeader: {
    color: Theme.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
    marginBottom: 10,
  },
  assetCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Theme.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 10,
  },
  tokenBadge: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1.5,
    backgroundColor: Theme.cardElevated,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tokenLetter: { fontSize: 16, fontWeight: '900' },
  assetName: { color: Theme.textPrimary, fontSize: 15, fontWeight: '800' },
  assetSub: { color: Theme.textSecondary, fontSize: 12, marginTop: 2 },
  assetUsd: { color: Theme.textPrimary, fontSize: 15, fontWeight: '800' },
  chainTag: { color: Theme.neonGreen, fontSize: 12, fontWeight: '700', marginTop: 2 },
  changeText: { color: Theme.neonGreen, fontSize: 12, fontWeight: '700', marginTop: 2 },
});
