import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Repeat,
  Landmark,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Activity,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Theme } from '../../constants/theme';

const NGN_RATE = 1620;

const ASSETS = [
  {
    id: 'btc',
    name: 'Bitcoin',
    symbol: 'BTC',
    balance: 0.042,
    priceUsd: 92400,
    change24h: '+2.4%',
    accent: '#F7931A',
  },
  {
    id: 'sol',
    name: 'Solana',
    symbol: 'SOL',
    balance: 14.5,
    priceUsd: 215.2,
    change24h: '+4.8%',
    accent: '#00F59B',
  },
  {
    id: 'bnb',
    name: 'BNB Chain',
    symbol: 'BNB',
    balance: 2.15,
    priceUsd: 645.0,
    change24h: '+1.2%',
    accent: '#00D8FF',
  },
];

const USDC_CHAINS = [
  { chain: 'BNB Smart Chain (BEP20)', amount: 420.0 },
  { chain: 'Solana (SPL)', amount: 310.5 },
  { chain: 'Base', amount: 150.0 },
  { chain: 'Arbitrum One', amount: 85.0 },
];

export default function HomeScreen() {
  const router = useRouter();
  const [showNgn, setShowNgn] = useState(false);
  const [hideBalance, setHideBalance] = useState(false);
  const [usdcExpanded, setUsdcExpanded] = useState(false);

  const totalUsdc = USDC_CHAINS.reduce((acc, item) => acc + item.amount, 0);
  const totalCryptoUsd = ASSETS.reduce(
    (acc, item) => acc + item.balance * item.priceUsd,
    0
  );
  const totalPortfolioUsd = totalCryptoUsd + totalUsdc;

  const formattedTotal = hideBalance
    ? '••••••••'
    : showNgn
    ? `₦${(totalPortfolioUsd * NGN_RATE).toLocaleString('en-NG', {
        maximumFractionDigits: 0,
      })}`
    : `$${totalPortfolioUsd.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Top Header */}
        <View style={styles.header}>
          <View>
            <View style={styles.brandRow}>
              <Activity size={18} color={Theme.neonGreen} />
              <Text style={styles.brandTitle}>Z-CRYPT</Text>
            </View>
            <View style={styles.kycBadge}>
              <ShieldCheck size={14} color={Theme.neonCyan} />
              <Text style={styles.kycText}>NIN Verified • Passkey Active</Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.currencyToggle}
            onPress={() => setShowNgn(!showNgn)}
          >
            <Text style={styles.currencyToggleText}>
              {showNgn ? 'NGN ₦' : 'USD $'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Neon Portfolio Card */}
        <View style={styles.balanceCard}>
          <View style={styles.balanceTopRow}>
            <Text style={styles.balanceLabel}>SELF-CUSTODY PORTFOLIO</Text>
            <TouchableOpacity onPress={() => setHideBalance(!hideBalance)}>
              {hideBalance ? (
                <EyeOff size={18} color={Theme.neonGreen} />
              ) : (
                <Eye size={18} color={Theme.neonGreen} />
              )}
            </TouchableOpacity>
          </View>

          <Text style={styles.balanceAmount}>{formattedTotal}</Text>

          <Text style={styles.subBalance}>
            {hideBalance
              ? '••••'
              : showNgn
              ? `≈ $${totalPortfolioUsd.toFixed(2)} USD`
              : `≈ ₦${(totalPortfolioUsd * NGN_RATE).toLocaleString('en-NG', {
                  maximumFractionDigits: 0,
                })} NGN`}
          </Text>

          {/* 4 Quick Actions */}
          <View style={styles.actionsRow}>
            <ActionBtn
              icon={<ArrowDownLeft size={20} color={Theme.neonGreen} />}
              label="Receive"
              onPress={() => router.push('/receive')}
            />
            <ActionBtn
              icon={<ArrowUpRight size={20} color={Theme.neonCyan} />}
              label="Send"
              onPress={() => {}}
            />
            <ActionBtn
              icon={<Repeat size={20} color={Theme.neonGreen} />}
              label="Swap"
              onPress={() => router.push('/(tabs)/two')}
            />
            <ActionBtn
              icon={<Landmark size={20} color={Theme.neonCyan} />}
              label="Cash Out"
              onPress={() => router.push('/offramp')}
            />
          </View>
        </View>

        {/* Multi-Chain USDC */}
        <Text style={styles.sectionTitle}>Stablecoins // Multi-Chain</Text>
        <TouchableOpacity
          style={styles.assetCard}
          activeOpacity={0.85}
          onPress={() => setUsdcExpanded(!usdcExpanded)}
        >
          <View style={styles.assetMainRow}>
            <View style={[styles.coinIcon, { borderColor: Theme.neonCyan }]}>
              <Text style={[styles.coinIconText, { color: Theme.neonCyan }]}>$</Text>
            </View>
            <View style={styles.assetInfo}>
              <Text style={styles.assetName}>USDC Unified</Text>
              <Text style={styles.assetNetwork}>
                BSC • Solana • Base • Arbitrum
              </Text>
            </View>
            <View style={styles.assetRight}>
              <Text style={styles.assetUsd}>
                {hideBalance ? '••••' : `$${totalUsdc.toFixed(2)}`}
              </Text>
              <View style={styles.expandRow}>
                <Text style={styles.expandText}>4 Chains</Text>
                {usdcExpanded ? (
                  <ChevronUp size={14} color={Theme.neonGreen} />
                ) : (
                  <ChevronDown size={14} color={Theme.neonGreen} />
                )}
              </View>
            </View>
          </View>

          {usdcExpanded && (
            <View style={styles.chainBreakdown}>
              {USDC_CHAINS.map((item) => (
                <View key={item.chain} style={styles.chainRow}>
                  <Text style={styles.chainName}>{item.chain}</Text>
                  <Text style={styles.chainAmount}>
                    {hideBalance ? '••••' : `${item.amount.toFixed(2)} USDC`}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </TouchableOpacity>

        {/* Core Crypto Markets */}
        <Text style={styles.sectionTitle}>Spot & Swap Assets</Text>
        {ASSETS.map((asset) => {
          const usdVal = asset.balance * asset.priceUsd;
          return (
            <TouchableOpacity key={asset.id} style={styles.assetCard}>
              <View style={styles.assetMainRow}>
                <View style={[styles.coinIcon, { borderColor: asset.accent }]}>
                  <Text style={[styles.coinIconText, { color: asset.accent }]}>
                    {asset.symbol[0]}
                  </Text>
                </View>
                <View style={styles.assetInfo}>
                  <Text style={styles.assetName}>{asset.name}</Text>
                  <Text style={styles.assetNetwork}>
                    {asset.balance} {asset.symbol}
                  </Text>
                </View>
                <View style={styles.assetRight}>
                  <Text style={styles.assetUsd}>
                    {hideBalance
                      ? '••••'
                      : `$${usdVal.toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}`}
                  </Text>
                  <Text style={styles.changePositive}>{asset.change24h}</Text>
                </View>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

function ActionBtn({
  icon,
  label,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity style={styles.actionItem} onPress={onPress}>
      <View style={styles.actionCircle}>{icon}</View>
      <Text style={styles.actionLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  brandTitle: {
    color: Theme.textPrimary,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  kycBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  kycText: { color: Theme.neonCyan, fontSize: 12, fontWeight: '600' },
  currencyToggle: {
    backgroundColor: Theme.cardElevated,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Theme.neonCyan,
  },
  currencyToggleText: {
    color: Theme.neonCyan,
    fontSize: 12,
    fontWeight: '700',
  },
  balanceCard: {
    backgroundColor: Theme.card,
    borderRadius: 24,
    padding: 20,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: Theme.neonGreen,
  },
  balanceTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  balanceLabel: {
    color: Theme.neonGreen,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  balanceAmount: {
    color: Theme.textPrimary,
    fontSize: 36,
    fontWeight: '900',
    marginTop: 6,
  },
  subBalance: {
    color: Theme.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 20,
  },
  actionItem: { alignItems: 'center', gap: 6 },
  actionCircle: {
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
  sectionTitle: {
    color: Theme.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  assetCard: {
    backgroundColor: Theme.card,
    borderRadius: 18,
    padding: 15,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  assetMainRow: { flexDirection: 'row', alignItems: 'center' },
  coinIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  coinIconText: { fontSize: 18, fontWeight: '800' },
  assetInfo: { flex: 1 },
  assetName: { color: Theme.textPrimary, fontSize: 16, fontWeight: '700' },
  assetNetwork: { color: Theme.textSecondary, fontSize: 12, marginTop: 2 },
  assetRight: { alignItems: 'flex-end' },
  assetUsd: { color: Theme.textPrimary, fontSize: 16, fontWeight: '700' },
  changePositive: {
    color: Theme.neonGreen,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  expandRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  expandText: { color: Theme.neonGreen, fontSize: 12, fontWeight: '600' },
  chainBreakdown: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Theme.border,
    gap: 8,
  },
  chainRow: { flexDirection: 'row', justifyContent: 'space-between' },
  chainName: { color: Theme.textSecondary, fontSize: 13 },
  chainAmount: { color: Theme.textPrimary, fontSize: 13, fontWeight: '600' },
});
