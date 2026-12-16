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
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Landmark,
  Copy,
  CheckCircle2,
  X,
  PlusCircle,
} from 'lucide-react-native';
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
import { formatLiveNgnFeeAsUsd } from '../utils/chartMath';

const BUY_COINS = [
  { symbol: 'USDC', name: 'USD Coin', network: 'BNB / Base / SOL' },
  { symbol: 'USDT', name: 'Tether USD', network: 'BNB / Tron / SOL' },
  { symbol: 'BTC', name: 'Bitcoin', network: 'Bitcoin Native' },
  { symbol: 'SOL', name: 'Solana', network: 'Solana Mainnet' },
  { symbol: 'BNB', name: 'BNB', network: 'BNB Smart Chain' },
] as const;

interface QuidaxRampInstructions {
  reference: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  amountNgn: number;
  expiresAt?: string;
}

function extractPaymentInstructions(
  raw: any,
  fallbackRef: string,
  fallbackAmountNgn: number
): QuidaxRampInstructions {
  const src = raw?.paymentInstructions || raw?.payment_instructions || raw?.data || raw || {};
  return {
    reference: String(raw?.reference || src?.reference || fallbackRef || ''),
    bankName: String(src?.bankName || src?.bank_name || src?.bank || 'Quidax NGN Ramp'),
    accountNumber: String(src?.accountNumber || src?.account_number || src?.account || ''),
    accountName: String(src?.accountName || src?.account_name || 'ZCRYPT LABS LIMITED'),
    amountNgn: Number(src?.amountNgn || src?.amount_ngn || src?.amount || fallbackAmountNgn) || fallbackAmountNgn,
    expiresAt: src?.expiresAt || src?.expires_at,
  };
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
  const [instructions, setInstructions] = useState<QuidaxRampInstructions | null>(null);
  const [initializingRamp, setInitializingRamp] = useState<boolean>(false);
  const [copiedAccount, setCopiedAccount] = useState<boolean>(false);
  const [submittingOrder, setSubmittingOrder] = useState<boolean>(false);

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

  const formattedFeeUsd = useMemo(() => {
    if (!buyQuote) return '—';
    const raw = formatLiveNgnFeeAsUsd(buyQuote.platformFee, ngnRate);
    return raw.replace(/\s*\([^)]*%\)/, '');
  }, [buyQuote, ngnRate]);

  const handleOpenPaymentSheet = async () => {
    if (numericNgn <= 0) {
      Alert.alert('Invalid Amount', 'Enter a valid NGN amount to continue.');
      return;
    }
    if (!hasLivePricing || !buyQuote || estimatedCrypto <= 0) {
      Alert.alert(
        'Live Rate Unavailable',
        'Waiting for live market pricing. Please try again in a moment.'
      );
      return;
    }

    const roundedNgn = Math.round(numericNgn);
    setCopiedAccount(false);
    setInstructions(null);
    setPaymentModalVisible(true);
    setInitializingRamp(true);

    try {
      const rampOrder = await quidaxApi.initiateBuy({
        userId: user?.id || 'guest',
        ngnAmount: roundedNgn,
        asset: activeCoin.symbol as SupportedAsset,
      });
      const parsed = extractPaymentInstructions(
        rampOrder,
        `qdx_buy_${Date.now()}`,
        roundedNgn
      );
      setInstructions(parsed);
    } catch (err: any) {
      setPaymentModalVisible(false);
      Alert.alert(
        'On-Ramp Unavailable',
        err?.message || 'Could not initialize Quidax NGN on-ramp order right now.'
      );
    } finally {
      setInitializingRamp(false);
    }
  };

  const handleCopyAccountNumber = async () => {
    if (!instructions?.accountNumber) return;
    try {
      Clipboard.setString(instructions.accountNumber);
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 2000);
    } catch {
      Alert.alert('Copy Failed', 'Could not copy account number.');
    }
  };

  const handleConfirmTransferSent = async () => {
    if (!buyQuote || !instructions || numericNgn <= 0 || estimatedCrypto <= 0) {
      return;
    }

    const creditedAmount = Number(formattedCryptoEstimate);
    const roundedNgn = Math.round(numericNgn);

    try {
      setSubmittingOrder(true);

      if (typeof TransactionsApi.recordTransaction === 'function') {
        await TransactionsApi.recordTransaction({
          id: instructions.reference || undefined,
          type: 'BUY_CRYPTO',
          status: 'pending',
          coin: activeCoin.symbol,
          cryptoAmount: creditedAmount,
          amountNgn: roundedNgn,
          usdValue: Number(estimatedUsd.toFixed(2)),
          platformFeeNgn: buyQuote.platformFee,
          zcryptNetProfitNgn: buyQuote.zcryptNetProfitNgnOrUsd,
          bankName: instructions.bankName,
          accountNumber: instructions.accountNumber,
          accountName: instructions.accountName,
          counterparty: instructions.bankName,
          zcryptTag: user?.zcryptTag,
          userId: user?.id,
        } as any);
      }

      if (typeof AlertsStorage.pushStatusAlert === 'function') {
        await AlertsStorage.pushStatusAlert(
          `${activeCoin.symbol} Buy Order Pending Settlement`,
          `Transfer of ₦${roundedNgn.toLocaleString('en-NG')} submitted for ~${creditedAmount} ${activeCoin.symbol}.`
        );
      }

      setPaymentModalVisible(false);
      Alert.alert(
        'Transfer Submitted',
        `Once your ₦${roundedNgn.toLocaleString('en-NG')} transfer settles on Quidax, ~${creditedAmount} ${activeCoin.symbol} will be delivered to your wallet.`,
        [{ text: 'View Wallet', onPress: () => router.replace('/(tabs)') }]
      );
    } catch (err: any) {
      Alert.alert('Order Error', err?.message || 'Could not record buy order.');
    } finally {
      setSubmittingOrder(false);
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
                ? `@${user.zcryptTag.replace(/^@/, '')} • NGN bank transfer via Quidax`
                : 'NGN bank transfer via Quidax'}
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
            <Text style={styles.feeItemText}>Fee: {formattedFeeUsd}</Text>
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
                <Text style={styles.modalTitle}>NGN Bank Transfer</Text>
                <Text style={styles.modalSub}>
                  Pay ₦{Math.round(numericNgn).toLocaleString('en-NG')} for ~{formattedCryptoEstimate}{' '}
                  {activeCoin.symbol}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setPaymentModalVisible(false)}>
                <X size={20} color={theme.textSecondary} />
              </TouchableOpacity>
            </View>

            {initializingRamp ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="large" color={theme.neonGreen} />
                <Text style={styles.loadingText}>Generating Quidax payment instructions...</Text>
              </View>
            ) : instructions ? (
              <View style={styles.bankBox}>
                <View style={styles.bankHeaderRow}>
                  <Landmark size={16} color={theme.neonCyan} />
                  <Text style={styles.bankBoxHeader}>TRANSFER NGN TO THIS ACCOUNT</Text>
                </View>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Bank Name</Text>
                  <Text style={styles.detailValue}>{instructions.bankName}</Text>
                </View>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Account Number</Text>
                  <TouchableOpacity
                    style={styles.copyRow}
                    onPress={handleCopyAccountNumber}
                    disabled={!instructions.accountNumber}
                  >
                    <Text style={styles.accountNumberText}>
                      {instructions.accountNumber || 'Provided in order'}
                    </Text>
                    {instructions.accountNumber ? (
                      copiedAccount ? (
                        <CheckCircle2 size={15} color={theme.neonGreen} />
                      ) : (
                        <Copy size={15} color={theme.neonCyan} />
                      )
                    ) : null}
                  </TouchableOpacity>
                </View>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Account Holder</Text>
                  <Text style={styles.detailValue}>{instructions.accountName}</Text>
                </View>

                <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
                  <Text style={styles.detailLabel}>Exact Amount</Text>
                  <Text style={styles.highlightAmount}>
                    ₦{Math.round(instructions.amountNgn).toLocaleString('en-NG')}
                  </Text>
                </View>
              </View>
            ) : null}

            <TouchableOpacity
              style={[
                styles.confirmPayBtn,
                (submittingOrder || initializingRamp || !instructions) && { opacity: 0.7 },
              ]}
              onPress={handleConfirmTransferSent}
              disabled={submittingOrder || initializingRamp || !instructions}
            >
              <Text style={styles.continueBtnText}>
                {submittingOrder
                  ? 'Recording Order...'
                  : `I Have Sent Transfer • ~${formattedCryptoEstimate} ${activeCoin.symbol}`}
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
    feeItemText: { color: t.textPrimary, fontSize: 12, fontWeight: '700' },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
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
    loadingBox: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 28,
      gap: 10,
    },
    loadingText: { color: t.textSecondary, fontSize: 12, fontWeight: '700' },
    bankBox: {
      marginTop: 16,
      backgroundColor: t.cardElevated,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: t.border,
    },
    bankHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
    bankBoxHeader: {
      color: t.neonCyan,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.7,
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
