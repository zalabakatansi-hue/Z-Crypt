// File: app/(tabs)/two.tsx
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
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
import { ArrowLeftRight } from 'lucide-react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../_layout';
import { CoinIcon } from '../../components/CoinIcon';
import { ZCryptBackdrop } from '../../components/ZCryptBackdrop';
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
  symbol: SupportedAsset;
  name: string;
}

const SWAP_TOKENS: readonly SwapTokenItem[] = [
  { symbol: 'USDC', name: 'USD Coin' },
  { symbol: 'USDT', name: 'Tether USD' },
  { symbol: 'SOL', name: 'Solana' },
  { symbol: 'BNB', name: 'BNB' },
  { symbol: 'BTC', name: 'Bitcoin' },
  { symbol: 'ETH', name: 'Ethereum' },
  { symbol: 'TON', name: 'Toncoin' },
] as const;

const QUOTE_LOCK_SECONDS = 15;

interface ActiveSwapQuote {
  quotationId: string;
  fromAsset: SupportedAsset;
  toAsset: SupportedAsset;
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

function toPositiveNum(val: unknown): number | null {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function createIdempotencyKey(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export default function SwapScreen() {
  const params = useLocalSearchParams<{ from?: string }>();
  const { user } = useAuth();
  const { theme, colorScheme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);

  const paramFromCoin = useMemo<SupportedAsset | null>(() => {
    const upper = String(params?.from || '').toUpperCase();
    return SWAP_TOKENS.find((t) => t.symbol === upper)?.symbol || null;
  }, [params?.from]);

  const [fromSymbol, setFromSymbol] = useState<SupportedAsset>(paramFromCoin || 'SOL');
  const [toSymbol, setToSymbol] = useState<SupportedAsset>(
    paramFromCoin === 'USDT' ? 'USDC' : 'USDT'
  );
  const [amount, setAmount] = useState('1');
  const [marketTokens, setMarketTokens] = useState<SyncedMarketToken[]>(
    () => marketSync.getSnapshot().tokens
  );
  const [swapQuote, setSwapQuote] = useState<ActiveSwapQuote | null>(null);
  const [, setSecondsLeft] = useState<number>(QUOTE_LOCK_SECONDS);
  const [, setLoadingQuote] = useState<boolean>(false);
  const [submittingSwap, setSubmittingSwap] = useState<boolean>(false);

  const quoteReqIdRef = useRef(0);
  const confirmKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const unsubscribe = marketSync.subscribe((snap) => {
      setMarketTokens(snap.tokens);
    });
    marketSync.syncNow(true).catch(() => {});
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!paramFromCoin) return;
    setFromSymbol(paramFromCoin);
    setToSymbol((prevTo) =>
      prevTo === paramFromCoin ? (paramFromCoin === 'USDT' ? 'USDC' : 'USDT') : prevTo
    );
  }, [paramFromCoin]);

  useEffect(() => {
    confirmKeyRef.current = null;
  }, [fromSymbol, toSymbol, amount]);

  const activeUserId = user?.id || 'zcrypt_mobile_user';

  const fromToken = useMemo(
    () => SWAP_TOKENS.find((t) => t.symbol === fromSymbol) || SWAP_TOKENS[2],
    [fromSymbol]
  );
  const toToken = useMemo(
    () => SWAP_TOKENS.find((t) => t.symbol === toSymbol) || SWAP_TOKENS[1],
    [toSymbol]
  );

  const handleSelectFrom = useCallback((symbol: SupportedAsset) => {
    setFromSymbol(symbol);
    setToSymbol((prevTo) =>
      prevTo === symbol ? (symbol === 'USDT' ? 'USDC' : 'USDT') : prevTo
    );
  }, []);

  const handleSelectTo = useCallback((symbol: SupportedAsset) => {
    setToSymbol(symbol);
    setFromSymbol((prevFrom) =>
      prevFrom === symbol ? (symbol === 'USDT' ? 'USDC' : 'USDT') : prevFrom
    );
  }, []);

  const liveUsdMap = useMemo(() => {
    const map: Partial<Record<SupportedAsset, number>> = {};
    for (const t of marketTokens) {
      const price = toPositiveNum(t.usdPrice);
      const sym = String(t.symbol || '').toUpperCase() as SupportedAsset;
      if (price !== null && SWAP_TOKENS.some((item) => item.symbol === sym)) {
        map[sym] = price;
      }
    }
    return map;
  }, [marketTokens]);

