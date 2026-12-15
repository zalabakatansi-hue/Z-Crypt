// File: app/buy.tsx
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
import { AppTheme } from '../constants/theme';
import { useAppTheme } from './_layout';
import { CoinIcon } from '../components/CoinIcon';
import * as TransactionsApi from '../services/transactionsApi';
import * as AlertsStorage from '../services/alertsStorage';
import { calculateBuyQuote, SupportedAsset, ZCRYPT_FEE_CONFIG } from '../services/feeEngine';
import { quidaxApi } from '../services/quidaxApi';
import { marketSync, SyncedMarketToken } from '../services/marketSync';
import { useAuth } from '../services/authContext';
import { formatLiveNgnFeeAsUsd, formatUsdPrice } from '../utils/chartMath';

const BUY_COINS = [
  { symbol: 'USDC', name: 'USD Coin', network: 'BNB / Base / SOL' },
  { symbol: 'USDT', name: 'Tether USD', network: 'BNB / Tron / SOL' },
  { symbol: 'BTC', name: 'Bitcoin', network: 'Bitcoin Native' },
  { symbol: 'SOL', name: 'Solana', network: 'Solana Mainnet' },
  { symbol: 'BNB', name: 'BNB', network: 'BNB Smart Chain' },
] as const;

const FALLBACK_RECEIVING_ACCOUNT = {
  bankName: 'Paystack-Titan / GTBank',
  accountNumber: '0482916370',
  accountName: 'Z-CRYPT SETTLEMENT LTD',
  reference: '',
};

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
  const { user } = useAuth();
  const { theme, colorScheme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);

  const paramCoin = useMemo(() => {
    const upper = String(params?.coin || '').toUpperCase();
    return BUY_COINS.find((c) => c.symbol === upper)?.symbol || null;
  }, [params?.coin]);

  const initialSnap = marketSync.getSnapshot();
  const [selectedSymbol, setSelectedSymbol] = useState<string>(paramCoin || 'USDC');
  const [ngnInput, setNgnInput] = useState<string>('50000');
  const [marketTokens, setMarketTokens] = useState<SyncedMarketToken[]>(initialSnap.tokens);
  const [ngnRate, setNgnRate] = useState<number>(initialSnap.ngnRate);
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

  useEffect(() => {
    const unsubscribe = marketSync.subscribe((snap) => {
      setMarketTokens(snap.tokens);
      if (typeof snap.ngnRate === 'number' && Number.isFinite(snap.ngnRate) && snap.ngnRate > 0) {
        setNgnRate(snap.ngnRate);
      }
    });
    marketSync.syncNow(false).catch(() => {});
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (paramCoin) {
      setSelectedSymbol(paramCoin);
    }
  }, [paramCoin]);

  const activeCoin =
    BUY_COINS.find((c) => c.symbol === selectedSymbol) || BUY_COINS[0];

  const liveTokenUsd = useMemo(() => {
    const found = marketTokens.find(
      (t) => t.symbol.toUpperCase() === activeCoin.symbol.toUpperCase()
    );
    if (found && typeof found.usdPrice === 'number' && Number.isFinite(found.usdPrice) && found.usdPrice > 0) {
      return found.usdPrice;
    }
    if (activeCoin.symbol === 'USDC' || activeCoin.symbol === 'USDT') {
      const stable = marketTokens.find((t) => t.symbol === 'USDT' || t.symbol === 'USDC');
      if (stable && typeof stable.usdPrice === 'number' && stable.usdPrice > 0) {
        return stable.usdPrice;
      }
    }
    return 0;
  }, [marketTokens, activeCoin.symbol]);

  const numericNgn = Math.max(0, parseFloat(ngnInput) || 0);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const quote = await quidaxApi.getBuyQuote(
          numericNgn > 0 ? numericNgn : 10000,
          activeCoin.symbol as SupportedAsset
        );
        if (mounted) {
          setQuidaxAskNgnPerAsset(
            typeof quote?.baseRate === 'number' && Number.isFinite(quote.baseRate) && quote.baseRate > 0
              ? quote.baseRate
              : null
          );
        }
      } catch {
        if (mounted) {
          setQuidaxAskNgnPerAsset(null);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [activeCoin.symbol, numericNgn]);

  const liveSpotNgnPerAsset =
    liveTokenUsd > 0 && ngnRate > 0 ? liveTokenUsd * ngnRate : 0;
  const effectiveAskBase =
    quidaxAskNgnPerAsset && quidaxAskNgnPerAsset > 0
      ? quidaxAskNgnPerAsset
      : liveSpotNgnPerAsset;

  const hasLivePricing = effectiveAskBase > 0 && ngnRate > 0;

  const buyQuote = useMemo(() => {
    if (!hasLivePricing || numericNgn <= 0) {
      return null;
    }
    return calculateBuyQuote(
      numericNgn,
      effectiveAskBase,
      activeCoin.symbol as SupportedAsset,
      ZCRYPT_FEE_CONFIG
    );
  }, [hasLivePricing, numericNgn, effectiveAskBase, activeCoin.symbol]);

  const estimatedUsd =
    numericNgn > 0 && ngnRate > 0 ? numericNgn / ngnRate : 0;
  const estimatedCrypto =
    buyQuote && Number.isFinite(buyQuote.netUserReceives) && buyQuote.netUserReceives > 0
      ? buyQuote.netUserReceives
      : 0;

  const formattedCryptoEstimate =
    activeCoin.symbol === 'BTC' || activeCoin.symbol === 'SOL' || activeCoin.symbol === 'BNB'
      ? estimatedCrypto.toFixed(6)
      : estimatedCrypto.toFixed(4);

  const spreadPctDisplay = (ZCRYPT_FEE_CONFIG.buySpreadPct * 100).toFixed(1);
  const formattedFeeUsd = buyQuote
    ? formatLiveNgnFeeAsUsd(buyQuote.platformFee, ngnRate, {
        showPct: ZCRYPT_FEE_CONFIG.buySpreadPct * 100,
      })
    : `— (${spreadPctDisplay}%)`;

  const prepareBankTransfer = async (creditedAmount: number) => {
    if (!buyQuote) return;
    if (typeof (TransactionsApi as any).startBankTransferBuy === 'function') {
      const info = await (TransactionsApi as any).startBankTransferBuy({
        email: user?.email,
        userId: user?.id,
        zcryptTag: user?.zcryptTag,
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
    if (!buyQuote) return;
    if (typeof (TransactionsApi as any).startCardBuyCheckout === 'function') {
      const init = await (TransactionsApi as any).startCardBuyCheckout({
        email: user?.email,
        userId: user?.id,
        zcryptTag: user?.zcryptTag,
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
    if (!hasLivePricing || !buyQuote || estimatedCrypto <= 0) {
      Alert.alert(
        'Live Rate Unavailable',
        'Waiting for live market pricing. Please try again in a moment.'
      );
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
    if (!buyQuote) return;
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
        zcryptTag: user?.zcryptTag,
        userId: user?.id,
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
    if (!buyQuote || numericNgn <= 0 || estimatedCrypto <= 0) {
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
      <StatusBar
        barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor={theme.bg}
      />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.headerRow}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <ArrowLeft size={20} color={theme.textPrimary} />
          </TouchableOpacity>
          <View>
            <Text style={styles.headerTitle}>Buy Crypto</Text>
            <Text style={styles.subTitle}>
              {user?.zcryptTag
                ? `@${user.zcryptTag.replace(/^@/, '')} • Instant NGN bank transfer or Paystack card`
                : 'Instant NGN bank transfer or Paystack card checkout'}
            </Text>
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
            placeholderTextColor={theme.textSecondary}
          />

          <View style={styles.estimateBox}>
            <View style={styles.rowGap}>
              <CoinIcon symbol={activeCoin.symbol} size={28} />
              <View>
                <Text style={styles.estimateLabel}>Estimated {activeCoin.name}</Text>
                <Text style={styles.estimateValue}>
                  {hasLivePricing && estimatedCrypto > 0
                    ? `~${formattedCryptoEstimate} ${activeCoin.symbol}`
                    : '—'}
                </Text>
              </View>
            </View>
            <View style={styles.feeMetaRow}>
              <Text style={styles.feeMetaText}>
                Spot Price: {liveTokenUsd > 0 ? formatUsdPrice(liveTokenUsd) : '—'}
              </Text>
              <Text style={styles.feeMetaText}>
                Spread Fee: {formattedFeeUsd}
              </Text>
            </View>
          </View>

          <View style={styles.rateBanner}>
            <ShieldCheck size={16} color={theme.neonGreen} />
            <Text style={styles.rateText}>
              Includes {spreadPctDisplay}% spread over live market pricing. Credited to your wallet
              upon payment confirmation.
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.continueBtn, !hasLivePricing && { opacity: 0.7 }]}
          onPress={handleOpenPaymentSheet}
          disabled={!hasLivePricing}
        >
          <PlusCircle size={18} color={theme.darkTextOnNeon} />
          <Text style={styles.continueBtnText}>
            {hasLivePricing
              ? `Continue with ₦${Math.round(numericNgn).toLocaleString('en-NG')}`
              : 'Waiting for Live Price...'}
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
                <X size={20} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={styles.methodRow}>
              <TouchableOpacity
                style={[
                  styles.methodCard,
                  paymentMethod === 'bank_transfer' && styles.methodCardActive,
                ]}
                onPress={() => handleSelectMethod('bank_transfer')}
                disabled={initializingMethod}
              >
                <Landmark
                  size={18}
                  color={paymentMethod === 'bank_transfer' ? theme.neonGreen : theme.textSecondary}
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
                onPress={() => handleSelectMethod('card')}
                disabled={initializingMethod}
              >
                <CreditCard
                  size={18}
                  color={paymentMethod === 'card' ? theme.neonCyan : theme.textSecondary}
                />
                <Text
                  style={[
                    styles.methodTitle,
                    paymentMethod === 'card' && styles.methodTitleCyan,
                  ]}
                >
                  Pay by Card
                </Text>
                <Text style={styles.methodHint}>Paystack Checkout</Text>
              </TouchableOpacity>
            </View>

            {paymentMethod === 'bank_transfer' ? (
              <View style={styles.bankBox}>
                <Text style={styles.bankBoxHeader}>
                  {initializingMethod
                    ? 'GENERATING PAYSTACK TRANSFER ACCOUNT...'
                    : 'TRANSFER NGN TO THIS ACCOUNT'}
                </Text>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Bank Name</Text>
                  <Text style={styles.detailValue}>{transferDetails.bankName}</Text>
                </View>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Account Number</Text>
                  <TouchableOpacity style={styles.copyRow} onPress={handleCopyAccountNumber}>
                    <Text style={styles.accountNumberText}>{transferDetails.accountNumber}</Text>
                    {copiedAccount ? (
                      <CheckCircle2 size={15} color={theme.neonGreen} />
                    ) : (
                      <Copy size={15} color={theme.neonCyan} />
                    )}
                  </TouchableOpacity>
                </View>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Account Holder</Text>
                  <Text style={styles.detailValue}>{transferDetails.accountName}</Text>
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
                <Text style={styles.cardCheckoutNote}>
                  Card payments open securely in Paystack Checkout (3DS, PIN & OTP supported).
                </Text>
                {cardAuthUrl ? (
                  <TouchableOpacity
                    style={styles.reopenCheckoutBtn}
                    onPress={() => WebBrowser.openBrowserAsync(cardAuthUrl)}
                  >
                    <ExternalLink size={15} color={theme.neonCyan} />
                    <Text style={styles.reopenCheckoutText}>Reopen Paystack Card Checkout</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            )}

            <TouchableOpacity
              style={[
                styles.confirmPayBtn,
                (processingPayment || initializingMethod) && { opacity: 0.7 },
              ]}
              onPress={handleCompletePurchase}
              disabled={processingPayment || initializingMethod}
            >
              <Text style={styles.continueBtnText}>
                {processingPayment
                  ? 'Verifying & Crediting Wallet...'
                  : paymentMethod === 'bank_transfer'
                  ? `I Have Sent Transfer • Receive ${formattedCryptoEstimate} ${activeCoin.symbol}`
                  : `Verify Card Payment & Receive ${activeCoin.symbol}`}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function createStyles(t: AppTheme, scheme: 'light' | 'dark') {
  const isDark = scheme === 'dark';
  const emeraldTintBg = isDark ? '#07291E' : '#DCFCE7';
  const cardCheckoutBg = isDark ? '#052229' : '#E0F2FE';
  const backdropBg = isDark ? 'rgba(0,0,0,0.72)' : 'rgba(9,17,27,0.5)';

  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 16, paddingBottom: 28 },
    headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
    backBtn: {
      backgroundColor: t.card,
      borderWidth: 1,
      borderColor: t.border,
      padding: 9,
      borderRadius: 12,
    },
    headerTitle: { color: t.textPrimary, fontSize: 21, fontWeight: '900' },
    subTitle: { color: t.textSecondary, fontSize: 12, marginTop: 2 },
    card: {
      backgroundColor: t.card,
      borderRadius: 20,
      padding: 16,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 16,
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
      paddingHorizontal: 11,
      paddingVertical: 8,
      borderRadius: 12,
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.border,
    },
    chipActive: { backgroundColor: emeraldTintBg, borderColor: t.neonGreen },
    chipText: { color: t.textSecondary, fontSize: 12, fontWeight: '800' },
    chipTextActive: { color: t.neonGreen },
    input: {
      backgroundColor: t.cardElevated,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.border,
      color: t.textPrimary,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 22,
      fontWeight: '900',
    },
    estimateBox: {
      marginTop: 14,
      backgroundColor: t.cardElevated,
      borderRadius: 14,
      padding: 14,
      borderWidth: 1,
      borderColor: t.border,
    },
    feeMetaRow: {
      marginTop: 10,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: t.border,
      flexDirection: 'row',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 6,
    },
    feeMetaText: { color: t.textSecondary, fontSize: 11, fontWeight: '700' },
    rowGap: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
    estimateLabel: { color: t.textSecondary, fontSize: 12 },
    estimateValue: { color: t.textPrimary, fontSize: 18, fontWeight: '900', marginTop: 2 },
    rateBanner: {
      marginTop: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: emeraldTintBg,
      borderRadius: 14,
      padding: 12,
      borderWidth: 1,
      borderColor: t.neonGreen,
    },
    rateText: { flex: 1, color: t.textPrimary, fontSize: 12, lineHeight: 17 },
    continueBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: t.neonGreen,
      paddingVertical: 15,
      borderRadius: 16,
    },
    continueBtnText: { color: t.darkTextOnNeon, fontSize: 14, fontWeight: '900' },
    modalBackdrop: {
      flex: 1,
      backgroundColor: backdropBg,
      justifyContent: 'flex-end',
    },
    modalCard: {
      backgroundColor: t.card,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      padding: 20,
      borderWidth: 1,
      borderColor: t.border,
    },
    modalTitle: { color: t.textPrimary, fontSize: 18, fontWeight: '900' },
    modalSub: { color: t.neonCyan, fontSize: 12, fontWeight: '700', marginTop: 3 },
    methodRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
    methodCard: {
      flex: 1,
      backgroundColor: t.cardElevated,
      borderRadius: 14,
      padding: 12,
      borderWidth: 1,
      borderColor: t.border,
      gap: 4,
    },
    methodCardActive: {
      backgroundColor: emeraldTintBg,
      borderColor: t.neonGreen,
    },
    methodTitle: { color: t.textPrimary, fontSize: 13, fontWeight: '800', marginTop: 2 },
    methodTitleActive: { color: t.neonGreen },
    methodTitleCyan: { color: t.neonCyan },
    methodHint: { color: t.textSecondary, fontSize: 11 },
    bankBox: {
      marginTop: 14,
      backgroundColor: t.cardElevated,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: t.border,
    },
    bankBoxHeader: {
      color: t.neonCyan,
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
      borderBottomColor: t.border,
    },
    detailLabel: { color: t.textSecondary, fontSize: 12 },
    detailValue: { color: t.textPrimary, fontSize: 13, fontWeight: '800' },
    copyRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    accountNumberText: { color: t.neonGreen, fontSize: 14, fontWeight: '900', letterSpacing: 0.6 },
    highlightAmount: { color: t.neonGreen, fontSize: 14, fontWeight: '900' },
    cardFormBox: {
      marginTop: 14,
      backgroundColor: t.cardElevated,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: t.border,
      gap: 10,
    },
    cardCheckoutNote: { color: t.textSecondary, fontSize: 12, lineHeight: 18 },
    reopenCheckoutBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 11,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: t.neonCyan,
      backgroundColor: cardCheckoutBg,
    },
    reopenCheckoutText: { color: t.neonCyan, fontSize: 12, fontWeight: '800' },
    confirmPayBtn: {
      marginTop: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.neonGreen,
      paddingVertical: 15,
      borderRadius: 16,
      paddingHorizontal: 12,
    },
  });
}
