// File: app/(tabs)/index.tsx
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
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
  PanResponder,
  Animated,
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
  Sun,
  Moon,
} from 'lucide-react-native';
import * as SecureStore from 'expo-secure-store';
import { useRouter, useFocusEffect } from 'expo-router';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../_layout';
import { CoinIcon } from '../../components/CoinIcon';
import { ZCryptBackdrop } from '../../components/ZCryptBackdrop';
import * as PasskeyWallet from '../../services/passkeyWallet';
import * as KycStorage from '../../services/kycStorage';
import * as TransactionsApi from '../../services/transactionsApi';
import * as ChainBalances from '../../services/chainBalances';
import * as AlertsStorage from '../../services/alertsStorage';
import * as SupportApi from '../../services/supportApi';
import { marketSync, MarketSymbol } from '../../services/marketSync';
import { SupportedAsset, ZCRYPT_FEE_CONFIG } from '../../services/feeEngine';
import { quidaxApi } from '../../services/quidaxApi';
import { useAuth } from '../../services/authContext';

const BANNER_DURATION_MS = 8_000;
const NICKNAME_STORAGE_KEY = 'zcrypt_user_crypto_nickname_v1';
const AVATAR_STORAGE_KEY = 'zcrypt_user_avatar_uri_v1';
const BALANCES_OVERRIDE_KEY = 'zcrypt_wallet_balances_v1';
const READ_ALERTS_STORAGE_KEY = 'zcrypt_read_alert_ids_v1';
const DELETED_ALERTS_STORAGE_KEY = 'zcrypt_deleted_alert_ids_v1';
const DELETED_TX_STORAGE_KEY = 'zcrypt_deleted_tx_ids_v1';
const READ_SUPPORT_MSGS_STORAGE_KEY = 'zcrypt_read_support_msg_ids_v1';
const CHAIN_SYNC_TIMEOUT_MS = 6_000;
const PROFILE_ACCOUNT_ROUTE = '/(tabs)/account';
const DEFAULT_APP_ICON = require('../../assets/images/icon.png');

type WalletAssetSymbol = Extract<MarketSymbol, 'USDC' | 'USDT' | 'BTC' | 'SOL' | 'BNB'>;

interface AssetItem {
  symbol: WalletAssetSymbol;
  name: string;
  network: string;
  balance: number;
  usdPrice: number | null;
  change24h: number | null;
}

const WALLET_SYMBOLS: WalletAssetSymbol[] = ['USDC', 'USDT', 'BTC', 'SOL', 'BNB'];

function normalizeLiveUsd(val: unknown): number | null {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function formatPortfolioTitle(rawName: string): string {
  const cleaned = rawName.trim().toUpperCase();
  if (!cleaned) return 'PORTFOLIO';
  return cleaned.endsWith('S') ? `${cleaned}’ PORTFOLIO` : `${cleaned}’S PORTFOLIO`;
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

function formatTxAmount(tx: TransactionsApi.ZCryptTransaction): string {
  if (tx.amountNgn != null) {
    return `₦${Number(tx.amountNgn).toLocaleString('en-NG')}`;
  }
  if (tx.cryptoAmount != null) {
    return `${tx.cryptoAmount} ${tx.coin}`;
  }
  return tx.coin;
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

function getTxSignature(tx: TransactionsApi.ZCryptTransaction): string {
  return [
    String(tx?.type ?? ''),
    String(tx?.coin ?? ''),
    tx?.amountNgn != null ? String(tx.amountNgn) : '',
    tx?.cryptoAmount != null ? String(tx.cryptoAmount) : '',
    String(tx?.status ?? ''),
  ].join('|');
}

function getTxIdentifier(tx: TransactionsApi.ZCryptTransaction): string {
  const rawId = tx?.id != null ? String(tx.id).trim() : '';
  return rawId || getTxSignature(tx);
}

function filterUniqueNonDeletedTx(
  list: TransactionsApi.ZCryptTransaction[],
  deletedIds: Set<string>
): TransactionsApi.ZCryptTransaction[] {
  const seenIds = new Set<string>();
  const seenSignatures = new Set<string>();
  const unique: TransactionsApi.ZCryptTransaction[] = [];

  for (const tx of list) {
    if (!tx) continue;
    const txKey = getTxIdentifier(tx);
    const signature = getTxSignature(tx);

    if (deletedIds.has(txKey) || deletedIds.has(signature)) continue;
    if (seenIds.has(txKey) || seenSignatures.has(signature)) continue;

    seenIds.add(txKey);
    seenSignatures.add(signature);
    unique.push(tx);
  }

  return unique;
}

async function safeSecureGet(key: string): Promise<string | null> {
  try {
    if (typeof SecureStore.getItemAsync === 'function') {
      return await SecureStore.getItemAsync(key);
    }
  } catch {
    // Ignore storage read error
  }
  return null;
}

async function safeSecureSet(key: string, value: string): Promise<void> {
  try {
    if (typeof SecureStore.setItemAsync === 'function') {
      await SecureStore.setItemAsync(key, value);
    }
  } catch {
    // Ignore storage write error
  }
}

async function loadSavedNickname(): Promise<string> {
  const value = await safeSecureGet(NICKNAME_STORAGE_KEY);
  return value ? value.trim() : '';
}

async function loadSavedAvatar(): Promise<string> {
  const uri = await safeSecureGet(AVATAR_STORAGE_KEY);
  return uri ? uri.trim() : '';
}

async function loadWalletBalanceOverrides(): Promise<Partial<Record<WalletAssetSymbol, number>>> {
  try {
    const raw = await safeSecureGet(BALANCES_OVERRIDE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const next: Partial<Record<WalletAssetSymbol, number>> = {};
        for (const sym of WALLET_SYMBOLS) {
          const val = Number((parsed as Record<string, unknown>)[sym]);
          if (Number.isFinite(val) && val >= 0) {
            next[sym] = val;
          }
        }
        return next;
      }
    }
  } catch {
    // Ignore storage read error
  }
  return {};
}

async function loadIdSet(storageKey: string): Promise<string[]> {
  try {
    const raw = await safeSecureGet(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String);
    }
  } catch {
    // Ignore storage read error
  }
  return [];
}

async function saveIdSet(storageKey: string, ids: string[]): Promise<void> {
  await safeSecureSet(storageKey, JSON.stringify(ids.slice(0, 300)));
}

interface SwipeableRowProps {
  rowKey: string;
  children: React.ReactNode;
  onSwipeDelete: () => void;
}

function SwipeableCleanRow({ rowKey, children, onSwipeDelete }: SwipeableRowProps) {
  const translateX = useRef(new Animated.Value(0)).current;
  const deletedRef = useRef(false);
  const onDeleteRef = useRef(onSwipeDelete);

  useEffect(() => {
    onDeleteRef.current = onSwipeDelete;
  }, [onSwipeDelete]);

  useEffect(() => {
    deletedRef.current = false;
    translateX.setValue(0);
  }, [rowKey, translateX]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gestureState) =>
        Math.abs(gestureState.dx) > 10 &&
        Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.4,
      onPanResponderMove: (_, gestureState) => {
        translateX.setValue(gestureState.dx);
      },
      onPanResponderRelease: (_, gestureState) => {
        if (Math.abs(gestureState.dx) > 80 && !deletedRef.current) {
          deletedRef.current = true;
          const targetX = gestureState.dx > 0 ? 320 : -320;
          Animated.timing(translateX, {
            toValue: targetX,
            duration: 150,
            useNativeDriver: true,
          }).start(() => {
            onDeleteRef.current();
          });
        } else {
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        }
      },
    })
  ).current;

  return (
    <Animated.View
      style={{ transform: [{ translateX }] }}
      {...panResponder.panHandlers}
    >
      {children}
    </Animated.View>
  );
}

