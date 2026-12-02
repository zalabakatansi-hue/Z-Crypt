import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  PlusCircle,
  Landmark,
  Clock,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Theme } from '../constants/theme';
import { fetchTransactions, ZCryptTransaction } from '../services/transactionsApi';
import { getStoredPasskeyWallet } from '../services/passkeyWallet';

type FilterTab = 'ALL' | 'BUY' | 'SELL';

export default function TransactionsScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<FilterTab>('ALL');
  const [items, setItems] = useState<ZCryptTransaction[]>([]);
  const [loading, setLoading] = useState(false);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      const wallet = await getStoredPasskeyWallet();
      const list = await fetchTransactions(wallet?.addresses?.evm || null);
      setItems(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadFeed();
    }, [loadFeed])
  );

  const filteredItems = items.filter((tx) => {
    if (filter === 'BUY') return tx.type === 'BUY_CRYPTO';
    if (filter === 'SELL') return tx.type === 'SELL_CRYPTO';
    return true;
  });

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Just now';
    return d.toLocaleString('en-NG', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={loadFeed}
            tintColor={Theme.neonGreen}
          />
        }
      >
        <View style={styles.topRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <ArrowLeft size={22} color={Theme.textPrimary} />
            <Text style={styles.headerTitle}>Transaction History</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.refreshBtn} onPress={loadFeed}>
            <RefreshCw size={16} color={Theme.neonCyan} />
          </TouchableOpacity>
        </View>

        <View style={styles.filterRow}>
          {(['ALL', 'BUY', 'SELL'] as const).map((tab) => {
            const active = filter === tab;
            return (
              <TouchableOpacity
                key={tab}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setFilter(tab)}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {tab === 'ALL' ? 'All Activity' : tab === 'BUY' ? 'Buy Crypto' : 'Sell Crypto'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {filteredItems.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No transactions yet</Text>
            <Text style={styles.emptySub}>
              Buy or sell crypto with NGN to see live orders and payout statuses here.
            </Text>
            <View style={styles.emptyActions}>
              <TouchableOpacity style={styles.buyBtn} onPress={() => router.push('/buy')}>
                <Text style={styles.buyBtnText}>Buy Crypto</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.sellBtn} onPress={() => router.push('/offramp')}>
                <Text style={styles.sellBtnText}>Sell Crypto</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          filteredItems.map((tx) => {
            const isBuy = tx.type === 'BUY_CRYPTO';
            const isPending = tx.status === 'pending_payment' || tx.status === 'processing';
            return (
              <View key={tx.id} style={styles.txCard}>
                <View style={styles.txTop}>
                  <View style={styles.rowGap}>
                    {isBuy ? (
                      <PlusCircle size={18} color={Theme.neonGreen} />
                    ) : (
                      <Landmark size={18} color={Theme.neonCyan} />
                    )}
                    <View>
                      <Text style={styles.txTitle}>
                        {isBuy ? `Bought ${tx.coin}` : `Sold ${tx.coin} for NGN`}
                      </Text>
                      <Text style={styles.txId}>
                        {tx.id} • {formatTime(tx.createdAt)}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.statusBadge, isPending ? styles.pendingBadge : styles.doneBadge]}>
                    {isPending ? (
                      <Clock size={12} color={Theme.neonCyan} />
                    ) : (
                      <CheckCircle2 size={12} color={Theme.neonGreen} />
                    )}
                    <Text style={[styles.statusText, isPending ? styles.pendingText : styles.doneText]}>
                      {isPending ? 'Pending' : 'Completed'}
                    </Text>
                  </View>
                </View>

                <View style={styles.txBottom}>
                  <Text style={styles.txNgn}>
                    {tx.amountNgn != null
                      ? `₦${Number(tx.amountNgn).toLocaleString('en-NG')} NGN`
                      : tx.coin}
                  </Text>
                  {tx.bankName && tx.accountNumber ? (
                    <Text style={styles.txMeta} numberOfLines={1}>
                      {tx.bankName} • {tx.accountNumber}
                    </Text>
                  ) : tx.usdValue != null ? (
                    <Text style={styles.txMeta}>≈ ${Number(tx.usdValue).toFixed(2)} USD</Text>
                  ) : null}
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerTitle: { color: Theme.textPrimary, fontSize: 20, fontWeight: '800' },
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: Theme.card,
    borderWidth: 1,
    borderColor: Theme.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  filterChipActive: { backgroundColor: '#07291E', borderColor: Theme.neonGreen },
  filterText: { color: Theme.textSecondary, fontSize: 12, fontWeight: '800' },
  filterTextActive: { color: Theme.neonGreen },
  emptyCard: {
    backgroundColor: Theme.card,
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: Theme.border,
    alignItems: 'center',
  },
  emptyTitle: { color: Theme.textPrimary, fontSize: 16, fontWeight: '800' },
  emptySub: {
    color: Theme.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  emptyActions: { flexDirection: 'row', gap: 10, marginTop: 18, width: '100%' },
  buyBtn: {
    flex: 1,
    backgroundColor: Theme.neonGreen,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  buyBtnText: { color: Theme.darkTextOnNeon, fontSize: 13, fontWeight: '900' },
  sellBtn: {
    flex: 1,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  sellBtnText: { color: Theme.neonCyan, fontSize: 13, fontWeight: '900' },
  txCard: {
    backgroundColor: Theme.card,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 12,
  },
  txTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  txTitle: { color: Theme.textPrimary, fontSize: 14, fontWeight: '800' },
  txId: { color: Theme.textSecondary, fontSize: 11, marginTop: 2 },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  pendingBadge: { backgroundColor: '#071F29', borderColor: Theme.neonCyan },
  doneBadge: { backgroundColor: '#07291E', borderColor: Theme.neonGreen },
  statusText: { fontSize: 11, fontWeight: '800' },
  pendingText: { color: Theme.neonCyan },
  doneText: { color: Theme.neonGreen },
  txBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Theme.border,
  },
  txNgn: { color: Theme.textPrimary, fontSize: 15, fontWeight: '900' },
  txMeta: { color: Theme.textSecondary, fontSize: 12, maxWidth: '55%' },
});
