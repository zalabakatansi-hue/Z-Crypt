// File: app/offramp.tsx
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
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
import { formatLiveNgnFeeAsUsd, formatNgnPrice } from '../utils/chartMath';

interface SellCoinOption {
  symbol: SupportedAsset;
  name: string;
  network: string;
}

const SELL_COINS: readonly SellCoinOption[] = [
  { symbol: 'USDT', name: 'Tether USD', network: 'BNB / Tron / SOL' },
  { symbol: 'USDC', name: 'USD Coin', network: 'BNB / Base / SOL' },
  { symbol: 'BTC', name: 'Bitcoin', network: 'Bitcoin Native' },
  { symbol: 'ETH', name: 'Ethereum', network: 'ERC-20 / Base' },
  { symbol: 'SOL', name: 'Solana', network: 'Solana Mainnet' },
  { symbol: 'TON', name: 'Toncoin', network: 'TON Mainnet' },
  { symbol: 'BNB', name: 'BNB', network: 'BNB Smart Chain' },
] as const;

const POPULAR_BANKS: readonly { label: string; code: string }[] = [
  { label: 'GTBank', code: '058' },
  { label: 'Access Bank', code: '044' },
  { label: 'OPay', code: '999992' },
  { label: 'Kuda', code: '50211' },
  { label: 'Zenith Bank', code: '057' },
  { label: 'FirstBank', code: '011' },
];

const BANK_OPTIONS = [...POPULAR_BANKS.map((b) => b.label), 'Other'] as const;

