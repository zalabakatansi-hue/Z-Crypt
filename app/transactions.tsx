// File: app/transactions.tsx
import React, { useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  RefreshControl,
  Modal,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  History,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RefreshCw,
  X,
} from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from './_layout';
import { CoinIcon } from '../components/CoinIcon';
import { ZCryptBackdrop } from '../components/ZCryptBackdrop';
import { getStoredPasskeyWallet } from '../services/passkeyWallet';
import { fetchTransactions, ZCryptTransaction } from '../services/transactionsApi';
import { quidaxApi } from '../services/quidaxApi';
import { useAuth } from '../services/authContext';

type TxFilterKey = 'ALL' | 'BUY' | 'SELL' | 'SWAP' | 'SEND';

const FILTERS: readonly { key: TxFilterKey; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'BUY', label: 'Buy' },
  { key: 'SELL', label: 'Sell' },
  { key: 'SWAP', label: 'Swap' },
  { key: 'SEND', label: 'Send' },
] as const;

const MONO_FONT = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

function normalizeTxStatus(status?: string):
  | 'AWAITING_DEPOSIT'
  | 'PROCESSING'
  | 'SETTLED'
  | 'FAILED' {
  const s = String(status || '').trim().toLowerCase();
  if (s === 'settled' || s === 'completed' || s === 'success' || s === 'done' || s === 'paid') {
    return 'SETTLED';
  }
  if (
    s === 'failed' ||
    s === 'cancelled' ||
    s === 'canceled' ||
    s === 'expired' ||
    s === 'rejected'
  ) {
    return 'FAILED';
  }
  if (
    s === 'processing' ||
    s === 'confirming' ||
    s === 'in_progress' ||
    s === 'submitted'
  ) {
    return 'PROCESSING';
  }
  if (s === 'pending' || s === 'pending_payment' || s === 'awaiting_deposit') {
    return 'AWAITING_DEPOSIT';
  }
  return 'SETTLED';
}

function isInFlightStatus(status?: string): boolean {
  const norm = normalizeTxStatus(status);
  return norm === 'AWAITING_DEPOSIT' || norm === 'PROCESSING';
}

function formatTxTitle(tx: ZCryptTransaction): string {
  if (tx.type === 'BUY_CRYPTO') return `Buy ${tx.coin} with NGN`;
  if (tx.type === 'SELL_CRYPTO') return `Sell ${tx.coin} → NGN`;
  return `${tx.type} • ${tx.coin}`;
}

function formatTxStatus(status?: string): string {
  const norm = normalizeTxStatus(status);
  if (norm === 'AWAITING_DEPOSIT') return 'Awaiting Deposit';
  if (norm === 'PROCESSING') return 'Processing';
  if (norm === 'FAILED') return 'Failed';
  return 'Settled';
}

