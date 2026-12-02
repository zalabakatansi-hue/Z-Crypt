import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Bell, History, CheckCircle2, Clock } from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Theme } from '../constants/theme';
import { CoinIcon } from '../components/CoinIcon';
import { getStoredPasskeyWallet } from '../services/passkeyWallet';
import { fetchTransactions, ZCryptTransaction } from '../services/transactionsApi';
import { getStatusAlerts, StatusAlertItem } from '../services/alertsStorage';

type FilterTab = 'ALL' | 'ORDERS' | 'ALERTS';

export default function TransactionsHistoryScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<FilterTab>('ALL');
  const [transactions, setTransactions] = useState<ZCryptTransaction[]>([]);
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

  const formatDate = (timestamp?: number | string) => {
    if (!timestamp) return 'Just now';
    const d = new Date(timestamp);
    if (Number.isNaN(d.getTime())) return 'Recent';
    return d.toLocaleString('en-NG', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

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
                  <View key={tx.id} style={styles.txCard}>
                    <View style={styles.leftRow}>
                      <CoinIcon symbol={tx.coin} size={36} />
                      <View>
                        <Text style={styles.txTitle}>
                          {tx.type === 'BUY_CRYPTO'
                            ? `Buy ${tx.coin} with NGN`
                            : tx.type === 'SELL_CRYPTO'
                            ? `Sell ${tx.coin} -> NGN`
                            : `${tx.type} • ${tx.coin}`}
                        </Text>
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
                            {isPending ? 'Pending Settlement' : 'Completed'}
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
                  </View>
                );
              })
            )}
          </View>
        )}
      </ScrollView>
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
});
