import React, { useState, useEffect, useCallback } from 'react';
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
import {
  TrendingUp,
  TrendingDown,
  RefreshCw,
  X,
  PlusCircle,
  Landmark,
  ArrowLeftRight,
} from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Theme } from '../../constants/theme';
import { CoinIcon } from '../../components/CoinIcon';
import { SparklineChart } from '../../components/SparklineChart';
import { marketSync, SyncedMarketToken } from '../../services/marketSync';
import { useAuth } from '../../services/authContext';

export default function MarketsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const initialSnap = marketSync.getSnapshot();
  const [tokens, setTokens] = useState<SyncedMarketToken[]>(initialSnap.tokens);
  const [ngnRate, setNgnRate] = useState<number>(initialSnap.ngnRate);
  const [refreshing, setRefreshing] = useState<boolean>(initialSnap.isSyncing);
  const [isLive, setIsLive] = useState<boolean>(initialSnap.isLive);
  const [selectedToken, setSelectedToken] = useState<SyncedMarketToken | null>(null);

  const formattedTag = user?.zcryptTag ? `@${user.zcryptTag.replace(/^@/, '')}` : '';

  useEffect(() => {
    const unsubscribe = marketSync.subscribe((snap) => {
      setTokens(snap.tokens);
      setNgnRate(snap.ngnRate);
      setIsLive(snap.isLive);
      setRefreshing(snap.isSyncing);
    });

    marketSync.syncNow(false).catch(() => {});
    return unsubscribe;
  }, []);

  useFocusEffect(
    useCallback(() => {
      marketSync.syncNow(false).catch(() => {});
    }, [])
  );

  const handleManualRefresh = useCallback(() => {
    marketSync.syncNow(true).catch(() => {});
  }, []);

  const formatUsd = (val: number) =>
    val >= 100
      ? `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleManualRefresh}
            tintColor={Theme.neonGreen}
          />
        }
      >
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>Live Markets</Text>
            <View style={styles.fxRow}>
              <CoinIcon symbol="NGN" size={16} />
              <Text style={styles.subtitle}>
                $1 = ₦{ngnRate.toLocaleString('en-NG')} • {isLive ? 'LIVE 7D CHARTS' : 'SYNCING'}
              </Text>
            </View>
          </View>

          <TouchableOpacity style={styles.refreshBtn} onPress={handleManualRefresh}>
            <RefreshCw size={16} color={Theme.neonCyan} />
          </TouchableOpacity>
        </View>

        {tokens.map((token) => {
          const isUp = token.change24h >= 0;
          const ngnPrice = token.usdPrice * ngnRate;
          const displayBalance = token.symbol === 'USDC' ? token.balance : 0;

          return (
            <TouchableOpacity
              key={token.symbol}
              style={styles.marketCard}
              activeOpacity={0.78}
              onPress={() => setSelectedToken({ ...token, balance: displayBalance })}
            >
              <View style={styles.leftCol}>
                <CoinIcon symbol={token.symbol} size={38} />
                <View>
                  <Text style={styles.symbolText}>{token.symbol}</Text>
                  <Text style={styles.nameText}>{token.name}</Text>
                </View>
              </View>

              <View style={styles.chartCol}>
                <SparklineChart
                  data={token.sparkline}
                  width={82}
                  height={34}
                  isPositive={isUp}
                />
              </View>

              <View style={styles.rightCol}>
                <Text style={styles.usdText}>{formatUsd(token.usdPrice)}</Text>
                <Text style={styles.ngnText}>
                  ₦{Math.round(ngnPrice).toLocaleString('en-NG')}
                </Text>
                <View
                  style={[
                    styles.changeBadge,
                    { backgroundColor: isUp ? '#07291E' : '#2D0F19' },
                  ]}
                >
                  {isUp ? (
                    <TrendingUp size={11} color={Theme.neonGreen} />
                  ) : (
                    <TrendingDown size={11} color="#FF5C7A" />
                  )}
                  <Text
                    style={[
                      styles.changeText,
                      { color: isUp ? Theme.neonGreen : '#FF5C7A' },
                    ]}
                  >
                    {isUp ? '+' : ''}
                    {token.change24h.toFixed(2)}%
                  </Text>
                </View>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Modal
        visible={Boolean(selectedToken)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedToken(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {selectedToken && (
              <>
                <View style={styles.modalHeader}>
                  <View style={styles.leftCol}>
                    <CoinIcon symbol={selectedToken.symbol} size={38} />
                    <View>
                      <Text style={styles.modalTitle}>
                        {selectedToken.name} ({selectedToken.symbol})
                      </Text>
                      <Text style={styles.modalSub}>
                        {formattedTag ? `${formattedTag} • ` : ''}
                        {selectedToken.symbol === 'USDC'
                          ? `Balance: ${selectedToken.balance} USDC`
                          : `Balance: 0 ${selectedToken.symbol} • 7D Live Trend`}
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity onPress={() => setSelectedToken(null)}>
                    <X size={20} color={Theme.textSecondary} />
                  </TouchableOpacity>
                </View>

                <View style={styles.modalPriceRow}>
                  <Text style={styles.modalUsd}>{formatUsd(selectedToken.usdPrice)}</Text>
                  <Text style={styles.modalNgn}>
                    ₦{Math.round(selectedToken.usdPrice * ngnRate).toLocaleString('en-NG')}
                  </Text>
                </View>

                <View style={styles.bigChartBox}>
                  <SparklineChart
                    data={selectedToken.sparkline}
                    width={300}
                    height={110}
                    isPositive={selectedToken.change24h >= 0}
                  />
                </View>

                <View style={styles.statsRow}>
                  <View style={styles.statBox}>
                    <Text style={styles.statLabel}>24H LOW</Text>
                    <Text style={styles.statValue}>{formatUsd(selectedToken.low24h)}</Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={styles.statLabel}>24H HIGH</Text>
                    <Text style={styles.statValue}>{formatUsd(selectedToken.high24h)}</Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={styles.statLabel}>24H CHANGE</Text>
                    <Text
                      style={[
                        styles.statValue,
                        { color: selectedToken.change24h >= 0 ? Theme.neonGreen : '#FF5C7A' },
                      ]}
                    >
                      {selectedToken.change24h >= 0 ? '+' : ''}
                      {selectedToken.change24h.toFixed(2)}%
                    </Text>
                  </View>
                </View>

                <View style={styles.modalActions}>
                  <TouchableOpacity
                    style={styles.buyBtn}
                    onPress={() => {
                      const coin = selectedToken.symbol;
                      setSelectedToken(null);
                      router.push({ pathname: '/buy', params: { coin } });
                    }}
                  >
                    <PlusCircle size={15} color={Theme.darkTextOnNeon} />
                    <Text style={styles.buyBtnText}>Buy {selectedToken.symbol}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.sellBtn}
                    onPress={() => {
                      const coin = selectedToken.symbol;
                      setSelectedToken(null);
                      router.push({ pathname: '/offramp', params: { coin } });
                    }}
                  >
                    <Landmark size={15} color={Theme.neonCyan} />
                    <Text style={styles.sellBtnText}>Sell</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.swapBtn}
                    onPress={() => {
                      setSelectedToken(null);
                      router.push('/(tabs)/two');
                    }}
                  >
                    <ArrowLeftRight size={15} color={Theme.textPrimary} />
                    <Text style={styles.swapBtnText}>Swap</Text>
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
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: { color: Theme.textPrimary, fontSize: 22, fontWeight: '900' },
  fxRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  subtitle: { color: Theme.neonCyan, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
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
  marketCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Theme.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 10,
  },
  leftCol: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1.1 },
  symbolText: { color: Theme.textPrimary, fontSize: 15, fontWeight: '900' },
  nameText: { color: Theme.textSecondary, fontSize: 11, marginTop: 2 },
  chartCol: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  rightCol: { flex: 1.1, alignItems: 'flex-end' },
  usdText: { color: Theme.textPrimary, fontSize: 14, fontWeight: '900' },
  ngnText: { color: Theme.textSecondary, fontSize: 11, marginTop: 2 },
  changeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    marginTop: 4,
  },
  changeText: { fontSize: 11, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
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
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: { color: Theme.textPrimary, fontSize: 17, fontWeight: '900' },
  modalSub: { color: Theme.textSecondary, fontSize: 12, marginTop: 2 },
  modalPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  modalUsd: { color: Theme.textPrimary, fontSize: 28, fontWeight: '900' },
  modalNgn: { color: Theme.neonGreen, fontSize: 16, fontWeight: '800' },
  bigChartBox: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#071F29',
    borderRadius: 16,
    paddingVertical: 14,
    marginTop: 14,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  statsRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  statBox: {
    flex: 1,
    backgroundColor: Theme.cardElevated,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  statLabel: { color: Theme.textSecondary, fontSize: 10, fontWeight: '800' },
  statValue: { color: Theme.textPrimary, fontSize: 12, fontWeight: '800', marginTop: 4 },
  modalActions: { flexDirection: 'row', gap: 8, marginTop: 18, marginBottom: 8 },
  buyBtn: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Theme.neonGreen,
    borderRadius: 14,
    paddingVertical: 13,
  },
  buyBtnText: { color: Theme.darkTextOnNeon, fontSize: 13, fontWeight: '900' },
  sellBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    borderRadius: 14,
    paddingVertical: 13,
  },
  sellBtnText: { color: Theme.neonCyan, fontSize: 13, fontWeight: '900' },
  swapBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
    borderRadius: 14,
    paddingVertical: 13,
  },
  swapBtnText: { color: Theme.textPrimary, fontSize: 13, fontWeight: '800' },
});
