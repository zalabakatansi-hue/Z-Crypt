import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  Modal,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Landmark,
  CreditCard,
  Copy,
  CheckCircle2,
  ShieldCheck,
  X,
  PlusCircle,
} from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';
import * as SecureStore from 'expo-secure-store';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Theme } from '../constants/theme';
import { CoinIcon } from '../components/CoinIcon';
import * as MarketApi from '../services/marketApi';
import * as TransactionsApi from '../services/transactionsApi';
import * as AlertsStorage from '../services/alertsStorage';

const BUY_COINS = [
  { symbol: 'USDC', name: 'USD Coin', network: 'BNB / Base / SOL', usdPrice: 1.0 },
  { symbol: 'USDT', name: 'Tether USD', network: 'BNB / Tron / SOL', usdPrice: 1.0 },
  { symbol: 'BTC', name: 'Bitcoin', network: 'Bitcoin Native', usdPrice: 92400 },
  { symbol: 'SOL', name: 'Solana', network: 'Solana Mainnet', usdPrice: 185 },
  { symbol: 'BNB', name: 'BNB', network: 'BNB Smart Chain', usdPrice: 640 },
] as const;

const NIGERIAN_RECEIVING_ACCOUNT = {
  bankName: 'GTBank (Guaranty Trust Bank)',
  accountNumber: '0482916370',
  accountName: 'Z-CRYPT SETTLEMENT LTD',
};

const DEFAULT_NGN_PER_USD = 1620;
const BALANCES_OVERRIDE_KEY = 'zcrypt_wallet_balances_v1';

type PaymentMethod = 'bank_transfer' | 'card';

async function creditWalletBalance(symbol: string, amountToAdd: number): Promise<void> {
  if (!Number.isFinite(amountToAdd) || amountToAdd <= 0) return;
  try {
    let currentMap: Record<string, number> = {};
    if (typeof SecureStore.getItemAsync === 'function') {
      const raw = await SecureStore.getItemAsync(BALANCES_OVERRIDE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          currentMap = parsed;
        }
      }
    }
    const existing = Number(currentMap[symbol] ?? 0) || 0;
    const nextValue = Number((existing + amountToAdd).toFixed(6));
    currentMap[symbol] = nextValue;

    if (typeof SecureStore.setItemAsync === 'function') {
      await SecureStore.setItemAsync(BALANCES_OVERRIDE_KEY, JSON.stringify(currentMap));
    }
  } catch {
    // Ignore storage write error
  }
}

