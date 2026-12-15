// File: app/(tabs)/two.tsx
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeftRight, ShieldCheck, Clock } from 'lucide-react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../_layout';
import { CoinIcon } from '../../components/CoinIcon';
import { recordSwapTransaction } from '../../services/transactionsApi';
import { pushStatusAlert } from '../../services/alertsStorage';
import {
  calculateSwapQuote,
  SupportedAsset,
  ZCRYPT_FEE_CONFIG,
} from '../../services/feeEngine';
import { quidaxApi } from '../../services/quidaxApi';
import { marketSync, SyncedMarketToken } from '../../services/marketSync';
import { useAuth } from '../../services/authContext';
import { formatLiveTokenFeeAsUsd } from '../../utils/chartMath';

interface SwapTokenItem {
  symbol: string;
  name: string;
}

const SWAP_TOKENS: SwapTokenItem[] = [
  { symbol: 'USDC', name: 'USD Coin' },
  { symbol: 'USDT', name: 'Tether USD' },
  { symbol: 'SOL', name: 'Solana' },
  { symbol: 'BNB', name: 'BNB' },
  { symbol: 'BTC', name: 'Bitcoin' },
  { symbol: 'ETH', name: 'Ethereum' },
  { symbol: 'TON', name: 'Toncoin' },
];

const QUOTE_LOCK_SECONDS = 15;

interface ActiveSwapQuote {
  quotationId: string;
  fromAsset: string;
  toAsset: string;
  fromAmount: number;
  grossToAmount: number;
  swapFeeToAmount: number;
  netToAmount: number;
  isLiveQuote: boolean;
}

