import React, { useState, useEffect } from 'react';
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
import {
  ArrowLeft,
  PlusCircle,
  Landmark,
  CreditCard,
  ShieldCheck,
  CheckCircle2,
  Copy,
} from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Theme } from '../constants/theme';
import { fetchLiveMarketPrices } from '../services/marketApi';
import { getStoredPasskeyWallet } from '../services/passkeyWallet';

type BuyCoin = 'USDC' | 'USDT' | 'BTC' | 'ETH' | 'SOL' | 'TON' | 'BNB';

const COINS: BuyCoin[] = ['USDC', 'USDT', 'BTC', 'ETH', 'SOL', 'TON', 'BNB'];

const COIN_DEFAULT_PRICES: Record<BuyCoin, number> = {
  USDC: 1.0,
  USDT: 1.0,
  BTC: 92400,
  ETH: 3380,
  SOL: 185,
  TON: 6.45,
  BNB: 640,
};

const COIN_NETWORK_LABELS: Record<BuyCoin, string> = {
  USDC: 'BNB Smart Chain / Solana / Base',
  USDT: 'BNB Smart Chain / Solana / Base',
  BTC: 'Bitcoin Network (BTC)',
  ETH: 'Ethereum / EVM Network',
  SOL: 'Solana Network (SOL)',
  TON: 'The Open Network (TON)',
  BNB: 'BSC Network (BNB Smart Chain)',
};

const PRESET_NGN = ['10000', '50000', '100000', '250000'];
const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://z-crypt-server.onrender.com';

