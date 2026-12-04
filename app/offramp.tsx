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
import { Landmark, ArrowLeft, CheckCircle2 } from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Theme } from '../constants/theme';
import { CoinIcon } from '../components/CoinIcon';
import * as MarketApi from '../services/marketApi';
import * as TransactionsApi from '../services/transactionsApi';
import * as AlertsStorage from '../services/alertsStorage';

const SELL_COINS = [
  { symbol: 'USDT', name: 'Tether USD', network: 'BNB / Tron / SOL', usdPrice: 1.0 },
  { symbol: 'USDC', name: 'USD Coin', network: 'BNB / Base / SOL', usdPrice: 1.0 },
  { symbol: 'BTC', name: 'Bitcoin', network: 'Bitcoin Native', usdPrice: 92400 },
  { symbol: 'SOL', name: 'Solana', network: 'Solana Mainnet', usdPrice: 185 },
  { symbol: 'BNB', name: 'BNB', network: 'BNB Smart Chain', usdPrice: 640 },
] as const;

const POPULAR_BANKS = [
  'GTBank',
  'Access Bank',
  'OPay',
  'Kuda',
  'Zenith Bank',
  'FirstBank',
] as const;

const BANK_OPTIONS = [...POPULAR_BANKS, 'Other'] as const;

const DEFAULT_NGN_PER_USD = 1620;

export default function OfframpSellScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ coin?: string }>();

  const initialCoin =
    SELL_COINS.find((c) => c.symbol === String(params?.coin || '').toUpperCase())?.symbol ||
    'USDT';

  const [selectedSymbol, setSelectedSymbol] = useState<string>(initialCoin);
  const [amount, setAmount] = useState<string>('0');
  const [selectedBank, setSelectedBank] = useState<string>('GTBank');
  const [customBankName, setCustomBankName] = useState<string>('');
  const [accountNumber, setAccountNumber] = useState<string>('');
  const [accountName, setAccountName] = useState<string>('');
  const [prices, setPrices] = useState<Record<string, number>>({
    USDT: 1.0,
    USDC: 1.0,
    BTC: 92400,
    SOL: 185,
    BNB: 640,
  });
  const [submitting, setSubmitting] = useState(false);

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
    SELL_COINS.find((c) => c.symbol === selectedSymbol) || SELL_COINS[0];
  const unitUsd = Number(prices[activeCoin.symbol] ?? activeCoin.usdPrice ?? 0);
  const numericAmount = Math.max(0, parseFloat(amount) || 0);
  const estimatedUsd = numericAmount * unitUsd;
  const estimatedNgn = estimatedUsd * DEFAULT_NGN_PER_USD;

  const isOtherBank = selectedBank === 'Other';
  const resolvedBankName = isOtherBank ? customBankName.trim() : selectedBank;

  const handleSelectBank = (bank: string) => {
    setSelectedBank(bank);
    if (bank !== 'Other') {
      setCustomBankName('');
    }
  };

  const handleSubmitSell = async () => {
    if (numericAmount <= 0) {
      Alert.alert('Enter Amount', `Enter a ${activeCoin.symbol} amount greater than 0 to sell.`);
      return;
    }
    if (!resolvedBankName) {
      Alert.alert(
        'Bank Name Required',
        isOtherBank ? 'Type your bank name to continue.' : 'Select a bank to continue.'
      );
      return;
    }
    if (accountNumber.trim().length < 10) {
      Alert.alert('Account Number', 'Enter a valid 10-digit Nigerian bank account number.');
      return;
    }

    try {
      setSubmitting(true);
      if (typeof TransactionsApi.recordTransaction === 'function') {
        await TransactionsApi.recordTransaction({
          type: 'SELL_CRYPTO',
          status: 'pending_payment',
          coin: activeCoin.symbol,
          cryptoAmount: numericAmount,
          amountNgn: Math.round(estimatedNgn),
        });
      }
      if (typeof AlertsStorage.pushStatusAlert === 'function') {
        await AlertsStorage.pushStatusAlert(
          `Sell ${activeCoin.symbol} Order Created`,
          `Estimated payout: ₦${Math.round(estimatedNgn).toLocaleString('en-NG')} to ${resolvedBankName}`
        );
      }

      Alert.alert(
        'Sell Order Created',
        `Selling ${numericAmount} ${activeCoin.symbol} (~₦${Math.round(
          estimatedNgn
        ).toLocaleString('en-NG')}) to ${resolvedBankName} (${accountNumber.trim()}).`,
        [{ text: 'Done', onPress: () => router.back() }]
      );
    } catch (err: any) {
      Alert.alert('Could Not Create Order', err?.message || 'Please try again.');
    } finally {
      setSubmitting(false);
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
            <Text style={styles.headerTitle}>Sell Crypto for NGN</Text>
            <Text style={styles.subTitle}>Instant Naira bank payout quote</Text>
          </View>
        </View>

        <View style={styles.card}>