  const numericAmount = useMemo(() => {
    const parsed = parseFloat(amount);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [amount]);

  const buildLiveMarketQuote = useCallback(
    (quoteIdPrefix = 'live_market'): ActiveSwapQuote | null => {
      const fromUsd = liveUsdMap[fromToken.symbol];
      const toUsd = liveUsdMap[toToken.symbol];
      if (!fromUsd || !toUsd) {
        return null;
      }
      const rate = fromUsd / toUsd;
      const breakdown = calculateSwapQuote(
        numericAmount,
        rate,
        toToken.symbol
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
    const reqId = ++quoteReqIdRef.current;

    if (numericAmount <= 0 || fromToken.symbol === toToken.symbol) {
      setSwapQuote(null);
      return;
    }

    await marketSync.syncNow(false).catch(() => {});
    if (quoteReqIdRef.current !== reqId) return;

    setLoadingQuote(true);
    try {
      const spotQuote = buildLiveMarketQuote('live_spot');
      const res = await quidaxApi.createSwapQuote({
        userId: activeUserId,
        fromAsset: fromToken.symbol,
        toAsset: toToken.symbol,
        fromAmount: numericAmount,
      });
      if (quoteReqIdRef.current !== reqId) return;

      const breakdown = res?.breakdown as Record<string, unknown> | undefined;
      const parsedNet = toPositiveNum(
        breakdown?.netUserReceives ??
          breakdown?.netOutput ??
          breakdown?.netToAmount
      );
      const parsedFee = toPositiveNum(
        breakdown?.platformFee ??
          breakdown?.feeAmount ??
          breakdown?.swapFeeToAmount
      );
      const parsedGross = toPositiveNum(
        breakdown?.grossOutput ?? breakdown?.grossToAmount
      );

      if (parsedNet !== null) {
        const feePct = toSafeNum(ZCRYPT_FEE_CONFIG?.swapFeePct, 0.008);
        const safeFee =
          parsedFee !== null
            ? parsedFee
            : parsedNet * (feePct / Math.max(0.0001, 1 - feePct));

        setSwapQuote({
          quotationId: String(res.quotationId || `live_quote_${Date.now()}`),
          fromAsset: fromToken.symbol,
          toAsset: toToken.symbol,
          fromAmount: numericAmount,
          grossToAmount: parsedGross ?? parsedNet + safeFee,
          swapFeeToAmount: toSafeNum(safeFee, 0),
          netToAmount: parsedNet,
          isLiveQuote: true,
        });
      } else if (spotQuote) {
        setSwapQuote(spotQuote);
      } else {
        setSwapQuote(null);
      }
      setSecondsLeft(toSafeNum(res?.expiresInSeconds, QUOTE_LOCK_SECONDS));
    } catch {
      if (quoteReqIdRef.current !== reqId) return;
      setSwapQuote(buildLiveMarketQuote('live_spot'));
      setSecondsLeft(QUOTE_LOCK_SECONDS);
    } finally {
      if (quoteReqIdRef.current === reqId) {
        setLoadingQuote(false);
      }
    }
  }, [numericAmount, fromToken.symbol, toToken.symbol, buildLiveMarketQuote, activeUserId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      refreshSwapQuote().catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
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
    const liveSpot = buildLiveMarketQuote('live_market');
    if (liveSpot && liveSpot.netToAmount > 0) {
      return liveSpot;
    }
    if (
      swapQuote &&
      swapQuote.fromAsset === fromToken.symbol &&
      swapQuote.toAsset === toToken.symbol &&
      swapQuote.fromAmount === numericAmount
    ) {
      return swapQuote;
    }
    return null;
  }, [buildLiveMarketQuote, swapQuote, fromToken.symbol, toToken.symbol, numericAmount]);

  const hasLivePrice = Boolean(activeQuote && activeQuote.netToAmount > 0);
  const estimatedOut = toSafeNum(activeQuote?.netToAmount, 0);
  const safeFeeOut = toSafeNum(activeQuote?.swapFeeToAmount, 0);
  const toTokenUsdPrice = liveUsdMap[toToken.symbol] ?? 0;

  const formattedEstimatedOut = useMemo(() => {
    if (!hasLivePrice || fromToken.symbol === toToken.symbol) return '—';
    const precision = estimatedOut >= 100 ? 2 : estimatedOut >= 1 ? 4 : 6;
    return `${estimatedOut.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: precision,
    })} ${toToken.symbol}`;
  }, [hasLivePrice, fromToken.symbol, toToken.symbol, estimatedOut]);

  const formattedEstimatedOutUsd = useMemo(() => {
    if (!hasLivePrice || fromToken.symbol === toToken.symbol || toTokenUsdPrice <= 0) {
      return '—';
    }
    const usdVal = estimatedOut * toTokenUsdPrice;
    if (!Number.isFinite(usdVal) || usdVal <= 0) return '—';
    return `≈ $${usdVal.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }, [hasLivePrice, fromToken.symbol, toToken.symbol, estimatedOut, toTokenUsdPrice]);

  const formattedSwapFeeUsd = useMemo(() => {
    const rawFormatted = formatLiveTokenFeeAsUsd(safeFeeOut, toTokenUsdPrice);
    return rawFormatted.replace(/\s*\([^)]*%\)/, '');
  }, [safeFeeOut, toTokenUsdPrice]);

  const handleSwap = useCallback(async () => {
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
        if (!confirmKeyRef.current) {
          confirmKeyRef.current = createIdempotencyKey('swap_confirm');
        }
        const confirmed = await (
          quidaxApi.confirmSwap as (payload: {
            userId: string;
            quotationId: string;
            idempotencyKey?: string;
          }) => Promise<{ swapId?: string }>
        )({
          userId: activeUserId,
          quotationId: activeQuote.quotationId,
          idempotencyKey: confirmKeyRef.current,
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

      confirmKeyRef.current = null;

      Alert.alert(
        'Swap Submitted',
        `Swapped ${numericAmount} ${fromToken.symbol} for ~${roundedNet.toFixed(
          4
        )} ${toToken.symbol} (Fee: ${formattedSwapFeeUsd}).`
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not reach swap server. Check your connection or try again.';
      Alert.alert('Swap Failed', msg);
    } finally {
      setSubmittingSwap(false);
    }
  }, [
    numericAmount,
    fromToken.symbol,
    toToken.symbol,
    activeQuote,
    hasLivePrice,
    estimatedOut,
    activeUserId,
    safeFeeOut,
    user?.id,
    user?.zcryptTag,
    formattedSwapFeeUsd,
  ]);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <StatusBar
        barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor="transparent"
        translucent
      />
      <ZCryptBackdrop theme={theme} showCandles />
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
                  onPress={() => handleSelectFrom(t.symbol)}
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
            style={[styles.amountInput, styles.tabularNums]}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="0.00"
            placeholderTextColor={theme.textSecondary}
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>TO TOKEN</Text>

          <View style={styles.chipRow}>
            {SWAP_TOKENS.map((t) => {
              const active = t.symbol === toSymbol;
              return (
                <TouchableOpacity
                  key={`to-${t.symbol}`}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => handleSelectTo(t.symbol)}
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
            <Text style={styles.equivalentLabel}>YOU RECEIVE ({toToken.symbol})</Text>
            <View style={styles.equivalentRow}>
              <Text style={[styles.equivalentAmount, styles.tabularNums]}>
                {formattedEstimatedOut}
              </Text>
              <Text style={[styles.equivalentUsd, styles.tabularNums]}>
                {formattedEstimatedOutUsd}
              </Text>
            </View>

            <View style={styles.feeDivider} />
            <Text style={styles.feeSectionTitle}>FEES</Text>
            <Text style={[styles.feeItemText, styles.tabularNums]}>
              Fee: {hasLivePrice ? formattedSwapFeeUsd : '—'}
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
  const chipActiveBg = isDark ? 'rgba(7, 41, 30, 0.88)' : 'rgba(220, 252, 231, 0.92)';

  return StyleSheet.create({
    tabularNums: { fontVariant: ['tabular-nums'] },
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 16, paddingBottom: 104 },
    headerTitle: { color: t.textPrimary, fontSize: 22, fontWeight: '900' },
    subTitle: {
      color: t.textSecondary,
      fontSize: 12,
      marginTop: 3,
      marginBottom: 16,
    },
    card: {
      backgroundColor: t.bgCard,
      borderRadius: 22,
      padding: 16,
      borderWidth: 1,
      borderColor: t.borderStrong,
      marginBottom: 14,
    },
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
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 999,
      backgroundColor: t.bgCardElevated,
      borderWidth: 1,
      borderColor: t.border,
    },
    chipActive: { backgroundColor: chipActiveBg, borderColor: t.neonGreen },
    chipText: { color: t.textSecondary, fontSize: 12, fontWeight: '800' },
    chipTextActive: { color: t.neonGreen },
    amountInput: {
      backgroundColor: t.bgCardElevated,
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
      marginTop: 16,
      backgroundColor: t.bgCardElevated,
      padding: 14,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: t.border,
    },
    equivalentLabel: {
      color: t.textSecondary,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.8,
      marginBottom: 4,
    },
    equivalentRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'baseline',
      gap: 8,
    },
    equivalentAmount: {
      color: t.textPrimary,
      fontSize: 18,
      fontWeight: '900',
    },
    equivalentUsd: {
      color: t.neonCyan,
      fontSize: 12,
      fontWeight: '800',
    },
    feeDivider: {
      height: 1,
      backgroundColor: t.border,
      marginVertical: 10,
    },
    feeSectionTitle: {
      color: t.textSecondary,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.8,
      marginBottom: 6,
    },
    feeItemText: {
      color: t.textPrimary,
      fontSize: 12,
      fontWeight: '700',
    },
    swapBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: t.neonGreen,
      paddingVertical: 15,
      borderRadius: 999,
    },
    swapBtnText: { color: t.darkTextOnNeon, fontSize: 15, fontWeight: '900' },
  });
}