function createIdempotencyKey(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export default function OfframpSellScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ coin?: string }>();
  const { user } = useAuth();
  const { theme, colorScheme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);

  const paramCoin = useMemo<SupportedAsset | null>(() => {
    const upper = String(params?.coin || '').toUpperCase();
    return SELL_COINS.find((c) => c.symbol === upper)?.symbol || null;
  }, [params?.coin]);

  const initialSnap = marketSync.getSnapshot();
  const [selectedSymbol, setSelectedSymbol] = useState<SupportedAsset>(paramCoin || 'USDT');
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

  const quoteReqIdRef = useRef(0);
  const payoutKeyRef = useRef<string | null>(null);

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

  // Reset cached idempotency key whenever trade parameters change
  useEffect(() => {
    payoutKeyRef.current = null;
  }, [selectedSymbol, amount, selectedBank, customBankCode, accountNumber, accountName]);

  const activeCoin = useMemo(
    () => SELL_COINS.find((c) => c.symbol === selectedSymbol) || SELL_COINS[0],
    [selectedSymbol]
  );

  const unitUsd = useMemo(() => {
    const found = marketTokens.find(
      (t) => t.symbol.toUpperCase() === activeCoin.symbol
    );
    if (found && typeof found.usdPrice === 'number' && Number.isFinite(found.usdPrice) && found.usdPrice > 0) {
      return found.usdPrice;
    }
    if (activeCoin.symbol === 'USDT' || activeCoin.symbol === 'USDC') {
      const stable = marketTokens.find((t) => t.symbol === 'USDT' || t.symbol === 'USDC');
      if (stable && typeof stable.usdPrice === 'number' && Number.isFinite(stable.usdPrice) && stable.usdPrice > 0) {
        return stable.usdPrice;
      }
    }
    return 0;
  }, [marketTokens, activeCoin.symbol]);

  const numericAmount = useMemo(() => {
    const parsed = parseFloat(amount);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [amount]);

  useEffect(() => {
    const reqId = ++quoteReqIdRef.current;
    const quoteAmount = numericAmount > 0 ? numericAmount : 1;

    const timer = setTimeout(async () => {
      try {
        const quote = await quidaxApi.getSellQuote(quoteAmount, activeCoin.symbol);
        if (quoteReqIdRef.current !== reqId) return;
        const rate = Number(quote?.baseRate);
        setQuidaxBidNgnPerAsset(Number.isFinite(rate) && rate > 0 ? rate : null);
      } catch {
        if (quoteReqIdRef.current !== reqId) return;
        setQuidaxBidNgnPerAsset(null);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [activeCoin.symbol, numericAmount]);

  const liveSpotNgnPerAsset = unitUsd > 0 && ngnRate > 0 ? unitUsd * ngnRate : 0;
  const effectiveBidBase =
    quidaxBidNgnPerAsset && quidaxBidNgnPerAsset > 0
      ? quidaxBidNgnPerAsset
      : liveSpotNgnPerAsset;

  const hasLivePricing = effectiveBidBase > 0 && ngnRate > 0;

  const sellQuote = useMemo(() => {
    if (!hasLivePricing || numericAmount <= 0) return null;
    return calculateSellQuote(numericAmount, effectiveBidBase, ZCRYPT_FEE_CONFIG);
  }, [hasLivePricing, numericAmount, effectiveBidBase]);

  const previewQuote = useMemo(() => {
    if (sellQuote) return sellQuote;
    if (!hasLivePricing) return null;
    return calculateSellQuote(1, effectiveBidBase, ZCRYPT_FEE_CONFIG);
  }, [sellQuote, hasLivePricing, effectiveBidBase]);

  const estimatedUsd = numericAmount > 0 && unitUsd > 0 ? numericAmount * unitUsd : 0;
  const estimatedNgn =
    sellQuote && Number.isFinite(sellQuote.netUserReceives) && sellQuote.netUserReceives > 0
      ? sellQuote.netUserReceives
      : 0;

  const formattedFeeUsd = useMemo(() => {
    if (!previewQuote) return '—';
    const raw = formatLiveNgnFeeAsUsd(previewQuote.platformFee, ngnRate);
    return raw.replace(/\s*\([^)]*%\)/, '');
  }, [previewQuote, ngnRate]);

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
      const resolver = (
        TransactionsApi as unknown as {
          resolveNigerianBankAccount?: (acct: string, code: string) => Promise<string>;
        }
      ).resolveNigerianBankAccount;
      if (typeof resolver !== 'function') return;

      setResolvingBank(true);
      try {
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

  const handleSelectBank = useCallback((bank: string) => {
    setSelectedBank(bank);
    if (bank !== 'Other') {
      setCustomBankName('');
      setCustomBankCode('');
    }
  }, []);

  const handleSubmitSell = useCallback(async () => {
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

      if (!payoutKeyRef.current) {
        payoutKeyRef.current = createIdempotencyKey('sell_payout');
      }

      const payload = {
        userId: user?.id || 'guest',
        asset: activeCoin.symbol,
        cryptoAmount: numericAmount,
        bankCode: resolvedBankCode,
        accountNumber: cleanAccount,
        accountName: accountName.trim(),
        idempotencyKey: payoutKeyRef.current,
      };

      const payoutResponse = await (
        quidaxApi.initiateSellPayout as (p: typeof payload) => Promise<{
          payoutId?: string;
          status?: string;
        }>
      )(payload);

      const orderId = payoutResponse?.payoutId || payoutKeyRef.current;

      if (typeof TransactionsApi.recordTransaction === 'function') {
        await TransactionsApi.recordTransaction({
          id: orderId || undefined,
          type: 'SELL_CRYPTO',
          status: payoutResponse?.status || 'processing',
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
      }

      if (typeof AlertsStorage.pushStatusAlert === 'function') {
        await AlertsStorage.pushStatusAlert(
          `Sell ${activeCoin.symbol} Payout Initiated`,
          `₦${roundedNgn.toLocaleString('en-NG')} payout to ${accountName.trim()} (${resolvedBankName})`
        );
      }

      payoutKeyRef.current = null;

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
  }, [
    accountNumber,
    estimatedNgn,
    numericAmount,
    activeCoin.symbol,
    hasLivePricing,
    sellQuote,
    resolvedBankName,
    isOtherBank,
    resolvedBankCode,
    accountName,
    user?.id,
    user?.zcryptTag,
    estimatedUsd,
    router,
  ]);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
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
                ? `@${user.zcryptTag.replace(/^@/, '')} • NGN bank payout via Quidax`
                : 'NGN bank payout via Quidax'}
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
            <View style={styles.quoteRow}>
              <Text style={styles.feeItemText}>Est. Payout</Text>
              <Text style={styles.quoteValue}>
                {estimatedNgn > 0 ? formatNgnPrice(estimatedNgn) : '—'}
              </Text>
            </View>
            <View style={[styles.quoteRow, { marginTop: 6 }]}>
              <Text style={styles.feeItemText}>Platform Fee</Text>
              <Text style={styles.feeItemText}>{formattedFeeUsd}</Text>
            </View>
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

              <Text style={styles.fieldLabel}>Bank Code</Text>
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
    quoteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    quoteValue: {
      color: t.neonGreen,
      fontSize: 14,
      fontWeight: '900',
    },
    feeItemText: {
      color: t.textPrimary,
      fontSize: 12,
      fontWeight: '700',
    },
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
