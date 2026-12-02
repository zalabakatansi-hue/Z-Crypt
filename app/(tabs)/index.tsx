import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  Alert,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ShieldCheck,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  Landmark,
  KeyRound,
  Wallet,
  Sparkles,
  Send,
  PlusCircle,
  X,
  History,
  RefreshCw,
  Bell,
} from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Theme } from '../../constants/theme';
import { CoinIcon } from '../../components/CoinIcon';
import { fetchLiveMarketPrices } from '../../services/marketApi';
import {
  getStoredPasskeyWallet,
  enrollOrUnlockPasskeyWallet,
  PasskeyWalletAccount,
} from '../../services/passkeyWallet';
import { getVerifiedNinProfile } from '../../services/kycStorage';
import { fetchTransactions, ZCryptTransaction } from '../../services/transactionsApi';
import { fetchOnChainBalances } from '../../services/chainBalances';
import {
  getStatusAlerts,
  markAlertSeen,
  StatusAlertItem,
} from '../../services/alertsStorage';

// How long the banner stays visible on screen before disappearing (e.g. 15_000 = 15s, 120_000 = 2m)
const BANNER_DURATION_MS = 15_000;

interface AssetItem {
  symbol: 'USDC' | 'USDT' | 'BTC' | 'SOL' | 'BNB';
  name: string;
  network: string;
  balance: number;
  usdPrice: number;
  change24h: number;
}

