// File: app/(tabs)/markets.tsx
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TrendingUp, TrendingDown, RefreshCw } from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../_layout';
import { CoinIcon } from '../../components/CoinIcon';
import { SparklineChart } from '../../components/SparklineChart';
import { marketSync, SyncedMarketToken } from '../../services/marketSync';

const DARK_FALLBACK: AppTheme = {
  bg: '#060B13',
  card: '#0D1522',
  cardElevated: '#142033',
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  border: '#1E293B',
  neonGreen: '#00E676',
  neonCyan: '#22D3EE',
  darkTextOnNeon: '#04120B',
  danger: '#FF5C7A',
} as AppTheme;

const LIGHT_FALLBACK: AppTheme = {
  bg: '#F8FAFC',
  card: '#FFFFFF',
  cardElevated: '#F1F5F9',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  border: '#E2E8F0',
  neonGreen: '#059669',
  neonCyan: '#0284C7',
  darkTextOnNeon: '#FFFFFF',
  danger: '#E11D48',
} as AppTheme;

export default function MarketsScreen() {
  const router = useRouter();
  const { theme: appTheme, colorScheme: activeScheme } = useAppTheme();

  const effectiveTheme: AppTheme = useMemo(() => {
    const base = activeScheme === 'dark' ? DARK_FALLBACK : LIGHT_FALLBACK;
    return { ...base, ...appTheme };
  }, [activeScheme, appTheme]);

  const styles = useMemo(
    () => createStyles(effectiveTheme, activeScheme),
    [effectiveTheme, activeScheme]
  );

  const initialSnap = marketSync.getSnapshot();
  const [tokens, setTokens] = useState<SyncedMarketToken[]>(initialSnap.tokens);
  const [ngnRate, setNgnRate] = useState<number>(initialSnap.ngnRate);
  const [refreshing, setRefreshing] = useState<boolean>(initialSnap.isSyncing);
  const [isLive, setIsLive] = useState<boolean>(initialSnap.isLive);

  useEffect(() => {
    const unsubscribe = marketSync.subscribe((snap) => {
      setTokens((prevTokens) => {
        const prevBySymbol = new Map(prevTokens.map((t) => [t.symbol, t]));
        return snap.tokens.map((incoming) => {
          const prev = prevBySymbol.get(incoming.symbol);
          const hasValidIncomingPrice =
            typeof incoming.usdPrice === 'number' &&
            Number.isFinite(incoming.usdPrice) &&
            incoming.usdPrice > 0;
          const validPrice = hasValidIncomingPrice
            ? incoming.usdPrice
            : prev?.usdPrice ?? 0;

          const validChange =
            typeof incoming.change24h === 'number' && Number.isFinite(incoming.change24h)
              ? incoming.change24h
              : prev?.change24h ?? 0;

          const baseSparkline =
            Array.isArray(incoming.sparkline) && incoming.sparkline.length >= 2
              ? incoming.sparkline
              : Array.isArray(prev?.sparkline) && prev.sparkline.length >= 2
              ? prev.sparkline
              : [];

          const updatedSparkline =
            baseSparkline.length >= 2 && validPrice > 0
              ? [...baseSparkline.slice(0, -1), validPrice]
              : baseSparkline;

          return {
            ...prev,
            ...incoming,
            usdPrice: validPrice,
            change24h: validChange,
            sparkline: updatedSparkline,
          };
        });
      });

      if (typeof snap.ngnRate === 'number' && Number.isFinite(snap.ngnRate) && snap.ngnRate > 0) {
        setNgnRate(snap.ngnRate);
      }
      setIsLive(snap.isLive);
      setRefreshing(snap.isSyncing);
    });

    marketSync.syncNow(false).catch(() => {});
    return unsubscribe;
  }, []);

  useFocusEffect(
    useCallback(() => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      marketSync.syncNow(false).catch(() => {});
    }, [])
  );

  const handleManualRefresh = useCallback(() => {
    marketSync.syncNow(true).catch(() => {});
  }, []);

  const handleOpenToken = useCallback(
    (token: SyncedMarketToken) => {
      const displayBalance = token.symbol === 'USDC' ? token.balance : 0;
      router.push({
        pathname: '/chart/[symbol]',
        params: {
          symbol: token.symbol,
          balance: String(displayBalance),
        },
      });
    },
    [router]
  );

  const formatUsd = (val: number) => {
    if (!Number.isFinite(val) || val <= 0) return '—';
    if (val >= 100) {
      return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    if (val >= 1) {
      return `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
    }
    return `$${val.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 })}`;
  };

  const formatNgn = (val: number) => {
    if (!Number.isFinite(val) || val <= 0) return '—';
    return `₦${val.toLocaleString('en-NG', {
      minimumFractionDigits: val < 100 ? 2 : 0,
      maximumFractionDigits: val < 100 ? 2 : 0,
    })}`;
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleManualRefresh}
            tintColor={effectiveTheme.neonGreen}
          />
        }
      >
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>Live Markets</Text>
            <View style={styles.fxRow}>
              <CoinIcon symbol="NGN" size={16} />
              <Text style={styles.subtitle}>
                {ngnRate > 0 ? `$1 = ₦${ngnRate.toLocaleString('en-NG')}` : 'FX SYNCING'} •{' '}
                {isLive ? 'LIVE FEED' : 'AWAITING LIVE FEED'}
              </Text>
            </View>
          </View>

          <TouchableOpacity style={styles.refreshBtn} onPress={handleManualRefresh}>
            <RefreshCw size={16} color={effectiveTheme.neonCyan} />
          </TouchableOpacity>
        </View>

        {tokens.map((token) => {
          const hasPrice = token.usdPrice > 0;
          const isUp = token.change24h >= 0;
          const ngnPrice = hasPrice && ngnRate > 0 ? token.usdPrice * ngnRate : 0;

          return (
            <TouchableOpacity
              key={token.symbol}
              style={styles.marketCard}
              activeOpacity={0.78}
              onPress={() => handleOpenToken(token)}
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
                <Text style={styles.ngnText}>{formatNgn(ngnPrice)}</Text>
                <View
                  style={[
                    styles.changeBadge,
                    !hasPrice
                      ? undefined
                      : isUp
                      ? styles.changeBadgeUp
                      : styles.changeBadgeDown,
                  ]}
                >
                  {hasPrice ? (
                    <>
                      {isUp ? (
                        <TrendingUp size={11} color={effectiveTheme.neonGreen} />
                      ) : (
                        <TrendingDown size={11} color="#FF5C7A" />
                      )}
                      <Text
                        style={[
                          styles.changeText,
                          { color: isUp ? effectiveTheme.neonGreen : '#FF5C7A' },
                        ]}
                      >
                        {isUp ? '+' : ''}
                        {token.change24h.toFixed(2)}%
                      </Text>
                    </>
                  ) : (
                    <Text style={[styles.changeText, { color: effectiveTheme.textSecondary }]}>
                      —
                    </Text>
                  )}
                </View>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(t: AppTheme, scheme: 'light' | 'dark') {
  const isDark = scheme === 'dark';
  const upBadgeBg = isDark ? '#07291E' : '#DCFCE7';
  const downBadgeBg = isDark ? '#2D0F19' : '#FFE4E6';

  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 16, paddingBottom: 40 },
    headerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 16,
    },
    title: { color: t.textPrimary, fontSize: 22, fontWeight: '900' },
    fxRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
    subtitle: { color: t.neonCyan, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
    refreshBtn: {
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: t.card,
      borderWidth: 1,
      borderColor: t.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    marketCard: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: t.card,
      borderRadius: 18,
      padding: 14,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 10,
    },
    leftCol: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
    symbolText: { color: t.textPrimary, fontSize: 15, fontWeight: '900' },
    nameText: { color: t.textSecondary, fontSize: 11, marginTop: 2 },
    chartCol: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    rightCol: { flex: 1.1, alignItems: 'flex-end' },
    usdText: { color: t.textPrimary, fontSize: 14, fontWeight: '900' },
    ngnText: { color: t.textSecondary, fontSize: 11, marginTop: 2 },
    changeBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: 8,
      marginTop: 4,
    },
    changeBadgeUp: { backgroundColor: upBadgeBg },
    changeBadgeDown: { backgroundColor: downBadgeBg },
    changeText: { fontSize: 11, fontWeight: '800' },
  });
}
