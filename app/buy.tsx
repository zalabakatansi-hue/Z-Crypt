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
  ActivityIndicator,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  PlusCircle,
  Building2,
  CreditCard,
  Smartphone,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
} from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Theme } from '../constants/theme';
import { fetchLiveMarketPrices } from '../services/marketApi';
import { getStoredPasskeyWallet } from '../services/passkeyWallet';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://z-crypt-server.onrender.com';
const COINS = ['USDC', 'USDT', 'BTC', 'SOL', 'BNB'] as const;
const PRESET_NGN = [10000, 25000, 50000, 100000];

export default function BuyCryptoScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ coin?: string }>();
  const initialCoin = COINS.includes((params.coin as any) || '')
    ? (params.coin as (typeof COINS)[number])
    : 'USDC';

  const [selectedCoin, setSelectedCoin] = useState<(typeof COINS)[number]>(initialCoin);
  const [ngnAmount, setNgnAmount] = useState('25000');
  const [email, setEmail] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'transfer' | 'card' | 'ussd'>('transfer');
  const [ngnRate, setNgnRate] = useState(1620);
  const [pricesUsd, setPricesUsd] = useState<Record<string, number>>({
    USDC: 1,
    USDT: 1,
    BTC: 92400,
    SOL: 185,
    BNB: 640,
  });
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [activeOrder, setActiveOrder] = useState<any | null>(null);

  useEffect(() => {
    fetchLiveMarketPrices().then((live) => {
      if (live.ngnPerUsd > 0) setNgnRate(live.ngnPerUsd);
      setPricesUsd((prev) => ({
        ...prev,
        BTC: live.btcUsd || prev.BTC,
        SOL: live.solUsd || prev.SOL,
        BNB: live.bnbUsd || prev.BNB,
      }));
    });
  }, []);

  const numericNgn = Number(ngnAmount.replace(/[^0-9.]/g, '')) || 0;
  const usdEquivalent = numericNgn / ngnRate;
  const cryptoAmount = usdEquivalent / (pricesUsd[selectedCoin] || 1);

  const handleCreateBuyOrder = async () => {
    if (numericNgn < 1000) {
      Alert.alert('Minimum Amount', 'Enter at least ₦1,000 NGN.');
      return;
    }

    setLoading(true);
    try {
      const wallet = await getStoredPasskeyWallet();
      const res = await fetch(`${API_BASE}/api/onramp/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          coin: selectedCoin,
          amountNgn: numericNgn,
          paymentMethod,
          email: email.trim() || 'user@zcrypt.app',
          walletAddress: wallet?.addresses?.evm || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not create buy order.');
      }

      setActiveOrder(data.order);

      if (data.order?.authorizationUrl) {
        await Linking.openURL(data.order.authorizationUrl);
      } else {
        Alert.alert(
          'NGN Payment Ready',
          `Reference: ${data.order.id}\nTransfer ₦${numericNgn.toLocaleString('en-NG')} to ${data.order.virtualAccount.bankName} (${data.order.virtualAccount.accountNumber}), then tap Verify Payment.`
        );
      }
    } catch (err: any) {
      Alert.alert('Order Failed', err?.message || 'Unable to connect to payment gateway.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyPayment = async () => {
    if (!activeOrder?.id) return;
    setVerifying(true);
    try {
      const res = await fetch(`${API_BASE}/api/onramp/verify/${encodeURIComponent(activeOrder.id)}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not verify payment yet.');
      }

      if (data.verified) {
        setActiveOrder(data.order);
        Alert.alert(
          'Payment Confirmed',
          `₦${Number(data.order.amountNgn).toLocaleString('en-NG')} verified! ${cryptoAmount.toFixed(
            selectedCoin === 'BTC' ? 6 : 2
          )} ${selectedCoin} credited to your Z-Crypt wallet.`,
          [{ text: 'View History', onPress: () => router.push('/transactions') }]
        );
      } else {
        Alert.alert(
          'Awaiting Payment',
          `Gateway status: ${data.gatewayStatus || 'pending'}. Complete payment in Paystack and tap Verify again.`
        );
      }
    } catch (err: any) {
      Alert.alert('Verification Error', err?.message || 'Could not verify payment.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <ArrowLeft size={22} color={Theme.textPrimary} />
          <Text style={styles.headerTitle}>Buy Crypto with NGN</Text>
        </TouchableOpacity>

        <View style={styles.card}>
          <Text style={styles.label}>SELECT ASSET</Text>
          <View style={styles.coinRow}>
            {COINS.map((coin) => {
              const active = selectedCoin === coin;
              return (
                <TouchableOpacity
                  key={coin}
                  style={[styles.coinChip, active && styles.coinChipActive]}
                  onPress={() => setSelectedCoin(coin)}
                >
                  <Text style={[styles.coinText, active && styles.coinTextActive]}>{coin}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.label}>AMOUNT IN NIGERIAN NAIRA (NGN)</Text>
          <View style={styles.inputRow}>
            <Text style={styles.currencyPrefix}>₦</Text>
            <TextInput
              style={styles.amountInput}
              value={ngnAmount}
              onChangeText={setNgnAmount}
              keyboardType="numeric"
              placeholder="25000"
              placeholderTextColor={Theme.textSecondary}
            />
          </View>

          <View style={styles.presetRow}>
            {PRESET_NGN.map((amt) => (
              <TouchableOpacity
                key={amt}
                style={styles.presetChip}
                onPress={() => setNgnAmount(String(amt))}
              >
                <Text style={styles.presetText}>₦{(amt / 1000).toFixed(0)}k</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>RECEIPT EMAIL (FOR PAYSTACK CHECKOUT)</Text>
          <TextInput
            style={styles.emailInput}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            placeholder="you@example.com"
            placeholderTextColor={Theme.textSecondary}
          />

          <View style={styles.quoteBox}>
            <Text style={styles.quoteLabel}>Estimated {selectedCoin} You Receive</Text>
            <Text style={styles.quoteValue}>
              {cryptoAmount.toFixed(selectedCoin === 'BTC' ? 6 : 4)} {selectedCoin}
            </Text>
            <Text style={styles.quoteRate}>
              Rate: ₦{ngnRate.toLocaleString('en-NG')} / $1 USD • Instant Non-Custodial Delivery
            </Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>NGN PAYMENT METHOD</Text>

          <TouchableOpacity
            style={[styles.methodRow, paymentMethod === 'transfer' && styles.methodRowActive]}
            onPress={() => setPaymentMethod('transfer')}
          >
            <Building2 size={18} color={Theme.neonGreen} />
            <View style={{ flex: 1 }}>
              <Text style={styles.methodTitle}>Instant Bank Transfer (NIP)</Text>
              <Text style={styles.methodSub}>Pay via Paystack virtual bank transfer</Text>
            </View>
            {paymentMethod === 'transfer' && <CheckCircle2 size={18} color={Theme.neonGreen} />}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.methodRow, paymentMethod === 'card' && styles.methodRowActive]}
            onPress={() => setPaymentMethod('card')}
          >
            <CreditCard size={18} color={Theme.neonCyan} />
            <View style={{ flex: 1 }}>
              <Text style={styles.methodTitle}>Nigerian Naira Debit Card</Text>
              <Text style={styles.methodSub}>Verve, Mastercard, or Visa (3DS Secure)</Text>
            </View>
            {paymentMethod === 'card' && <CheckCircle2 size={18} color={Theme.neonGreen} />}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.methodRow, paymentMethod === 'ussd' && styles.methodRowActive]}
            onPress={() => setPaymentMethod('ussd')}
          >
            <Smartphone size={18} color={Theme.neonGreen} />
            <View style={{ flex: 1 }}>
              <Text style={styles.methodTitle}>Bank USSD (*737#, *901#, *919#)</Text>
              <Text style={styles.methodSub}>Authorize directly from your phone dialer</Text>
            </View>
            {paymentMethod === 'ussd' && <CheckCircle2 size={18} color={Theme.neonGreen} />}
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.primaryBtn, loading && { opacity: 0.65 }]}
          disabled={loading}
          onPress={handleCreateBuyOrder}
        >
          {loading ? (
            <ActivityIndicator color={Theme.darkTextOnNeon} />
          ) : (
            <>
              <PlusCircle size={18} color={Theme.darkTextOnNeon} />
              <Text style={styles.primaryBtnText}>
                Pay ₦{numericNgn.toLocaleString('en-NG')} for {selectedCoin}
              </Text>
            </>
          )}
        </TouchableOpacity>

        {activeOrder && (
          <View style={styles.orderCard}>
            <Text style={styles.orderTitle}>Active Order: {activeOrder.id}</Text>
            <Text style={styles.orderSub}>
              Status: {activeOrder.status === 'completed' ? 'Completed' : 'Pending Payment'}
            </Text>

            {activeOrder.authorizationUrl ? (
              <TouchableOpacity
                style={styles.checkoutLinkBtn}
                onPress={() => Linking.openURL(activeOrder.authorizationUrl)}
              >
                <ExternalLink size={15} color={Theme.neonCyan} />
                <Text style={styles.checkoutLinkText}>Re-Open Paystack Checkout</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.vaDetails}>
                {activeOrder.virtualAccount?.bankName} • {activeOrder.virtualAccount?.accountNumber}
              </Text>
            )}

            <TouchableOpacity
              style={[styles.verifyBtn, verifying && { opacity: 0.65 }]}
              disabled={verifying}
              onPress={handleVerifyPayment}
            >
              {verifying ? (
                <ActivityIndicator color={Theme.neonGreen} />
              ) : (
                <>
                  <RefreshCw size={15} color={Theme.neonGreen} />
                  <Text style={styles.verifyBtnText}>Verify Payment & Credit Wallet</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}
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
  label: { color: Theme.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.7, marginBottom: 10 },
  coinRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
  coinChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  coinChipActive: { backgroundColor: '#07291E', borderColor: Theme.neonGreen },
  coinText: { color: Theme.textSecondary, fontSize: 13, fontWeight: '800' },
  coinTextActive: { color: Theme.neonGreen },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.cardElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Theme.border,
    paddingHorizontal: 14,
  },
  currencyPrefix: { color: Theme.neonGreen, fontSize: 22, fontWeight: '900', marginRight: 6 },
  amountInput: { flex: 1, color: Theme.textPrimary, fontSize: 24, fontWeight: '900', paddingVertical: 12 },
  presetRow: { flexDirection: 'row', gap: 8, marginTop: 10, marginBottom: 16 },
  presetChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
    alignItems: 'center',
  },
  presetText: { color: Theme.neonCyan, fontSize: 12, fontWeight: '800' },
  emailInput: {
    backgroundColor: Theme.cardElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.border,
    color: Theme.textPrimary,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    marginBottom: 14,
  },
  quoteBox: {
    backgroundColor: '#071F29',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: Theme.neonCyan,
  },
  quoteLabel: { color: Theme.textSecondary, fontSize: 12, fontWeight: '700' },
  quoteValue: { color: Theme.neonGreen, fontSize: 22, fontWeight: '900', marginTop: 4 },
  quoteRate: { color: Theme.neonCyan, fontSize: 11, marginTop: 4 },
  methodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: 14,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 10,
  },
  methodRowActive: { borderColor: Theme.neonGreen, backgroundColor: '#07291E' },
  methodTitle: { color: Theme.textPrimary, fontSize: 14, fontWeight: '800' },
  methodSub: { color: Theme.textSecondary, fontSize: 11, marginTop: 2 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.neonGreen,
    paddingVertical: 15,
    borderRadius: 16,
  },
  primaryBtnText: { color: Theme.darkTextOnNeon, fontSize: 15, fontWeight: '900' },
  orderCard: {
    marginTop: 16,
    backgroundColor: Theme.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.neonCyan,
  },
  orderTitle: { color: Theme.textPrimary, fontSize: 14, fontWeight: '800' },
  orderSub: { color: Theme.neonCyan, fontSize: 12, fontWeight: '700', marginTop: 4 },
  vaDetails: { color: Theme.textSecondary, fontSize: 12, marginTop: 8 },
  checkoutLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
  },
  checkoutLinkText: { color: Theme.neonCyan, fontSize: 12, fontWeight: '800' },
  verifyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#07291E',
    borderWidth: 1,
    borderColor: Theme.neonGreen,
  },
  verifyBtnText: { color: Theme.neonGreen, fontSize: 13, fontWeight: '900' },
});
