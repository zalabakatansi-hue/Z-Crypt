import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  Modal,
  ActivityIndicator,
  Image,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ShieldCheck,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  Landmark,
  Wallet,
  Send,
  PlusCircle,
  X,
  History,
  RefreshCw,
  Bell,
  Menu,
  User,
  UserPlus,
  Headphones,
  HelpCircle,
  MessageSquarePlus,
  ChevronRight,
  ChevronDown,
  Layers,
} from 'lucide-react-native';
import * as SecureStore from 'expo-secure-store';
import { useRouter, useFocusEffect } from 'expo-router';
import { Theme } from '../../constants/theme';
import { CoinIcon } from '../../components/CoinIcon';
import * as MarketApi from '../../services/marketApi';
import * as PasskeyWallet from '../../services/passkeyWallet';
import * as KycStorage from '../../services/kycStorage';
import * as TransactionsApi from '../../services/transactionsApi';
import * as ChainBalances from '../../services/chainBalances';
import * as AlertsStorage from '../../services/alertsStorage';

const BANNER_DURATION_MS = 8_000;
const NICKNAME_STORAGE_KEY = 'zcrypt_user_crypto_nickname_v1';
const AVATAR_STORAGE_KEY = 'zcrypt_user_avatar_uri_v1';
const BALANCES_OVERRIDE_KEY = 'zcrypt_wallet_balances_v1';
const CHAIN_SYNC_TIMEOUT_MS = 6_000;
const PROFILE_ACCOUNT_ROUTE = '/(tabs)/account';
const DEFAULT_APP_ICON = require('../../assets/images/icon.png');

interface AssetItem {
  symbol: 'USDC' | 'USDT' | 'BTC' | 'SOL' | 'BNB';
  name: string;
  network: string;
  balance: number;
  usdPrice: number;
  change24h: number;
}

function formatPortfolioTitle(rawName: string, chainLive: boolean): string {
  const cleaned = rawName.trim().toUpperCase();
  const base = cleaned
    ? cleaned.endsWith('S')
      ? `${cleaned}’ PORTFOLIO`
      : `${cleaned}’S PORTFOLIO`
    : 'PORTFOLIO';
  return chainLive ? `${base} • ON-CHAIN SYNCED` : base;
}

function formatTxLabel(tx: TransactionsApi.ZCryptTransaction): string {
  if (tx.type === 'BUY_CRYPTO') return `Buy ${tx.coin}`;
  if (tx.type === 'SELL_CRYPTO') return `Sell ${tx.coin} -> NGN`;
  return `${tx.type} • ${tx.coin}`;
}