interface SwipeableNotificationRowProps {
  item: AlertsStorage.StatusAlertItem;
  isExpanded: boolean;
  isUnread: boolean;
  onPress: () => void;
  onSwipeDelete: (id: string) => void;
  styles: ReturnType<typeof createStyles>;
}

function SwipeableNotificationRow({
  item,
  isExpanded,
  isUnread,
  onPress,
  onSwipeDelete,
  styles,
}: SwipeableNotificationRowProps) {
  return (
    <SwipeableCleanRow rowKey={item.id} onSwipeDelete={() => onSwipeDelete(item.id)}>
      <TouchableOpacity
        style={[
          styles.sidebarNotifCard,
          isUnread && styles.sidebarNotifCardUnread,
          isExpanded && styles.sidebarNotifCardExpanded,
        ]}
        activeOpacity={0.78}
        onPress={onPress}
      >
        <View style={styles.sidebarNotifTop}>
          <Text
            style={styles.sidebarNotifTitle}
            numberOfLines={isExpanded ? undefined : 1}
          >
            {item.title}
          </Text>
          <Text style={[styles.sidebarNotifTime, styles.tabularNums]}>
            {formatShortAlertTime(item.createdAt)}
          </Text>
        </View>
        <Text
          style={[styles.sidebarNotifMsg, isExpanded && styles.sidebarNotifMsgExpanded]}
          numberOfLines={isExpanded ? undefined : 2}
        >
          {item.message}
        </Text>
      </TouchableOpacity>
    </SwipeableCleanRow>
  );
}

