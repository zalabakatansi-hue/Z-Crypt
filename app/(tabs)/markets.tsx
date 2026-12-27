// File: app/(tabs)/markets.tsx
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  RefreshControl,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Search, TrendingUp, TrendingDown, ChevronRight } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../_layout';
import { CoinIcon } from '../../components/CoinIcon';
import { ZCryptBackdrop } from '../../components/ZCryptBackdrop';
import { marketSync, SyncedMarketToken } from '../../services/marketSync';
import { formatNgnPrice, formatUsdPrice } from '../../utils/chartMath';
import { useAuth } from '../../services/authContext';

type QuoteDisplay = 'USD' | 'NGN';

export default function MarketsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { theme, colorScheme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);

  const initialSnap = marketSync.getSnapshot();
  const [tokens, setTokens] = useState<SyncedMarketToken[]>(initialSnap.tokens);
  const [ngnRate, setNgnRate] = useState<number>(initialSnap.ngnRate);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [quoteDisplay, setQuoteDisplay] = useState<QuoteDisplay>('USD');
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const formattedTag = user?.zcryptTag ? `@${user.zcryptTag.replace(/^@/, '')}` : '';

  useEffect(() => {
    const unsubscribe = marketSync.subscribe((snap) => {
      setTokens((prevTokens) => {
        const prevBySymbol = new Map(prevTokens.map((t) => [t.symbol, t]));
        return snap.tokens.map((incoming) => {
          const prev = prevBySymbol.get(incoming.symbol);
          const hasValidPrice =
            typeof incoming.usdPrice === 'number' &&
            Number.isFinite(incoming.usdPrice) &&
            incoming.usdPrice > 0;
          const validPrice = hasValidPrice
            ? incoming.usdPrice
            : prev?.usdPrice ?? 0;

          const validChange =
            typeof incoming.change24h === 'number' && Number.isFinite(incoming.change24h)
              ? incoming.change24h
              : prev?.change24h ?? 0;

          return {
            ...prev,
            ...incoming,
            usdPrice: validPrice,
            change24h: validChange,
          };
        });
      });

      if (typeof snap.ngnRate === 'number' && Number.isFinite(snap.ngnRate) && snap.ngnRate > 0) {
        setNgnRate(snap.ngnRate);
      }
    });

    marketSync.syncNow(false).catch(() => {});
    return unsubscribe;
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await marketSync.syncNow(true);
    } finally {
      setRefreshing(false);
    }
  }, []);

  const filteredTokens = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tokens;
    return tokens.filter(
      (t) =>
        t.symbol.toLowerCase().includes(q) ||
        String(t.name || '').toLowerCase().includes(q)
    );
  }, [tokens, searchQuery]);

  const handleOpenChart = useCallback(
    (token: SyncedMarketToken) => {
      router.push({
        pathname: '/chart/[symbol]',
        params: {
          symbol: token.symbol,
          balance: String(token.balance ?? 0),
        },
      });
    },
    [router]
  );

  const scrollContentStyle = useMemo(
    () => [
      styles.scroll,
      { paddingBottom: Math.max(insets.bottom + 92, 104) },
    ],
    [styles.scroll, insets.bottom]
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <StatusBar
        barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor="transparent"
        translucent
      />
      <ZCryptBackdrop theme={theme} showCandles />

      <ScrollView
        contentContainerStyle={scrollContentStyle}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={theme.neonGreen}
          />
        }
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Markets</Text>
            <Text style={styles.subTitle}>
              {formattedTag
                ? `${formattedTag} • Live spot prices & pair charts`
                : 'Live spot prices & interactive pair charts'}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.currencyBtn}
            onPress={() =>
              setQuoteDisplay((prev) => (prev === 'USD' ? 'NGN' : 'USD'))
            }
          >
            <Text style={styles.currencyBtnText}>{quoteDisplay}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.searchBox}>
          <Search size={16} color={theme.textSecondary} />
          <TextInput
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search coin or symbol (e.g. BTC, SOL, USDT)..."
            placeholderTextColor={theme.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>

        {filteredTokens.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No matching assets</Text>
            <Text style={styles.emptySub}>
              Try clearing your search filter or pull down to refresh live market prices.
            </Text>
          </View>
        ) : (
          <View style={styles.listStack}>
            {filteredTokens.map((token) => {
              const hasPrice =
                typeof token.usdPrice === 'number' &&
                Number.isFinite(token.usdPrice) &&
                token.usdPrice > 0;
              const priceInQuote =
                quoteDisplay === 'NGN'
                  ? hasPrice && ngnRate > 0
                    ? formatNgnPrice(token.usdPrice * ngnRate)
                    : '—'
                  : hasPrice
                  ? formatUsdPrice(token.usdPrice)
                  : '—';

              const secondaryInQuote =
                quoteDisplay === 'NGN'
                  ? hasPrice
                    ? `≈ ${formatUsdPrice(token.usdPrice)}`
                    : 'Syncing live price...'
                  : hasPrice && ngnRate > 0
                  ? `≈ ${formatNgnPrice(token.usdPrice * ngnRate)}`
                  : 'Syncing live price...';

              const changeVal = Number.isFinite(token.change24h) ? token.change24h : 0;
              const isPositive = changeVal >= 0;

              return (
                <TouchableOpacity
                  key={token.symbol}
                  style={styles.tokenCard}
                  activeOpacity={0.82}
                  onPress={() => handleOpenChart(token)}
                >
                  <View style={styles.tokenTopRow}>
                    <View style={styles.tokenIdentity}>
                      <CoinIcon symbol={token.symbol} size={34} />
                      <View>
                        <Text style={styles.tokenSymbol}>{token.symbol}</Text>
                        <Text style={styles.tokenName} numberOfLines={1}>
                          {token.name || token.symbol}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.priceRight}>
                      <Text style={[styles.primaryPrice, styles.tabularNums]}>
                        {priceInQuote}
                      </Text>
                      <View style={styles.changeRow}>
                        {hasPrice ? (
                          <>
                            {isPositive ? (
                              <TrendingUp size={13} color={theme.neonGreen} />
                            ) : (
                              <TrendingDown size={13} color="#FF5C7A" />
                            )}
                            <Text
                              style={[
                                styles.changeText,
                                styles.tabularNums,
                                { color: isPositive ? theme.neonGreen : '#FF5C7A' },
                              ]}
                            >
                              {`${isPositive ? '+' : ''}${changeVal.toFixed(2)}%`}
                            </Text>
                          </>
                        ) : (
                          <Text style={[styles.secondaryPrice, styles.tabularNums]}>—</Text>
                        )}
                      </View>
                    </View>
                  </View>

                  <View style={styles.tokenBottomRow}>
                    <View>
                      <Text style={[styles.secondaryPrice, styles.tabularNums]}>
                        {secondaryInQuote}
                      </Text>
                      <Text style={[styles.balanceText, styles.tabularNums]}>
                        Bal: {Number(token.balance ?? 0)} {token.symbol}
                      </Text>
                    </View>

                    <View style={styles.actionRow}>
                      <TouchableOpacity
                        style={styles.miniBuyBtn}
                        onPress={(e) => {
                          e.stopPropagation();
                          router.push({
                            pathname: '/buy',
                            params: { coin: token.symbol },
                          });
                        }}
                      >
                        <Text style={styles.miniBuyText}>Buy</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.miniSellBtn}
                        onPress={(e) => {
                          e.stopPropagation();
                          router.push({
                            pathname: '/offramp',
                            params: { coin: token.symbol },
                          });
                        }}
                      >
                        <Text style={styles.miniSellText}>Sell</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.miniSwapBtn}
                        onPress={(e) => {
                          e.stopPropagation();
                          router.push({
                            pathname: '/(tabs)/two',
                            params: { from: token.symbol },
                          });
                        }}
                      >
                        <Text style={styles.miniSwapText}>Swap</Text>
                      </TouchableOpacity>

                      <ChevronRight size={16} color={theme.textSecondary} />
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(t: AppTheme, scheme: 'light' | 'dark') {
  const isDark = scheme === 'dark';
  const sellBg = isDark ? 'rgba(45, 15, 25, 0.88)' : 'rgba(255, 228, 230, 0.92)';
  const buyBg = isDark ? 'rgba(7, 41, 30, 0.88)' : 'rgba(220, 252, 231, 0.92)';

  return StyleSheet.create({
    tabularNums: { fontVariant: ['tabular-nums'] },
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { paddingHorizontal: 16, paddingTop: 16 },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      marginBottom: 14,
    },
    headerTitle: { color: t.textPrimary, fontSize: 22, fontWeight: '900' },
    subTitle: { color: t.textSecondary, fontSize: 12, marginTop: 2 },
    currencyBtn: {
      paddingHorizontal: 13,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: t.bgCard,
      borderWidth: 1,
      borderColor: t.borderStrong,
    },
    currencyBtnText: { color: t.neonCyan, fontSize: 12, fontWeight: '900' },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: t.bgCard,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: t.borderStrong,
      paddingHorizontal: 14,
      paddingVertical: 10,
      marginBottom: 14,
    },
    searchInput: {
      flex: 1,
      color: t.textPrimary,
      fontSize: 13,
      fontWeight: '600',
      padding: 0,
    },
    listStack: { gap: 10 },
    tokenCard: {
      backgroundColor: t.bgCard,
      borderRadius: 20,
      padding: 14,
      borderWidth: 1,
      borderColor: t.border,
      gap: 12,
    },
    tokenTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    tokenIdentity: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flex: 1,
    },
    tokenSymbol: { color: t.textPrimary, fontSize: 15, fontWeight: '900' },
    tokenName: { color: t.textSecondary, fontSize: 12, marginTop: 1 },
    priceRight: { alignItems: 'flex-end' },
    primaryPrice: { color: t.textPrimary, fontSize: 15, fontWeight: '900' },
    changeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginTop: 2,
    },
    changeText: { fontSize: 11, fontWeight: '800' },
    tokenBottomRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: t.border,
      gap: 8,
    },
    secondaryPrice: { color: t.textSecondary, fontSize: 11, fontWeight: '700' },
    balanceText: { color: t.textSecondary, fontSize: 11, marginTop: 2 },
    actionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    miniBuyBtn: {
      backgroundColor: buyBg,
      borderWidth: 1,
      borderColor: t.neonGreen,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    miniBuyText: { color: t.neonGreen, fontSize: 11, fontWeight: '900' },
    miniSellBtn: {
      backgroundColor: sellBg,
      borderWidth: 1,
      borderColor: '#FF5C7A',
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    miniSellText: { color: '#FF5C7A', fontSize: 11, fontWeight: '900' },
    miniSwapBtn: {
      backgroundColor: t.bgCardElevated,
      borderWidth: 1,
      borderColor: t.border,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    miniSwapText: { color: t.neonCyan, fontSize: 11, fontWeight: '800' },
    emptyCard: {
      backgroundColor: t.bgCard,
      borderRadius: 20,
      padding: 24,
      borderWidth: 1,
      borderColor: t.border,
      alignItems: 'center',
      gap: 6,
    },
    emptyTitle: { color: t.textPrimary, fontSize: 15, fontWeight: '800' },
    emptySub: {
      color: t.textSecondary,
      fontSize: 12,
      textAlign: 'center',
      lineHeight: 17,
    },
  });
}