export default function BuyCryptoScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ coin?: string }>();

  const initialCoin: BuyCoin =
    params.coin && COINS.includes(params.coin.toUpperCase() as BuyCoin)
      ? (params.coin.toUpperCase() as BuyCoin)
      : 'USDC';

  const [selectedCoin, setSelectedCoin] = useState<BuyCoin>(initialCoin);
  const [ngnInput, setNgnInput] = useState('50000');
  const [ngnRate, setNgnRate] = useState(1620);
  const [coinPrices, setCoinPrices] = useState<Record<BuyCoin, number>>(COIN_DEFAULT_PRICES);
  const [paymentMethod, setPaymentMethod] = useState<'transfer' | 'card'>('transfer');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (params.coin && COINS.includes(params.coin.toUpperCase() as BuyCoin)) {
      setSelectedCoin(params.coin.toUpperCase() as BuyCoin);
    }
  }, [params.coin]);

  useEffect(() => {
    fetchLiveMarketPrices().then((live) => {
      if (live.ngnPerUsd > 0) setNgnRate(live.ngnPerUsd);
      setCoinPrices((prev) => ({
        ...prev,
        BTC: live.btcUsd > 0 ? live.btcUsd : prev.BTC,
        SOL: live.solUsd > 0 ? live.solUsd : prev.SOL,
        BNB: live.bnbUsd > 0 ? live.bnbUsd : prev.BNB,
      }));
    });
  }, []);

  const numericNgn = parseFloat(ngnInput.replace(/,/g, '')) || 0;
  const usdEquivalent = ngnRate > 0 ? numericNgn / ngnRate : 0;
  const unitPriceUsd = coinPrices[selectedCoin] || 1;
  const estimatedCrypto = unitPriceUsd > 0 ? usdEquivalent / unitPriceUsd : 0;

  const formattedCrypto =
    estimatedCrypto >= 1 ? estimatedCrypto.toFixed(4) : estimatedCrypto.toFixed(6);

  const handleConfirmPurchase = async () => {
    if (numericNgn < 1000) {
      Alert.alert('Minimum Amount', 'Please enter at least ₦1,000 NGN to buy crypto.');
      return;
    }

    setSubmitting(true);
    try {
      const wallet = await getStoredPasskeyWallet();
      const res = await fetch(`${API_BASE}/api/onramp/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          coin: selectedCoin,
          amountNgn: numericNgn,
          paymentMethod,
          walletAddress: wallet?.addresses?.evm || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not create buy order.');
      }

      const va = data.order?.virtualAccount;
      Alert.alert(
        `Order ${data.order?.id || 'Created'}`,
        paymentMethod === 'transfer'
          ? `Transfer ₦${numericNgn.toLocaleString('en-NG')} to:\n\nBank: ${
              va?.bankName || 'Paystack-Titan Virtual Account'
            }\nAccount: ${va?.accountNumber || '9940281745'}\n\nOnce settled, ${formattedCrypto} ${selectedCoin} will be credited to your wallet.`
          : `Card order created for ₦${numericNgn.toLocaleString('en-NG')}. ${formattedCrypto} ${selectedCoin} will be credited upon confirmation.`,
        [{ text: 'Done', onPress: () => router.back() }]
      );
    } catch (err: any) {
      Alert.alert('Order Error', err?.message || 'Unable to reach Z-Crypt backend.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <ArrowLeft size={22} color={Theme.textPrimary} />
          <Text style={styles.headerTitle}>Buy {selectedCoin} with NGN</Text>
        </TouchableOpacity>

        <Text style={styles.sectionLabel}>1. SELECT CRYPTO TO BUY</Text>
        <View style={styles.chipRow}>
          {COINS.map((coin) => {
            const active = coin === selectedCoin;
            return (
              <TouchableOpacity
                key={coin}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setSelectedCoin(coin)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {coin}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>2. YOU PAY (NIGERIAN NAIRA - NGN)</Text>
          <View style={styles.ngnInputRow}>
            <Text style={styles.currencyPrefix}>₦</Text>
            <TextInput
              style={styles.amountInput}
              keyboardType="numeric"
              value={ngnInput}
              onChangeText={(txt) => setNgnInput(txt.replace(/[^0-9]/g, ''))}
              placeholder="50000"
              placeholderTextColor={Theme.textSecondary}
            />
          </View>

          <View style={styles.presetRow}>
            {PRESET_NGN.map((amt) => {
              const active = ngnInput === amt;
              return (
                <TouchableOpacity
                  key={amt}
                  style={[styles.presetChip, active && styles.presetChipActive]}
                  onPress={() => setNgnInput(amt)}
                >
                  <Text style={[styles.presetText, active && styles.presetTextActive]}>
                    ₦{Number(amt).toLocaleString('en-NG')}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.receiveSummary}>
            <Text style={styles.receiveLabel}>ESTIMATED YOU RECEIVE</Text>
            <Text style={styles.receiveCrypto}>
              {formattedCrypto} {selectedCoin}
            </Text>
            <Text style={styles.receiveMeta}>
              ≈ ${usdEquivalent.toFixed(2)} USD • Rate: ₦{ngnRate.toLocaleString('en-NG')}/$ •{' '}
              {COIN_NETWORK_LABELS[selectedCoin]}
            </Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>3. PAYMENT METHOD</Text>

          <TouchableOpacity
            style={[
              styles.methodOption,
              paymentMethod === 'transfer' && styles.methodOptionActive,
            ]}
            onPress={() => setPaymentMethod('transfer')}
          >
            <Landmark
              size={18}
              color={paymentMethod === 'transfer' ? Theme.neonGreen : Theme.textSecondary}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.methodTitle}>Instant Bank Transfer (NUBAN)</Text>
              <Text style={styles.methodSub}>
                Zero card fees • Auto-credits in under 60 seconds
              </Text>
            </View>
            {paymentMethod === 'transfer' && (
              <CheckCircle2 size={18} color={Theme.neonGreen} />
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.methodOption,
              paymentMethod === 'card' && styles.methodOptionActive,
              { marginTop: 10 },
            ]}
            onPress={() => setPaymentMethod('card')}
          >
            <CreditCard
              size={18}
              color={paymentMethod === 'card' ? Theme.neonCyan : Theme.textSecondary}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.methodTitle}>Nigerian Naira Debit Card</Text>
              <Text style={styles.methodSub}>Verve, Mastercard & Visa NGN cards</Text>
            </View>
            {paymentMethod === 'card' && (
              <CheckCircle2 size={18} color={Theme.neonCyan} />
            )}
          </TouchableOpacity>

          {paymentMethod === 'transfer' && (
            <View style={styles.virtualAccountBox}>
              <View style={styles.rowBetween}>
                <Text style={styles.vaLabel}>DEDICATED VIRTUAL ACCOUNT</Text>
                <Copy size={13} color={Theme.neonCyan} />
              </View>
              <Text style={styles.vaNumber}>9940281745 • Paystack-Titan</Text>
              <Text style={styles.vaSub}>
                Send exact NGN amount from any Nigerian bank app matching your NIN name.
              </Text>
            </View>
          )}
        </View>

        <View style={styles.infoBanner}>
          <ShieldCheck size={16} color={Theme.neonCyan} />
          <Text style={styles.infoText}>
            Purchased {selectedCoin} settles directly into your non-custodial Passkey wallet.
          </Text>
        </View>

        <TouchableOpacity
          style={styles.ctaBtn}
          onPress={handleConfirmPurchase}
          disabled={submitting}
        >
          <PlusCircle size={18} color={Theme.darkTextOnNeon} />
          <Text style={styles.ctaText}>
            {submitting
              ? 'Creating Order...'
              : `Buy ${formattedCrypto} ${selectedCoin} for ₦${numericNgn.toLocaleString('en-NG')}`}
          </Text>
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
  sectionLabel: {
    color: Theme.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  chipActive: { backgroundColor: '#07291E', borderColor: Theme.neonGreen },
  chipText: { color: Theme.textSecondary, fontSize: 13, fontWeight: '800' },
  chipTextActive: { color: Theme.neonGreen },
  card: {
    backgroundColor: Theme.card,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 16,
  },
  label: {
    color: Theme.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  ngnInputRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  currencyPrefix: { color: Theme.neonGreen, fontSize: 28, fontWeight: '900' },
  amountInput: {
    flex: 1,
    color: Theme.textPrimary,
    fontSize: 30,
    fontWeight: '900',
  },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  presetChipActive: { backgroundColor: '#071F29', borderColor: Theme.neonCyan },
  presetText: { color: Theme.textSecondary, fontSize: 11, fontWeight: '700' },
  presetTextActive: { color: Theme.neonCyan, fontWeight: '800' },
  receiveSummary: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: Theme.border,
  },
  receiveLabel: {
    color: Theme.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  receiveCrypto: {
    color: Theme.neonGreen,
    fontSize: 22,
    fontWeight: '900',
    marginTop: 4,
  },
  receiveMeta: { color: Theme.textSecondary, fontSize: 12, marginTop: 4, lineHeight: 17 },
  methodOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: 14,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  methodOptionActive: {
    backgroundColor: '#07291E',
    borderColor: Theme.neonGreen,
  },
  methodTitle: { color: Theme.textPrimary, fontSize: 13, fontWeight: '800' },
  methodSub: { color: Theme.textSecondary, fontSize: 11, marginTop: 2 },
  virtualAccountBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  vaLabel: { color: Theme.neonCyan, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  vaNumber: { color: Theme.textPrimary, fontSize: 14, fontWeight: '900', marginTop: 4 },
  vaSub: { color: Theme.textSecondary, fontSize: 11, marginTop: 4, lineHeight: 16 },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    borderRadius: 14,
    padding: 12,
    marginBottom: 18,
  },
  infoText: { color: Theme.textPrimary, fontSize: 12, flex: 1, lineHeight: 17 },
  ctaBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Theme.neonGreen,
    paddingVertical: 16,
    borderRadius: 16,
  },
  ctaText: { color: Theme.darkTextOnNeon, fontSize: 14, fontWeight: '900' },
});