export default function BuyCryptoScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ coin?: string }>();

  const initialCoin =
    BUY_COINS.find((c) => c.symbol === String(params?.coin || '').toUpperCase())?.symbol ||
    'USDC';

  const [selectedSymbol, setSelectedSymbol] = useState<string>(initialCoin);
  const [ngnInput, setNgnInput] = useState<string>('50000');
  const [prices, setPrices] = useState<Record<string, number>>({
    USDC: 1.0,
    USDT: 1.0,
    BTC: 92400,
    SOL: 185,
    BNB: 640,
  });

  const [paymentModalVisible, setPaymentModalVisible] = useState<boolean>(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('bank_transfer');
  const [cardNumber, setCardNumber] = useState<string>('');
  const [cardExpiry, setCardExpiry] = useState<string>('');
  const [cardCvv, setCardCvv] = useState<string>('');
  const [copiedAccount, setCopiedAccount] = useState<boolean>(false);
  const [processingPayment, setProcessingPayment] = useState<boolean>(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        if (typeof MarketApi.fetchLiveMarketPrices === 'function') {
          const live = await MarketApi.fetchLiveMarketPrices();
          if (mounted && live) {
            setPrices((prev) => ({
              ...prev,
              BTC: Number(live.btcUsd) > 0 ? Number(live.btcUsd) : prev.BTC,
              SOL: Number(live.solUsd) > 0 ? Number(live.solUsd) : prev.SOL,
              BNB: Number(live.bnbUsd) > 0 ? Number(live.bnbUsd) : prev.BNB,
            }));
          }
        }
      } catch {
        // Keep fallback prices
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const activeCoin =
    BUY_COINS.find((c) => c.symbol === selectedSymbol) || BUY_COINS[0];
  const unitUsd = Number(prices[activeCoin.symbol] ?? activeCoin.usdPrice ?? 1);
  const numericNgn = Math.max(0, parseFloat(ngnInput) || 0);
  const estimatedUsd = numericNgn / DEFAULT_NGN_PER_USD;
  const estimatedCrypto = unitUsd > 0 ? estimatedUsd / unitUsd : 0;

  const formattedCryptoEstimate =
    activeCoin.symbol === 'BTC' || activeCoin.symbol === 'SOL' || activeCoin.symbol === 'BNB'
      ? estimatedCrypto.toFixed(6)
      : estimatedCrypto.toFixed(4);

  const handleOpenPaymentSheet = () => {
    if (numericNgn <= 0) {
      Alert.alert('Enter Amount', 'Enter an NGN amount greater than ₦0 to continue.');
      return;
    }
    setPaymentMethod('bank_transfer');
    setCopiedAccount(false);
    setPaymentModalVisible(true);
  };

  const handleCopyAccountNumber = async () => {
    try {
      if (typeof Clipboard.setStringAsync === 'function') {
        await Clipboard.setStringAsync(NIGERIAN_RECEIVING_ACCOUNT.accountNumber);
      }
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 2000);
    } catch {
      Alert.alert('Copy Failed', 'Could not copy account number.');
    }
  };

  const handleCompletePurchase = async () => {
    if (numericNgn <= 0 || estimatedCrypto <= 0) {
      Alert.alert('Invalid Amount', 'Enter a valid NGN amount first.');
      return;
    }

    if (paymentMethod === 'card') {
      const digitsOnly = cardNumber.replace(/\D/g, '');
      const cleanCvv = cardCvv.replace(/\D/g, '');
      if (digitsOnly.length < 12) {
        Alert.alert('Card Number', 'Enter a valid card number to pay by card.');
        return;
      }
      if (cardExpiry.trim().length < 4) {
        Alert.alert('Expiry Date', 'Enter card expiry (MM/YY).');
        return;
      }
      if (cleanCvv.length < 3) {
        Alert.alert('Security Code', 'Enter a valid 3 or 4 digit CVV.');
        return;
      }
    }

    const creditedAmount = Number(formattedCryptoEstimate);

    try {
      setProcessingPayment(true);
      await creditWalletBalance(activeCoin.symbol, creditedAmount);

      if (typeof TransactionsApi.recordTransaction === 'function') {
        await TransactionsApi.recordTransaction({
          type: 'BUY_CRYPTO',
          status: 'completed',
          coin: activeCoin.symbol,
          cryptoAmount: creditedAmount,
          amountNgn: Math.round(numericNgn),
        });
      }

      if (typeof AlertsStorage.pushStatusAlert === 'function') {
        await AlertsStorage.pushStatusAlert(
          `${creditedAmount} ${activeCoin.symbol} Credited`,
          `₦${Math.round(numericNgn).toLocaleString('en-NG')} via ${
            paymentMethod === 'bank_transfer' ? 'Bank Transfer' : 'Card'
          } added to your wallet.`
        );
      }

      setPaymentModalVisible(false);
      setCardNumber('');
      setCardExpiry('');
      setCardCvv('');

      Alert.alert(
        'Crypto Credited Instantly',
        `${creditedAmount} ${activeCoin.symbol} has been added to your wallet balance for ₦${Math.round(
          numericNgn
        ).toLocaleString('en-NG')}.`,
        [{ text: 'View Wallet', onPress: () => router.replace('/(tabs)') }]
      );
    } catch (err: any) {
      Alert.alert('Payment Error', err?.message || 'Could not complete purchase.');
    } finally {
      setProcessingPayment(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.headerRow}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <ArrowLeft size={20} color={Theme.textPrimary} />
          </TouchableOpacity>
          <View>
            <Text style={styles.headerTitle}>Buy Crypto</Text>
            <Text style={styles.subTitle}>Instant NGN bank transfer or card settlement</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>SELECT ASSET</Text>
          <View style={styles.chipRow}>
            {BUY_COINS.map((coin) => {
              const active = coin.symbol === activeCoin.symbol;
              return (
                <TouchableOpacity
                  key={coin.symbol}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setSelectedSymbol(coin.symbol)}
                >
                  <CoinIcon symbol={coin.symbol} size={20} />
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {coin.symbol}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.label, { marginTop: 16 }]}>AMOUNT IN NGN (₦)</Text>
          <TextInput
            style={styles.input}
            value={ngnInput}
            onChangeText={setNgnInput}
            keyboardType="decimal-pad"
            placeholder="50000"
            placeholderTextColor={Theme.textSecondary}
          />

          <View style={styles.estimateBox}>
            <View style={styles.rowGap}>
              <CoinIcon symbol={activeCoin.symbol} size={28} />
              <View>
                <Text style={styles.estimateLabel}>Estimated {activeCoin.name}</Text>
                <Text style={styles.estimateValue}>
                  ~{formattedCryptoEstimate} {activeCoin.symbol}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.rateBanner}>
            <ShieldCheck size={16} color={Theme.neonGreen} />
            <Text style={styles.rateText}>
              Rate: ≈ ₦{DEFAULT_NGN_PER_USD.toLocaleString('en-NG')} / USD. Credited to your wallet
              instantly upon payment.
            </Text>
          </View>
        </View>

        <TouchableOpacity style={styles.continueBtn} onPress={handleOpenPaymentSheet}>
          <PlusCircle size={18} color={Theme.darkTextOnNeon} />
          <Text style={styles.continueBtnText}>
            Continue with ₦{Math.round(numericNgn).toLocaleString('en-NG')}
          </Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Payment Method & Settlement Modal */}
      <Modal
        visible={paymentModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPaymentModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <View>
                <Text style={styles.modalTitle}>Choose Payment Method</Text>
                <Text style={styles.modalSub}>
                  Pay ₦{Math.round(numericNgn).toLocaleString('en-NG')} for ~{formattedCryptoEstimate}{' '}
                  {activeCoin.symbol}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setPaymentModalVisible(false)}>
                <X size={20} color={Theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={styles.methodRow}>
              <TouchableOpacity
                style={[
                  styles.methodCard,
                  paymentMethod === 'bank_transfer' && styles.methodCardActive,
                ]}
                onPress={() => setPaymentMethod('bank_transfer')}
              >
                <Landmark
                  size={18}
                  color={paymentMethod === 'bank_transfer' ? Theme.neonGreen : Theme.textSecondary}
                />
                <Text
                  style={[
                    styles.methodTitle,
                    paymentMethod === 'bank_transfer' && styles.methodTitleActive,
                  ]}
                >
                  Bank Transfer
                </Text>
                <Text style={styles.methodHint}>NGN Account</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.methodCard,
                  paymentMethod === 'card' && styles.methodCardActive,
                ]}
                onPress={() => setPaymentMethod('card')}
              >
                <CreditCard
                  size={18}
                  color={paymentMethod === 'card' ? Theme.neonCyan : Theme.textSecondary}
                />
                <Text
                  style={[
                    styles.methodTitle,
                    paymentMethod === 'card' && styles.methodTitleCyan,
                  ]}
                >
                  Pay by Card
                </Text>
                <Text style={styles.methodHint}>Instant Debit/Credit</Text>
              </TouchableOpacity>
            </View>

            {paymentMethod === 'bank_transfer' ? (
              <View style={styles.bankBox}>
                <Text style={styles.bankBoxHeader}>TRANSFER NGN TO THIS ACCOUNT</Text>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Bank Name</Text>
                  <Text style={styles.detailValue}>{NIGERIAN_RECEIVING_ACCOUNT.bankName}</Text>
                </View>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Account Number</Text>
                  <TouchableOpacity style={styles.copyRow} onPress={handleCopyAccountNumber}>
                    <Text style={styles.accountNumberText}>
                      {NIGERIAN_RECEIVING_ACCOUNT.accountNumber}
                    </Text>
                    {copiedAccount ? (
                      <CheckCircle2 size={15} color={Theme.neonGreen} />
                    ) : (
                      <Copy size={15} color={Theme.neonCyan} />
                    )}
                  </TouchableOpacity>
                </View>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Account Holder</Text>
                  <Text style={styles.detailValue}>{NIGERIAN_RECEIVING_ACCOUNT.accountName}</Text>
                </View>

                <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
                  <Text style={styles.detailLabel}>Exact Amount</Text>
                  <Text style={styles.highlightAmount}>
                    ₦{Math.round(numericNgn).toLocaleString('en-NG')}
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.cardFormBox}>
                <Text style={styles.fieldLabel}>Card Number</Text>
                <TextInput
                  style={styles.smallInput}
                  value={cardNumber}
                  onChangeText={setCardNumber}
                  keyboardType="number-pad"
                  maxLength={19}
                  placeholder="5399 •••• •••• 1234"
                  placeholderTextColor={Theme.textSecondary}
                />

                <View style={styles.cardSplitRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>Expiry (MM/YY)</Text>
                    <TextInput
                      style={styles.smallInput}
                      value={cardExpiry}
                      onChangeText={setCardExpiry}
                      keyboardType="numbers-and-punctuation"
                      maxLength={5}
                      placeholder="09/28"
                      placeholderTextColor={Theme.textSecondary}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fieldLabel}>CVV</Text>
                    <TextInput
                      style={styles.smallInput}
                      value={cardCvv}
                      onChangeText={setCardCvv}
                      keyboardType="number-pad"
                      maxLength={4}
                      placeholder="123"
                      placeholderTextColor={Theme.textSecondary}
                    />
                  </View>
                </View>
              </View>
            )}

            <TouchableOpacity
              style={[styles.confirmPayBtn, processingPayment && { opacity: 0.7 }]}
              onPress={handleCompletePurchase}
              disabled={processingPayment}
            >
              <Text style={styles.continueBtnText}>
                {processingPayment
                  ? 'Crediting Wallet...'
                  : paymentMethod === 'bank_transfer'
                  ? `Confirm Transfer & Receive ${formattedCryptoEstimate} ${activeCoin.symbol}`
                  : `Pay ₦${Math.round(numericNgn).toLocaleString('en-NG')} & Receive ${activeCoin.symbol}`}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 28 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  backBtn: {
    backgroundColor: Theme.card,
    borderWidth: 1,
    borderColor: Theme.border,
    padding: 9,
    borderRadius: 12,
  },
  headerTitle: { color: Theme.textPrimary, fontSize: 21, fontWeight: '900' },
  subTitle: { color: Theme.textSecondary, fontSize: 12, marginTop: 2 },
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
  input: {
    backgroundColor: Theme.cardElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Theme.border,
    color: Theme.textPrimary,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 22,
    fontWeight: '900',
  },
  estimateBox: {
    marginTop: 14,
    backgroundColor: Theme.cardElevated,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  estimateLabel: { color: Theme.textSecondary, fontSize: 12 },
  estimateValue: { color: Theme.textPrimary, fontSize: 18, fontWeight: '900', marginTop: 2 },
  rateBanner: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#07291E',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: Theme.neonGreen,
  },
  rateText: { flex: 1, color: Theme.textPrimary, fontSize: 12, lineHeight: 17 },
  continueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.neonGreen,
    paddingVertical: 15,
    borderRadius: 16,
  },
  continueBtnText: { color: Theme.darkTextOnNeon, fontSize: 14, fontWeight: '900' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: Theme.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  modalTitle: { color: Theme.textPrimary, fontSize: 18, fontWeight: '900' },
  modalSub: { color: Theme.neonCyan, fontSize: 12, fontWeight: '700', marginTop: 3 },
  methodRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  methodCard: {
    flex: 1,
    backgroundColor: Theme.cardElevated,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: Theme.border,
    gap: 4,
  },
  methodCardActive: {
    backgroundColor: '#07291E',
    borderColor: Theme.neonGreen,
  },
  methodTitle: { color: Theme.textPrimary, fontSize: 13, fontWeight: '800', marginTop: 2 },
  methodTitleActive: { color: Theme.neonGreen },
  methodTitleCyan: { color: Theme.neonCyan },
  methodHint: { color: Theme.textSecondary, fontSize: 11 },
  bankBox: {
    marginTop: 14,
    backgroundColor: Theme.cardElevated,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  bankBoxHeader: {
    color: Theme.neonCyan,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: Theme.border,
  },
  detailLabel: { color: Theme.textSecondary, fontSize: 12 },
  detailValue: { color: Theme.textPrimary, fontSize: 13, fontWeight: '800' },
  copyRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  accountNumberText: { color: Theme.neonGreen, fontSize: 14, fontWeight: '900', letterSpacing: 0.6 },
  highlightAmount: { color: Theme.neonGreen, fontSize: 14, fontWeight: '900' },
  cardFormBox: { marginTop: 12 },
  cardSplitRow: { flexDirection: 'row', gap: 10 },
  fieldLabel: { color: Theme.textSecondary, fontSize: 12, fontWeight: '700', marginTop: 10, marginBottom: 6 },
  smallInput: {
    backgroundColor: Theme.cardElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.border,
    color: Theme.textPrimary,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
  },
  confirmPayBtn: {
    marginTop: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Theme.neonGreen,
    paddingVertical: 15,
    borderRadius: 16,
    paddingHorizontal: 12,
  },
});