function formatDate(timestamp?: number | string | null): string {
  if (!timestamp) return '—';
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return String(timestamp);
  return d.toLocaleString('en-NG', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getTxTimestampMs(tx: ZCryptTransaction): number {
  const record = tx as Record<string, unknown>;
  const raw = record.updatedAt ?? record.createdAt ?? record.created_at ?? record.timestamp;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

function dedupeAndSortTransactions(list: ZCryptTransaction[]): ZCryptTransaction[] {
  const byId = new Map<string, ZCryptTransaction>();
  list.forEach((tx, index) => {
    const key = tx.id ? String(tx.id) : `tx_${index}`;
    const existing = byId.get(key);
    if (!existing || getTxTimestampMs(tx) >= getTxTimestampMs(existing)) {
      byId.set(key, tx);
    }
  });
  return Array.from(byId.values()).sort(
    (a, b) => getTxTimestampMs(b) - getTxTimestampMs(a)
  );
}

function getTxExtraMeta(tx: ZCryptTransaction): {
  txHash: string;
  network: string;
  createdAt: string;
  feeSummary: string;
} {
  const record = tx as Record<string, unknown>;
  const rawHash = record.txHash ?? record.tx_hash ?? record.hash;
  const rawNetwork = record.network ?? record.chain;
  const rawCreatedAt =
    record.createdAt ?? record.created_at ?? record.timestamp;
  const rawFeeNgn = record.platformFeeNgn ?? record.feeNgn;
  const rawFeeUsd = record.platformFeeUsd ?? record.feeUsd;
  const rawFeeAmount = record.platformFeeAmount ?? record.feeAmount;

  let feeSummary = 'Included in quote';
  if (rawFeeNgn != null && Number(rawFeeNgn) > 0) {
    feeSummary = `₦${Number(rawFeeNgn).toLocaleString('en-NG')}`;
  } else if (rawFeeUsd != null && Number(rawFeeUsd) > 0) {
    feeSummary = `$${Number(rawFeeUsd).toFixed(2)}`;
  } else if (rawFeeAmount != null && Number(rawFeeAmount) > 0) {
    feeSummary = `${rawFeeAmount} ${tx.coin}`;
  }

  return {
    txHash: rawHash ? String(rawHash) : '—',
    network: rawNetwork ? String(rawNetwork) : '—',
    createdAt: rawCreatedAt
      ? formatDate(rawCreatedAt as number | string)
      : '—',
    feeSummary,
  };
}

function matchesFilter(tx: ZCryptTransaction, filter: TxFilterKey): boolean {
  if (filter === 'ALL') return true;
  const t = String(tx.type || '').toUpperCase();
  if (filter === 'BUY') return t.includes('BUY');
  if (filter === 'SELL') return t.includes('SELL') || t.includes('OFFRAMP');
  if (filter === 'SWAP') return t.includes('SWAP');
  if (filter === 'SEND') return t.includes('SEND') || t.includes('WITHDRAW');
  return true;
}

export default function TransactionsHistoryScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { theme, colorScheme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);

  const [transactions, setTransactions] = useState<ZCryptTransaction[]>([]);
  const [activeFilter, setActiveFilter] = useState<TxFilterKey>('ALL');
  const [selectedTx, setSelectedTx] = useState<ZCryptTransaction | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshingDetail, setRefreshingDetail] = useState(false);

  const loadSeqRef = useRef(0);

  const formattedTag = user?.zcryptTag ? `@${user.zcryptTag.replace(/^@/, '')}` : '';

  const loadOrders = useCallback(async (isMountedRef?: { current: boolean }) => {
    const seq = ++loadSeqRef.current;
    setRefreshing(true);
    try {
      const wallet = await getStoredPasskeyWallet().catch(() => null);
      const txList = await fetchTransactions(wallet?.addresses?.evm || null).catch(
        () => []
      );
      if (loadSeqRef.current !== seq) return;
      if (isMountedRef && !isMountedRef.current) return;
      setTransactions(
        Array.isArray(txList) ? dedupeAndSortTransactions(txList) : []
      );
    } finally {
      if (loadSeqRef.current === seq && (!isMountedRef || isMountedRef.current)) {
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      const mountedRef = { current: true };
      loadOrders(mountedRef).catch(() => {});
      return () => {
        mountedRef.current = false;
      };
    }, [loadOrders])
  );

  const handleRefreshSelectedStatus = useCallback(async () => {
    if (!selectedTx?.id || refreshingDetail) return;
    setRefreshingDetail(true);
    try {
      const live = await quidaxApi.getRampStatus(String(selectedTx.id));
      const updatedTx: ZCryptTransaction = {
        ...selectedTx,
        status: live.status,
      };
      setSelectedTx(updatedTx);
      setTransactions((prev) =>
        prev.map((item) => (item.id === selectedTx.id ? updatedTx : item))
      );
    } catch {
      // Keep existing status if webhook endpoint is unavailable
    } finally {
      setRefreshingDetail(false);
    }
  }, [selectedTx, refreshingDetail]);

  const filteredTransactions = useMemo(
    () => transactions.filter((tx) => matchesFilter(tx, activeFilter)),
    [transactions, activeFilter]
  );

  const selectedTxMeta = useMemo(
    () => (selectedTx ? getTxExtraMeta(selectedTx) : null),
    [selectedTx]
  );

  const emptyMessage =
    activeFilter === 'ALL'
      ? 'No orders recorded yet. Your buys, sells, swaps, and sends will appear here.'
      : `No ${activeFilter.toLowerCase()} orders recorded yet.`;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar
        barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor="transparent"
        translucent
      />
      <ZCryptBackdrop theme={theme} showCandles />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              loadOrders().catch(() => {});
            }}
            tintColor={theme.neonGreen}
          />
        }
      >
        <View style={styles.headerRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <ArrowLeft size={20} color={theme.textPrimary} />
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Transaction History</Text>
            {formattedTag ? <Text style={styles.headerTag}>{formattedTag}</Text> : null}
          </View>
          <View style={{ width: 38 }} />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterStrip}
        >
          {FILTERS.map((f) => {
            const active = f.key === activeFilter;
            return (
              <TouchableOpacity
                key={f.key}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setActiveFilter(f.key)}
              >
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeader}>
            <History size={14} color={theme.neonCyan} />
            <Text style={styles.sectionTitle}>ON-RAMP, OFF-RAMP &amp; ON-CHAIN ORDERS</Text>
          </View>

          {filteredTransactions.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>{emptyMessage}</Text>
            </View>
          ) : (
            filteredTransactions.map((tx, idx) => {
              const norm = normalizeTxStatus(tx.status);
              const inFlight = isInFlightStatus(tx.status);
              const statusColor =
                norm === 'FAILED'
                  ? '#F87171'
                  : inFlight
                    ? theme.neonCyan
                    : theme.neonGreen;

              return (
                <TouchableOpacity
                  key={tx.id || `tx_${idx}`}
                  style={styles.txCard}
                  activeOpacity={0.78}
                  onPress={() => setSelectedTx(tx)}
                >
                  <View style={styles.leftRow}>
                    <CoinIcon symbol={tx.coin} size={36} />
                    <View>
                      <Text style={styles.txTitle}>{formatTxTitle(tx)}</Text>
                      <View style={styles.statusRow}>
                        {norm === 'FAILED' ? (
                          <AlertTriangle size={12} color="#F87171" />
                        ) : inFlight ? (
                          <Clock size={12} color={theme.neonCyan} />
                        ) : (
                          <CheckCircle2 size={12} color={theme.neonGreen} />
                        )}
                        <Text style={[styles.statusText, { color: statusColor }]}>
                          {formatTxStatus(tx.status)}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={{ alignItems: 'flex-end' }}>
                    {tx.amountNgn != null && (
                      <Text style={[styles.ngnVal, styles.tabularNums]}>
                        ₦{Number(tx.amountNgn).toLocaleString('en-NG')}
                      </Text>
                    )}
                    {tx.cryptoAmount != null && (
                      <Text style={[styles.cryptoVal, styles.tabularNums]}>
                        {tx.cryptoAmount} {tx.coin}
                      </Text>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </View>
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
          <View style={styles.modalCard}>
            {selectedTx && selectedTxMeta && (
              <>
                <View style={styles.rowBetween}>
                  <View style={styles.leftRow}>
                    <CoinIcon symbol={selectedTx.coin} size={34} />
                    <Text style={styles.modalTitle}>{formatTxTitle(selectedTx)}</Text>
                  </View>
                  <TouchableOpacity onPress={() => setSelectedTx(null)}>
                    <X size={20} color={theme.textSecondary} />
                  </TouchableOpacity>
                </View>

                <View style={styles.txStatusBadgeRow}>
                  <View>
                    <Text style={styles.txDetailLabel}>WEBHOOK STATUS</Text>
                    <Text style={styles.txStatusValue}>{formatTxStatus(selectedTx.status)}</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.refreshChip}
                    onPress={() => void handleRefreshSelectedStatus()}
                    disabled={refreshingDetail}
                  >
                    {refreshingDetail ? (
                      <ActivityIndicator size="small" color={theme.neonCyan} />
                    ) : (
                      <>
                        <RefreshCw size={12} color={theme.neonCyan} />
                        <Text style={styles.refreshChipText}>Refresh</Text>
                      </>
                    )}
                  </TouchableOpacity>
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
                    <Text style={styles.txDetailLabel}>Z-Crypt Fee</Text>
                    <Text style={[styles.txDetailValue, styles.tabularNums]}>
                      {selectedTxMeta.feeSummary}
                    </Text>
                  </View>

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

                <TouchableOpacity
                  style={styles.doneBtn}
                  onPress={() => setSelectedTx(null)}
                >
                  <Text style={styles.doneBtnText}>Done</Text>
                </TouchableOpacity>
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
  const cardBg =
    t.bgCard ?? (t as unknown as { card?: string }).card ?? (isDark ? '#0B131E' : '#FFFFFF');
  const elevatedBg =
    t.bgCardElevated ??
    (t as unknown as { cardElevated?: string }).cardElevated ??
    (isDark ? '#111C2B' : '#F1F5F9');
  const emeraldTintBg = isDark ? 'rgba(7, 41, 30, 0.9)' : 'rgba(220, 252, 231, 0.94)';
  const cyanTintBg = isDark ? 'rgba(7, 31, 41, 0.9)' : 'rgba(224, 242, 254, 0.94)';
  const backdropBg = isDark ? 'rgba(5, 8, 12, 0.78)' : 'rgba(9, 17, 27, 0.52)';

  return StyleSheet.create({
    tabularNums: { fontVariant: ['tabular-nums'] },
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 16 },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14,
    },
    headerCenter: { alignItems: 'center' },
    backBtn: {
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: cardBg,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: t.borderStrong ?? t.border,
    },
    headerTitle: { color: t.textPrimary, fontSize: 17, fontWeight: '900' },
    headerTag: { color: t.neonGreen, fontSize: 11, fontWeight: '800', marginTop: 1 },
    filterStrip: { marginBottom: 14 },
    filterChip: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: cardBg,
      borderWidth: 1,
      borderColor: t.border,
      marginRight: 8,
    },
    filterChipActive: { backgroundColor: emeraldTintBg, borderColor: t.neonGreen },
    filterChipText: { color: t.textSecondary, fontSize: 12, fontWeight: '800' },
    filterChipTextActive: { color: t.neonGreen },
    sectionBlock: { marginBottom: 18 },
    sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
    sectionTitle: {
      color: t.textSecondary,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.7,
    },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    emptyCard: {
      backgroundColor: cardBg,
      borderRadius: 18,
      padding: 18,
      borderWidth: 1,
      borderColor: t.borderStrong ?? t.border,
    },
    emptyText: { color: t.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 19 },
    txCard: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: cardBg,
      borderRadius: 18,
      padding: 14,
      borderWidth: 1,
      borderColor: t.borderStrong ?? t.border,
      marginBottom: 10,
    },
    leftRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    txTitle: { color: t.textPrimary, fontSize: 14, fontWeight: '800' },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
    statusText: { fontSize: 11, fontWeight: '700' },
    ngnVal: { color: t.neonGreen, fontSize: 14, fontWeight: '900' },
    cryptoVal: { color: t.textSecondary, fontSize: 12, marginTop: 2 },
    modalBackdrop: {
      flex: 1,
      backgroundColor: backdropBg,
      justifyContent: 'flex-end',
    },
    modalCard: {
      backgroundColor: cardBg,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      padding: 20,
      paddingBottom: 28,
      borderWidth: 1,
      borderColor: t.borderStrong ?? t.border,
    },
    modalTitle: { color: t.textPrimary, fontSize: 17, fontWeight: '900' },
    txStatusBadgeRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: cyanTintBg,
      borderWidth: 1,
      borderColor: t.neonCyan,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginTop: 14,
    },
    txStatusValue: { color: t.neonCyan, fontSize: 13, fontWeight: '900', marginTop: 2 },
    refreshChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: cardBg,
      borderWidth: 1,
      borderColor: t.border,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
    },
    refreshChipText: { color: t.neonCyan, fontSize: 11, fontWeight: '800' },
    txDetailList: {
      marginTop: 12,
      backgroundColor: elevatedBg,
      borderRadius: 16,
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
      fontFamily: MONO_FONT,
      fontVariant: ['tabular-nums'],
      maxWidth: 190,
    },
    doneBtn: {
      backgroundColor: t.neonGreen,
      paddingVertical: 14,
      borderRadius: 999,
      alignItems: 'center',
      marginTop: 18,
    },
    doneBtnText: { color: t.darkTextOnNeon, fontSize: 13, fontWeight: '900' },
  });
}