export default function WalletHomeScreen() {
  const router = useRouter();
  const [passkeyWallet, setPasskeyWallet] = useState<PasskeyWalletAccount | null>(null);
  const [isKycVerified, setIsKycVerified] = useState(false);
  const [recentTx, setRecentTx] = useState<ZCryptTransaction[]>([]);
  const [activeBanner, setActiveBanner] = useState<StatusAlertItem | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<AssetItem | null>(null);
  const [syncingChain, setSyncingChain] = useState(false);
  const [chainLive, setChainLive] = useState(false);
  const shownAlertIdsRef = useRef<Set<string>>(new Set());

  const [assets, setAssets] = useState<AssetItem[]>([
    { symbol: 'USDC', name: 'USD Coin', network: 'BNB / Base / SOL', balance: 420.0, usdPrice: 1.0, change24h: 0.01 },
    { symbol: 'USDT', name: 'Tether USD', network: 'BNB / Tron / SOL', balance: 250.0, usdPrice: 1.0, change24h: 0.0 },
    { symbol: 'BTC', name: 'Bitcoin', network: 'Bitcoin Native', balance: 0.0085, usdPrice: 92400, change24h: 2.4 },
    { symbol: 'SOL', name: 'Solana', network: 'Solana Mainnet', balance: 3.5, usdPrice: 185, change24h: 4.1 },
    { symbol: 'BNB', name: 'BNB', network: 'BNB Smart Chain', balance: 1.2, usdPrice: 640, change24h: 1.7 },
  ]);

  const loadMarketData = useCallback(async () => {
    const live = await fetchLiveMarketPrices();
    setAssets((prev) =>
      prev.map((item) => {
        if (item.symbol === 'BTC' && live.btcUsd > 0) return { ...item, usdPrice: live.btcUsd };
        if (item.symbol === 'SOL' && live.solUsd > 0) return { ...item, usdPrice: live.solUsd };
        if (item.symbol === 'BNB' && live.bnbUsd > 0) return { ...item, usdPrice: live.bnbUsd };
        return item;
      })
    );
  }, []);

  const syncOnChainBalances = useCallback(async (walletObj?: PasskeyWalletAccount | null) => {
    const activeWallet = walletObj ?? (await getStoredPasskeyWallet());
    if (!activeWallet?.addresses) return;
    setSyncingChain(true);
    try {
      const chain = await fetchOnChainBalances(activeWallet.addresses);
      setChainLive(chain.isLive);
      setAssets((prev) =>
        prev.map((item) => {
          if (item.symbol === 'USDC') return { ...item, balance: chain.usdc };
          if (item.symbol === 'USDT') return { ...item, balance: chain.usdt };
          if (item.symbol === 'BTC') return { ...item, balance: chain.btc };
          if (item.symbol === 'SOL') return { ...item, balance: chain.sol };
          if (item.symbol === 'BNB') return { ...item, balance: chain.bnb };
          return item;
        })
      );
    } finally {
      setSyncingChain(false);
    }
  }, []);

  useEffect(() => {
    loadMarketData();
    getStoredPasskeyWallet().then((stored) => {
      if (stored) {
        setPasskeyWallet(stored);
        syncOnChainBalances(stored);
      }
    });
  }, [loadMarketData, syncOnChainBalances]);

  // Auto-hide the banner from screen after BANNER_DURATION_MS while keeping history intact
  useEffect(() => {
    if (!activeBanner) return;
    const alertId = activeBanner.id;
    shownAlertIdsRef.current.add(alertId);
    markAlertSeen(alertId);

    const timer = setTimeout(() => {
      setActiveBanner((current) => (current?.id === alertId ? null : current));
    }, BANNER_DURATION_MS);

    return () => clearTimeout(timer);
  }, [activeBanner]);

  useFocusEffect(
    useCallback(() => {
      getVerifiedNinProfile().then((profile) => {
        setIsKycVerified(Boolean(profile));
      });

      getStatusAlerts().then((alerts) => {
        const freshUnshown = alerts.find(
          (a) => !a.seen && !shownAlertIdsRef.current.has(a.id)
        );
        if (freshUnshown) {
          setActiveBanner(freshUnshown);
        }
      });

      getStoredPasskeyWallet().then(async (wallet) => {
        const list = await fetchTransactions(wallet?.addresses?.evm || null);
        setRecentTx(list.slice(0, 3));
      });
    }, [])
  );

  const totalUsd = assets.reduce((sum, item) => sum + item.balance * item.usdPrice, 0);

  const handlePasskeyPress = async () => {
    try {
      const wallet = await enrollOrUnlockPasskeyWallet(
        passkeyWallet
          ? 'Unlock Z-Crypt Passkey Wallet'
          : 'Create Z-Crypt Self-Custodial Passkey Wallet'
      );
      setPasskeyWallet(wallet);
      syncOnChainBalances(wallet);
      Alert.alert(
        `${wallet.biometricType} Active`,
        `Key ID: ${wallet.credentialId}\n\nBTC: ${wallet.addresses.bitcoin}\n\nSOL: ${wallet.addresses.solana}\n\nBNB/EVM: ${wallet.addresses.evm}`
      );
    } catch (err: any) {
      Alert.alert('Passkey Cancelled', err?.message || 'Could not authenticate passkey.');
    }
  };

  const hideBannerNow = () => {
    setActiveBanner(null);
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <Sparkles size={20} color={Theme.neonGreen} />
            <Text style={styles.brandTitle}>Z-CRYPT</Text>
          </View>

          <TouchableOpacity
            style={[styles.passkeyPill, passkeyWallet && styles.passkeyPillActive]}
            onPress={handlePasskeyPress}
          >
            <KeyRound size={14} color={passkeyWallet ? Theme.neonGreen : Theme.neonCyan} />
            <Text style={[styles.passkeyText, passkeyWallet && styles.passkeyTextActive]}>
              {passkeyWallet ? 'Passkey Active' : 'Setup Passkey'}
            </Text>
          </TouchableOpacity>
        </View>

        {activeBanner && (
          <View style={styles.alertBanner}>
            <TouchableOpacity
              style={styles.alertBody}
              onPress={() => {
                setActiveBanner(null);
                router.push('/transactions');
              }}
            >
              <Bell size={16} color={Theme.neonGreen} />
              <View style={{ flex: 1 }}>
                <Text style={styles.alertTitle}>{activeBanner.title}</Text>
                <Text style={styles.alertMessage} numberOfLines={1}>
                  {activeBanner.message}
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={hideBannerNow}
            >
              <X size={16} color={Theme.textSecondary} />
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.balanceCard}>
          <View style={styles.rowBetween}>
            <Text style={styles.balanceLabel}>
              SELF-CUSTODIAL PORTFOLIO {chainLive ? '• ON-CHAIN SYNCED' : ''}
            </Text>
            <TouchableOpacity onPress={() => syncOnChainBalances()}>
              {syncingChain ? (
                <ActivityIndicator size="small" color={Theme.neonCyan} />
              ) : (
                <RefreshCw size={14} color={Theme.neonCyan} />
              )}
            </TouchableOpacity>
          </View>

          <Text style={styles.usdAmount}>
            ${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </Text>

          <View style={styles.primaryRow}>
            <TouchableOpacity style={styles.actionBtn} onPress={() => router.push('/buy')}>
              <PlusCircle size={16} color={Theme.darkTextOnNeon} />
              <Text style={styles.actionBtnText}>Buy Crypto</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.sellBtn} onPress={() => router.push('/offramp')}>
              <Landmark size={16} color={Theme.neonCyan} />
              <Text style={styles.sellBtnText}>Sell Crypto</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.actionRow}>
            <TouchableOpacity style={styles.secondaryBtn} onPress={() => router.push('/receive')}>
              <ArrowDownLeft size={15} color={Theme.neonGreen} />
              <Text style={styles.secondaryBtnText}>Receive</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.secondaryBtn} onPress={() => router.push('/send')}>
              <Send size={14} color={Theme.neonGreen} />
              <Text style={styles.secondaryBtnText}>Send</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.secondaryBtn} onPress={() => router.push('/(tabs)/two')}>
              <ArrowLeftRight size={14} color={Theme.neonCyan} />
              <Text style={styles.secondaryBtnText}>Swap</Text>
            </TouchableOpacity>
          </View>
        </View>

        {!isKycVerified && (
          <TouchableOpacity style={styles.kycCard} onPress={() => router.push('/kyc')}>
            <View style={styles.rowBetween}>
              <View style={styles.rowGap}>
                <ShieldCheck size={18} color={Theme.neonGreen} />
                <Text style={styles.kycTitle}>One-Time NIN Verification</Text>
              </View>
              <ArrowUpRight size={18} color={Theme.textSecondary} />
            </View>
            <Text style={styles.kycSub}>
              Verify your 11-digit NIN + live selfie once to unlock full access and NGN bank payouts.
            </Text>
          </TouchableOpacity>
        )}

        <View style={styles.sectionHeaderRow}>
          <View style={styles.rowGap}>
            <History size={15} color={Theme.textSecondary} />
            <Text style={styles.sectionTitle}>RECENT ACTIVITY</Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/transactions')}>
            <Text style={styles.seeAllText}>See All</Text>
          </TouchableOpacity>
        </View>

        {recentTx.length === 0 ? (
          <TouchableOpacity style={styles.emptyActivityCard} onPress={() => router.push('/transactions')}>
            <Text style={styles.emptyActivityText}>
              No recent orders yet. Buy or sell crypto to track live activity.
            </Text>
          </TouchableOpacity>
        ) : (
          recentTx.map((tx) => (
            <TouchableOpacity
              key={tx.id}
              style={styles.activityCard}
              onPress={() => router.push('/transactions')}
            >
              <View style={styles.assetLeftRow}>
                <CoinIcon symbol={tx.coin} size={32} />
                <View>
                  <Text style={styles.activityTitle}>
                    {tx.type === 'BUY_CRYPTO'
                      ? `Buy ${tx.coin}`
                      : tx.type === 'SELL_CRYPTO'
                      ? `Sell ${tx.coin} -> NGN`
                      : `${tx.type} • ${tx.coin}`}
                  </Text>
                  <Text style={styles.activitySub}>
                    {tx.status === 'pending_payment' ? 'Pending Payment' : 'Completed'}
                  </Text>
                </View>
              </View>
              <Text style={styles.activityAmount}>
                {tx.amountNgn != null
                  ? `₦${Number(tx.amountNgn).toLocaleString('en-NG')}`
                  : tx.cryptoAmount != null
                  ? `${tx.cryptoAmount} ${tx.coin}`
                  : tx.coin}
              </Text>
            </TouchableOpacity>
          ))
        )}

        <View style={[styles.sectionHeader, { marginTop: 18 }]}>
          <Wallet size={15} color={Theme.textSecondary} />
          <Text style={styles.sectionTitle}>MULTI-CHAIN BALANCES (TAP AN ASSET)</Text>
        </View>

        {assets.map((item) => {
          const usdValue = item.balance * item.usdPrice;
          return (
            <TouchableOpacity
              key={item.symbol}
              style={styles.assetCard}
              activeOpacity={0.75}
              onPress={() => setSelectedAsset(item)}
            >
              <View style={styles.assetLeftRow}>
                <CoinIcon symbol={item.symbol} size={38} />
                <View>
                  <Text style={styles.assetSymbol}>
                    {item.symbol} • <Text style={styles.assetName}>{item.name}</Text>
                  </Text>
                  <Text style={styles.assetNet}>{item.network}</Text>
                </View>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.assetUsd}>
                  ${usdValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </Text>
                <Text style={styles.assetBal}>
                  {item.balance} {item.symbol}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Modal
        visible={Boolean(selectedAsset)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedAsset(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {selectedAsset && (
              <>
                <View style={styles.rowBetween}>
                  <View style={styles.assetLeftRow}>
                    <CoinIcon symbol={selectedAsset.symbol} size={34} />
                    <Text style={styles.modalTitle}>
                      {selectedAsset.name} ({selectedAsset.symbol})
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => setSelectedAsset(null)}>
                    <X size={20} color={Theme.textSecondary} />
                  </TouchableOpacity>
                </View>

                <Text style={styles.modalNet}>{selectedAsset.network}</Text>
                <Text style={styles.modalPrice}>
                  Price: ${selectedAsset.usdPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </Text>
                <Text style={styles.modalBal}>
                  Balance: {selectedAsset.balance} {selectedAsset.symbol}
                </Text>

                <View style={styles.modalActions}>
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() => {
                      const coin = selectedAsset.symbol;
                      setSelectedAsset(null);
                      router.push({ pathname: '/buy', params: { coin } });
                    }}
                  >
                    <Text style={styles.actionBtnText}>Buy</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.secondaryBtn}
                    onPress={() => {
                      const coin = selectedAsset.symbol;
                      setSelectedAsset(null);
                      router.push({ pathname: '/offramp', params: { coin } });
                    }}
                  >
                    <Text style={styles.secondaryBtnText}>Sell</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.secondaryBtn}
                    onPress={() => {
                      const coin = selectedAsset.symbol;
                      setSelectedAsset(null);
                      router.push({ pathname: '/receive', params: { coin } });
                    }}
                  >
                    <Text style={styles.secondaryBtnText}>Receive</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.secondaryBtn}
                    onPress={() => {
                      setSelectedAsset(null);
                      router.push('/send');
                    }}
                  >
                    <Text style={styles.secondaryBtnText}>Send</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.secondaryBtn}
                    onPress={() => {
                      setSelectedAsset(null);
                      router.push('/(tabs)/two');
                    }}
                  >
                    <Text style={styles.secondaryBtnText}>Swap</Text>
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
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandTitle: { color: Theme.textPrimary, fontSize: 20, fontWeight: '900', letterSpacing: 1 },
  passkeyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  passkeyPillActive: {
    backgroundColor: '#07291E',
    borderColor: Theme.neonGreen,
  },
  passkeyText: { color: Theme.neonCyan, fontSize: 12, fontWeight: '800' },
  passkeyTextActive: { color: Theme.neonGreen },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#07291E',
    borderRadius: 15,
    padding: 12,
    borderWidth: 1,
    borderColor: Theme.neonGreen,
    marginBottom: 14,
  },
  alertBody: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  alertTitle: { color: Theme.neonGreen, fontSize: 12, fontWeight: '900' },
  alertMessage: { color: Theme.textPrimary, fontSize: 11, marginTop: 1 },
  balanceCard: {
    backgroundColor: Theme.card,
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 16,
  },
  balanceLabel: { color: Theme.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  usdAmount: { color: Theme.textPrimary, fontSize: 34, fontWeight: '900', marginTop: 8 },
  primaryRow: { flexDirection: 'row', gap: 10, marginTop: 18 },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Theme.neonGreen,
    paddingVertical: 13,
    borderRadius: 14,
  },
  actionBtnText: { color: Theme.darkTextOnNeon, fontSize: 13, fontWeight: '900' },
  sellBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    paddingVertical: 13,
    borderRadius: 14,
  },
  sellBtnText: { color: Theme.neonCyan, fontSize: 13, fontWeight: '900' },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
    paddingVertical: 11,
    borderRadius: 14,
  },
  secondaryBtnText: { color: Theme.textPrimary, fontSize: 12, fontWeight: '800' },
  kycCard: {
    backgroundColor: '#071F29',
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    marginBottom: 18,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  assetLeftRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  kycTitle: { color: Theme.textPrimary, fontSize: 14, fontWeight: '800' },
  kycSub: { color: Theme.textSecondary, fontSize: 12, marginTop: 6, lineHeight: 17 },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  sectionTitle: { color: Theme.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  seeAllText: { color: Theme.neonCyan, fontSize: 12, fontWeight: '800' },
  emptyActivityCard: {
    backgroundColor: Theme.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  emptyActivityText: { color: Theme.textSecondary, fontSize: 12 },
  activityCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Theme.card,
    borderRadius: 15,
    padding: 13,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 8,
  },
  activityTitle: { color: Theme.textPrimary, fontSize: 13, fontWeight: '800' },
  activitySub: { color: Theme.neonCyan, fontSize: 11, marginTop: 2, fontWeight: '700' },
  activityAmount: { color: Theme.neonGreen, fontSize: 14, fontWeight: '900' },
  assetCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Theme.card,
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 10,
  },
  assetSymbol: { color: Theme.textPrimary, fontSize: 15, fontWeight: '800' },
  assetName: { color: Theme.textSecondary, fontSize: 13, fontWeight: '600' },
  assetNet: { color: Theme.textSecondary, fontSize: 11, marginTop: 3 },
  assetUsd: { color: Theme.textPrimary, fontSize: 15, fontWeight: '800' },
  assetBal: { color: Theme.textSecondary, fontSize: 12, marginTop: 3 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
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
  modalTitle: { color: Theme.textPrimary, fontSize: 18, fontWeight: '900' },
  modalNet: { color: Theme.neonCyan, fontSize: 12, fontWeight: '700', marginTop: 8 },
  modalPrice: { color: Theme.textSecondary, fontSize: 13, marginTop: 10 },
  modalBal: { color: Theme.textPrimary, fontSize: 14, fontWeight: '800', marginTop: 4 },
  modalActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 20, marginBottom: 10 },
});
