// File: app/offramp.tsx
import React, { useState, useEffect, useMemo } from 'react';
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
import { Landmark, ArrowLeft, CheckCircle2 } from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from './_layout';
import { CoinIcon } from '../components/CoinIcon';
import * as TransactionsApi from '../services/transactionsApi';
import * as AlertsStorage from '../services/alertsStorage';
import { calculateSellQuote, SupportedAsset, ZCRYPT_FEE_CONFIG } from '../services/feeEngine';
import { quidaxApi } from '../services/quidaxApi';
import { marketSync, SyncedMarketToken } from '../services/marketSync';
import { useAuth } from '../services/authContext';
import { formatLiveNgnFeeAsUsd, formatUsdPrice } from '../utils/chartMath';

const SELL_COINS = [
  { symbol: 'USDT', name: 'Tether USD', network: 'BNB / Tron / SOL' },
  { symbol: 'USDC', name: 'USD Coin', network: 'BNB / Base / SOL' },
  { symbol: 'BTC', name: 'Bitcoin', network: 'Bitcoin Native' },
  { symbol: 'SOL', name: 'Solana', network: 'Solana Mainnet' },
  { symbol: 'BNB', name: 'BNB', network: 'BNB Smart Chain' },
] as const;

const POPULAR_BANKS: { label: string; code: string }[] = [
  { label: 'GTBank', code: '058' },
  { label: 'Access Bank', code: '044' },
  { label: 'OPay', code: '999992' },
  { label: 'Kuda', code: '50211' },
  { label: 'Zenith Bank', code: '057' },
  { label: 'FirstBank', code: '011' },
];

const BANK_OPTIONS = [...POPULAR_BANKS.map((b) => b.label), 'Other'] as const;

