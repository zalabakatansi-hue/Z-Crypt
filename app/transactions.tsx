import React, { useState, useCallback } from 'react';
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
import { ArrowLeft, Bell, History, CheckCircle2, Clock, X } from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Theme } from '../constants/theme';
import { CoinIcon } from '../components/CoinIcon';
import { getStoredPasskeyWallet } from '../services/passkeyWallet';
import { fetchTransactions, ZCryptTransaction } from '../services/transactionsApi';
import { getStatusAlerts, StatusAlertItem } from '../services/alertsStorage';

type FilterTab = 'ALL' | 'ORDERS' | 'ALERTS';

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
  if (!timestamp) return 'Just now';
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
} {
  const record = tx as Record<string, unknown>;
  const rawHash = record.txHash ?? record.tx_hash ?? record.hash;
  const rawNetwork = record.network ?? record.chain;
  const rawCreatedAt =
    record.createdAt ?? record.created_at ?? record.timestamp;

  return {
    txHash: rawHash ? String(rawHash) : '—',
    network: rawNetwork ? String(rawNetwork) : '—',
    createdAt: rawCreatedAt
      ? formatDate(rawCreatedAt as number | string)
      : '—',
  };
}

export default function TransactionsHistoryScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<FilterTab>('ALL');
  const [transactions, setTransactions] = useState<ZCryptTransaction[]>([]);
  const [selectedTx, setSelectedTx] = useState<ZCryptTransaction | null>(null);
  const [alerts, setAlerts] = useState<StatusAlertItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const loadAll = useCallback(async () => {
    setRefreshing(true);
    try {
      const wallet = await getStoredPasskeyWallet().catch(() => null);
      const [txList, alertList] = await Promise.all([
        fetchTransactions(wallet?.addresses?.evm || null).catch(() => []),
        getStatusAlerts().catch(() => []),
      ]);
      setTransactions(Array.isArray(txList) ? txList : []);
      setAlerts(Array.isArray(alertList) ? alertList : []);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadAll();
    }, [loadAll])
  );

  const selectedTxMeta = selectedTx ? getTxExtraMeta(selectedTx) : null;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={loadAll}
            tintColor={Theme.neonGreen}
          />
        }
      >
        <View style={styles.headerRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <ArrowLeft size={20} color={Theme.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Transaction History</Text>
          <View style={{ width: 38 }} />
        </View>

        <View style={styles.filterRow}>
          {(['ALL', 'ORDERS', 'ALERTS'] as FilterTab[]).map((tab) => {
            const active = filter === tab;
            return (
              <TouchableOpacity
                key={tab}
                style={[styles.filterPill, active && styles.filterPillActive]}
                onPress={() => setFilter(tab)}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {tab === 'ALL'
                    ? `All (${transactions.length + alerts.length})`
                    : tab === 'ORDERS'
                    ? `Orders (${transactions.length})`
                    : `Notifications (${alerts.length})`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {(filter === 'ALL' || filter === 'ALERTS') && alerts.length > 0 && (
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeader}>
              <Bell size={14} color={Theme.neonGreen} />
              <Text style={styles.sectionTitle}>ACTIVITY NOTIFICATIONS</Text>
            </View>

            {alerts.map((item) => (
              <View key={item.id} style={styles.alertCard}>
                <View style={styles.alertIconWrap}>
                  <Bell size={16} color={Theme.neonGreen} />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.alertTitle}>{item.title}</Text>
                    <Text style={styles.timeText}>{formatDate(item.createdAt)}</Text>
                  </View>
                  <Text style={styles.alertMsg}>{item.message}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {(filter === 'ALL' || filter === 'ORDERS') && (
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeader}>
              <History size={14} color={Theme.neonCyan} />
              <Text style={styles.sectionTitle}>ON-RAMP, OFF-RAMP & ON-CHAIN ORDERS</Text>
            </View>

            {transactions.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>
                  No orders recorded yet. Your buys, sells, swaps, and sends will appear here.
                </Text>
              </View>
            ) : (
              transactions.map((tx) => {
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
        )}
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
    marginBottom: 16,
  },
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
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 18 },
  filterPill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: Theme.card,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  filterPillActive: {
    backgroundColor: '#07291E',
    borderColor: Theme.neonGreen,
  },
  filterText: { color: Theme.textSecondary, fontSize: 12, fontWeight: '800' },
  filterTextActive: { color: Theme.neonGreen },
  sectionBlock: { marginBottom: 18 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  sectionTitle: { color: Theme.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  alertCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: Theme.card,
    borderRadius: 15,
    padding: 13,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 8,
  },
  alertIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#07291E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  alertTitle: { color: Theme.neonGreen, fontSize: 13, fontWeight: '800' },
  alertMsg: { color: Theme.textPrimary, fontSize: 12, marginTop: 3, lineHeight: 17 },
  timeText: { color: Theme.textSecondary, fontSize: 10 },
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