function formatTxStatus(status?: string): string {
  if (!status) return 'Completed';
  if (status === 'pending_payment') return 'Pending Payment';
  return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatCreatedAt(raw?: unknown): string {
  if (!raw) return '—';
  const date = new Date(String(raw));
  if (Number.isNaN(date.getTime())) return String(raw);
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShortAlertTime(raw?: unknown): string {
  if (!raw) return 'Recent';
  const date = new Date(String(raw));
  if (Number.isNaN(date.getTime())) return String(raw);
  return date.toLocaleString('en-NG', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getTxExtraMeta(tx: TransactionsApi.ZCryptTransaction): {
  txHash: string;
  network: string;
  createdAt: string;
} {
  const record = tx as Record<string, unknown>;
  const rawHash = record.txHash ?? record.tx_hash ?? record.hash;
  const rawNetwork = record.network ?? record.chain;
  const rawCreatedAt =
    record.createdAt ?? record.created_at ?? record.timestamp;

  return {
    txHash: rawHash ? String(rawHash) : '—',
    network: rawNetwork ? String(rawNetwork) : '—',
    createdAt: formatCreatedAt(rawCreatedAt),
  };
}

async function loadSavedNickname(): Promise<string> {
  try {
    if (typeof SecureStore.getItemAsync === 'function') {
      const value = await SecureStore.getItemAsync(NICKNAME_STORAGE_KEY);
      return value ? value.trim() : '';
    }
  } catch {
    // Ignore storage read error
  }
  return '';
}

async function loadSavedAvatar(): Promise<string> {
  try {
    if (typeof SecureStore.getItemAsync === 'function') {
      const uri = await SecureStore.getItemAsync(AVATAR_STORAGE_KEY);
      return uri ? uri.trim() : '';
    }
  } catch {
    // Ignore storage read error
  }
  return '';
}

async function getStoredBalanceCredits(): Promise<Record<string, number>> {
  try {
    if (typeof SecureStore.getItemAsync === 'function') {
      const raw = await SecureStore.getItemAsync(BALANCES_OVERRIDE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    }
  } catch {
    // Ignore storage read error
  }
  return {};
}

export default function WalletHomeScreen() {
  const router = useRouter();
  const [ninDisplayName, setNinDisplayName] = useState<string>('');
  const [cryptoNickname, setCryptoNickname] = useState<string>('');
  const [avatarUri, setAvatarUri] = useState<string>('');
  const [isKycVerified, setIsKycVerified] = useState(false);
  const [recentTx, setRecentTx] = useState<TransactionsApi.ZCryptTransaction[]>([]);
  const [selectedTx, setSelectedTx] = useState<TransactionsApi.ZCryptTransaction | null>(null);
  const [statusAlerts, setStatusAlerts] = useState<AlertsStorage.StatusAlertItem[]>([]);
  const [sidebarNotificationsOpen, setSidebarNotificationsOpen] = useState(true);
  const [expandedAlertId, setExpandedAlertId] = useState<string | null>(null);
  const [activeBanner, setActiveBanner] = useState<AlertsStorage.StatusAlertItem | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<AssetItem | null>(null);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [assetsModalVisible, setAssetsModalVisible] = useState(false);
  const [syncingChain, setSyncingChain] = useState(false);
  const [chainLive, setChainLive] = useState(false);

  const shownAlertIdsRef = useRef<Set<string>>(new Set());
  const syncRequestIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const chainBalancesRef = useRef<Partial<Record<AssetItem['symbol'], number>>>({});
  const creditsRef = useRef<Record<string, number>>({});

  const [assets, setAssets] = useState<AssetItem[]>([
    { symbol: 'USDC', name: 'USD Coin', network: 'BNB / Base / SOL', balance: 0, usdPrice: 1.0, change24h: 0.01 },
    { symbol: 'USDT', name: 'Tether USD', network: 'BNB / Tron / SOL', balance: 0, usdPrice: 1.0, change24h: 0.0 },
    { symbol: 'BTC', name: 'Bitcoin', network: 'Bitcoin Native', balance: 0, usdPrice: 92400, change24h: 2.4 },
    { symbol: 'SOL', name: 'Solana', network: 'Solana Mainnet', balance: 0, usdPrice: 185, change24h: 4.1 },
    { symbol: 'BNB', name: 'BNB', network: 'BNB Smart Chain', balance: 0, usdPrice: 640, change24h: 1.7 },
  ]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const recomputeAssets = useCallback(() => {
    if (!isMountedRef.current) return;
    const chainMap = chainBalancesRef.current;
    const creditsMap = creditsRef.current;

    setAssets((prev) =>
      prev.map((item) => {
        const hasChainVal = typeof chainMap[item.symbol] === 'number';
        const baseBal = hasChainVal ? Number(chainMap[item.symbol]) : 0;
        const creditBal = Number(creditsMap?.[item.symbol] ?? 0) || 0;
        return {
          ...item,
          balance: Number((baseBal + creditBal).toFixed(6)),
        };
      })
    );
  }, []);

  const fundedAssets = assets.filter((item) => Number(item.balance ?? 0) > 0);
  const activeDisplayName = cryptoNickname || ninDisplayName || '';
  const portfolioHeading = formatPortfolioTitle(activeDisplayName, chainLive);
  const drawerAvatarSource = avatarUri ? { uri: avatarUri } : DEFAULT_APP_ICON;
  const selectedTxMeta = selectedTx ? getTxExtraMeta(selectedTx) : null;

  const loadMarketData = useCallback(async () => {
    try {
      if (typeof MarketApi.fetchLiveMarketPrices !== 'function') return;
      const live = await MarketApi.fetchLiveMarketPrices();
      if (!live || !isMountedRef.current) return;
      setAssets((prev) =>
        prev.map((item) => {
          if (item.symbol === 'BTC' && live.btcUsd > 0) return { ...item, usdPrice: live.btcUsd };
          if (item.symbol === 'SOL' && live.solUsd > 0) return { ...item, usdPrice: live.solUsd };
          if (item.symbol === 'BNB' && live.bnbUsd > 0) return { ...item, usdPrice: live.bnbUsd };
          return item;
        })
      );
    } catch {
      // Keep fallback prices
    }
  }, []);

  const syncOnChainBalances = useCallback(
    async (walletObj?: PasskeyWallet.PasskeyWalletAccount | null) => {
      const requestId = ++syncRequestIdRef.current;
      let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

      try {
        const getStored = PasskeyWallet.getStoredPasskeyWallet;
        const activeWallet =
          walletObj ?? (typeof getStored === 'function' ? await getStored() : null);

        const credits = await getStoredBalanceCredits();
        if (!isMountedRef.current || syncRequestIdRef.current !== requestId) return;
        creditsRef.current = credits || {};

        if (!activeWallet?.addresses || typeof ChainBalances.fetchOnChainBalances !== 'function') {
          recomputeAssets();
          setSyncingChain(false);
          return;
        }

        setSyncingChain(true);

        const timeoutPromise = new Promise<null>((resolve) => {
          timeoutHandle = setTimeout(() => resolve(null), CHAIN_SYNC_TIMEOUT_MS);
        });

        const chain = await Promise.race([
          ChainBalances.fetchOnChainBalances(activeWallet.addresses),
          timeoutPromise,
        ]);

        if (!isMountedRef.current || syncRequestIdRef.current !== requestId) return;

        if (chain) {
          setChainLive(Boolean(chain.isLive));
          const nextChainMap: Partial<Record<AssetItem['symbol'], number>> = {
            ...chainBalancesRef.current,
          };
          if (typeof chain.usdc === 'number') nextChainMap.USDC = chain.usdc;
          if (typeof chain.usdt === 'number') nextChainMap.USDT = chain.usdt;
          if (typeof chain.btc === 'number') nextChainMap.BTC = chain.btc;
          if (typeof chain.sol === 'number') nextChainMap.SOL = chain.sol;
          if (typeof chain.bnb === 'number') nextChainMap.BNB = chain.bnb;
          chainBalancesRef.current = nextChainMap;
        }

        recomputeAssets();
      } catch {
        recomputeAssets();
      } finally {
        if (timeoutHandle) {
          clearTimeout(timeoutHandle);
        }
        if (isMountedRef.current && syncRequestIdRef.current === requestId) {
          setSyncingChain(false);
        }
      }
    },
    [recomputeAssets]
  );

  useEffect(() => {
    loadMarketData();
    if (typeof PasskeyWallet.getStoredPasskeyWallet === 'function') {
      PasskeyWallet.getStoredPasskeyWallet()
        .then((stored) => {
          if (stored) {
            syncOnChainBalances(stored);
          }
        })
        .catch(() => {});
    }
  }, [loadMarketData, syncOnChainBalances]);

  useEffect(() => {
    if (!activeBanner) return;
    const alertId = activeBanner.id;
    shownAlertIdsRef.current.add(alertId);
    if (typeof AlertsStorage.markAlertSeen === 'function') {
      AlertsStorage.markAlertSeen(alertId).catch(() => {});
    }

    const timer = setTimeout(() => {
      setActiveBanner((current) => (current?.id === alertId ? null : current));
    }, BANNER_DURATION_MS);

    return () => clearTimeout(timer);
  }, [activeBanner]);

  useFocusEffect(
    useCallback(() => {
      loadSavedNickname().then((saved) => {
        if (isMountedRef.current) {
          setCryptoNickname(saved);
        }
      });

      loadSavedAvatar().then((savedUri) => {
        if (isMountedRef.current) {
          setAvatarUri(savedUri);
        }
      });

      getStoredBalanceCredits().then((credits) => {
        if (!isMountedRef.current) return;
        creditsRef.current = credits || {};
        recomputeAssets();
      });

      if (typeof KycStorage.getVerifiedNinProfile === 'function') {
        KycStorage.getVerifiedNinProfile()
          .then((profile: any) => {
            if (!isMountedRef.current) return;
            setIsKycVerified(Boolean(profile));
            const derivedNinName =
              profile?.fullName ||
              profile?.name ||
              [profile?.firstName, profile?.lastName].filter(Boolean).join(' ') ||
              profile?.firstName ||
              '';
            setNinDisplayName(String(derivedNinName).trim());
          })
          .catch(() => {});
      }

      if (typeof AlertsStorage.getStatusAlerts === 'function') {
        AlertsStorage.getStatusAlerts()
          .then((alerts) => {
            if (!Array.isArray(alerts) || !isMountedRef.current) return;
            setStatusAlerts(alerts);
            const freshUnshown = alerts.find(
              (a) => a && !a.seen && !shownAlertIdsRef.current.has(a.id)
            );
            if (freshUnshown) {
              setActiveBanner(freshUnshown);
            }
          })
          .catch(() => {});
      }

      if (
        typeof PasskeyWallet.getStoredPasskeyWallet === 'function' &&
        typeof TransactionsApi.fetchTransactions === 'function'
      ) {
        PasskeyWallet.getStoredPasskeyWallet()
          .then(async (wallet) => {
            const list = await TransactionsApi.fetchTransactions(wallet?.addresses?.evm || null);
            if (Array.isArray(list) && isMountedRef.current) {
              setRecentTx(list.slice(0, 3));
            }
          })
          .catch(() => {});
      }
    }, [recomputeAssets])
  );

  const totalUsd = assets.reduce((sum, item) => sum + item.balance * item.usdPrice, 0);

  const handleDrawerNavigate = (route: string) => {
    setDrawerVisible(false);
    router.push(route as any);
  };

  const handleDrawerInfo = (title: string, message: string) => {
    setDrawerVisible(false);
    Alert.alert(title, message);
  };

  const openSystemNotificationsInDrawer = () => {
    setSidebarNotificationsOpen(true);
    setDrawerVisible(true);
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <Image
              source={DEFAULT_APP_ICON}
              style={styles.brandLogo}
              resizeMode="contain"
            />
            <Text style={styles.brandTitle}>Z-CRYPT</Text>
          </View>

          <TouchableOpacity
            style={styles.menuBtn}
            onPress={() => setDrawerVisible(true)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Menu size={20} color={Theme.textPrimary} />
          </TouchableOpacity>
        </View>

        {activeBanner && (
          <View style={styles.alertBanner}>
            <TouchableOpacity
              style={styles.alertBody}
              onPress={() => {
                const targetId = activeBanner.id;
                setActiveBanner(null);
                setExpandedAlertId(targetId);
                openSystemNotificationsInDrawer();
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
              onPress={() => setActiveBanner(null)}
            >
              <X size={16} color={Theme.textSecondary} />
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.balanceCard}>
          <View style={styles.rowBetween}>
            <Text style={styles.balanceLabel}>{portfolioHeading}</Text>
            <TouchableOpacity
              onPress={() => syncOnChainBalances()}
              disabled={syncingChain}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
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
              activeOpacity={0.78}
              onPress={() => setSelectedTx(tx)}
            >
              <View style={styles.assetLeftRow}>
                <CoinIcon symbol={tx.coin} size={32} />
                <View>
                  <Text style={styles.activityTitle}>{formatTxLabel(tx)}</Text>
                  <Text style={styles.activitySub}>{formatTxStatus(tx.status)}</Text>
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

        <View style={[styles.sectionHeader, { marginTop: 14 }]}>
          <Wallet size={15} color={Theme.textSecondary} />
          <Text style={styles.sectionTitle}>MULTI-CHAIN BALANCES (TAP AN ASSET)</Text>
        </View>

        {assets.map((item, idx) => {
          const usdValue = item.balance * item.usdPrice;
          const isLast = idx === assets.length - 1;
          return (
            <TouchableOpacity
              key={item.symbol}
              style={[styles.assetCard, isLast && { marginBottom: 4 }]}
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
        visible={Boolean(selectedTx)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedTx(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {selectedTx && selectedTxMeta && (
              <>
                <View style={styles.rowBetween}>
                  <View style={styles.assetLeftRow}>
                    <CoinIcon symbol={selectedTx.coin} size={34} />
                    <Text style={styles.modalTitle}>{formatTxLabel(selectedTx)}</Text>
                  </View>
                  <TouchableOpacity onPress={() => setSelectedTx(null)}>
                    <X size={20} color={Theme.textSecondary} />
                  </TouchableOpacity>
                </View>

                <View style={styles.txStatusBadgeRow}>
                  <Text style={styles.txDetailLabel}>STATUS</Text>
                  <Text style={styles.txStatusValue}>{formatTxStatus(selectedTx.status)}</Text>
                </View>

                <View style={styles.txDetailList}>
                  <View style={styles.txDetailRow}>
                    <Text style={styles.txDetailLabel}>Asset</Text>
                    <Text style={styles.txDetailValue}>{selectedTx.coin}</Text>
                  </View>

                  <View style={styles.txDetailRow}>
                    <Text style={styles.txDetailLabel}>Network</Text>
                    <Text style={styles.txDetailValue}>{selectedTxMeta.network}</Text>
                  </View>

                  {selectedTx.cryptoAmount != null && (
                    <View style={styles.txDetailRow}>
                      <Text style={styles.txDetailLabel}>Crypto Amount</Text>
                      <Text style={styles.txDetailValue}>
                        {selectedTx.cryptoAmount} {selectedTx.coin}
                      </Text>
                    </View>
                  )}

                  {selectedTx.amountNgn != null && (
                    <View style={styles.txDetailRow}>
                      <Text style={styles.txDetailLabel}>NGN Value</Text>
                      <Text style={styles.txDetailValue}>
                        ₦{Number(selectedTx.amountNgn).toLocaleString('en-NG')}
                      </Text>
                    </View>
                  )}

                  <View style={styles.txDetailRow}>
                    <Text style={styles.txDetailLabel}>Type</Text>
                    <Text style={styles.txDetailValue}>{selectedTx.type}</Text>
                  </View>

                  <View style={styles.txDetailRow}>
                    <Text style={styles.txDetailLabel}>Created At</Text>
                    <Text style={styles.txDetailValue}>{selectedTxMeta.createdAt}</Text>
                  </View>

                  <View style={styles.txDetailRow}>
                    <Text style={styles.txDetailLabel}>Tx Hash</Text>
                    <Text style={styles.txDetailMono} numberOfLines={1}>
                      {selectedTxMeta.txHash}
                    </Text>
                  </View>

                  <View style={[styles.txDetailRow, { borderBottomWidth: 0 }]}>
                    <Text style={styles.txDetailLabel}>Reference / ID</Text>
                    <Text style={styles.txDetailMono} numberOfLines={1}>
                      {selectedTx.id}
                    </Text>
                  </View>
                </View>

                <View style={styles.txModalActions}>
                  <TouchableOpacity
                    style={styles.secondaryBtn}
                    onPress={() => {
                      setSelectedTx(null);
                      router.push('/transactions');
                    }}
                  >
                    <Text style={styles.secondaryBtnText}>Open Full History</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() => setSelectedTx(null)}
                  >
                    <Text style={styles.actionBtnText}>Done</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      <Modal
        visible={drawerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setDrawerVisible(false)}
      >
        <View style={styles.drawerBackdrop}>
          <View style={styles.drawerPanel}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.drawerScroll}
            >
              <View style={styles.drawerHeader}>
                <View style={styles.brandRow}>
                  <Image
                    source={drawerAvatarSource}
                    style={styles.drawerLogo}
                    resizeMode="cover"
                  />
                  <View style={{ maxWidth: 185 }}>
                    <Text style={styles.drawerTitle} numberOfLines={1}>
                      {activeDisplayName || 'Z-CRYPT'}
                    </Text>
                    <Text style={styles.drawerSub}>
                      {ninDisplayName ? `NIN: ${ninDisplayName}` : 'Z-Crypt Menu'}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity onPress={() => setDrawerVisible(false)}>
                  <X size={20} color={Theme.textSecondary} />
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.drawerItem}
                onPress={() => handleDrawerNavigate(PROFILE_ACCOUNT_ROUTE)}
              >
                <View style={styles.rowGap}>
                  <User size={18} color={Theme.neonCyan} />
                  <Text style={styles.drawerItemText}>Profile</Text>
                </View>
                <ChevronRight size={16} color={Theme.textSecondary} />
              </TouchableOpacity>

              <TouchableOpacity style={styles.drawerItem} onPress={() => handleDrawerNavigate('/kyc')}>
                <View style={styles.rowGap}>
                  <ShieldCheck size={18} color={Theme.neonGreen} />
                  <Text style={styles.drawerItemText}>KYC (NIN Verification)</Text>
                </View>
                <ChevronRight size={16} color={Theme.textSecondary} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.drawerItem}
                onPress={() => {
                  setDrawerVisible(false);
                  setAssetsModalVisible(true);
                }}
              >
                <View style={styles.rowGap}>
                  <Layers size={18} color={Theme.neonCyan} />
                  <Text style={styles.drawerItemText}>Assets ({fundedAssets.length})</Text>
                </View>
                <ChevronRight size={16} color={Theme.textSecondary} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.drawerItem}
                onPress={() =>
                  handleDrawerInfo(
                    'Invite Friends',
                    'Share Z-Crypt with friends to test instant crypto and NGN off-ramp flows.'
                  )
                }
              >
                <View style={styles.rowGap}>
                  <UserPlus size={18} color={Theme.neonGreen} />
                  <Text style={styles.drawerItemText}>Invite Friends</Text>
                </View>
                <ChevronRight size={16} color={Theme.textSecondary} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.drawerItem}
                onPress={() =>
                  handleDrawerInfo(
                    'Customer Support',
                    'Need help with an order or NIN verification? Reach Z-Crypt Support in the Account tab.'
                  )
                }
              >
                <View style={styles.rowGap}>
                  <Headphones size={18} color={Theme.neonCyan} />
                  <Text style={styles.drawerItemText}>Customer Support</Text>
                </View>
                <ChevronRight size={16} color={Theme.textSecondary} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.drawerItem}
                onPress={() => setSidebarNotificationsOpen((prev) => !prev)}
              >
                <View style={styles.rowGap}>
                  <Bell size={18} color={Theme.neonGreen} />
                  <Text style={styles.drawerItemText}>
                    System Notifications ({statusAlerts.length})
                  </Text>
                </View>
                {sidebarNotificationsOpen ? (
                  <ChevronDown size={16} color={Theme.neonGreen} />
                ) : (
                  <ChevronRight size={16} color={Theme.textSecondary} />
                )}
              </TouchableOpacity>

              {sidebarNotificationsOpen && (
                <View style={styles.sidebarNotifList}>
                  {statusAlerts.length === 0 ? (
                    <Text style={styles.sidebarNotifEmpty}>
                      No system notifications yet. Pop-up alerts appear here automatically.
                    </Text>
                  ) : (
                    statusAlerts.map((item) => {
                      const isExpanded = expandedAlertId === item.id;
                      return (
                        <TouchableOpacity
                          key={item.id}
                          style={[
                            styles.sidebarNotifCard,
                            isExpanded && styles.sidebarNotifCardExpanded,
                          ]}
                          activeOpacity={0.78}
                          onPress={() =>
                            setExpandedAlertId((curr) => (curr === item.id ? null : item.id))
                          }
                        >
                          <View style={styles.sidebarNotifTop}>
                            <Text
                              style={styles.sidebarNotifTitle}
                              numberOfLines={isExpanded ? undefined : 1}
                            >
                              {item.title}
                            </Text>
                            <Text style={styles.sidebarNotifTime}>
                              {formatShortAlertTime(item.createdAt)}
                            </Text>
                          </View>
                          <Text
                            style={styles.sidebarNotifMsg}
                            numberOfLines={isExpanded ? undefined : 2}
                          >
                            {item.message}
                          </Text>
                        </TouchableOpacity>
                      );
                    })
                  )}
                </View>
              )}

              <TouchableOpacity
                style={styles.drawerItem}
                onPress={() =>
                  handleDrawerInfo(
                    'Help Center',
                    'Guides for buying, selling, swapping, and checking on-chain balances on Z-Crypt.'
                  )
                }
              >
                <View style={styles.rowGap}>
                  <HelpCircle size={18} color={Theme.neonCyan} />
                  <Text style={styles.drawerItemText}>Help Center</Text>
                </View>
                <ChevronRight size={16} color={Theme.textSecondary} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.drawerItem}
                onPress={() =>
                  handleDrawerInfo(
                    'User Feedback',
                    'Spotted a bug or UX issue during testing? Share your notes so we can refine Z-Crypt.'
                  )
                }
              >
                <View style={styles.rowGap}>
                  <MessageSquarePlus size={18} color={Theme.neonGreen} />
                  <Text style={styles.drawerItemText}>User Feedback</Text>
                </View>
                <ChevronRight size={16} color={Theme.textSecondary} />
              </TouchableOpacity>
            </ScrollView>
          </View>
          <TouchableOpacity style={{ flex: 1 }} onPress={() => setDrawerVisible(false)} />
        </View>
      </Modal>

      <Modal
        visible={assetsModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAssetsModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Assets with Balance</Text>
              <TouchableOpacity onPress={() => setAssetsModalVisible(false)}>
                <X size={20} color={Theme.textSecondary} />
              </TouchableOpacity>
            </View>

            {fundedAssets.length === 0 ? (
              <Text style={styles.emptyFundedText}>
                No tokens with balance yet. Only tokens with a balance greater than 0 appear here.
              </Text>
            ) : (
              fundedAssets.map((item) => (
                <View key={item.symbol} style={styles.fundedRow}>
                  <View style={styles.assetLeftRow}>
                    <CoinIcon symbol={item.symbol} size={32} />
                    <View>
                      <Text style={styles.assetSymbol}>{item.symbol}</Text>
                      <Text style={styles.assetNet}>{item.network}</Text>
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.assetUsd}>
                      ${(item.balance * item.usdPrice).toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </Text>
                    <Text style={styles.assetBal}>
                      {item.balance} {item.symbol}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </View>
        </View>
      </Modal>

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
  scroll: { padding: 16, paddingBottom: 16 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandLogo: { width: 26, height: 26, borderRadius: 6 },
  brandTitle: { color: Theme.textPrimary, fontSize: 19, fontWeight: '900', letterSpacing: 1 },
  menuBtn: {
    backgroundColor: Theme.card,
    borderWidth: 1,
    borderColor: Theme.border,
    padding: 8,
    borderRadius: 10,
  },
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
    marginBottom: 14,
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
    marginBottom: 14,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  assetLeftRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  kycTitle: { color: Theme.textPrimary, fontSize: 14, fontWeight: '800' },
  kycSub: { color: Theme.textSecondary, fontSize: 12, marginTop: 6, lineHeight: 17 },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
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
  txStatusBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginTop: 14,
  },
  txStatusValue: { color: Theme.neonCyan, fontSize: 12, fontWeight: '900' },
  txDetailList: {
    marginTop: 12,
    backgroundColor: Theme.cardElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Theme.border,
    paddingHorizontal: 12,
  },
  txDetailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: Theme.border,
    gap: 12,
  },
  txDetailLabel: { color: Theme.textSecondary, fontSize: 12, fontWeight: '700' },
  txDetailValue: { color: Theme.textPrimary, fontSize: 13, fontWeight: '800' },
  txDetailMono: {
    color: Theme.textPrimary,
    fontSize: 11,
    fontFamily: 'monospace',
    maxWidth: 190,
  },
  txModalActions: { flexDirection: 'row', gap: 10, marginTop: 18, marginBottom: 8 },
  assetCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Theme.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 8,
  },
  assetSymbol: { color: Theme.textPrimary, fontSize: 15, fontWeight: '800' },
  assetName: { color: Theme.textSecondary, fontSize: 13, fontWeight: '600' },
  assetNet: { color: Theme.textSecondary, fontSize: 11, marginTop: 3 },
  assetUsd: { color: Theme.textPrimary, fontSize: 15, fontWeight: '800' },
  assetBal: { color: Theme.textSecondary, fontSize: 12, marginTop: 3 },
  drawerBackdrop: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  drawerPanel: {
    width: '80%',
    maxWidth: 320,
    backgroundColor: Theme.card,
    height: '100%',
    borderRightWidth: 1,
    borderRightColor: Theme.border,
  },
  drawerScroll: {
    paddingTop: 54,
    paddingHorizontal: 18,
    paddingBottom: 32,
  },
  drawerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 18,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: Theme.border,
  },
  drawerLogo: { width: 32, height: 32, borderRadius: 8 },
  drawerTitle: { color: Theme.textPrimary, fontSize: 15, fontWeight: '900' },
  drawerSub: { color: Theme.textSecondary, fontSize: 11, marginTop: 1 },
  drawerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Theme.border,
  },
  drawerItemText: { color: Theme.textPrimary, fontSize: 14, fontWeight: '700' },
  sidebarNotifList: {
    paddingVertical: 8,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: Theme.border,
  },
  sidebarNotifEmpty: {
    color: Theme.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    paddingVertical: 4,
  },
  sidebarNotifCard: {
    backgroundColor: Theme.cardElevated,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  sidebarNotifCardExpanded: {
    borderColor: Theme.neonGreen,
    backgroundColor: '#07291E',
  },
  sidebarNotifTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  sidebarNotifTitle: {
    color: Theme.neonGreen,
    fontSize: 12,
    fontWeight: '800',
    flex: 1,
  },
  sidebarNotifTime: {
    color: Theme.textSecondary,
    fontSize: 10,
  },
  sidebarNotifMsg: {
    color: Theme.textPrimary,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },
  emptyFundedText: {
    color: Theme.textSecondary,
    fontSize: 13,
    marginTop: 16,
    marginBottom: 12,
    lineHeight: 19,
  },
  fundedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Theme.border,
  },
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
