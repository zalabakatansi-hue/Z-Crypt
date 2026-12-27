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
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Landmark,
  ArrowLeft,
  CheckCircle2,
  RefreshCw,
  Clock,
  AlertTriangle,
} from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from './_layout';
import { CoinIcon } from '../components/CoinIcon';
import { ZCryptBackdrop } from '../components/ZCryptBackdrop';
import * as TransactionsApi from '../services/transactionsApi';
import * as AlertsStorage from '../services/alertsStorage';
import { calculateSellQuote, SupportedAsset, ZCRYPT_FEE_CONFIG } from '../services/feeEngine';
import {
  quidaxApi,
  NigerianBank,
  RampWebhookStatus,
} from '../services/quidaxApi';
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

const POPULAR_BANKS: readonly NigerianBank[] = [
  { code: '058', name: 'GTBank' },
  { code: '044', name: 'Access Bank' },
  { code: '999992', name: 'OPay' },
  { code: '50211', name: 'Kuda' },
  { code: '057', name: 'Zenith Bank' },
  { code: '011', name: 'FirstBank' },
];

const RAMP_STEPS: readonly { key: RampWebhookStatus; label: string }[] = [
  { key: 'AWAITING_DEPOSIT', label: 'Awaiting Deposit' },
  { key: 'PROCESSING', label: 'Processing' },
  { key: 'SETTLED', label: 'Settled' },
];