export default function WalletHomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const {
    theme,
    colorScheme,
    isUserOverride,
    setThemeChoice,
    clearThemeOverride,
  } = useAppTheme();
  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);

  const [ninDisplayName, setNinDisplayName] = useState<string>('');
  const [cryptoNickname, setCryptoNickname] = useState<string>('');
  const [avatarUri, setAvatarUri] = useState<string>('');
  const [localKycVerified, setLocalKycVerified] = useState(false);
  const [allTx, setAllTx] = useState<TransactionsApi.ZCryptTransaction[]>([]);
  const [recentTx, setRecentTx] = useState<TransactionsApi.ZCryptTransaction[]>([]);
  const [selectedTx, setSelectedTx] = useState<TransactionsApi.ZCryptTransaction | null>(null);
  const [statusAlerts, setStatusAlerts] = useState<AlertsStorage.StatusAlertItem[]>([]);
  const [readAlertIds, setReadAlertIds] = useState<Set<string>>(() => new Set());
  const [deletedAlertIds, setDeletedAlertIds] = useState<Set<string>>(() => new Set());
  const [deletedTxIds, setDeletedTxIds] = useState<Set<string>>(() => new Set());
  const [readSupportMsgIds, setReadSupportMsgIds] = useState<Set<string>>(() => new Set());
  const [unreadSupportMsgCount, setUnreadSupportMsgCount] = useState<number>(0);
  const [sidebarNotificationsOpen, setSidebarNotificationsOpen] = useState(false);
  const [expandedAlertId, setExpandedAlertId] = useState<string | null>(null);
  const [activeBanner, setActiveBanner] = useState<AlertsStorage.StatusAlertItem | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<AssetItem | null>(null);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [assetsModalVisible, setAssetsModalVisible] = useState(false);
  const [syncingChain, setSyncingChain] = useState(false);
  const [tokenBalances, setTokenBalances] = useState<
    Partial<Record<WalletAssetSymbol, number>>
  >({});

  const shownAlertIdsRef = useRef<Set<string>>(new Set());
  const syncRequestIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const deletedAlertIdsRef = useRef<Set<string>>(deletedAlertIds);
  const deletedTxIdsRef = useRef<Set<string>>(deletedTxIds);
  const readSupportMsgIdsRef = useRef<Set<string>>(readSupportMsgIds);

  useEffect(() => {
    deletedAlertIdsRef.current = deletedAlertIds;
  }, [deletedAlertIds]);

  useEffect(() => {
    deletedTxIdsRef.current = deletedTxIds;
  }, [deletedTxIds]);

  useEffect(() => {
    readSupportMsgIdsRef.current = readSupportMsgIds;
  }, [readSupportMsgIds]);

  const [marketPrices, setMarketPrices] = useState<
    Record<
      WalletAssetSymbol,
      { name: string; network: string; usdPrice: number | null; change24h: number | null }
    >
  >(() => {
    const snap = marketSync.getSnapshot();
    const map = {} as Record<
      WalletAssetSymbol,
      { name: string; network: string; usdPrice: number | null; change24h: number | null }
    >;
    WALLET_SYMBOLS.forEach((sym) => {
      const found = snap.tokens.find((t) => t.symbol === sym);
      map[sym] = {
        name: found?.name || sym,
        network: found?.network || '',
        usdPrice: normalizeLiveUsd(found?.usdPrice),
        change24h:
          typeof found?.change24h === 'number' && Number.isFinite(found.change24h)
            ? found.change24h
            : null,
      };
    });
    return map;
  });

  const handleThemeToggle = (choice: 'light' | 'dark') => {
    if (isUserOverride && colorScheme === choice) {
      clearThemeOverride();
    } else {
      setThemeChoice(choice);
    }
  };

  const refreshStoredBalances = useCallback(async () => {
    const overrides = await loadWalletBalanceOverrides();
    if (!isMountedRef.current) return overrides;
    setTokenBalances(overrides);
    if (typeof overrides.USDC === 'number') {
      marketSync.setUsdcBalance(overrides.USDC);
    }
    return overrides;
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    refreshStoredBalances().catch(() => {});

    Promise.all([
      loadIdSet(READ_ALERTS_STORAGE_KEY),
      loadIdSet(DELETED_ALERTS_STORAGE_KEY),
      loadIdSet(DELETED_TX_STORAGE_KEY),
      loadIdSet(READ_SUPPORT_MSGS_STORAGE_KEY),
    ]).then(([alertIds, deletedAlertList, deletedTxList, supportIds]) => {
      if (!isMountedRef.current) return;
      const deletedAlertSet = new Set(deletedAlertList);
      const deletedTxSet = new Set(deletedTxList);
      const supportSet = new Set(supportIds);
      setReadAlertIds(new Set(alertIds));
      setDeletedAlertIds(deletedAlertSet);
      deletedAlertIdsRef.current = deletedAlertSet;
      setDeletedTxIds(deletedTxSet);
      deletedTxIdsRef.current = deletedTxSet;
      setReadSupportMsgIds(supportSet);
      readSupportMsgIdsRef.current = supportSet;
    });

    const unsubscribe = marketSync.subscribe((snap) => {
      if (!isMountedRef.current) return;
      setMarketPrices((prev) => {
        const next = { ...prev };
        WALLET_SYMBOLS.forEach((sym) => {
          const found = snap.tokens.find((t) => t.symbol === sym);
          if (found) {
            next[sym] = {
              name: found.name || prev[sym].name,
              network: found.network || prev[sym].network,
              usdPrice: normalizeLiveUsd(found.usdPrice),
              change24h:
                typeof found.change24h === 'number' && Number.isFinite(found.change24h)
                  ? found.change24h
                  : prev[sym].change24h,
            };
          }
        });
        return next;
      });
    });

    return () => {
      isMountedRef.current = false;
      unsubscribe();
    };
  }, [refreshStoredBalances]);

  const markAlertsAsRead = useCallback((idsToMark: string[]) => {
    if (!idsToMark.length) return;
    setReadAlertIds((prev) => {
      const next = new Set(prev);
      let changed = false;
      idsToMark.forEach((id) => {
        if (!next.has(id)) {
          next.add(id);
          changed = true;
        }
      });
      if (changed) {
        saveIdSet(READ_ALERTS_STORAGE_KEY, Array.from(next)).catch(() => {});
      }
      return changed ? next : prev;
    });
  }, []);

  const unreadSystemAlertCount = statusAlerts.filter((a) => {
    if (deletedAlertIds.has(a.id)) return false;
    const rec = a as unknown as Record<string, unknown>;
    return !Boolean(rec?.read) && !readAlertIds.has(a.id);
  }).length;

  const totalUnreadNotifications = unreadSystemAlertCount + unreadSupportMsgCount;

  const handleNotificationCardPress = useCallback(
    (alertId: string) => {
      markAlertsAsRead([alertId]);
      setExpandedAlertId((curr) => (curr === alertId ? null : alertId));
    },
    [markAlertsAsRead]
  );

  const handleBannerExpandAndRead = useCallback(
    (bannerItem: AlertsStorage.StatusAlertItem) => {
      markAlertsAsRead([bannerItem.id]);
      setActiveBanner(null);
      setSidebarNotificationsOpen(true);
      setExpandedAlertId(bannerItem.id);
      setDrawerVisible(true);
    },
    [markAlertsAsRead]
  );

  const handleDeleteNotification = useCallback((alertId: string) => {
    setStatusAlerts((prev) => prev.filter((item) => item.id !== alertId));
    setExpandedAlertId((curr) => (curr === alertId ? null : curr));

    setDeletedAlertIds((prev) => {
      const next = new Set(prev);
      next.add(alertId);
      deletedAlertIdsRef.current = next;
      saveIdSet(DELETED_ALERTS_STORAGE_KEY, Array.from(next)).catch(() => {});
      return next;
    });

    setReadAlertIds((prev) => {
      if (!prev.has(alertId)) return prev;
      const next = new Set(prev);
      next.delete(alertId);
      saveIdSet(READ_ALERTS_STORAGE_KEY, Array.from(next)).catch(() => {});
      return next;
    });

    const storageAny = AlertsStorage as Record<string, unknown>;
    if (typeof storageAny.deleteStatusAlert === 'function') {
      (storageAny.deleteStatusAlert as (id: string) => Promise<void>)(alertId).catch(() => {});
    } else if (typeof storageAny.removeStatusAlert === 'function') {
      (storageAny.removeStatusAlert as (id: string) => Promise<void>)(alertId).catch(() => {});
    }
  }, []);

  const handleDeleteRecentTx = useCallback((tx: TransactionsApi.ZCryptTransaction) => {
    const txKey = getTxIdentifier(tx);
    const signature = getTxSignature(tx);

    setRecentTx((prev) =>
      prev.filter((item) => {
        const itemKey = getTxIdentifier(item);
        const itemSig = getTxSignature(item);
        return itemKey !== txKey && itemSig !== signature;
      })
    );

    setSelectedTx((curr) =>
      curr && getTxIdentifier(curr) === txKey ? null : curr
    );

    setDeletedTxIds((prev) => {
      const next = new Set(prev);
      if (txKey) next.add(txKey);
      if (signature) next.add(signature);
      deletedTxIdsRef.current = next;
      saveIdSet(DELETED_TX_STORAGE_KEY, Array.from(next)).catch(() => {});
      return next;
    });
  }, []);

  const isKycVerified =
    localKycVerified || String(user?.kycStatus || '').toUpperCase() === 'VERIFIED';

  const assets: AssetItem[] = useMemo(
    () =>
      WALLET_SYMBOLS.map((sym) => {
        const meta = marketPrices[sym];
        const bal = Number(tokenBalances[sym] ?? 0) || 0;
        return {
          symbol: sym,
          name: meta.name,
          network: meta.network,
          balance: bal,
          usdPrice: meta.usdPrice,
          change24h: meta.change24h,
        };
      }),
    [marketPrices, tokenBalances]
  );

  const fundedAssets = useMemo(
    () => assets.filter((item) => item.balance > 0),
    [assets]
  );

  const totalUsd = useMemo(
    () =>
      assets.reduce((sum, item) => {
        if (
          item.balance > 0 &&
          typeof item.usdPrice === 'number' &&
          Number.isFinite(item.usdPrice) &&
          item.usdPrice > 0
        ) {
          return sum + item.balance * item.usdPrice;
        }
        return sum;
      }, 0),
    [assets]
  );

  const activeDisplayName = cryptoNickname || ninDisplayName || user?.fullName || '';
  const formattedTag = user?.zcryptTag
    ? `@${user.zcryptTag.replace(/^@/, '')}`
    : null;
  const portfolioHeading = formatPortfolioTitle(activeDisplayName);
  const drawerAvatarSource = avatarUri ? { uri: avatarUri } : DEFAULT_APP_ICON;
  const selectedTxMeta = selectedTx ? getTxExtraMeta(selectedTx) : null;

  const selectedAssetRecentTx = selectedAsset
    ? allTx
        .filter((tx) => String(tx.coin || '').toUpperCase() === selectedAsset.symbol)
        .slice(0, 3)
    : [];

  const syncOnChainBalances = useCallback(
    async (walletObj?: PasskeyWallet.PasskeyWalletAccount | null) => {
      const requestId = ++syncRequestIdRef.current;
      let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

      try {
        await refreshStoredBalances();
        if (!isMountedRef.current || syncRequestIdRef.current !== requestId) return;

        const getStored = PasskeyWallet.getStoredPasskeyWallet;
        const activeWallet =
          walletObj ?? (typeof getStored === 'function' ? await getStored() : null);

        const timeoutPromise = new Promise<null>((resolve) => {
          timeoutHandle = setTimeout(() => resolve(null), CHAIN_SYNC_TIMEOUT_MS);
        });

        const syncTasks: Promise<unknown>[] = [];

        if (activeWallet?.addresses && typeof ChainBalances.fetchOnChainBalances === 'function') {
          syncTasks.push(ChainBalances.fetchOnChainBalances(activeWallet.addresses));
        }

        const quidaxAny = quidaxApi as Record<string, unknown>;
        if (typeof quidaxAny.getBalances === 'function') {
          syncTasks.push((quidaxAny.getBalances as () => Promise<unknown>)().catch(() => null));
        }

        if (syncTasks.length > 0) {
          setSyncingChain(true);
          await Promise.race([Promise.allSettled(syncTasks), timeoutPromise]);
        }

        if (!isMountedRef.current || syncRequestIdRef.current !== requestId) return;
        await refreshStoredBalances();
      } catch {
        await refreshStoredBalances();
      } finally {
        if (timeoutHandle) {
          clearTimeout(timeoutHandle);
        }
        if (isMountedRef.current && syncRequestIdRef.current === requestId) {
          setSyncingChain(false);
        }
      }
    },
    [refreshStoredBalances]
  );

  const handleRefreshAll = useCallback(() => {
    marketSync.syncNow(true).catch(() => {});
    syncOnChainBalances().catch(() => {});
  }, [syncOnChainBalances]);

  useEffect(() => {
    marketSync.syncNow(true).catch(() => {});
    if (typeof PasskeyWallet.getStoredPasskeyWallet === 'function') {
      PasskeyWallet.getStoredPasskeyWallet()
        .then((stored) => {
          if (stored) {
            syncOnChainBalances(stored);
          }
        })
        .catch(() => {});
    }
  }, [syncOnChainBalances]);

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
      marketSync.syncNow(true).catch(() => {});
      refreshStoredBalances().catch(() => {});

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

      if (typeof KycStorage.getVerifiedNinProfile === 'function') {
        KycStorage.getVerifiedNinProfile()
          .then((profile: any) => {
            if (!isMountedRef.current) return;
            setLocalKycVerified(Boolean(profile));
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
            const visibleAlerts = alerts.filter(
              (a) => a && !deletedAlertIdsRef.current.has(a.id)
            );
            setStatusAlerts(visibleAlerts);
            const freshUnshown = visibleAlerts.find(
              (a) => a && !a.seen && !shownAlertIdsRef.current.has(a.id)
            );
            if (freshUnshown) {
              setActiveBanner(freshUnshown);
            }
          })
          .catch(() => {});
      }

      const supportApiAny = SupportApi as Record<string, unknown>;
      const loadTicketsFn =
        typeof supportApiAny.getStoredTickets === 'function'
          ? (supportApiAny.getStoredTickets as () => Promise<any[]>)
          : typeof supportApiAny.fetchTickets === 'function'
          ? (supportApiAny.fetchTickets as () => Promise<any[]>)
          : null;

      if (loadTicketsFn) {
        loadTicketsFn()
          .then((tickets) => {
            if (!Array.isArray(tickets) || !isMountedRef.current) return;
            let unreadSupport = 0;
            const readSet = readSupportMsgIdsRef.current;
            tickets.forEach((ticket) => {
              const msgs = Array.isArray(ticket?.messages) ? ticket.messages : [];
              msgs.forEach((m: any, idx: number) => {
                const sender = String(m?.sender || '').toLowerCase();
                if (sender && sender !== 'user') {
                  const msgId = String(m?.id || `${ticket?.ticketId || 'tkt'}-msg-${idx}`);
                  if (!Boolean(m?.read) && !readSet.has(msgId)) {
                    unreadSupport += 1;
                  }
                }
              });
            });
            setUnreadSupportMsgCount(unreadSupport);
          })
          .catch(() => {});
      }

      if (
        typeof PasskeyWallet.getStoredPasskeyWallet === 'function' &&
        typeof TransactionsApi.fetchTransactions === 'function'
      ) {
        Promise.all([
          PasskeyWallet.getStoredPasskeyWallet(),
          loadIdSet(DELETED_TX_STORAGE_KEY),
        ])
          .then(async ([wallet, persistedDeletedTx]) => {
            const mergedDeleted = new Set<string>([
              ...Array.from(deletedTxIdsRef.current),
              ...persistedDeletedTx,
            ]);
            if (isMountedRef.current) {
              deletedTxIdsRef.current = mergedDeleted;
              setDeletedTxIds(mergedDeleted);
            }
            const list = await TransactionsApi.fetchTransactions(wallet?.addresses?.evm || null);
            if (Array.isArray(list) && isMountedRef.current) {
              const uniqueNonDeleted = filterUniqueNonDeletedTx(list, mergedDeleted);
              setAllTx(uniqueNonDeleted);
              setRecentTx(uniqueNonDeleted.slice(0, 3));
            }
          })
          .catch(() => {});
      }
    }, [refreshStoredBalances])
  );

  const closeDrawer = useCallback(() => {
    setDrawerVisible(false);
    setSidebarNotificationsOpen(false);
    setExpandedAlertId(null);
  }, []);

  const handleDrawerNavigate = (route: string) => {
    closeDrawer();
    router.push(route as any);
  };

  const handleDrawerInfo = (title: string, message: string) => {
    closeDrawer();
    Alert.alert(title, message);
  };

  const handleInspectAssetFeeRule = (symbol: SupportedAsset) => {
    const livePrice = marketPrices[symbol as WalletAssetSymbol]?.usdPrice;
    const sampleSend = quidaxApi.previewSend(100, symbol, livePrice ?? 1);
    Alert.alert(
      `${symbol} Liquidity & Fee Schedule`,
      `Buy Spread: ${(ZCRYPT_FEE_CONFIG.buySpreadPct * 100).toFixed(1)}%\nSell Spread: ${(
        ZCRYPT_FEE_CONFIG.sellSpreadPct * 100
      ).toFixed(1)}% + ₦${ZCRYPT_FEE_CONFIG.sellFlatPayoutFeeNgn} payout fee\nSwap Fee: ${(
        ZCRYPT_FEE_CONFIG.swapFeePct * 100
      ).toFixed(1)}%\nSend Convenience Fee: $${ZCRYPT_FEE_CONFIG.sendConvenienceFeeUsd.toFixed(
        2
      )} (sample 100 ${symbol} net send: ${sampleSend.netUserReceives} ${symbol})`
    );
  };

  const isLightSelected = isUserOverride && colorScheme === 'light';
  const isDarkSelected = isUserOverride && colorScheme === 'dark';

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <StatusBar
        barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor="transparent"
        translucent
      />
      <ZCryptBackdrop theme={theme} showCandles />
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
            onPress={() => {
              setSidebarNotificationsOpen(false);
              setExpandedAlertId(null);
              setDrawerVisible(true);
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Menu size={20} color={theme.textPrimary} />
            {totalUnreadNotifications > 0 && (
              <View style={styles.topUnreadBadge}>
                <Text style={[styles.topUnreadBadgeText, styles.tabularNums]}>
                  {totalUnreadNotifications > 99 ? '99+' : totalUnreadNotifications}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {activeBanner && (
          <View style={styles.alertBanner}>
            <TouchableOpacity
              style={styles.alertBody}
              onPress={() => handleBannerExpandAndRead(activeBanner)}
            >
              <Bell size={16} color={theme.neonGreen} />
              <View style={{ flex: 1 }}>
                <Text style={styles.alertTitle}>{activeBanner.title}</Text>
                <Text style={styles.alertMessage} numberOfLines={2}>
                  {activeBanner.message}
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={() => setActiveBanner(null)}
            >
              <X size={16} color={theme.textSecondary} />
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.balanceCard}>
          <View style={styles.rowBetween}>
            <Text style={styles.balanceLabel}>{portfolioHeading}</Text>
            <TouchableOpacity
              onPress={handleRefreshAll}
              disabled={syncingChain}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              {syncingChain ? (
                <ActivityIndicator size="small" color={theme.neonCyan} />
              ) : (
                <RefreshCw size={14} color={theme.neonCyan} />
              )}
            </TouchableOpacity>
          </View>

          <Text style={[styles.usdAmount, styles.tabularNums]}>
            ${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </Text>

          <View style={styles.primaryRow}>
            <TouchableOpacity style={styles.actionBtn} onPress={() => router.push('/buy')}>
              <PlusCircle size={16} color={theme.darkTextOnNeon} />
              <Text style={styles.actionBtnText}>Buy Crypto</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.sellBtn} onPress={() => router.push('/offramp')}>
              <Landmark size={16} color={theme.neonCyan} />
              <Text style={styles.sellBtnText}>Sell Crypto</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.actionRow}>
            <TouchableOpacity style={styles.secondaryBtn} onPress={() => router.push('/receive')}>
              <ArrowDownLeft size={15} color={theme.neonGreen} />
              <Text style={styles.secondaryBtnText}>Receive</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.secondaryBtn} onPress={() => router.push('/send')}>
              <Send size={14} color={theme.neonGreen} />
              <Text style={styles.secondaryBtnText}>Send</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.secondaryBtn} onPress={() => router.push('/(tabs)/two')}>
              <ArrowLeftRight size={14} color={theme.neonCyan} />
              <Text style={styles.secondaryBtnText}>Swap</Text>
            </TouchableOpacity>
          </View>
        </View>

        {!isKycVerified && (
          <TouchableOpacity style={styles.kycCard} onPress={() => router.push('/kyc')}>
            <View style={styles.rowBetween}>
              <View style={styles.rowGap}>
                <ShieldCheck size={18} color={theme.neonGreen} />
                <Text style={styles.kycTitle}>One-Time NIN Verification</Text>
              </View>
              <ArrowUpRight size={18} color={theme.textSecondary} />
            </View>
            <Text style={styles.kycSub}>
              Verify your 11-digit NIN + live selfie once to unlock full access and NGN bank payouts.
            </Text>
          </TouchableOpacity>
        )}

        {recentTx.length > 0 && (
          <>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.rowGap}>
                <History size={15} color={theme.textSecondary} />
                <Text style={styles.sectionTitle}>RECENT ACTIVITY</Text>
              </View>
              <TouchableOpacity onPress={() => router.push('/transactions')}>
                <Text style={styles.seeAllText}>See All</Text>
              </TouchableOpacity>
            </View>

            {recentTx.map((tx) => {
              const rowKey = getTxIdentifier(tx);
              return (
                <SwipeableCleanRow
                  key={rowKey}
                  rowKey={rowKey}
                  onSwipeDelete={() => handleDeleteRecentTx(tx)}
                >
                  <TouchableOpacity
                    style={styles.activityCard}
                    activeOpacity={0.78}
                    onPress={() => setSelectedTx(tx)}
                  >
                    <View style={styles.activityLeftRow}>
                      <CoinIcon symbol={tx.coin} size={24} />
                      <View>
                        <Text style={styles.activityTitle}>{formatTxLabel(tx)}</Text>
                        <Text style={styles.activitySub}>{formatTxStatus(tx.status)}</Text>
                      </View>
                    </View>
                    <Text style={[styles.activityAmount, styles.tabularNums]}>
                      {formatTxAmount(tx)}
                    </Text>
                  </TouchableOpacity>
                </SwipeableCleanRow>
              );
            })}
          </>
        )}

        <View style={[styles.sectionHeader, { marginTop: recentTx.length > 0 ? 14 : 4 }]}>
          <Wallet size={15} color={theme.textSecondary} />
          <Text style={styles.sectionTitle}>MULTI-CHAIN BALANCES (TAP AN ASSET)</Text>
        </View>

        {assets.map((item, idx) => {
          const usdValue = item.usdPrice !== null ? item.balance * item.usdPrice : null;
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
                <Text style={[styles.assetUsd, styles.tabularNums]}>
                  {usdValue !== null
                    ? `$${usdValue.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}`
                    : '—'}
                </Text>
                <Text style={[styles.assetBal, styles.tabularNums]}>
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
        statusBarTranslucent
        hardwareAccelerated
        onRequestClose={() => setSelectedTx(null)}
      >
        <View style={styles.modalBackdrop}>
          <TouchableOpacity
            style={styles.modalDismissArea}
            activeOpacity={1}
            onPress={() => setSelectedTx(null)}
          />
          <View style={styles.modalCard}>
            {selectedTx && selectedTxMeta && (
              <>
                <View style={styles.rowBetween}>
                  <View style={styles.assetLeftRow}>
                    <CoinIcon symbol={selectedTx.coin} size={34} />
                    <Text style={styles.modalTitle}>{formatTxLabel(selectedTx)}</Text>
                  </View>
                  <TouchableOpacity onPress={() => setSelectedTx(null)}>
                    <X size={20} color={theme.textSecondary} />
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
                      <Text style={[styles.txDetailValue, styles.tabularNums]}>
                        {selectedTx.cryptoAmount} {selectedTx.coin}
                      </Text>
                    </View>
                  )}

                  {selectedTx.amountNgn != null && (
                    <View style={styles.txDetailRow}>
                      <Text style={styles.txDetailLabel}>NGN Value</Text>
                      <Text style={[styles.txDetailValue, styles.tabularNums]}>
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
                    <Text style={[styles.txDetailValue, styles.tabularNums]}>
                      {selectedTxMeta.createdAt}
                    </Text>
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
        statusBarTranslucent
        hardwareAccelerated
        onRequestClose={closeDrawer}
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
                      {activeDisplayName || formattedTag || 'Z-CRYPT'}
                    </Text>
                    <Text style={styles.drawerSub} numberOfLines={1}>
                      {formattedTag
                        ? `${formattedTag}${ninDisplayName ? ` • ${ninDisplayName}` : ''}`
                        : ninDisplayName
                        ? `NIN: ${ninDisplayName}`
                        : 'Z-Crypt Menu'}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity onPress={closeDrawer}>
                  <X size={20} color={theme.textSecondary} />
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.drawerItem}
                onPress={() => handleDrawerNavigate(PROFILE_ACCOUNT_ROUTE)}
              >
                <View style={styles.rowGap}>
                  <User size={18} color={theme.neonCyan} />
                  <Text style={styles.drawerItemText}>Profile</Text>
                </View>
                <ChevronRight size={16} color={theme.textSecondary} />
              </TouchableOpacity>

              <TouchableOpacity style={styles.drawerItem} onPress={() => handleDrawerNavigate('/kyc')}>
                <View style={styles.rowGap}>
                  <ShieldCheck size={18} color={theme.neonGreen} />
                  <Text style={styles.drawerItemText}>KYC (NIN Verification)</Text>
                </View>
                <ChevronRight size={16} color={theme.textSecondary} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.drawerItem}
                onPress={() => handleDrawerNavigate('/transactions')}
              >
                <View style={styles.rowGap}>
                  <History size={18} color={theme.neonCyan} />
                  <Text style={styles.drawerItemText}>Transaction History</Text>
                </View>
                <ChevronRight size={16} color={theme.textSecondary} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.drawerItem}
                onPress={() => {
                  closeDrawer();
                  setAssetsModalVisible(true);
                }}
              >
                <View style={styles.rowGap}>
                  <Layers size={18} color={theme.neonCyan} />
                  <Text style={[styles.drawerItemText, styles.tabularNums]}>
                    Assets ({fundedAssets.length})
                  </Text>
                </View>
                <ChevronRight size={16} color={theme.textSecondary} />
              </TouchableOpacity>

              <View style={styles.drawerThemeRow}>
                <View style={styles.rowGap}>
                  {colorScheme === 'dark' ? (
                    <Moon size={18} color={theme.neonCyan} />
                  ) : (
                    <Sun size={18} color={theme.neonGreen} />
                  )}
                  <Text style={styles.drawerItemText}>Theme</Text>
                </View>
                <View style={styles.themePills}>
                  <TouchableOpacity
                    style={[
                      styles.themePill,
                      isLightSelected && styles.themePillActive,
                    ]}
                    onPress={() => handleThemeToggle('light')}
                  >
                    <Text
                      style={[
                        styles.themePillText,
                        isLightSelected && styles.themePillTextActive,
                      ]}
                    >
                      Light
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.themePill,
                      isDarkSelected && styles.themePillActive,
                    ]}
                    onPress={() => handleThemeToggle('dark')}
                  >
                    <Text
                      style={[
                        styles.themePillText,
                        isDarkSelected && styles.themePillTextActive,
                      ]}
                    >
                      Dark
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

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
                  <UserPlus size={18} color={theme.neonGreen} />
                  <Text style={styles.drawerItemText}>Invite Friends</Text>
                </View>
                <ChevronRight size={16} color={theme.textSecondary} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.drawerItem}
                onPress={() => handleDrawerNavigate('/support')}
              >
                <View style={styles.rowGap}>
                  <Headphones size={18} color={theme.neonCyan} />
                  <Text style={styles.drawerItemText}>Customer Support</Text>
                </View>
                <ChevronRight size={16} color={theme.textSecondary} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.drawerItem}
                onPress={() => {
                  setSidebarNotificationsOpen((prev) => {
                    const next = !prev;
                    if (!next) setExpandedAlertId(null);
                    return next;
                  });
                }}
              >
                <View style={styles.rowGap}>
                  <Bell size={18} color={theme.neonGreen} />
                  <Text style={[styles.drawerItemText, styles.tabularNums]}>
                    {unreadSystemAlertCount > 0
                      ? `System Notifications (${unreadSystemAlertCount})`
                      : 'System Notifications'}
                  </Text>
                </View>
                {sidebarNotificationsOpen ? (
                  <ChevronDown size={16} color={theme.neonGreen} />
                ) : (
                  <ChevronRight size={16} color={theme.textSecondary} />
                )}
              </TouchableOpacity>

              {sidebarNotificationsOpen && (
                <View style={styles.sidebarNotifList}>
                  {statusAlerts.length === 0 ? (
                    <Text style={styles.sidebarNotifEmpty}>
                      No system notifications yet. Swipe any item left or right to delete.
                    </Text>
                  ) : (
                    statusAlerts.map((item) => {
                      const rec = item as unknown as Record<string, unknown>;
                      const isUnread = !Boolean(rec?.read) && !readAlertIds.has(item.id);
                      const isExpanded = expandedAlertId === item.id;
                      return (
                        <SwipeableNotificationRow
                          key={item.id}
                          item={item}
                          isExpanded={isExpanded}
                          isUnread={isUnread}
                          onPress={() => handleNotificationCardPress(item.id)}
                          onSwipeDelete={handleDeleteNotification}
                          styles={styles}
                        />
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
                  <HelpCircle size={18} color={theme.neonCyan} />
                  <Text style={styles.drawerItemText}>Help Center</Text>
                </View>
                <ChevronRight size={16} color={theme.textSecondary} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.drawerItem}
                onPress={() => handleDrawerNavigate('/feedback')}
              >
                <View style={styles.rowGap}>
                  <MessageSquarePlus size={18} color={theme.neonGreen} />
                  <Text style={styles.drawerItemText}>User Feedback</Text>
                </View>
                <ChevronRight size={16} color={theme.textSecondary} />
              </TouchableOpacity>
            </ScrollView>
          </View>
          <TouchableOpacity style={{ flex: 1 }} onPress={closeDrawer} />
        </View>
      </Modal>

      <Modal
        visible={assetsModalVisible}
        transparent
        animationType="slide"
        statusBarTranslucent
        hardwareAccelerated
        onRequestClose={() => setAssetsModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <TouchableOpacity
            style={styles.modalDismissArea}
            activeOpacity={1}
            onPress={() => setAssetsModalVisible(false)}
          />
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Assets with Balance</Text>
              <TouchableOpacity onPress={() => setAssetsModalVisible(false)}>
                <X size={20} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            {fundedAssets.length === 0 ? (
              <Text style={styles.emptyFundedText}>
                Balance is currently $0.00 across all assets.
              </Text>
            ) : (
              fundedAssets.map((item) => {
                const usdValue = item.usdPrice !== null ? item.balance * item.usdPrice : null;
                return (
                  <View key={item.symbol} style={styles.fundedRow}>
                    <View style={styles.assetLeftRow}>
                      <CoinIcon symbol={item.symbol} size={32} />
                      <View>
                        <Text style={styles.assetSymbol}>{item.symbol}</Text>
                        <Text style={styles.assetNet}>{item.network}</Text>
                      </View>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.assetUsd, styles.tabularNums]}>
                        {usdValue !== null
                          ? `$${usdValue.toLocaleString('en-US', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}`
                          : '—'}
                      </Text>
                      <Text style={[styles.assetBal, styles.tabularNums]}>
                        {item.balance} {item.symbol}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}
          </View>
        </View>
      </Modal>

      <Modal
        visible={Boolean(selectedAsset)}
        transparent
        animationType="slide"
        statusBarTranslucent
        hardwareAccelerated
        onRequestClose={() => setSelectedAsset(null)}
      >
        <View style={styles.modalBackdrop}>
          <TouchableOpacity
            style={styles.modalDismissArea}
            activeOpacity={1}
            onPress={() => setSelectedAsset(null)}
          />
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
                    <X size={20} color={theme.textSecondary} />
                  </TouchableOpacity>
                </View>

                <Text style={styles.modalNet}>{selectedAsset.network}</Text>
                <TouchableOpacity onPress={() => handleInspectAssetFeeRule(selectedAsset.symbol)}>
                  <Text style={[styles.modalPrice, styles.tabularNums]}>
                    Price:{' '}
                    {selectedAsset.usdPrice !== null
                      ? `$${selectedAsset.usdPrice.toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}`
                      : '—'}{' '}
                    • 24h:{' '}
                    {selectedAsset.change24h !== null
                      ? `${selectedAsset.change24h >= 0 ? '+' : ''}${selectedAsset.change24h.toFixed(2)}%`
                      : '—'}{' '}
                    • Fees
                  </Text>
                </TouchableOpacity>
                <Text style={[styles.modalBal, styles.tabularNums]}>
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

                <View style={styles.assetModalHistorySection}>
                  <View style={styles.assetModalHistoryHeader}>
                    <Text style={styles.assetModalHistoryTitle}>
                      RECENT {selectedAsset.symbol} TRANSACTIONS
                    </Text>
                    <TouchableOpacity
                      onPress={() => {
                        setSelectedAsset(null);
                        router.push('/transactions');
                      }}
                    >
                      <Text style={styles.seeAllText}>Full History</Text>
                    </TouchableOpacity>
                  </View>

                  {selectedAssetRecentTx.length === 0 ? (
                    <Text style={styles.assetModalEmptyTx}>
                      No recent {selectedAsset.symbol} transactions yet.
                    </Text>
                  ) : (
                    selectedAssetRecentTx.map((tx) => (
                      <TouchableOpacity
                        key={getTxIdentifier(tx)}
                        style={styles.assetModalTxRow}
                        onPress={() => {
                          setSelectedAsset(null);
                          setSelectedTx(tx);
                        }}
                      >
                        <View>
                          <Text style={styles.activityTitle}>{formatTxLabel(tx)}</Text>
                          <Text style={styles.activitySub}>{formatTxStatus(tx.status)}</Text>
                        </View>
                        <Text style={[styles.activityAmount, styles.tabularNums]}>
                          {formatTxAmount(tx)}
                        </Text>
                      </TouchableOpacity>
                    ))
                  )}

                  <TouchableOpacity
                    style={styles.fullHistoryBtn}
                    onPress={() => {
                      setSelectedAsset(null);
                      router.push('/transactions');
                    }}
                  >
                    <Text style={styles.secondaryBtnText}>View Full Transaction History</Text>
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

function createStyles(t: AppTheme, scheme: 'light' | 'dark') {
  const isDark = scheme === 'dark';
  const bannerBg = isDark ? 'rgba(7, 41, 30, 0.88)' : 'rgba(220, 252, 231, 0.92)';
  const sellBg = isDark ? 'rgba(7, 31, 41, 0.86)' : 'rgba(224, 242, 254, 0.92)';
  const kycBg = isDark ? 'rgba(7, 31, 41, 0.86)' : 'rgba(224, 247, 250, 0.92)';
  const backdropBg = isDark ? 'rgba(5, 8, 12, 0.72)' : 'rgba(9, 17, 27, 0.45)';
  const modalBackdropBg = isDark ? 'rgba(5, 8, 12, 0.76)' : 'rgba(9, 17, 27, 0.5)';

  return StyleSheet.create({
    tabularNums: { fontVariant: ['tabular-nums'] },
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 16, paddingBottom: 104 },
    topBar: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12,
    },
    brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    brandLogo: { width: 26, height: 26, borderRadius: 6 },
    brandTitle: { color: t.textPrimary, fontSize: 19, fontWeight: '900', letterSpacing: 1 },
    menuBtn: {
      position: 'relative',
      backgroundColor: t.bgCard,
      borderWidth: 1,
      borderColor: t.borderStrong,
      padding: 8,
      borderRadius: 10,
    },
    topUnreadBadge: {
      position: 'absolute',
      top: -5,
      right: -5,
      minWidth: 18,
      height: 18,
      paddingHorizontal: 4,
      borderRadius: 9,
      backgroundColor: t.neonGreen,
      alignItems: 'center',
      justifyContent: 'center',
    },
    topUnreadBadgeText: {
      color: t.darkTextOnNeon,
      fontSize: 10,
      fontWeight: '900',
    },
    alertBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      backgroundColor: bannerBg,
      borderRadius: 15,
      padding: 12,
      borderWidth: 1,
      borderColor: t.neonGreen,
      marginBottom: 14,
    },
    alertBody: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    alertTitle: { color: t.neonGreen, fontSize: 12, fontWeight: '900' },
    alertMessage: { color: t.textPrimary, fontSize: 11, marginTop: 1 },
    balanceCard: {
      backgroundColor: t.bgCard,
      borderRadius: 22,
      padding: 20,
      borderWidth: 1,
      borderColor: t.borderStrong,
      marginBottom: 14,
    },
    balanceLabel: { color: t.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
    usdAmount: { color: t.textPrimary, fontSize: 34, fontWeight: '900', marginTop: 8 },
    primaryRow: { flexDirection: 'row', gap: 10, marginTop: 18 },
    actionBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: t.neonGreen,
      paddingVertical: 13,
      borderRadius: 999,
    },
    actionBtnText: { color: t.darkTextOnNeon, fontSize: 13, fontWeight: '900' },
    sellBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: sellBg,
      borderWidth: 1,
      borderColor: t.neonCyan,
      paddingVertical: 13,
      borderRadius: 999,
    },
    sellBtnText: { color: t.neonCyan, fontSize: 13, fontWeight: '900' },
    actionRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
    secondaryBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      backgroundColor: t.bgCardElevated,
      borderWidth: 1,
      borderColor: t.border,
      paddingVertical: 11,
      borderRadius: 14,
    },
    secondaryBtnText: { color: t.textPrimary, fontSize: 12, fontWeight: '800' },
    kycCard: {
      backgroundColor: kycBg,
      borderRadius: 18,
      padding: 15,
      borderWidth: 1,
      borderColor: t.neonCyan,
      marginBottom: 14,
    },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    rowGap: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    assetLeftRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    activityLeftRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
    kycTitle: { color: t.textPrimary, fontSize: 14, fontWeight: '800' },
    kycSub: { color: t.textSecondary, fontSize: 12, marginTop: 6, lineHeight: 17 },
    sectionHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
    },
    sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
    sectionTitle: { color: t.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
    seeAllText: { color: t.neonCyan, fontSize: 12, fontWeight: '800' },
    activityCard: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: t.bgCard,
      borderRadius: 12,
      paddingVertical: 8,
      paddingHorizontal: 11,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 6,
    },
    activityTitle: { color: t.textPrimary, fontSize: 12, fontWeight: '800' },
    activitySub: { color: t.neonCyan, fontSize: 10, marginTop: 1, fontWeight: '700' },
    activityAmount: { color: t.neonGreen, fontSize: 12, fontWeight: '900' },
    txStatusBadgeRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: sellBg,
      borderWidth: 1,
      borderColor: t.neonCyan,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 9,
      marginTop: 14,
    },
    txStatusValue: { color: t.neonCyan, fontSize: 12, fontWeight: '900' },
    txDetailList: {
      marginTop: 12,
      backgroundColor: t.bgCardElevated,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.border,
      paddingHorizontal: 12,
    },
    txDetailRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 11,
      borderBottomWidth: 1,
      borderBottomColor: t.border,
      gap: 12,
    },
    txDetailLabel: { color: t.textSecondary, fontSize: 12, fontWeight: '700' },
    txDetailValue: { color: t.textPrimary, fontSize: 13, fontWeight: '800' },
    txDetailMono: {
      color: t.textPrimary,
      fontSize: 11,
      fontFamily: 'monospace',
      maxWidth: 190,
    },
    txModalActions: { flexDirection: 'row', gap: 10, marginTop: 18, marginBottom: 8 },
    assetCard: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: t.bgCard,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 8,
    },
    assetSymbol: { color: t.textPrimary, fontSize: 15, fontWeight: '800' },
    assetName: { color: t.textSecondary, fontSize: 13, fontWeight: '600' },
    assetNet: { color: t.textSecondary, fontSize: 11, marginTop: 3 },
    assetUsd: { color: t.textPrimary, fontSize: 15, fontWeight: '800' },
    assetBal: { color: t.textSecondary, fontSize: 12, marginTop: 3 },
    drawerBackdrop: {
      flex: 1,
      flexDirection: 'row',
      backgroundColor: backdropBg,
    },
    drawerPanel: {
      width: '80%',
      maxWidth: 320,
      backgroundColor: t.bg,
      height: '100%',
      borderRightWidth: 1,
      borderRightColor: t.borderStrong,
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
      borderBottomColor: t.border,
    },
    drawerLogo: { width: 32, height: 32, borderRadius: 8 },
    drawerTitle: { color: t.textPrimary, fontSize: 15, fontWeight: '900' },
    drawerSub: { color: t.textSecondary, fontSize: 11, marginTop: 1 },
    drawerItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: t.border,
    },
    drawerItemText: { color: t.textPrimary, fontSize: 14, fontWeight: '700' },
    drawerThemeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 11,
      borderBottomWidth: 1,
      borderBottomColor: t.border,
    },
    themePills: {
      flexDirection: 'row',
      backgroundColor: t.bgCardElevated,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: t.border,
      padding: 2,
      gap: 2,
    },
    themePill: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
    },
    themePillActive: {
      backgroundColor: t.neonGreen,
    },
    themePillText: {
      color: t.textSecondary,
      fontSize: 11,
      fontWeight: '800',
    },
    themePillTextActive: {
      color: t.darkTextOnNeon,
    },
    sidebarNotifList: {
      paddingVertical: 8,
      gap: 8,
      borderBottomWidth: 1,
      borderBottomColor: t.border,
    },
    sidebarNotifEmpty: {
      color: t.textSecondary,
      fontSize: 12,
      lineHeight: 17,
      paddingVertical: 4,
    },
    sidebarNotifCard: {
      backgroundColor: t.bgCardElevated,
      borderRadius: 12,
      padding: 10,
      borderWidth: 1,
      borderColor: t.border,
    },
    sidebarNotifCardUnread: {
      borderColor: t.neonCyan,
    },
    sidebarNotifCardExpanded: {
      borderColor: t.neonGreen,
      backgroundColor: bannerBg,
    },
    sidebarNotifTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 8,
    },
    sidebarNotifTitle: {
      color: t.neonGreen,
      fontSize: 12,
      fontWeight: '800',
      flex: 1,
    },
    sidebarNotifTime: {
      color: t.textSecondary,
      fontSize: 10,
    },
    sidebarNotifMsg: {
      color: t.textPrimary,
      fontSize: 11,
      lineHeight: 16,
      marginTop: 4,
    },
    sidebarNotifMsgExpanded: {
      marginTop: 6,
      fontSize: 12,
      lineHeight: 18,
    },
    emptyFundedText: {
      color: t.textSecondary,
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
      borderBottomColor: t.border,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: modalBackdropBg,
      justifyContent: 'flex-end',
    },
    modalDismissArea: {
      flex: 1,
      width: '100%',
    },
    modalCard: {
      backgroundColor: t.bgCardElevated,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      padding: 20,
      borderWidth: 1,
      borderColor: t.borderStrong,
    },
    modalTitle: { color: t.textPrimary, fontSize: 18, fontWeight: '900' },
    modalNet: { color: t.neonCyan, fontSize: 12, fontWeight: '700', marginTop: 8 },
    modalPrice: { color: t.textSecondary, fontSize: 13, marginTop: 10 },
    modalBal: { color: t.textPrimary, fontSize: 14, fontWeight: '800', marginTop: 4 },
    modalActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 18, marginBottom: 14 },
    assetModalHistorySection: {
      borderTopWidth: 1,
      borderTopColor: t.border,
      paddingTop: 14,
      marginBottom: 6,
    },
    assetModalHistoryHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
    },
    assetModalHistoryTitle: {
      color: t.textSecondary,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.7,
    },
    assetModalEmptyTx: {
      color: t.textSecondary,
      fontSize: 12,
      paddingVertical: 6,
    },
    assetModalTxRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: t.bgCard,
      borderRadius: 11,
      paddingVertical: 8,
      paddingHorizontal: 11,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 6,
    },
    fullHistoryBtn: {
      marginTop: 6,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.bgCard,
      borderWidth: 1,
      borderColor: t.border,
      paddingVertical: 11,
      borderRadius: 13,
    },
  });
}
