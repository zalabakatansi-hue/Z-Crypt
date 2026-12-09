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
import { recordTransaction } from '../../services/transactionsApi';
import { pushStatusAlert } from '../../services/alertsStorage';
import { SupportedAsset, ZCRYPT_FEE_CONFIG } from '../../services/feeEngine';
import { quidaxApi, QuidaxSwapQuote } from '../../services/quidaxApi';

const SWAP_TOKENS = [
  { symbol: 'USDC', name: 'USD Coin', usd: 1.0 },
  { symbol: 'USDT', name: 'Tether USD', usd: 1.0 },
  { symbol: 'BNB', name: 'BNB', usd: 640.0 },
  { symbol: 'SOL', name: 'Solana', usd: 185.0 },
  { symbol: 'BTC', name: 'Bitcoin', usd: 92400.0 },
  { symbol: 'ETH', name: 'Ethereum', usd: 3320.0 },
  { symbol: 'TON', name: 'Toncoin', usd: 5.4 },
] as const;

const QUOTE_LOCK_SECONDS = 15;

export default function SwapScreen() {
  const [fromSymbol, setFromSymbol] = useState<string>('USDC');
  const [toSymbol, setToSymbol] = useState<string>('SOL');
  const [amount, setAmount] = useState('100');
  const [swapQuote, setSwapQuote] = useState<QuidaxSwapQuote | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(QUOTE_LOCK_SECONDS);
  const [loadingQuote, setLoadingQuote] = useState<boolean>(false);
  const [submittingSwap, setSubmittingSwap] = useState<boolean>(false);

  const fromToken = SWAP_TOKENS.find((t) => t.symbol === fromSymbol) || SWAP_TOKENS[0];
  const toToken = SWAP_TOKENS.find((t) => t.symbol === toSymbol) || SWAP_TOKENS[3];

  const numericAmount = Math.max(0, Number(amount) || 0);
  const fallbackGrossOut =
    toToken.usd > 0 ? (numericAmount * fromToken.usd) / toToken.usd : 0;
  const fallbackFeeOut = fallbackGrossOut * ZCRYPT_FEE_CONFIG.swapFeePct;
  const fallbackNetOut = Math.max(0, fallbackGrossOut - fallbackFeeOut);

  const refreshSwapQuote = useCallback(async () => {
    if (numericAmount <= 0 || fromToken.symbol === toToken.symbol) {
      setSwapQuote(null);
      return;
    }

    setLoadingQuote(true);
    try {
      const quote = await quidaxApi.createSwapQuote({
        fromCurrency: fromToken.symbol as SupportedAsset,
        toCurrency: toToken.symbol as SupportedAsset,
        fromAmount: numericAmount,
        estimatedToUsd: fromToken.usd,
        toTokenUsdPrice: toToken.usd,
      });
      setSwapQuote(quote);
      setSecondsLeft(QUOTE_LOCK_SECONDS);
    } catch {
      setSwapQuote({
        quoteId: `local-${Date.now()}`,
        fromCurrency: fromToken.symbol as SupportedAsset,
        toCurrency: toToken.symbol as SupportedAsset,
        fromAmount: numericAmount,
        grossToAmount: fallbackGrossOut,
        swapFeeToAmount: fallbackFeeOut,
        netToAmount: fallbackNetOut,
        expiresAt: Date.now() + QUOTE_LOCK_SECONDS * 1000,
      });
      setSecondsLeft(QUOTE_LOCK_SECONDS);
    } finally {
      setLoadingQuote(false);
    }
  }, [numericAmount, fromToken, toToken, fallbackGrossOut, fallbackFeeOut, fallbackNetOut]);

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
    if (swapQuote) return swapQuote;
    return {
      quoteId: 'preview',
      fromCurrency: fromToken.symbol as SupportedAsset,
      toCurrency: toToken.symbol as SupportedAsset,
      fromAmount: numericAmount,
      grossToAmount: fallbackGrossOut,
      swapFeeToAmount: fallbackFeeOut,
      netToAmount: fallbackNetOut,
      expiresAt: Date.now() + QUOTE_LOCK_SECONDS * 1000,
    };
  }, [swapQuote, fromToken.symbol, toToken.symbol, numericAmount, fallbackGrossOut, fallbackFeeOut, fallbackNetOut]);

  const estimatedOut = activeQuote.netToAmount;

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
      const confirmed = await quidaxApi.confirmSwap(activeQuote);
      const finalNetOut = confirmed?.netToAmount ?? estimatedOut;

      await recordTransaction({
        type: 'SWAP',
        status: 'completed',
        coin: `${fromToken.symbol}→${toToken.symbol}`,
        cryptoAmount: Number(finalNetOut.toFixed(4)),
        platformFeeAmount: Number(activeQuote.swapFeeToAmount.toFixed(4)),
      });

      await pushStatusAlert(
        `Swapped ${fromToken.symbol} → ${toToken.symbol}`,
        `Net output: ${finalNetOut.toFixed(4)} ${toToken.symbol} (${(
          ZCRYPT_FEE_CONFIG.swapFeePct * 100
        ).toFixed(1)}% swap fee)`
      );

      Alert.alert(
        'Swap Submitted',
        `Swapped ${numericAmount} ${fromToken.symbol} for ~${finalNetOut.toFixed(4)} ${toToken.symbol} (after ${(
          ZCRYPT_FEE_CONFIG.swapFeePct * 100
        ).toFixed(1)}% swap fee).`
      );
    } catch (err: any) {
      Alert.alert('Swap Failed', err?.message || 'Could not complete swap quote.');
    } finally {
      setSubmittingSwap(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.headerTitle}>Cross-Chain Swap</Text>
        <Text style={styles.subTitle}>Instant Quidax routing across supported networks</Text>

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
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{t.symbol}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.label, { marginTop: 14 }]}>AMOUNT ({fromToken.symbol})</Text>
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
              <TouchableOpacity style={styles.timerPill} onPress={refreshSwapQuote}>
                <Clock size={12} color={Theme.neonCyan} />
                <Text style={styles.timerText}>
                  {loadingQuote ? 'Refreshing...' : `Quote lock: ${secondsLeft}s`}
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
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{t.symbol}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.outputBox}>
            <CoinIcon symbol={toToken.symbol} size={28} />
            <View>
              <Text style={styles.outputLabel}>Estimated Receive ({toToken.name})</Text>
              <Text style={styles.outputVal}>
                {estimatedOut.toFixed(4)} {toToken.symbol}
              </Text>
              <Text style={styles.feeSubText}>
                Swap Fee ({(ZCRYPT_FEE_CONFIG.swapFeePct * 100).toFixed(1)}%): ~
                {activeQuote.swapFeeToAmount.toFixed(4)} {toToken.symbol}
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
  subTitle: { color: Theme.textSecondary, fontSize: 12, marginTop: 3, marginBottom: 16 },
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
  label: { color: Theme.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.7, marginBottom: 8 },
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
  outputVal: { color: Theme.neonCyan, fontSize: 18, fontWeight: '900', marginTop: 2 },
  feeSubText: { color: Theme.textSecondary, fontSize: 11, marginTop: 3 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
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