const MONO_FONT = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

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

  const [banks, setBanks] = useState<NigerianBank[]>([...POPULAR_BANKS]);
  const [loadingBanks, setLoadingBanks] = useState<boolean>(false);
  const [selectedBankCode, setSelectedBankCode] = useState<string>('058');
  const [customBankMode, setCustomBankMode] = useState<boolean>(false);
  const [customBankName, setCustomBankName] = useState<string>('');
  const [customBankCode, setCustomBankCode] = useState<string>('');

  const [accountNumber, setAccountNumber] = useState<string>('');
  const [accountName, setAccountName] = useState<string>(user?.fullName || '');
  const [accountVerified, setAccountVerified] = useState<boolean>(false);
  const [resolvingBank, setResolvingBank] = useState<boolean>(false);

  const [marketTokens, setMarketTokens] = useState<SyncedMarketToken[]>(initialSnap.tokens);
  const [ngnRate, setNgnRate] = useState<number>(initialSnap.ngnRate);
  const [quidaxBidNgnPerAsset, setQuidaxBidNgnPerAsset] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Real-time webhook status tracking after payout creation
  const [activePayoutRef, setActivePayoutRef] = useState<string | null>(null);
  const [rampStatus, setRampStatus] = useState<RampWebhookStatus | null>(null);
  const [rampMessage, setRampMessage] = useState<string | null>(null);
  const [refreshingStatus, setRefreshingStatus] = useState<boolean>(false);

  const quoteReqIdRef = useRef(0);
  const payoutKeyRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoadingBanks(true);
    quidaxApi
      .getBanks()
      .then((list) => {
        if (!active || !Array.isArray(list) || list.length === 0) return;
        setBanks(list);
      })
      .catch(() => {
        // Keep POPULAR_BANKS fallback
      })
      .finally(() => {
        if (active) setLoadingBanks(false);
      });
    return () => {
      active = false;
    };
  }, []);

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

  // Reset cached idempotency key & account verification whenever inputs change
  useEffect(() => {
    payoutKeyRef.current = null;
    setAccountVerified(false);
  }, [selectedSymbol, amount, selectedBankCode, customBankMode, customBankCode, accountNumber]);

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

  const selectedBankObj = useMemo(
    () => banks.find((b) => b.code === selectedBankCode) || banks[0],
    [banks, selectedBankCode]
  );

  const resolvedBankName = customBankMode
    ? customBankName.trim()
    : selectedBankObj?.name || 'GTBank';
  const resolvedBankCode = customBankMode
    ? customBankCode.trim()
    : selectedBankObj?.code || selectedBankCode;

  const visibleBanks = useMemo(() => banks.slice(0, 8), [banks]);

  const handleResolveAccount = useCallback(async () => {
    const cleanAcct = accountNumber.replace(/\D/g, '').slice(0, 10);
    if (cleanAcct.length !== 10 || !resolvedBankCode) {
      Alert.alert('Bank Details', 'Select a bank and enter a valid 10-digit account number.');
      return;
    }

    setResolvingBank(true);
    try {
      const resolved = await quidaxApi.resolveBankAccount({
        bankCode: resolvedBankCode,
        accountNumber: cleanAcct,
      });
      if (!isMountedRef.current) return;
      setAccountName(resolved.accountName);
      setAccountVerified(true);
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setAccountVerified(false);
      const msg = err instanceof Error ? err.message : 'Could not verify account name.';
      Alert.alert('Verification Failed', msg);
    } finally {
      if (isMountedRef.current) setResolvingBank(false);
    }
  }, [accountNumber, resolvedBankCode]);

  const refreshRampStatus = useCallback(async (refToCheck?: string) => {
    const targetRef = refToCheck || activePayoutRef;
    if (!targetRef) return;
    setRefreshingStatus(true);
    try {
      const statusRes = await quidaxApi.getRampStatus(targetRef);
      if (!isMountedRef.current) return;
      setRampStatus(statusRes.status);
      setRampMessage(statusRes.message || null);
    } catch {
      // Keep current displayed status
    } finally {
      if (isMountedRef.current) setRefreshingStatus(false);
    }
  }, [activePayoutRef]);

  useEffect(() => {
    if (!activePayoutRef) return;
    if (rampStatus === 'SETTLED' || rampStatus === 'FAILED') return;

    const timer = setInterval(() => {
      void refreshRampStatus(activePayoutRef);
    }, 8_000);

    return () => clearInterval(timer);
  }, [activePayoutRef, rampStatus, refreshRampStatus]);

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
        customBankMode ? 'Type your bank name to continue.' : 'Select a bank to continue.'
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
      Alert.alert('Account Name', 'Verify or enter your account holder name before confirming.');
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

      if (isMountedRef.current) {
        setActivePayoutRef(orderId);
        setRampStatus('PROCESSING');
        setRampMessage('Payout submitted to Quidax. Tracking webhook settlement…');
      }

      Alert.alert(
        'NGN Payout Initiated',
        `Selling ${numericAmount} ${activeCoin.symbol} for ₦${roundedNgn.toLocaleString(
          'en-NG'
        )} to ${accountName.trim()} • ${resolvedBankName} (${cleanAccount}).\nRef: ${orderId}`
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Could not release NGN bank payout.';
      Alert.alert('Payout Failed', message);
    } finally {
      if (isMountedRef.current) setSubmitting(false);
    }
  }, [
    accountNumber,
    estimatedNgn,
    numericAmount,
    activeCoin.symbol,
    hasLivePricing,
    sellQuote,
    resolvedBankName,
    customBankMode,
    resolvedBankCode,
    accountName,
    user?.id,
    user?.zcryptTag,
    estimatedUsd,
  ]);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar
        barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor="transparent"
        translucent
      />
      <ZCryptBackdrop theme={theme} showCandles />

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

        {activePayoutRef && rampStatus && (
          <View style={styles.statusCard}>
            <View style={styles.quoteRow}>
              <View style={styles.rowGap}>
                {rampStatus === 'SETTLED' ? (
                  <CheckCircle2 size={18} color={theme.neonGreen} />
                ) : rampStatus === 'FAILED' ? (
                  <AlertTriangle size={18} color="#F87171" />
                ) : (
                  <Clock size={18} color={theme.neonCyan} />
                )}
                <Text style={styles.statusTitle}>Status: {rampStatus.replace('_', ' ')}</Text>
              </View>
              <TouchableOpacity
                style={styles.refreshBtn}
                onPress={() => void refreshRampStatus()}
                disabled={refreshingStatus}
              >
                {refreshingStatus ? (
                  <ActivityIndicator size="small" color={theme.neonCyan} />
                ) : (
                  <>
                    <RefreshCw size={12} color={theme.neonCyan} />
                    <Text style={styles.refreshBtnText}>Refresh</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>

            <View style={styles.stepperRow}>
              {RAMP_STEPS.map((step) => {
                const isDone =
                  rampStatus === 'SETTLED' ||
                  (rampStatus === 'PROCESSING' && step.key !== 'SETTLED') ||
                  (rampStatus === 'AWAITING_DEPOSIT' && step.key === 'AWAITING_DEPOSIT');
                return (
                  <View
                    key={step.key}
                    style={[styles.stepPill, isDone && styles.stepPillActive]}
                  >
                    <Text style={[styles.stepPillText, isDone && styles.stepPillTextActive]}>
                      {step.label}
                    </Text>
                  </View>
                );
              })}
            </View>

            <Text style={[styles.refText, styles.monoNums]}>
              {rampMessage || `Ref: ${activePayoutRef}`}
            </Text>
          </View>
        )}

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
            style={[styles.input, styles.monoNums]}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="0.00"
            placeholderTextColor={theme.textSecondary}
          />

          <View style={styles.quoteBox}>
            <View style={styles.quoteRow}>
              <Text style={styles.feeItemText}>Crypto Amount</Text>
              <Text style={[styles.feeItemText, styles.monoNums]}>
                {numericAmount > 0 ? `${numericAmount} ${activeCoin.symbol}` : `— ${activeCoin.symbol}`}
              </Text>
            </View>
            <View style={[styles.quoteRow, { marginTop: 6 }]}>
              <Text style={styles.feeItemText}>Exchange Rate</Text>
              <Text style={[styles.feeItemText, styles.monoNums]}>
                {effectiveBidBase > 0
                  ? `1 ${activeCoin.symbol} ≈ ${formatNgnPrice(effectiveBidBase)}`
                  : '—'}
              </Text>
            </View>
            <View style={[styles.quoteRow, { marginTop: 6 }]}>
              <Text style={styles.feeItemText}>Network / Platform Fee</Text>
              <Text style={[styles.feeItemText, styles.monoNums]}>{formattedFeeUsd}</Text>
            </View>
            <View
              style={[
                styles.quoteRow,
                { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.border },
              ]}
            >
              <Text style={styles.quoteLabelBold}>Exact NGN Payout</Text>
              <Text style={[styles.quoteValue, styles.monoNums]}>
                {estimatedNgn > 0 ? formatNgnPrice(estimatedNgn) : '—'}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.quoteRow}>
            <Text style={styles.label}>NGN PAYOUT BANK DETAILS</Text>
            {loadingBanks && <ActivityIndicator size="small" color={theme.neonCyan} />}
          </View>

          <Text style={styles.fieldLabel}>Select Bank (Quidax)</Text>
          <View style={styles.chipRow}>
            {visibleBanks.map((bank) => {
              const active = !customBankMode && bank.code === selectedBankCode;
              return (
                <TouchableOpacity
                  key={`${bank.code}_${bank.name}`}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => {
                    setCustomBankMode(false);
                    setSelectedBankCode(bank.code);
                  }}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {bank.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              style={[styles.chip, customBankMode && styles.chipActive]}
              onPress={() => setCustomBankMode(true)}
            >
              <Text style={[styles.chipText, customBankMode && styles.chipTextActive]}>
                Other
              </Text>
            </TouchableOpacity>
          </View>

          {customBankMode && (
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
                style={[styles.smallInput, styles.monoNums]}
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
            style={[styles.smallInput, styles.monoNums]}
            value={accountNumber}
            onChangeText={setAccountNumber}
            keyboardType="number-pad"
            maxLength={10}
            placeholder="0123456789"
            placeholderTextColor={theme.textSecondary}
          />

          <View style={styles.accountNameHeader}>
            <Text style={styles.fieldLabel}>
              Account Name {accountVerified ? '• Verified' : ''}
            </Text>
            <TouchableOpacity
              style={styles.verifyBtn}
              onPress={() => void handleResolveAccount()}
              disabled={resolvingBank}
            >
              {resolvingBank ? (
                <ActivityIndicator size="small" color={theme.neonCyan} />
              ) : (
                <Text style={styles.verifyBtnText}>
                  {accountVerified ? 'Re-Verify' : 'Verify Account'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
          <TextInput
            style={styles.smallInput}
            value={accountName}
            onChangeText={(val) => {
              setAccountName(val);
              setAccountVerified(false);
            }}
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
              ? `Confirm & Sell ${activeCoin.symbol} for NGN`
              : 'Waiting for Live Price...'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(t: AppTheme, scheme: 'light' | 'dark') {
  const isDark = scheme === 'dark';
  const cardBg =
    t.bgCard ?? (t as unknown as { card?: string }).card ?? (isDark ? '#0B131E' : '#FFFFFF');
  const elevatedBg =
    t.bgCardElevated ??
    (t as unknown as { cardElevated?: string }).cardElevated ??
    (isDark ? '#111C2B' : '#F1F5F9');
  const chipActiveBg = isDark ? 'rgba(7, 41, 30, 0.9)' : 'rgba(220, 252, 231, 0.94)';
  const cyanTintBg = isDark ? 'rgba(7, 31, 41, 0.9)' : 'rgba(224, 242, 254, 0.94)';

  return StyleSheet.create({
    monoNums: { fontFamily: MONO_FONT, fontVariant: ['tabular-nums'] },
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 16 },
    headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
    backBtn: {
      backgroundColor: cardBg,
      borderWidth: 1,
      borderColor: t.borderStrong ?? t.border,
      padding: 9,
      borderRadius: 12,
    },
    headerTitle: { color: t.textPrimary, fontSize: 21, fontWeight: '900' },
    subTitle: { color: t.textSecondary, fontSize: 12, marginTop: 2 },
    statusCard: {
      backgroundColor: cyanTintBg,
      borderRadius: 20,
      padding: 14,
      borderWidth: 1,
      borderColor: t.neonCyan,
      marginBottom: 14,
    },
    statusTitle: { color: t.textPrimary, fontSize: 14, fontWeight: '900' },
    refreshBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: cardBg,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: t.border,
    },
    refreshBtnText: { color: t.neonCyan, fontSize: 11, fontWeight: '800' },
    stepperRow: { flexDirection: 'row', gap: 6, marginTop: 10 },
    stepPill: {
      flex: 1,
      paddingVertical: 6,
      borderRadius: 10,
      backgroundColor: cardBg,
      borderWidth: 1,
      borderColor: t.border,
      alignItems: 'center',
    },
    stepPillActive: {
      backgroundColor: chipActiveBg,
      borderColor: t.neonGreen,
    },
    stepPillText: { color: t.textSecondary, fontSize: 10, fontWeight: '800' },
    stepPillTextActive: { color: t.neonGreen },
    refText: { color: t.textSecondary, fontSize: 11, marginTop: 8 },
    rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    card: {
      backgroundColor: cardBg,
      borderRadius: 20,
      padding: 16,
      borderWidth: 1,
      borderColor: t.borderStrong ?? t.border,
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
      backgroundColor: elevatedBg,
      borderWidth: 1,
      borderColor: t.border,
    },
    chipActive: { backgroundColor: chipActiveBg, borderColor: t.neonGreen },
    chipText: { color: t.textSecondary, fontSize: 12, fontWeight: '800' },
    chipTextActive: { color: t.neonGreen },
    input: {
      backgroundColor: elevatedBg,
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
      backgroundColor: elevatedBg,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: t.border,
    },
    quoteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    quoteLabelBold: {
      color: t.textPrimary,
      fontSize: 13,
      fontWeight: '900',
    },
    quoteValue: {
      color: t.neonGreen,
      fontSize: 15,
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
    verifyBtn: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      backgroundColor: cyanTintBg,
      borderWidth: 1,
      borderColor: t.neonCyan,
    },
    verifyBtnText: { color: t.neonCyan, fontSize: 11, fontWeight: '800' },
    fieldLabel: {
      color: t.textSecondary,
      fontSize: 12,
      fontWeight: '700',
      marginTop: 10,
      marginBottom: 6,
    },
    smallInput: {
      backgroundColor: elevatedBg,
      borderRadius: 14,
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
      borderRadius: 999,
    },
    submitBtnText: { color: t.darkTextOnNeon, fontSize: 15, fontWeight: '900' },
  });
}
