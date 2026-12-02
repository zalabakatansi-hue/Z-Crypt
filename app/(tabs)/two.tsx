import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeftRight, ShieldCheck } from 'lucide-react-native';
import { Theme } from '../../constants/theme';
import { CoinIcon } from '../../components/CoinIcon';
import { recordTransaction } from '../../services/transactionsApi';
import { pushStatusAlert } from '../../services/alertsStorage';

const SWAP_TOKENS = [
  { symbol: 'USDC', name: 'USD Coin', usd: 1.0 },
  { symbol: 'USDT', name: 'Tether USD', usd: 1.0 },
  { symbol: 'BNB', name: 'BNB', usd: 640.0 },
  { symbol: 'SOL', name: 'Solana', usd: 185.0 },
  { symbol: 'ETH', name: 'Ethereum', usd: 3320.0 },
  { symbol: 'TON', name: 'Toncoin', usd: 5.4 },
] as const;

export default function SwapScreen() {
  const [fromSymbol, setFromSymbol] = useState<string>('USDC');
  const [toSymbol, setToSymbol] = useState<string>('SOL');
  const [amount, setAmount] = useState('100');

  const fromToken = SWAP_TOKENS.find((t) => t.symbol === fromSymbol) || SWAP_TOKENS[0];
  const toToken = SWAP_TOKENS.find((t) => t.symbol === toSymbol) || SWAP_TOKENS[3];

  const numericAmount = Number(amount) || 0;
  const estimatedOut =
    toToken.usd > 0 ? (numericAmount * fromToken.usd) / toToken.usd : 0;

  const handleSwap = async () => {
    if (numericAmount <= 0) {
      Alert.alert('Enter Amount', 'Enter an amount greater than 0 to swap.');
      return;
    }
    if (fromToken.symbol === toToken.symbol) {
      Alert.alert('Select Different Tokens', 'Choose two different tokens to swap.');
      return;
    }

    await recordTransaction({
      type: 'SWAP',
      status: 'completed',
      coin: `${fromToken.symbol}→${toToken.symbol}`,
      cryptoAmount: Number(estimatedOut.toFixed(4)),
    });

    await pushStatusAlert(
      `Swapped ${fromToken.symbol} → ${toToken.symbol}`,
      `Estimated output: ${estimatedOut.toFixed(4)} ${toToken.symbol}`
    );

    Alert.alert(
      'Swap Submitted',
      `Swapped ${numericAmount} ${fromToken.symbol} for ~${estimatedOut.toFixed(4)} ${toToken.symbol}.`
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.headerTitle}>Cross-Chain Swap</Text>
        <Text style={styles.subTitle}>Instant routing across supported networks</Text>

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
          <Text style={styles.label}>TO TOKEN</Text>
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
            </View>
          </View>

          <View style={styles.infoRow}>
            <ShieldCheck size={15} color={Theme.neonGreen} />
            <Text style={styles.infoText}>Self-custodial passkey signing • Live quote estimate</Text>
          </View>
        </View>

        <TouchableOpacity style={styles.swapBtn} onPress={handleSwap}>
          <ArrowLeftRight size={17} color={Theme.darkTextOnNeon} />
          <Text style={styles.swapBtnText}>
            Swap {fromToken.symbol} to {toToken.symbol}
          </Text>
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
