import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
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
  UserPlus,
  Headphones,
  HelpCircle,
  MessageSquarePlus,
  ChevronRight,
  Layers,
  AtSign,
  Pencil,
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

const BANNER_DURATION_MS = 15_000;
const NICKNAME_STORAGE_KEY = 'zcrypt_user_crypto_nickname_v1';
const CHAIN_SYNC_TIMEOUT_MS = 6_000;

interface AssetItem {
  symbol: 'USDC' | 'USDT' | 'BTC' | 'SOL' | 'BNB';
  name: string;
  network: string;
  balance: number;
  usdPrice: number;
  change24h: number;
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

async function persistNickname(value: string): Promise<void> {
  try {
    const clean = value.trim();
    if (!clean) {
      if (typeof SecureStore.deleteItemAsync === 'function') {
        await SecureStore.deleteItemAsync(NICKNAME_STORAGE_KEY);
      }
      return;
    }
    if (typeof SecureStore.setItemAsync === 'function') {
      await SecureStore.setItemAsync(NICKNAME_STORAGE_KEY, clean);
    }
  } catch {
    // Ignore storage write error
  }
}

export default function WalletHomeScreen() {
  const router = useRouter();
  const [ninDisplayName, setNinDisplayName] = useState<string>('');
  const [cryptoNickname, setCryptoNickname] = useState<string>('');
  const [nicknameModalVisible, setNicknameModalVisible] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState('');
  const [isKycVerified, setIsKycVerified] = useState(false);
  const [recentTx, setRecentTx] = useState<TransactionsApi.ZCryptTransaction[]>([]);
  const [activeBanner, setActiveBanner] = useState<AlertsStorage.StatusAlertItem | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<AssetItem | null>(null);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [assetsModalVisible, setAssetsModalVisible] = useState(false);
  const [syncingChain, setSyncingChain] = useState(false);
  const [chainLive, setChainLive] = useState(false);

  const shownAlertIdsRef = useRef<Set<string>>(new Set());
  const syncRequestIdRef = useRef(0);
  const isMountedRef = useRef(true);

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

  const fundedAssets = assets.filter((item) => Number(item.balance ?? 0) > 0);
  const resolvedHeaderName = cryptoNickname || ninDisplayName || 'Set Nickname';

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

        if (!activeWallet?.addresses || typeof ChainBalances.fetchOnChainBalances !== 'function') {
          if (isMountedRef.current && syncRequestIdRef.current === requestId) {
            setSyncingChain(false);
          }
          return;
        }

        if (isMountedRef.current) {
          setSyncingChain(true);
        }

        const timeoutPromise = new Promise<null>((resolve) => {
          timeoutHandle = setTimeout(() => resolve(null), CHAIN_SYNC_TIMEOUT_MS);
        });

        const chain = await Promise.race([
          ChainBalances.fetchOnChainBalances(activeWallet.addresses),
          timeoutPromise,
        ]);

        if (!isMountedRef.current || syncRequestIdRef.current !== requestId) return;
        if (!chain) return;

        setChainLive(Boolean(chain.isLive));
        setAssets((prev) =>
          prev.map((item) => {
            if (item.symbol === 'USDC' && typeof chain.usdc === 'number') return { ...item, balance: chain.usdc };
            if (item.symbol === 'USDT' && typeof chain.usdt === 'number') return { ...item, balance: chain.usdt };
            if (item.symbol === 'BTC' && typeof chain.btc === 'number') return { ...item, balance: chain.btc };
            if (item.symbol === 'SOL' && typeof chain.sol === 'number') return { ...item, balance: chain.sol };
            if (item.symbol === 'BNB' && typeof chain.bnb === 'number') return { ...item, balance: chain.bnb };
            return item;
          })
        );
      } catch {
        // Keep current balances
      } finally {
        if (timeoutHandle) {
          clearTimeout(timeoutHandle);
        }
        if (isMountedRef.current && syncRequestIdRef.current === requestId) {
          setSyncingChain(false);
        }
      }
    },
    []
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
    }, [])
  );

  const openNicknameModal = () => {
    setDrawerVisible(false);
    setNicknameDraft(cryptoNickname);
    setNicknameModalVisible(true);
  };

  const handleSaveNickname = async () => {
    const cleaned = nicknameDraft.replace(/\s+/g, ' ').trim();
    setCryptoNickname(cleaned);
    setNicknameModalVisible(false);
    await persistNickname(cleaned);
  };

  const totalUsd = assets.reduce((sum, item) => sum + item.balance * item.usdPrice, 0);

  const handleDrawerNavigate = (route: string) => {
    setDrawerVisible(false);
    router.push(route as any);
  };

  const handleDrawerInfo = (title: string, message: string) => {
    setDrawerVisible(false);
    Alert.alert(title, message);
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Top Header: Brand Icon + Z-CRYPT left | NIN Name or Crypto Nickname + Drawer right */}
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <Image
              source={require('../../assets/images/icon.png')}
              style={styles.brandLogo}
              resizeMode="contain"
            />
            <Text style={styles.brandTitle}>Z-CRYPT</Text>
          </View>

          <View style={styles.rightHeaderGroup}>
            <TouchableOpacity
              style={styles.namePill}
              onPress={openNicknameModal}
              activeOpacity={0.8}
            >
              <Text style={styles.userNameText} numberOfLines={1}>
                {resolvedHeaderName}
              </Text>
              <Pencil size={11} color={Theme.neonCyan} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.menuBtn}
              onPress={() => setDrawerVisible(true)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Menu size={20} color={Theme.textPrimary} />
            </TouchableOpacity>
          </View>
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
              onPress={() => setActiveBanner(null)}
            >
              <X size={16} color={Theme.textSecondary} />
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.balanceCard}>
          <View style={styles.rowBetween}>
            <Text style={styles.balanceLabel}>
              PORTFOLIO {chainLive ? '• ON-CHAIN SYNCED' : ''}
            </Text>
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
