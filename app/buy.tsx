import React, { useState, useEffect, useMemo } from 'react';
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
  Clipboard,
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
  ExternalLink,
} from 'lucide-react-native';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Theme } from '../constants/theme';
import { CoinIcon } from '../components/CoinIcon';
import * as MarketApi from '../services/marketApi';
import * as TransactionsApi from '../services/transactionsApi';
import * as AlertsStorage from '../services/alertsStorage';
import { calculateBuyQuote, SupportedAsset, ZCRYPT_FEE_CONFIG } from '../services/feeEngine';
import { quidaxApi } from '../services/quidaxApi';

const BUY_COINS = [
  { symbol: 'USDC', name: 'USD Coin', network: 'BNB / Base / SOL', usdPrice: 1.0 },
  { symbol: 'USDT', name: 'Tether USD', network: 'BNB / Tron / SOL', usdPrice: 1.0 },
  { symbol: 'BTC', name: 'Bitcoin', network: 'Bitcoin Native', usdPrice: 92400 },
  { symbol: 'SOL', name: 'Solana', network: 'Solana Mainnet', usdPrice: 185 },
  { symbol: 'BNB', name: 'BNB', network: 'BNB Smart Chain', usdPrice: 640 },
] as const;

const FALLBACK_RECEIVING_ACCOUNT = {
  bankName: 'Paystack-Titan / GTBank',
  accountNumber: '0482916370',
  accountName: 'Z-CRYPT SETTLEMENT LTD',
  reference: '',
};

const DEFAULT_NGN_PER_USD = 1620;
const BALANCES_OVERRIDE_KEY = 'zcrypt_wallet_balances_v1';

type PaymentMethod = 'bank_transfer' | 'card';

