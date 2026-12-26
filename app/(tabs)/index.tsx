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
  const rawCreatedAt = record.createdAt ?? record.created_at ?? record.timestamp;

  return {
    txHash: rawHash ? String(rawHash) : '—',
    network: rawNetwork ? String(rawNetwork) : '—',
    createdAt: formatCreatedAt(rawCreatedAt),
  };
}

function getTxSignature(tx: TransactionsApi.ZCryptTransaction): string {
  const rec = tx as Record<string, unknown>;
  return [
    String(tx?.type ?? ''),
    String(tx?.coin ?? ''),
    tx?.amountNgn != null ? String(tx.amountNgn) : '',
    tx?.cryptoAmount != null ? String(tx.cryptoAmount) : '',
    String(tx?.status ?? ''),
    String(rec.createdAt ?? rec.created_at ?? rec.timestamp ?? ''),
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
  const unique: TransactionsApi.ZCryptTransaction[] = [];

  for (const tx of list) {
    if (!tx) continue;
    const rawId = tx?.id != null ? String(tx.id).trim() : '';
    const txKey = getTxIdentifier(tx);

    if (rawId && deletedIds.has(rawId)) continue;
    if (!rawId && deletedIds.has(txKey)) continue;
    if (seenIds.has(txKey)) continue;

    seenIds.add(txKey);
    unique.push(tx);
  }

  return unique;
}

async function readSecureString(key: string): Promise<string> {
  try {
    if (typeof SecureStore.getItemAsync === 'function') {
      const value = await SecureStore.getItemAsync(key);
      return value ? value.trim() : '';
    }
  } catch {
    // Ignore storage read error
  }
  return '';
}

async function loadWalletBalanceOverrides(): Promise<Partial<Record<WalletAssetSymbol, number>>> {
  const raw = await readSecureString(BALANCES_OVERRIDE_KEY);
  if (!raw) return {};
  try {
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
  } catch {
    // Ignore malformed JSON
  }
  return {};
}

async function loadIdSet(storageKey: string): Promise<string[]> {
  const raw = await readSecureString(storageKey);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    // Ignore malformed JSON
  }
  return [];
}

async function saveIdSet(storageKey: string, ids: string[]): Promise<void> {
  try {
    if (typeof SecureStore.setItemAsync === 'function') {
      await SecureStore.setItemAsync(storageKey, JSON.stringify(ids.slice(0, 300)));
    }
  } catch {
    // Ignore storage write error
  }
}

interface SwipeableRowProps {
  children: React.ReactNode;
  onSwipeDelete: () => void;
}

function SwipeableCleanRow({ children, onSwipeDelete }: SwipeableRowProps) {
  const translateX = useRef(new Animated.Value(0)).current;
  const deletedRef = useRef(false);
  const onSwipeDeleteRef = useRef(onSwipeDelete);
  onSwipeDeleteRef.current = onSwipeDelete;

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
            onSwipeDeleteRef.current();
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
    <SwipeableCleanRow onSwipeDelete={() => onSwipeDelete(item.id)}>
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
          <Text style={styles.sidebarNotifTime}>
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
    const rawId = tx?.id != null ? String(tx.id).trim() : '';
    const txKey = getTxIdentifier(tx);

    setRecentTx((prev) => prev.filter((item) => getTxIdentifier(item) !== txKey));
    setSelectedTx((curr) => (curr && getTxIdentifier(curr) === txKey ? null : curr));

    setDeletedTxIds((prev) => {
      const next = new Set(prev);
      next.add(rawId || txKey);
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

        if (typeof quidaxApi.getBalances === 'function') {
          syncTasks.push(quidaxApi.getBalances().catch(() => null));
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
      syncOnChainBalances().catch(() => {});

      readSecureString(NICKNAME_STORAGE_KEY).then((saved) => {
        if (isMountedRef.current) setCryptoNickname(saved);
      });

      readSecureString(AVATAR_STORAGE_KEY).then((savedUri) => {
        if (isMountedRef.current) setAvatarUri(savedUri);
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
    }, [syncOnChainBalances])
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
    const sampleSend =
      livePrice != null ? quidaxApi.previewSend(100, symbol, livePrice) : null;
    Alert.alert(
      `${symbol} Liquidity & Fee Schedule`,
      `Buy Spread: ${(ZCRYPT_FEE_CONFIG.buySpreadPct * 100).toFixed(1)}%\nSell Spread: ${(
        ZCRYPT_FEE_CONFIG.sellSpreadPct * 100
      ).toFixed(1)}% + ₦${ZCRYPT_FEE_CONFIG.sellFlatPayoutFeeNgn} payout fee\nSwap Fee: ${(
        ZCRYPT_FEE_CONFIG.swapFeePct * 100
      ).toFixed(1)}%\nSend Convenience Fee: $${ZCRYPT_FEE_CONFIG.sendConvenienceFeeUsd.toFixed(
        2
      )}${
        sampleSend
          ? `\nSample 100 ${symbol} net send: ${sampleSend.netUserReceives} ${symbol}`
          : '\nLive price unavailable for sample net send.'
      }`
    );
  };

  const isLightSelected = isUserOverride && colorScheme === 'light';
  const isDarkSelected = isUserOverride && colorScheme === 'dark';

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor={theme.bg}
      />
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
                <Text style={styles.topUnreadBadgeText}>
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

          <Text style={styles.usdAmount}>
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

            {recentTx.map((tx) => (
              <SwipeableCleanRow
                key={getTxIdentifier(tx)}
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
                  <Text style={styles.activityAmount}>{formatTxAmount(tx)}</Text>
                </TouchableOpacity>
              </SwipeableCleanRow>
            ))}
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
                <Text style={styles.assetUsd}>
                  {usdValue !== null
                    ? `$${usdValue.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}`
                    : '—'}
                </Text>
                <Text style={styles.assetBal}>
                  {item.balance} {item.symbol}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Keep the existing Modal definitions unchanged below */}
      <Modal
        visible={Boolean(selectedTx)}
        transparent
        animationType="slide"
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
                      {selectedTx.id || '—'}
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
    </SafeAreaView>
  );
}