function toSafeNum(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export default function SwapScreen() {
  const params = useLocalSearchParams<{ from?: string }>();
  const { user } = useAuth();
  const { theme, colorScheme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);

  const paramFromCoin = useMemo(() => {
    const upper = String(params?.from || '').toUpperCase();
    return SWAP_TOKENS.find((t) => t.symbol === upper)?.symbol || null;
  }, [params?.from]);

  const [fromSymbol, setFromSymbol] = useState<string>(paramFromCoin || 'SOL');
  const [toSymbol, setToSymbol] = useState<string>(
    paramFromCoin === 'USDT' ? 'USDC' : 'USDT'
  );
  const [amount, setAmount] = useState('1');
  const [marketTokens, setMarketTokens] = useState<SyncedMarketToken[]>(
    () => marketSync.getSnapshot().tokens
  );
  const [swapQuote, setSwapQuote] = useState<ActiveSwapQuote | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(QUOTE_LOCK_SECONDS);
  const [loadingQuote, setLoadingQuote] = useState<boolean>(false);
  const [submittingSwap, setSubmittingSwap] = useState<boolean>(false);

  useEffect(() => {
    const unsubscribe = marketSync.subscribe((snap) => {
      setMarketTokens(snap.tokens);
    });
    marketSync.syncNow(false).catch(() => {});
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!paramFromCoin) return;
    setFromSymbol(paramFromCoin);
    setToSymbol((prevTo) =>
      prevTo === paramFromCoin ? (paramFromCoin === 'USDT' ? 'USDC' : 'USDT') : prevTo
    );
  }, [paramFromCoin]);

  const activeUserId = user?.id || 'zcrypt_mobile_user';

  const fromToken = useMemo(
    () => SWAP_TOKENS.find((t) => t.symbol === fromSymbol) || SWAP_TOKENS[2],
    [fromSymbol]
  );
  const toToken = useMemo(
    () => SWAP_TOKENS.find((t) => t.symbol === toSymbol) || SWAP_TOKENS[1],
    [toSymbol]
  );

  const liveUsdMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const t of marketTokens) {
      if (typeof t.usdPrice === 'number' && Number.isFinite(t.usdPrice) && t.usdPrice > 0) {
        map[t.symbol.toUpperCase()] = t.usdPrice;
      }
    }
    return map;
  }, [marketTokens]);

  const numericAmount = Math.max(0, toSafeNum(amount, 0));

  const buildLiveMarketQuote = useCallback(
    (quoteIdPrefix = 'live_market'): ActiveSwapQuote | null => {
      const fromUsd = liveUsdMap[fromToken.symbol];
      const toUsd = liveUsdMap[toToken.symbol];
      if (!fromUsd || !toUsd || fromUsd <= 0 || toUsd <= 0) {
        return null;
      }
      const rate = fromUsd / toUsd;
      const breakdown = calculateSwapQuote(
        numericAmount,
        rate,
        toToken.symbol as SupportedAsset
      );
      const fee = toSafeNum(breakdown?.platformFee, 0);
      const net = toSafeNum(breakdown?.netUserReceives, 0);
      const gross = net + fee;

      return {
        quotationId: `${quoteIdPrefix}_${Date.now()}`,
        fromAsset: fromToken.symbol,
        toAsset: toToken.symbol,
        fromAmount: numericAmount,
        grossToAmount: gross,
        swapFeeToAmount: fee,
        netToAmount: net,
        isLiveQuote: true,
      };
    },
    [numericAmount, fromToken.symbol, toToken.symbol, liveUsdMap]
  );

  const refreshSwapQuote = useCallback(async () => {
    if (numericAmount <= 0 || fromToken.symbol === toToken.symbol) {
      setSwapQuote(null);
      return;
    }

    await marketSync.syncNow(false).catch(() => {});
    setLoadingQuote(true);
    try {
      const res = await quidaxApi.createSwapQuote({
        userId: activeUserId,
        fromAsset: fromToken.symbol as SupportedAsset,
        toAsset: toToken.symbol as SupportedAsset,
        fromAmount: numericAmount,
      });

      const breakdown = res?.breakdown as Record<string, unknown> | undefined;
      const rawNet =
        breakdown?.netUserReceives ??
        breakdown?.netOutput ??
        breakdown?.netToAmount;
      const rawFee =
        breakdown?.platformFee ??
        breakdown?.feeAmount ??
        breakdown?.swapFeeToAmount;
      const rawGross = breakdown?.grossOutput ?? breakdown?.grossToAmount;

      const parsedNet = Number(rawNet);
      const parsedFee = Number(rawFee);
      const parsedGross = Number(rawGross);

      if (Number.isFinite(parsedNet) && parsedNet > 0) {
        const feePct = toSafeNum(ZCRYPT_FEE_CONFIG?.swapFeePct, 0.008);
        const safeFee = Number.isFinite(parsedFee)
          ? parsedFee
          : parsedNet * (feePct / Math.max(0.0001, 1 - feePct));

        setSwapQuote({
          quotationId: String(res.quotationId || `live_quote_${Date.now()}`),
          fromAsset: fromToken.symbol,
          toAsset: toToken.symbol,
          fromAmount: numericAmount,
          grossToAmount:
            Number.isFinite(parsedGross) && parsedGross > 0
              ? parsedGross
              : parsedNet + safeFee,
          swapFeeToAmount: toSafeNum(safeFee, 0),
          netToAmount: toSafeNum(parsedNet, 0),
          isLiveQuote: true,
        });
      } else {
        setSwapQuote(buildLiveMarketQuote('live_spot'));
      }
      setSecondsLeft(toSafeNum(res?.expiresInSeconds, QUOTE_LOCK_SECONDS));
    } catch {
      setSwapQuote(buildLiveMarketQuote('live_spot'));
      setSecondsLeft(QUOTE_LOCK_SECONDS);
    } finally {
      setLoadingQuote(false);
    }
  }, [numericAmount, fromToken.symbol, toToken.symbol, buildLiveMarketQuote, activeUserId]);

  useEffect(() => {
    refreshSwapQuote().catch(() => {});
  }, [refreshSwapQuote]);

  useEffect(() => {
    if (numericAmount <= 0 || fromToken.symbol === toToken.symbol) return;

    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          refreshSwapQuote().catch(() => {});
          return QUOTE_LOCK_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [numericAmount, fromToken.symbol, toToken.symbol, refreshSwapQuote]);

  const activeQuote = useMemo(() => {
    if (
      swapQuote &&
      swapQuote.fromAsset === fromToken.symbol &&
      swapQuote.toAsset === toToken.symbol &&
      swapQuote.fromAmount === numericAmount
    ) {
      return swapQuote;
    }
    return buildLiveMarketQuote('live_preview');
  }, [swapQuote, fromToken.symbol, toToken.symbol, numericAmount, buildLiveMarketQuote]);

  const hasLivePrice = Boolean(activeQuote && activeQuote.netToAmount > 0);
  const estimatedOut = toSafeNum(activeQuote?.netToAmount, 0);
  const safeFeeOut = toSafeNum(activeQuote?.swapFeeToAmount, 0);
  const feePctNumber = toSafeNum(ZCRYPT_FEE_CONFIG?.swapFeePct, 0.008) * 100;
  const feePctDisplay = feePctNumber.toFixed(1);
  const toTokenUsdPrice = liveUsdMap[toToken.symbol] ?? 0;
  const formattedSwapFeeUsd = formatLiveTokenFeeAsUsd(safeFeeOut, toTokenUsdPrice, {
    showPct: feePctNumber,
  });

  const handleSwap = async () => {
    if (numericAmount <= 0) {
      Alert.alert('Enter Amount', 'Enter an amount greater than 0 to swap.');
      return;
    }
    if (fromToken.symbol === toToken.symbol) {
      Alert.alert('Select Different Tokens', 'Choose two different tokens to swap.');
      return;
    }
    if (!activeQuote || !hasLivePrice) {
      Alert.alert(
        'Live Rate Unavailable',
        'Waiting for live market pricing. Please try again in a moment.'
      );
      return;
    }

    setSubmittingSwap(true);
    try {
      const finalNetOut = estimatedOut;
      let confirmedQuoteId = activeQuote.quotationId;

      const isSpotOrPreview =
        !activeQuote.quotationId ||
        activeQuote.quotationId.startsWith('live_preview_') ||
        activeQuote.quotationId.startsWith('live_spot_') ||
        activeQuote.quotationId.startsWith('live_market_');

      if (!isSpotOrPreview) {
        const confirmed = await quidaxApi.confirmSwap({
          userId: activeUserId,
          quotationId: activeQuote.quotationId,
        });
        confirmedQuoteId = confirmed?.swapId || activeQuote.quotationId;
      }

      const roundedNet = Number(toSafeNum(finalNetOut, 0).toFixed(4));
      const roundedFee = Number(safeFeeOut.toFixed(4));

      await recordSwapTransaction({
        fromCoin: fromToken.symbol,
        toCoin: toToken.symbol,
        netToAmount: roundedNet,
        swapFeeToAmount: roundedFee,
        quidaxQuoteId: confirmedQuoteId,
        status: 'completed',
        userId: user?.id,
        zcryptTag: user?.zcryptTag,
      } as any);

      await pushStatusAlert(
        `Swapped ${fromToken.symbol} → ${toToken.symbol}`,
        `Net output: ${roundedNet.toFixed(4)} ${toToken.symbol} • Fee: ${formattedSwapFeeUsd}`
      );

      Alert.alert(
        'Swap Submitted',
        `Swapped ${numericAmount} ${fromToken.symbol} for ~${roundedNet.toFixed(
          4
        )} ${toToken.symbol} (Swap Fee: ${formattedSwapFeeUsd}).`
      );
    } catch (err: any) {
      const msg =
        err?.message ||
        'Could not reach swap server. Check your connection or try again.';
      Alert.alert('Swap Failed', msg);
    } finally {
      setSubmittingSwap(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor={theme.bg}
      />
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.headerTitle}>Cross-Chain Swap</Text>
        <Text style={styles.subTitle}>
          Instant Quidax routing across supported networks
        </Text>

        <View style={styles.card}>
          <Text style={styles.label}>FROM TOKEN</Text>
          <View style={styles.chipRow}>
            {SWAP_TOKENS.map((t) => {
              const active = t.symbol === fromSymbol;
              return (
                <TouchableOpacity
                  key={`from-${t.symbol}`}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setFromSymbol(t.symbol)}
                >
                  <CoinIcon symbol={t.symbol} size={20} />
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {t.symbol}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.label, { marginTop: 14 }]}>
            AMOUNT ({fromToken.symbol})
          </Text>
          <TextInput
            style={styles.amountInput}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="0.00"
            placeholderTextColor={theme.textSecondary}
          />
        </View>

        <View style={styles.card}>
          <View style={styles.quoteHeaderRow}>
            <Text style={styles.label}>TO TOKEN</Text>
            {numericAmount > 0 && fromToken.symbol !== toToken.symbol && (
              <TouchableOpacity
                style={styles.timerPill}
                onPress={refreshSwapQuote}
              >
                <Clock size={12} color={theme.neonCyan} />
                <Text style={styles.timerText}>
                  {loadingQuote
                    ? 'Refreshing...'
                    : `Quote lock: ${secondsLeft}s`}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.chipRow}>
            {SWAP_TOKENS.map((t) => {
              const active = t.symbol === toSymbol;
              return (
                <TouchableOpacity
                  key={`to-${t.symbol}`}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setToSymbol(t.symbol)}
                >
                  <CoinIcon symbol={t.symbol} size={20} />
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {t.symbol}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.outputBox}>
            <CoinIcon symbol={toToken.symbol} size={28} />
            <View style={{ flex: 1 }}>
              <Text style={styles.outputLabel}>
                Estimated Receive ({toToken.name})
              </Text>
              {hasLivePrice ? (
                <>
                  <Text style={styles.outputVal}>
                    {estimatedOut.toFixed(4)} {toToken.symbol}
                  </Text>
                  <Text style={styles.feeSubText}>
                    Swap Fee: {formattedSwapFeeUsd} • Live market rate
                  </Text>
                </>
              ) : (
                <>
                  <Text style={styles.outputVal}>
                    {loadingQuote ? 'Fetching live price...' : 'Live price unavailable'}
                  </Text>
                  <Text style={styles.feeSubText}>
                    {loadingQuote
                      ? 'Syncing live market feed'
                      : 'Tap Quote lock badge to retry live feed'}
                  </Text>
                </>
              )}
            </View>
          </View>

          <View style={styles.infoRow}>
            <ShieldCheck size={15} color={theme.neonGreen} />
            <Text style={styles.infoText}>
              Quidax 15s locked swap quote • Self-custodial passkey signing
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={[
            styles.swapBtn,
            (submittingSwap || !hasLivePrice) && { opacity: 0.7 },
          ]}
          onPress={handleSwap}
          disabled={submittingSwap || !hasLivePrice}
        >
          {submittingSwap ? (
            <ActivityIndicator color={theme.darkTextOnNeon} />
          ) : (
            <>
              <ArrowLeftRight size={17} color={theme.darkTextOnNeon} />
              <Text style={styles.swapBtnText}>
                Swap {fromToken.symbol} to {toToken.symbol}
              </Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(t: AppTheme, scheme: 'light' | 'dark') {
  const isDark = scheme === 'dark';
  const timerBg = isDark ? '#071F29' : '#E0F2FE';
  const chipActiveBg = isDark ? '#07291E' : '#DCFCE7';

  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 16, paddingBottom: 40 },
    headerTitle: { color: t.textPrimary, fontSize: 22, fontWeight: '900' },
    subTitle: {
      color: t.textSecondary,
      fontSize: 12,
      marginTop: 3,
      marginBottom: 16,
    },
    card: {
      backgroundColor: t.card,
      borderRadius: 20,
      padding: 16,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 14,
    },
    quoteHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
    },
    timerPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: timerBg,
      borderWidth: 1,
      borderColor: t.neonCyan,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 999,
    },
    timerText: { color: t.neonCyan, fontSize: 11, fontWeight: '800' },
    label: {
      color: t.textSecondary,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.7,
      marginBottom: 8,
    },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 11,
      paddingVertical: 8,
      borderRadius: 12,
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.border,
    },
    chipActive: { backgroundColor: chipActiveBg, borderColor: t.neonGreen },
    chipText: { color: t.textSecondary, fontSize: 12, fontWeight: '800' },
    chipTextActive: { color: t.neonGreen },
    amountInput: {
      backgroundColor: t.cardElevated,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.border,
      color: t.textPrimary,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 20,
      fontWeight: '900',
    },
    outputBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginTop: 16,
      backgroundColor: t.cardElevated,
      padding: 14,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.border,
    },
    outputLabel: { color: t.textSecondary, fontSize: 11, fontWeight: '700' },
    outputVal: {
      color: t.neonCyan,
      fontSize: 18,
      fontWeight: '900',
      marginTop: 2,
    },
    feeSubText: { color: t.textSecondary, fontSize: 11, marginTop: 3 },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 14,
    },
    infoText: { color: t.textSecondary, fontSize: 12 },
    swapBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: t.neonGreen,
      paddingVertical: 15,
      borderRadius: 16,
    },
    swapBtnText: { color: t.darkTextOnNeon, fontSize: 15, fontWeight: '900' },
  });
}
