import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, History, CheckCircle2, Clock, X } from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Theme } from '../constants/theme';
import { CoinIcon } from '../components/CoinIcon';
import { getStoredPasskeyWallet } from '../services/passkeyWallet';
import { fetchTransactions, ZCryptTransaction } from '../services/transactionsApi';
import { useAuth } from '../services/authContext';

type TxFilterKey = 'ALL' | 'BUY' | 'SELL' | 'SWAP' | 'SEND';

const FILTERS: { key: TxFilterKey; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'BUY', label: 'Buy' },
  { key: 'SELL', label: 'Sell' },
  { key: 'SWAP', label: 'Swap' },
  { key: 'SEND', label: 'Send' },
];

function formatTxTitle(tx: ZCryptTransaction): string {
  if (tx.type === 'BUY_CRYPTO') return `Buy ${tx.coin} with NGN`;
  if (tx.type === 'SELL_CRYPTO') return `Sell ${tx.coin} -> NGN`;
  return `${tx.type} • ${tx.coin}`;
}

function formatTxStatus(status?: string): string {
  if (!status) return 'Completed';
  if (status === 'pending_payment') return 'Pending Settlement';
  return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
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
  const [transactions, setTransactions] = useState<ZCryptTransaction[]>([]);
  const [activeFilter, setActiveFilter] = useState<TxFilterKey>('ALL');
  const [selectedTx, setSelectedTx] = useState<ZCryptTransaction | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const formattedTag = user?.zcryptTag ? `@${user.zcryptTag.replace(/^@/, '')}` : '';

  const loadOrders = useCallback(async () => {
    setRefreshing(true);
    try {
      const wallet = await getStoredPasskeyWallet().catch(() => null);
      const txList = await fetchTransactions(wallet?.addresses?.evm || null).catch(
        () => []
      );
      setTransactions(Array.isArray(txList) ? txList : []);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadOrders();
    }, [loadOrders])
  );

  const filteredTransactions = useMemo(
    () => transactions.filter((tx) => matchesFilter(tx, activeFilter)),
    [transactions, activeFilter]
  );

  const selectedTxMeta = selectedTx ? getTxExtraMeta(selectedTx) : null;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={loadOrders}
            tintColor={Theme.neonGreen}
          />
        }
      >
        <View style={styles.headerRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <ArrowLeft size={20} color={Theme.textPrimary} />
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
            <History size={14} color={Theme.neonCyan} />
            <Text style={styles.sectionTitle}>ON-RAMP, OFF-RAMP & ON-CHAIN ORDERS</Text>
          </View>

          {filteredTransactions.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>
                No orders recorded yet. Your buys, sells, swaps, and sends will appear here.
              </Text>
            </View>
          ) : (
            filteredTransactions.map((tx) => {
              const isPending = tx.status === 'pending_payment';
              return (
                <TouchableOpacity
                  key={tx.id}
                  style={styles.txCard}
                  activeOpacity={0.78}
                  onPress={() => setSelectedTx(tx)}
                >
                  <View style={styles.leftRow}>
                    <CoinIcon symbol={tx.coin} size={36} />
                    <View>
                      <Text style={styles.txTitle}>{formatTxTitle(tx)}</Text>
                      <View style={styles.statusRow}>
                        {isPending ? (
                          <Clock size={12} color={Theme.neonCyan} />
                        ) : (
                          <CheckCircle2 size={12} color={Theme.neonGreen} />
                        )}
                        <Text
                          style={[
                            styles.statusText,
                            { color: isPending ? Theme.neonCyan : Theme.neonGreen },
                          ]}
                        >
                          {formatTxStatus(tx.status)}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={{ alignItems: 'flex-end' }}>
                    {tx.amountNgn != null && (
                      <Text style={styles.ngnVal}>
                        ₦{Number(tx.amountNgn).toLocaleString('en-NG')}
                      </Text>
                    )}
                    {tx.cryptoAmount != null && (
                      <Text style={styles.cryptoVal}>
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
                    <Text style={styles.txDetailLabel}>Z-Crypt Fee</Text>
                    <Text style={styles.txDetailValue}>{selectedTxMeta.feeSummary}</Text>
                  </View>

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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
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
    backgroundColor: Theme.card,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Theme.border,
  },
  headerTitle: { color: Theme.textPrimary, fontSize: 17, fontWeight: '900' },
  headerTag: { color: Theme.neonGreen, fontSize: 11, fontWeight: '800', marginTop: 1 },
  filterStrip: { marginBottom: 14 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: Theme.card,
    borderWidth: 1,
    borderColor: Theme.border,
    marginRight: 8,
  },
  filterChipActive: { backgroundColor: '#07291E', borderColor: Theme.neonGreen },
  filterChipText: { color: Theme.textSecondary, fontSize: 12, fontWeight: '800' },
  filterChipTextActive: { color: Theme.neonGreen },
  sectionBlock: { marginBottom: 18 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  sectionTitle: { color: Theme.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  emptyCard: {
    backgroundColor: Theme.card,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  emptyText: { color: Theme.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  txCard: {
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
  txTitle: { color: Theme.textPrimary, fontSize: 14, fontWeight: '800' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  statusText: { fontSize: 11, fontWeight: '700' },
  ngnVal: { color: Theme.neonGreen, fontSize: 14, fontWeight: '900' },
  cryptoVal: { color: Theme.textSecondary, fontSize: 12, marginTop: 2 },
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
  modalTitle: { color: Theme.textPrimary, fontSize: 17, fontWeight: '900' },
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
  doneBtn: {
    backgroundColor: Theme.neonGreen,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 18,
    marginBottom: 8,
  },
  doneBtnText: { color: Theme.darkTextOnNeon, fontSize: 13, fontWeight: '900' },
});