export default function OfframpSellScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ coin?: string }>();
  const { user } = useAuth();
  const { theme, colorScheme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);

  const paramCoin = useMemo(() => {
    const upper = String(params?.coin || '').toUpperCase();
    return SELL_COINS.find((c) => c.symbol === upper)?.symbol || null;
  }, [params?.coin]);

  const initialSnap = marketSync.getSnapshot();
  const [selectedSymbol, setSelectedSymbol] = useState<string>(paramCoin || 'USDT');
  const [amount, setAmount] = useState<string>('0');
  const [selectedBank, setSelectedBank] = useState<string>('GTBank');
  const [customBankName, setCustomBankName] = useState<string>('');
  const [customBankCode, setCustomBankCode] = useState<string>('');
  const [accountNumber, setAccountNumber] = useState<string>('');
  const [accountName, setAccountName] = useState<string>(user?.fullName || '');
  const [resolvingBank, setResolvingBank] = useState<boolean>(false);
  const [marketTokens, setMarketTokens] = useState<SyncedMarketToken[]>(initialSnap.tokens);
  const [ngnRate, setNgnRate] = useState<number>(initialSnap.ngnRate);
  const [quidaxBidNgnPerAsset, setQuidaxBidNgnPerAsset] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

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

  useEffect(() => {
    if (user?.fullName) {
      setAccountName((prev) => prev || user.fullName || '');
    }
  }, [user?.fullName]);

  const activeCoin =
    SELL_COINS.find((c) => c.symbol === selectedSymbol) || SELL_COINS[0];

  const unitUsd = useMemo(() => {
    const found = marketTokens.find(
      (t) => t.symbol.toUpperCase() === activeCoin.symbol.toUpperCase()
    );
    if (found && typeof found.usdPrice === 'number' && Number.isFinite(found.usdPrice) && found.usdPrice > 0) {
      return found.usdPrice;
    }
    if (activeCoin.symbol === 'USDT' || activeCoin.symbol === 'USDC') {
      const stable = marketTokens.find((t) => t.symbol === 'USDT' || t.symbol === 'USDC');
      if (stable && typeof stable.usdPrice === 'number' && stable.usdPrice > 0) {
        return stable.usdPrice;
      }
    }
    return 0;
  }, [marketTokens, activeCoin.symbol]);

  const numericAmount = Math.max(0, parseFloat(amount) || 0);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const quote = await quidaxApi.getSellQuote(
          numericAmount > 0 ? numericAmount : 1,
          activeCoin.symbol as SupportedAsset
        );
        if (mounted) {
          setQuidaxBidNgnPerAsset(
            typeof quote?.baseRate === 'number' && Number.isFinite(quote.baseRate) && quote.baseRate > 0
              ? quote.baseRate
              : null
          );
        }
      } catch {
        if (mounted) {
          setQuidaxBidNgnPerAsset(null);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [activeCoin.symbol, numericAmount]);

  const liveSpotNgnPerAsset = unitUsd > 0 && ngnRate > 0 ? unitUsd * ngnRate : 0;
  const effectiveBidBase =
    quidaxBidNgnPerAsset && quidaxBidNgnPerAsset > 0
      ? quidaxBidNgnPerAsset
      : liveSpotNgnPerAsset;

  const hasLivePricing = effectiveBidBase > 0 && ngnRate > 0;

  const sellQuote = useMemo(() => {
    if (!hasLivePricing || numericAmount <= 0) {
      return null;
    }
    return calculateSellQuote(numericAmount, effectiveBidBase, ZCRYPT_FEE_CONFIG);
  }, [hasLivePricing, numericAmount, effectiveBidBase]);

  const estimatedUsd = numericAmount > 0 && unitUsd > 0 ? numericAmount * unitUsd : 0;
  const estimatedNgn =
    sellQuote && Number.isFinite(sellQuote.netUserReceives) && sellQuote.netUserReceives > 0
      ? sellQuote.netUserReceives
      : 0;

  const spreadPctDisplay = (ZCRYPT_FEE_CONFIG.sellSpreadPct * 100).toFixed(1);
  const formattedSpreadFeeUsd = sellQuote
    ? formatLiveNgnFeeAsUsd(sellQuote.platformFee, ngnRate, {
        showPct: ZCRYPT_FEE_CONFIG.sellSpreadPct * 100,
      })
    : `— (${spreadPctDisplay}%)`;
  const formattedPayoutFeeUsd = formatLiveNgnFeeAsUsd(
    ZCRYPT_FEE_CONFIG.sellFlatPayoutFeeNgn,
    ngnRate
  );
  const formattedStatutoryFeeUsd =
    sellQuote && sellQuote.statutoryChargeNgn > 0
      ? formatLiveNgnFeeAsUsd(sellQuote.statutoryChargeNgn, ngnRate)
      : '';

  const isOtherBank = selectedBank === 'Other';
  const resolvedBankName = isOtherBank ? customBankName.trim() : selectedBank;
  const resolvedBankCode = isOtherBank
    ? customBankCode.trim()
    : POPULAR_BANKS.find((b) => b.label === selectedBank)?.code || '';

  useEffect(() => {
    const cleanAcct = accountNumber.replace(/\D/g, '');
    if (cleanAcct.length !== 10 || !resolvedBankCode) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      if (
        typeof (TransactionsApi as { resolveNigerianBankAccount?: unknown })
          .resolveNigerianBankAccount !== 'function'
      ) {
        return;
      }
      setResolvingBank(true);
      try {
        const resolver = (
          TransactionsApi as unknown as {
            resolveNigerianBankAccount: (acct: string, code: string) => Promise<string>;
          }
        ).resolveNigerianBankAccount;
        const resolvedName = await resolver(cleanAcct, resolvedBankCode);
        if (!cancelled && resolvedName) {
          setAccountName(resolvedName);
        }
      } catch {
        // Leave manual accountName input available if resolution fails
      } finally {
        if (!cancelled) setResolvingBank(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [accountNumber, resolvedBankCode]);

  const handleSelectBank = (bank: string) => {
    setSelectedBank(bank);
    if (bank !== 'Other') {
      setCustomBankName('');
      setCustomBankCode('');
    }
  };

  const handleSubmitSell = async () => {
    const cleanAccount = accountNumber.replace(/\D/g, '');
    const roundedNgn = Math.round(estimatedNgn);

    if (numericAmount <= 0) {
      Alert.alert('Enter Amount', `Enter a ${activeCoin.symbol} amount greater than 0 to sell.`);
      return;
    }
    if (!hasLivePricing || !sellQuote || estimatedNgn <= 0) {
      Alert.alert(
        'Live Rate Unavailable',
        'Waiting for live market pricing. Please try again in a moment.'
      );
      return;
    }
    if (!resolvedBankName) {
      Alert.alert(
        'Bank Name Required',
        isOtherBank ? 'Type your bank name to continue.' : 'Select a bank to continue.'
      );
      return;
    }
    if (cleanAccount.length !== 10) {
      Alert.alert('Account Number', 'Enter a valid 10-digit Nigerian bank account number.');
      return;
    }
    if (!resolvedBankCode) {
      Alert.alert('Bank Code Required', 'Enter the 3-to-6 digit bank code for your selected bank.');
      return;
    }
    if (!accountName.trim()) {
      Alert.alert('Account Name', 'Enter or wait for your account holder name to resolve.');
      return;
    }

    try {
      setSubmitting(true);

      let orderId = '';
      const payoutFn = (
        TransactionsApi as unknown as {
          releaseOfframpNgnPayout?: (p: {
            coin: string;
            cryptoAmount: number;
            amountNgn: number;
            usdValue: number;
            platformFeeNgn: number;
            zcryptNetProfitNgn: number;
            bankName: string;
            bankCode: string;
            accountNumber: string;
            accountName: string;
            zcryptTag?: string;
            userId?: string;
          }) => Promise<{ id?: string } | null>;
        }
      ).releaseOfframpNgnPayout;

      if (typeof payoutFn === 'function') {
        const payoutOrder = await payoutFn({
          coin: activeCoin.symbol,
          cryptoAmount: numericAmount,
          amountNgn: roundedNgn,
          usdValue: Number(estimatedUsd.toFixed(2)),
          platformFeeNgn: sellQuote.platformFee,
          zcryptNetProfitNgn: sellQuote.zcryptNetProfitNgnOrUsd,
          bankName: resolvedBankName,
          bankCode: resolvedBankCode,
          accountNumber: cleanAccount,
          accountName: accountName.trim(),
          zcryptTag: user?.zcryptTag,
          userId: user?.id,
        });
        orderId = payoutOrder?.id || '';
      } else if (typeof TransactionsApi.recordTransaction === 'function') {
        const recorded = await TransactionsApi.recordTransaction({
          type: 'SELL_CRYPTO',
          status: 'processing',
          coin: activeCoin.symbol,
          cryptoAmount: numericAmount,
          amountNgn: roundedNgn,
          usdValue: Number(estimatedUsd.toFixed(2)),
          platformFeeNgn: sellQuote.platformFee,
          zcryptNetProfitNgn: sellQuote.zcryptNetProfitNgnOrUsd,
          bankName: resolvedBankName,
          accountNumber: cleanAccount,
          accountName: accountName.trim(),
          zcryptTag: user?.zcryptTag,
          userId: user?.id,
        });
        orderId = recorded?.id || '';
      }

      if (typeof AlertsStorage.pushStatusAlert === 'function') {
        await AlertsStorage.pushStatusAlert(
          `Sell ${activeCoin.symbol} Payout Initiated`,
          `₦${roundedNgn.toLocaleString('en-NG')} payout to ${accountName.trim()} (${resolvedBankName})`
        );
      }

      Alert.alert(
        'NGN Payout Initiated',
        `Selling ${numericAmount} ${activeCoin.symbol} for ₦${roundedNgn.toLocaleString(
          'en-NG'
        )} to ${accountName.trim()} • ${resolvedBankName} (${cleanAccount}).${
          orderId ? `\nRef: ${orderId}` : ''
        }`,
        [{ text: 'Done', onPress: () => router.back() }]
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Could not release NGN bank payout.';
      Alert.alert('Payout Failed', message);
    } finally {
      setSubmitting(false);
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
            <Text style={styles.headerTitle}>Sell Crypto for NGN</Text>
            <Text style={styles.subTitle}>
              {user?.zcryptTag
                ? `@${user.zcryptTag.replace(/^@/, '')} • Instant Naira payout via Paystack & Quidax`
                : 'Instant Naira bank payout via Paystack & Quidax'}
            </Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>SELECT ASSET TO SELL</Text>
          <View style={styles.chipRow}>
            {SELL_COINS.map((coin) => {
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

          <Text style={[styles.label, { marginTop: 16 }]}>AMOUNT ({activeCoin.symbol})</Text>
          <TextInput
            style={styles.input}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="0.00"
            placeholderTextColor={theme.textSecondary}
          />

          <View style={styles.quoteBox}>
            <Text style={styles.quoteSub}>
              Spot Price: {unitUsd > 0 ? formatUsdPrice(unitUsd) : '—'} • Spread Fee:{' '}
              {formattedSpreadFeeUsd} • Payout Fee: {formattedPayoutFeeUsd}
              {formattedStatutoryFeeUsd ? ` • Stamp Duty: ${formattedStatutoryFeeUsd}` : ''}
            </Text>
            <Text style={styles.ngnOutput}>
              {hasLivePricing && estimatedNgn > 0
                ? `₦${estimatedNgn.toLocaleString('en-NG', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`
                : '—'}
            </Text>
            <Text style={styles.quoteSub}>
              Estimated value: {estimatedUsd > 0 ? formatUsdPrice(estimatedUsd) : '—'}
            </Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>NGN PAYOUT BANK DETAILS</Text>

          <Text style={styles.fieldLabel}>Select Bank</Text>
          <View style={styles.chipRow}>
            {BANK_OPTIONS.map((bank) => {
              const active = bank === selectedBank;
              return (
                <TouchableOpacity
                  key={bank}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => handleSelectBank(bank)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {bank}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {isOtherBank && (
            <>
              <Text style={styles.fieldLabel}>Other Bank Name</Text>
              <TextInput
                style={styles.smallInput}
                value={customBankName}
                onChangeText={setCustomBankName}
                placeholder="Type your bank name"
                placeholderTextColor={theme.textSecondary}
              />

              <Text style={styles.fieldLabel}>Paystack Bank Code</Text>
              <TextInput
                style={styles.smallInput}
                value={customBankCode}
                onChangeText={setCustomBankCode}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="e.g. 033 or 100004"
                placeholderTextColor={theme.textSecondary}
              />
            </>
          )}

          <Text style={styles.fieldLabel}>10-Digit Account Number</Text>
          <TextInput
            style={styles.smallInput}
            value={accountNumber}
            onChangeText={setAccountNumber}
            keyboardType="number-pad"
            maxLength={10}
            placeholder="0123456789"
            placeholderTextColor={theme.textSecondary}
          />

          <View style={styles.accountNameHeader}>
            <Text style={styles.fieldLabel}>Account Name</Text>
            {resolvingBank && <ActivityIndicator size="small" color={theme.neonCyan} />}
          </View>
          <TextInput
            style={styles.smallInput}
            value={accountName}
            onChangeText={setAccountName}
            placeholder={resolvingBank ? 'Resolving account name...' : 'Account holder name'}
            placeholderTextColor={theme.textSecondary}
          />
        </View>

        <TouchableOpacity
          style={[styles.submitBtn, (submitting || !hasLivePricing) && { opacity: 0.7 }]}
          onPress={handleSubmitSell}
          disabled={submitting || !hasLivePricing}
        >
          {submitting ? (
            <CheckCircle2 size={18} color={theme.darkTextOnNeon} />
          ) : (
            <Landmark size={18} color={theme.darkTextOnNeon} />
          )}
          <Text style={styles.submitBtnText}>
            {submitting
              ? 'Releasing NGN Payout...'
              : hasLivePricing
              ? `Sell ${activeCoin.symbol} for NGN`
              : 'Waiting for Live Price...'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(t: AppTheme, scheme: 'light' | 'dark') {
  const chipActiveBg = scheme === 'dark' ? '#07291E' : '#DCFCE7';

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
      marginBottom: 14,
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
    chipActive: { backgroundColor: chipActiveBg, borderColor: t.neonGreen },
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
    quoteBox: {
      marginTop: 14,
      backgroundColor: t.cardElevated,
      borderRadius: 14,
      padding: 14,
      borderWidth: 1,
      borderColor: t.border,
    },
    quoteSub: { color: t.textSecondary, fontSize: 12 },
    ngnOutput: { color: t.neonGreen, fontSize: 24, fontWeight: '900', marginVertical: 4 },
    accountNameHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 10,
      marginBottom: 6,
    },
    fieldLabel: { color: t.textSecondary, fontSize: 12, fontWeight: '700', marginTop: 10, marginBottom: 6 },
    smallInput: {
      backgroundColor: t.cardElevated,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: t.border,
      color: t.textPrimary,
      paddingHorizontal: 13,
      paddingVertical: 11,
      fontSize: 14,
    },
    submitBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: t.neonGreen,
      paddingVertical: 15,
      borderRadius: 16,
    },
    submitBtnText: { color: t.darkTextOnNeon, fontSize: 15, fontWeight: '900' },
  });
}
