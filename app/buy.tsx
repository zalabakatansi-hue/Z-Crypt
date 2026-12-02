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
import { ArrowLeft, PlusCircle, ShieldCheck } from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Theme } from '../constants/theme';
import { CoinIcon } from '../components/CoinIcon';
import { recordTransaction } from '../services/transactionsApi';
import { pushStatusAlert } from '../services/alertsStorage';

const BUY_COINS = [
  { symbol: 'USDC', name: 'USD Coin', usd: 1.0 },
  { symbol: 'USDT', name: 'Tether USD', usd: 1.0 },
  { symbol: 'BTC', name: 'Bitcoin', usd: 92400.0 },
  { symbol: 'SOL', name: 'Solana', usd: 185.0 },
  { symbol: 'BNB', name: 'BNB', usd: 640.0 },
] as const;

export default function BuyCryptoScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ coin?: string }>();
  const initialSymbol =
    BUY_COINS.find((c) => c.symbol === params.coin?.toUpperCase())?.symbol || 'USDC';

  const [selectedSymbol, setSelectedSymbol] = useState<string>(initialSymbol);
  const [ngnAmount, setNgnAmount] = useState('50000');
  const [creating, setCreating] = useState(false);

  const ngnRate = 1620;
  const coin = BUY_COINS.find((c) => c.symbol === selectedSymbol) || BUY_COINS[0];
  const numericNgn = Number(ngnAmount) || 0;
  const estimatedCrypto = coin.usd > 0 ? numericNgn / ngnRate / coin.usd : 0;

  const handleCreateOrder = async () => {
    if (numericNgn < 1000) {
      Alert.alert('Minimum Amount', 'Enter at least ₦1,000 NGN to buy crypto.');
      return;
    }

    setCreating(true);
    try {
      await recordTransaction({
        type: 'BUY_CRYPTO',
        status: 'pending_payment',
        coin: coin.symbol,
        amountNgn: numericNgn,
        cryptoAmount: Number(estimatedCrypto.toFixed(6)),
      });

      await pushStatusAlert(
        `Buy ${coin.symbol} Order Created`,
        `Order for ₦${numericNgn.toLocaleString('en-NG')} (~${estimatedCrypto.toFixed(4)} ${coin.symbol}) is ready.`
      );

      Alert.alert(
        'Buy Order Ready',
        `Order created for ₦${numericNgn.toLocaleString('en-NG')} (~${estimatedCrypto.toFixed(4)} ${coin.symbol}). Complete payment via your NGN checkout flow to credit your wallet.`
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <ArrowLeft size={22} color={Theme.textPrimary} />
          <Text style={styles.headerTitle}>Buy Crypto</Text>
        </TouchableOpacity>

        <View style={styles.card}>
          <Text style={styles.label}>SELECT ASSET</Text>
          <View style={styles.chipRow}>
            {BUY_COINS.map((item) => {
              const active = item.symbol === selectedSymbol;
              return (
                <TouchableOpacity
                  key={item.symbol}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setSelectedSymbol(item.symbol)}
                >
                  <CoinIcon symbol={item.symbol} size={20} />
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {item.symbol}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.ngnLabelRow}>
            <CoinIcon symbol="NGN" size={18} />
            <Text style={styles.labelNoMargin}>AMOUNT IN NGN (₦)</Text>
          </View>
          <TextInput
            style={styles.amountInput}
            value={ngnAmount}
            onChangeText={setNgnAmount}
            keyboardType="numeric"
            placeholder="50000"
            placeholderTextColor={Theme.textSecondary}
          />

          <View style={styles.quoteBox}>
            <CoinIcon symbol={coin.symbol} size={28} />
            <View>
              <Text style={styles.quoteLabel}>Estimated {coin.name}</Text>
              <Text style={styles.quoteValue}>
                ~{estimatedCrypto.toFixed(coin.symbol === 'BTC' ? 6 : 4)} {coin.symbol}
              </Text>
            </View>
          </View>

          <View style={styles.securityBox}>
            <ShieldCheck size={16} color={Theme.neonGreen} />
            <Text style={styles.securityText}>
              Rate: ≈ ₦{ngnRate.toLocaleString('en-NG')} / USD. Settled to your self-custodial passkey wallet.
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.buyBtn, creating && { opacity: 0.65 }]}
          disabled={creating}
          onPress={handleCreateOrder}
        >
          <PlusCircle size={17} color={Theme.darkTextOnNeon} />
          <Text style={styles.buyBtnText}>Continue with ₦{numericNgn.toLocaleString('en-NG')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 18 },
  headerTitle: { color: Theme.textPrimary, fontSize: 20, fontWeight: '800' },
  card: {
    backgroundColor: Theme.card,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 16,
  },
  label: { color: Theme.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.7, marginBottom: 8 },
  labelNoMargin: { color: Theme.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  ngnLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16, marginBottom: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  chipActive: { backgroundColor: '#07291E', borderColor: Theme.neonGreen },
  chipText: { color: Theme.textSecondary, fontSize: 13, fontWeight: '800' },
  chipTextActive: { color: Theme.neonGreen },
  amountInput: {
    backgroundColor: Theme.cardElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Theme.border,
    color: Theme.textPrimary,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 22,
    fontWeight: '900',
  },
  quoteBox: {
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
  quoteLabel: { color: Theme.textSecondary, fontSize: 11, fontWeight: '700' },
  quoteValue: { color: Theme.neonCyan, fontSize: 18, fontWeight: '900', marginTop: 2 },
  securityBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    backgroundColor: '#07291E',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.neonGreen,
  },
  securityText: { color: Theme.textPrimary, fontSize: 12, flex: 1, lineHeight: 17 },
  buyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.neonGreen,
    paddingVertical: 15,
    borderRadius: 16,
  },
  buyBtnText: { color: Theme.darkTextOnNeon, fontSize: 15, fontWeight: '900' },
});