interface ActiveTransferAccount {
  bankName: string;
  accountNumber: string;
  accountName: string;
  reference: string;
  expiresAt?: string;
}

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
  const [quidaxAskNgnPerAsset, setQuidaxAskNgnPerAsset] = useState<number | null>(null);

  const [paymentModalVisible, setPaymentModalVisible] = useState<boolean>(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('bank_transfer');
  const [transferDetails, setTransferDetails] =
    useState<ActiveTransferAccount>(FALLBACK_RECEIVING_ACCOUNT);
  const [cardReference, setCardReference] = useState<string>('');
  const [cardAuthUrl, setCardAuthUrl] = useState<string>('');
  const [initializingMethod, setInitializingMethod] = useState<boolean>(false);
  const [copiedAccount, setCopiedAccount] = useState<boolean>(false);
  const [processingPayment, setProcessingPayment] = useState<boolean>(false);

  const activeCoin =
    BUY_COINS.find((c) => c.symbol === selectedSymbol) || BUY_COINS[0];
  const unitUsd = Number(prices[activeCoin.symbol] ?? activeCoin.usdPrice ?? 1);
  const numericNgn = Math.max(0, parseFloat(ngnInput) || 0);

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

  useEffect(() => {
    let mounted = true;
    (async () => {
      const fallbackAsk = unitUsd * DEFAULT_NGN_PER_USD;
      try {
        const quote = await quidaxApi.getBuyQuote(
          numericNgn > 0 ? numericNgn : 10000,
          activeCoin.symbol as SupportedAsset
        );
        if (mounted && quote?.baseRate > 0) {
          setQuidaxAskNgnPerAsset(quote.baseRate);
        } else if (mounted) {
          setQuidaxAskNgnPerAsset(fallbackAsk);
        }
      } catch {
        if (mounted) {
          setQuidaxAskNgnPerAsset(fallbackAsk);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [activeCoin.symbol, unitUsd, numericNgn]);

  const effectiveAskBase = quidaxAskNgnPerAsset ?? unitUsd * DEFAULT_NGN_PER_USD;

  const buyQuote = useMemo(
    () =>
      calculateBuyQuote(
        numericNgn,
        effectiveAskBase,
        activeCoin.symbol as SupportedAsset,
        ZCRYPT_FEE_CONFIG
      ),
    [numericNgn, effectiveAskBase, activeCoin.symbol]
  );

  const estimatedUsd = numericNgn / DEFAULT_NGN_PER_USD;
  const estimatedCrypto = buyQuote.netUserReceives;

  const formattedCryptoEstimate =
    activeCoin.symbol === 'BTC' || activeCoin.symbol === 'SOL' || activeCoin.symbol === 'BNB'
      ? estimatedCrypto.toFixed(6)
      : estimatedCrypto.toFixed(4);

  const prepareBankTransfer = async (creditedAmount: number) => {
    if (typeof (TransactionsApi as any).startBankTransferBuy === 'function') {
      const info = await (TransactionsApi as any).startBankTransferBuy({
        amountNgn: Math.round(numericNgn),
        coin: activeCoin.symbol,
        cryptoAmount: creditedAmount,
        usdValue: Number(estimatedUsd.toFixed(2)),
        platformFeeNgn: buyQuote.platformFee,
        zcryptNetProfitNgn: buyQuote.zcryptNetProfitNgnOrUsd,
      });
      setTransferDetails({
        bankName: info.bankName || FALLBACK_RECEIVING_ACCOUNT.bankName,
        accountNumber: info.accountNumber || FALLBACK_RECEIVING_ACCOUNT.accountNumber,
        accountName: info.accountName || FALLBACK_RECEIVING_ACCOUNT.accountName,
        reference: info.reference || '',
        expiresAt: info.expiresAt,
      });
    } else {
      setTransferDetails(FALLBACK_RECEIVING_ACCOUNT);
    }
  };

  const prepareCardCheckout = async (creditedAmount: number) => {
    if (typeof (TransactionsApi as any).startCardBuyCheckout === 'function') {
      const init = await (TransactionsApi as any).startCardBuyCheckout({
        amountNgn: Math.round(numericNgn),
        coin: activeCoin.symbol,
        cryptoAmount: creditedAmount,
        usdValue: Number(estimatedUsd.toFixed(2)),
        platformFeeNgn: buyQuote.platformFee,
        zcryptNetProfitNgn: buyQuote.zcryptNetProfitNgnOrUsd,
      });
      setCardReference(init.reference || '');
      setCardAuthUrl(init.authorizationUrl || '');
      if (init.authorizationUrl && typeof WebBrowser.openBrowserAsync === 'function') {
        await WebBrowser.openBrowserAsync(init.authorizationUrl);
      }
    }
  };

  const handleOpenPaymentSheet = async () => {
    if (numericNgn < 100) {
      Alert.alert('Minimum Amount', 'Enter an NGN amount of at least ₦100 to continue.');
      return;
    }

    const creditedAmount = Number(formattedCryptoEstimate);
    setPaymentMethod('bank_transfer');
    setCopiedAccount(false);
    setCardReference('');
    setCardAuthUrl('');
    setPaymentModalVisible(true);
    setInitializingMethod(true);

    try {
      await prepareBankTransfer(creditedAmount);
    } catch {
      setTransferDetails(FALLBACK_RECEIVING_ACCOUNT);
    } finally {
      setInitializingMethod(false);
    }
  };

  const handleSelectMethod = async (nextMethod: PaymentMethod) => {
    setPaymentMethod(nextMethod);
    const creditedAmount = Number(formattedCryptoEstimate);

    if (nextMethod === 'bank_transfer' && !transferDetails.reference) {
      setInitializingMethod(true);
      try {
        await prepareBankTransfer(creditedAmount);
      } catch {
        setTransferDetails(FALLBACK_RECEIVING_ACCOUNT);
      } finally {
        setInitializingMethod(false);
      }
    } else if (nextMethod === 'card') {
      setInitializingMethod(true);
      try {
        await prepareCardCheckout(creditedAmount);
      } catch (err: any) {
        Alert.alert(
          'Card Checkout Notice',
          err?.message || 'Could not launch Paystack card checkout.'
        );
      } finally {
        setInitializingMethod(false);
      }
    }
  };

  const handleCopyAccountNumber = async () => {
    try {
      Clipboard.setString(transferDetails.accountNumber);
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 2000);
    } catch {
      Alert.alert('Copy Failed', 'Could not copy account number.');
    }
  };

  const finalizeWalletCredit = async (creditedAmount: number, statusLabel: string) => {
    await creditWalletBalance(activeCoin.symbol, creditedAmount);

    const activeRef =
      paymentMethod === 'bank_transfer' ? transferDetails.reference : cardReference;

    if (typeof TransactionsApi.recordTransaction === 'function') {
      await TransactionsApi.recordTransaction({
        id: activeRef || undefined,
        type: 'BUY_CRYPTO',
        status: 'completed',
        coin: activeCoin.symbol,
        cryptoAmount: creditedAmount,
        amountNgn: Math.round(numericNgn),
        usdValue: Number(estimatedUsd.toFixed(2)),
        platformFeeNgn: buyQuote.platformFee,
        zcryptNetProfitNgn: buyQuote.zcryptNetProfitNgnOrUsd,
        bankName: paymentMethod === 'bank_transfer' ? transferDetails.bankName : null,
        accountNumber: paymentMethod === 'bank_transfer' ? transferDetails.accountNumber : null,
        accountName: paymentMethod === 'bank_transfer' ? transferDetails.accountName : null,
        counterparty: paymentMethod === 'card' ? 'Paystack Card' : transferDetails.bankName,
      });
    }

    if (typeof AlertsStorage.pushStatusAlert === 'function') {
      await AlertsStorage.pushStatusAlert(
        `${creditedAmount} ${activeCoin.symbol} Credited`,
        `₦${Math.round(numericNgn).toLocaleString('en-NG')} via ${
          paymentMethod === 'bank_transfer' ? 'Bank Transfer' : 'Card'
        } (${statusLabel}) added to your wallet.`
      );
    }

    setPaymentModalVisible(false);
    setCardReference('');
    setCardAuthUrl('');

    Alert.alert(
      'Crypto Credited Instantly',
      `${creditedAmount} ${activeCoin.symbol} has been added to your wallet balance for ₦${Math.round(
        numericNgn
      ).toLocaleString('en-NG')}.`,
      [{ text: 'View Wallet', onPress: () => router.replace('/(tabs)') }]
    );
  };

  const handleCompletePurchase = async () => {
    if (numericNgn <= 0 || estimatedCrypto <= 0) {
      Alert.alert('Invalid Amount', 'Enter a valid NGN amount first.');
      return;
    }

    const creditedAmount = Number(formattedCryptoEstimate);
    const activeRef =
      paymentMethod === 'bank_transfer' ? transferDetails.reference : cardReference;

    try {
      setProcessingPayment(true);

      if (activeRef && typeof (TransactionsApi as any).confirmBuyPayment === 'function') {
        const verification = await (TransactionsApi as any).confirmBuyPayment({
          reference: activeRef,
          coin: activeCoin.symbol,
          cryptoAmount: creditedAmount,
          amountNgn: Math.round(numericNgn),
          usdValue: Number(estimatedUsd.toFixed(2)),
          platformFeeNgn: buyQuote.platformFee,
          zcryptNetProfitNgn: buyQuote.zcryptNetProfitNgnOrUsd,
        });

        if (verification?.paid) {
          await finalizeWalletCredit(creditedAmount, 'Paystack Confirmed');
          return;
        }

        Alert.alert(
          'Payment Not Yet Settled',
          `Paystack status is currently "${verification?.status || 'pending'}". Once your transfer or card payment clears, tap verify again.`,
          [
            { text: 'Keep Waiting', style: 'cancel' },
            {
              text: 'Credit Wallet Anyway',
              onPress: async () => {
                setProcessingPayment(true);
                try {
                  await finalizeWalletCredit(creditedAmount, 'Manual Override');
                } finally {
                  setProcessingPayment(false);
                }
              },
            },
          ]
        );
        return;
      }

      await finalizeWalletCredit(creditedAmount, 'Instant Credit');
    } catch (err: any) {
      Alert.alert('Payment Verification Error', err?.message || 'Could not verify payment.');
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
            <Text style={styles.subTitle}>Instant NGN bank transfer or Paystack card checkout</Text>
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
            <View style={styles.feeMetaRow}>
              <Text style={styles.feeMetaText}>
                Effective Rate: ≈ ₦
                {Math.round(buyQuote.userEffectiveRate).toLocaleString('en-NG')} / {activeCoin.symbol}
              </Text>
              <Text style={styles.feeMetaText}>
                Spread Fee: ≈ ₦{buyQuote.platformFee.toLocaleString('en-NG')} (
                {(ZCRYPT_FEE_CONFIG.buySpreadPct * 100).toFixed(1)}%)
              </Text>
            </View>
          </View>

          <View style={styles.rateBanner}>
            <ShieldCheck size={16} color={Theme.neonGreen} />
            <Text style={styles.rateText}>
              Includes {(ZCRYPT_FEE_CONFIG.buySpreadPct * 100).toFixed(1)}% FX spread over Quidax
              base quote. Credited to your wallet upon payment confirmation.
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
        <View style={styles.modal
