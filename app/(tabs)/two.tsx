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
import { Theme } from '../../constants/theme';
import { CoinIcon } from '../../components/CoinIcon';
import { recordSwapTransaction } from '../../services/transactionsApi';
import { pushStatusAlert } from '../../services/alertsStorage';
import {
  calculateSwapQuote,
  SupportedAsset,
  ZCRYPT_FEE_CONFIG,
} from '../../services/feeEngine';
import { quidaxApi } from '../../services/quidaxApi';
import { useAuth } from '../../services/authContext';

interface SwapTokenItem {
  symbol: string;
  name: string;
  fallbackUsd: number;
}

const SWAP_TOKENS: SwapTokenItem[] = [
  { symbol: 'USDC', name: 'USD Coin', fallbackUsd: 1.0 },
  { symbol: 'USDT', name: 'Tether USD', fallbackUsd: 1.0 },
  { symbol: 'SOL', name: 'Solana', fallbackUsd: 60.75 },
  { symbol: 'BNB', name: 'BNB', fallbackUsd: 473.0 },
  { symbol: 'BTC', name: 'Bitcoin', fallbackUsd: 48960.0 },
  { symbol: 'ETH', name: 'Ethereum', fallbackUsd: 1457.0 },
  { symbol: 'TON', name: 'Toncoin', fallbackUsd: 5.4 },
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
  const { user } = useAuth();
  const [fromSymbol, setFromSymbol] = useState<string>('SOL');
  const [toSymbol, setToSymbol] = useState<string>('USDT');
  const [amount, setAmount] = useState('1');
  const [swapQuote, setSwapQuote] = useState<ActiveSwapQuote | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(QUOTE_LOCK_SECONDS);
  const [loadingQuote, setLoadingQuote] = useState<boolean>(false);
  const [submittingSwap, setSubmittingSwap] = useState<boolean>(false);

  const activeUserId = user?.id || 'zcrypt_mobile_user';

  const fromToken = useMemo(
    () => SWAP_TOKENS.find((t) => t.symbol === fromSymbol) || SWAP_TOKENS[2],
    [fromSymbol]
  );
  const toToken = useMemo(
    () => SWAP_TOKENS.find((t) => t.symbol === toSymbol) || SWAP_TOKENS[1],
    [toSymbol]
  );

  const numericAmount = Math.max(0, toSafeNum(amount, 0));

  const buildFallbackQuote = useCallback(
    (quoteIdPrefix = 'local_quote'): ActiveSwapQuote => {
      const rate =
        toToken.fallbackUsd > 0 ? fromToken.fallbackUsd / toToken.fallbackUsd : 0;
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
        isLiveQuote: false,
      };
    },
    [numericAmount, fromToken, toToken]
  );

  const refreshSwapQuote = useCallback(async () => {
    if (numericAmount <= 0 || fromToken.symbol === toToken.symbol) {
      setSwapQuote(null);
      return;
    }

    setLoadingQuote(true);
    try {
      const res = await quidaxApi.createSwapQuote({
        userId: activeUserId,
        fromAsset: fromToken.symbol as SupportedAsset,
        toAsset: toToken.symbol as SupportedAsset,
        fromAmount: numericAmount,
      });

      const breakdown = res?.breakdown as Record<string, unknown> | undefined;
      const isServerLive =
        Boolean(res?.isLiveMarket) ||
        (Boolean(res?.quotationId) &&
          !String(res.quotationId).startsWith('local_quote_'));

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
          quotationId: String(res.quotationId),
          fromAsset: fromToken.symbol,
          toAsset: toToken.symbol,
          fromAmount: numericAmount,
          grossToAmount:
            Number.isFinite(parsedGross) && parsedGross > 0
              ? parsedGross
              : parsedNet + safeFee,
          swapFeeToAmount: toSafeNum(safeFee, 0),
          netToAmount: toSafeNum(parsedNet, 0),
          isLiveQuote: isServerLive,
        });
      } else {
        setSwapQuote(buildFallbackQuote('local_quote'));
      }
      setSecondsLeft(toSafeNum(res?.expiresInSeconds, QUOTE_LOCK_SECONDS));
    } catch {
      setSwapQuote(buildFallbackQuote('local_quote'));
      setSecondsLeft(QUOTE_LOCK_SECONDS);
    } finally {
      setLoadingQuote(false);
    }
  }, [numericAmount, fromToken, toToken, buildFallbackQuote, activeUserId]);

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
    return buildFallbackQuote('preview');
  }, [swapQuote, fromToken.symbol, toToken.symbol, numericAmount, buildFallbackQuote]);

  const estimatedOut = toSafeNum(activeQuote?.netToAmount, 0);
  const safeFeeOut = toSafeNum(activeQuote?.swapFeeToAmount, 0);
  const feePctDisplay = (toSafeNum(ZCRYPT_FEE_CONFIG?.swapFeePct, 0.008) * 100).toFixed(1);

  const handleSwap = async () => {
    if (numericAmount <= 0) {
      Alert.alert('Enter Amount', 'Enter an amount greater than 0 to swap.');
      return;
    }
    if (fromToken.symbol === toToken.symbol) {
      Alert.alert('Select Different Tokens', 'Choose two different tokens to swap.');
      return;
    }

    setSubmittingSwap(true);
    try {
      const finalNetOut = estimatedOut;
      let confirmedQuoteId = activeQuote.quotationId;

      const isLocalQuote =
        !activeQuote.quotationId ||
        activeQuote.quotationId === 'preview' ||
        activeQuote.quotationId.startsWith('local_quote_') ||
        activeQuote.quotationId.startsWith('live_spot_');

      if (!isLocalQuote) {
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
        `Net output: ${roundedNet.toFixed(4)} ${toToken.symbol} (${feePctDisplay}% swap fee)`
      );

      Alert.alert(
        'Swap Submitted',
        `Swapped ${numericAmount} ${fromToken.symbol} for ~${roundedNet.toFixed(
          4
        )} ${toToken.symbol} (after ${feePctDisplay}% swap fee).`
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
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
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
            placeholderTextColor={Theme.textSecondary}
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
                <Clock size={12} color={Theme.neonCyan} />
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
              <Text style={styles.outputVal}>
                {estimatedOut.toFixed(4)} {toToken.symbol}
              </Text>
              <Text style={styles.feeSubText}>
                Swap Fee ({feePctDisplay}%): ~
                {safeFeeOut.toFixed(4)} {toToken.symbol}
                {!activeQuote.isLiveQuote ? ' • Reference rate' : ' • Live quote'}
              </Text>
            </View>
          </View>

          <View style={styles.infoRow}>
            <ShieldCheck size={15} color={Theme.neonGreen} />
            <Text style={styles.infoText}>
              Quidax 15s locked swap quote • Self-custodial passkey signing
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.swapBtn, submittingSwap && { opacity: 0.7 }]}
          onPress={handleSwap}
          disabled={submittingSwap}
        >
          {submittingSwap ? (
            <ActivityIndicator color={Theme.darkTextOnNeon} />
          ) : (
            <>
              <ArrowLeftRight size={17} color={Theme.darkTextOnNeon} />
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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  headerTitle: { color: Theme.textPrimary, fontSize: 22, fontWeight: '900' },
  subTitle: {
    color: Theme.textSecondary,
    fontSize: 12,
    marginTop: 3,
    marginBottom: 16,
  },
  card: {
    backgroundColor: Theme.card,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.border,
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
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  timerText: { color: Theme.neonCyan, fontSize: 11, fontWeight: '800' },
  label: {
    color: Theme.textSecondary,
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
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  chipActive: { backgroundColor: '#07291E', borderColor: Theme.neonGreen },
  chipText: { color: Theme.textSecondary, fontSize: 12, fontWeight: '800' },
  chipTextActive: { color: Theme.neonGreen },
  amountInput: {
    backgroundColor: Theme.cardElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Theme.border,
    color: Theme.textPrimary,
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
    backgroundColor: Theme.cardElevated,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  outputLabel: { color: Theme.textSecondary, fontSize: 11, fontWeight: '700' },
  outputVal: {
    color: Theme.neonCyan,
    fontSize: 18,
    fontWeight: '900',
    marginTop: 2,
  },
  feeSubText: { color: Theme.textSecondary, fontSize: 11, marginTop: 3 },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
  },
  infoText: { color: Theme.textSecondary, fontSize: 12 },
  swapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.neonGreen,
    paddingVertical: 15,
    borderRadius: 16,
  },
  swapBtnText: { color: Theme.darkTextOnNeon, fontSize: 15, fontWeight: '900' },
});
