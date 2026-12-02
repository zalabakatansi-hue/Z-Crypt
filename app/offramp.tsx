import React, { useState, useEffect, useCallback } from 'react';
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
import {
  ArrowLeft,
  Landmark,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
} from 'lucide-react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { Theme } from '../constants/theme';
import { fetchLiveMarketPrices } from '../services/marketApi';
import { getVerifiedNinProfile, VerifiedNinProfile } from '../services/kycStorage';
import {
  getSavedPayoutAccounts,
  savePayoutAccount,
  SavedPayoutAccount,
} from '../services/payoutAccountsStorage';
import {
  getStoredPasskeyWallet,
  enrollOrUnlockPasskeyWallet,
} from '../services/passkeyWallet';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://z-crypt-server.onrender.com';
const COINS = ['USDC', 'USDT', 'BTC', 'SOL', 'BNB'] as const;
const NGN_PRESETS = [15000, 50000, 100000, 250000];

const NIGERIAN_BANKS = [
  { code: '058', name: 'GTBank' },
  { code: '044', name: 'Access Bank' },
  { code: '057', name: 'Zenith Bank' },
  { code: '033', name: 'UBA' },
  { code: '011', name: 'First Bank' },
  { code: '999992', name: 'OPay' },
  { code: '999991', name: 'PalmPay' },
  { code: '50515', name: 'Moniepoint MFB' },
];

export default function OfframpScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ coin?: string }>();
  const initialCoin = COINS.includes((params.coin as any) || '')
    ? (params.coin as (typeof COINS)[number])
    : 'USDC';

  const [selectedCoin, setSelectedCoin] = useState<(typeof COINS)[number]>(initialCoin);
  const [ngnAmount, setNgnAmount] = useState('50000');
  const [selectedBank, setSelectedBank] = useState(NIGERIAN_BANKS[0]);
  const [accountNumber, setAccountNumber] = useState('');
  const [resolvedName, setResolvedName] = useState<string | null>(null);
  const [nameMatchesNin, setNameMatchesNin] = useState<boolean | null>(null);
  const [mismatchReason, setMismatchReason] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [ninProfile, setNinProfile] = useState<VerifiedNinProfile | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<SavedPayoutAccount[]>([]);
  const [ngnRate, setNgnRate] = useState(1620);
  const [pricesUsd, setPricesUsd] = useState<Record<string, number>>({
    USDC: 1,
    USDT: 1,
    BTC: 92400,
    SOL: 185,
    BNB: 640,
  });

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

  useFocusEffect(
    useCallback(() => {
      getVerifiedNinProfile().then(setNinProfile);
      getSavedPayoutAccounts().then(setSavedAccounts);
    }, [])
  );

  const numericNgn = Number(ngnAmount.replace(/[^0-9.]/g, '')) || 0;
  const cryptoNeeded = numericNgn / ngnRate / (pricesUsd[selectedCoin] || 1);

  const resolveBankAccount = useCallback(
    async (code: string, acct: string, ninValue?: string) => {
      const cleanAcct = acct.replace(/\D/g, '');
      if (cleanAcct.length !== 10) {
        setResolvedName(null);
        setNameMatchesNin(null);
        setMismatchReason(null);
        return;
      }

      setResolving(true);
      try {
        const res = await fetch(`${API_BASE}/api/bank/resolve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bankCode: code,
            accountNumber: cleanAcct,
            nin: ninValue || ninProfile?.nin || '',
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.resolved) {
          setResolvedName(null);
          setNameMatchesNin(false);
          setMismatchReason(data.error || 'Could not verify bank account.');
          return;
        }
        setResolvedName(data.accountName);
        setNameMatchesNin(Boolean(data.nameMatchesNin));
        setMismatchReason(data.mismatchReason || null);
      } catch {
        setResolvedName(null);
        setNameMatchesNin(null);
        setMismatchReason('Unable to reach bank verification service.');
      } finally {
        setResolving(false);
      }
    },
    [ninProfile?.nin]
  );

  useEffect(() => {
    const cleanAcct = accountNumber.replace(/\D/g, '');
    if (cleanAcct.length === 10) {
      resolveBankAccount(selectedBank.code, cleanAcct, ninProfile?.nin);
    } else {
      setResolvedName(null);
      setNameMatchesNin(null);
      setMismatchReason(null);
    }
  }, [accountNumber, selectedBank.code, ninProfile?.nin, resolveBankAccount]);

  const handleSelectSavedAccount = (item: SavedPayoutAccount) => {
    const matchedBank =
      NIGERIAN_BANKS.find((b) => b.code === item.bankCode) || {
        code: item.bankCode,
        name: item.bankName,
      };
    setSelectedBank(matchedBank);
    setAccountNumber(item.accountNumber);
    setResolvedName(item.accountName);
  };

  const handleExecutePayout = async () => {
    const cleanAcct = accountNumber.replace(/\D/g, '');

    if (!ninProfile) {
      Alert.alert(
        'NIN Verification Required',
        'Complete your one-time 11-digit NIN + live selfie check before transferring NGN.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Verify NIN', onPress: () => router.push('/kyc') },
        ]
      );
      return;
    }

    if (numericNgn < 1000) {
      Alert.alert('Minimum Transfer', 'Enter at least ₦1,000 NGN.');
      return;
    }
    if (cleanAcct.length !== 10) {
      Alert.alert('Invalid Account', 'Enter a valid 10-digit Nigerian bank account number.');
      return;
    }
    if (nameMatchesNin === false) {
      Alert.alert(
        'Name Mismatch',
        mismatchReason || 'Bank account name must match your verified NIN name.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const wallet = await enrollOrUnlockPasskeyWallet(
        `Authorize NGN Transfer of ₦${numericNgn.toLocaleString('en-NG')}`
      );
      const storedWallet = wallet || (await getStoredPasskeyWallet());

      const res = await fetch(`${API_BASE}/api/offramp/payout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nin: ninProfile.nin,
          coin: selectedCoin,
          cryptoAmount: Number(cryptoNeeded.toFixed(6)),
          amountNgn: numericNgn,
          bankCode: selectedBank.code,
          bankName: selectedBank.name,
          accountNumber: cleanAcct,
          walletAddress: storedWallet?.addresses?.evm || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'NGN bank transfer failed.');
      }

      const finalAcctName = data.payout?.accountName || resolvedName || ninProfile.fullName;
      const updatedAccounts = await savePayoutAccount({
        bankCode: selectedBank.code,
        bankName: selectedBank.name,
        accountNumber: cleanAcct,
        accountName: finalAcctName,
      });
      setSavedAccounts(updatedAccounts);

      Alert.alert(
        'NGN Transfer Sent',
        `₦${numericNgn.toLocaleString('en-NG')} sent to ${finalAcctName} (${selectedBank.name} • ${cleanAcct}). Ref: ${data.payout.id}`,
        [{ text: 'View History', onPress: () => router.push('/transactions') }]
      );
    } catch (err: any) {
      Alert.alert('Transfer Failed', err?.message || 'Unable to process NGN bank transfer.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <ArrowLeft size={22} color={Theme.textPrimary} />
          <Text style={styles.headerTitle}>Sell Crypto & NGN Bank Transfer</Text>
        </TouchableOpacity>

        {ninProfile ? (
          <View style={styles.verifiedBanner}>
            <ShieldCheck size={17} color={Theme.neonGreen} />
            <Text style={styles.verifiedText}>
              NIN Verified: {ninProfile.fullName} (Payouts must match this name)
            </Text>
          </View>
        ) : (
          <TouchableOpacity style={styles.warningBanner} onPress={() => router.push('/kyc')}>
            <AlertTriangle size={17} color={Theme.neonCyan} />
            <Text style={styles.warningText}>
              Complete 1-time NIN + selfie verification to enable NGN bank transfers. Tap here.
            </Text>
          </TouchableOpacity>
        )}

        <View style={styles.card}>
          <Text style={styles.label}>SELL ASSET</Text>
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

          <Text style={styles.label}>PAYOUT AMOUNT (NGN)</Text>
          <View style={styles.inputRow}>
            <Text style={styles.currencyPrefix}>₦</Text>
            <TextInput
              style={styles.amountInput}
              value={ngnAmount}
              onChangeText={setNgnAmount}
              keyboardType="numeric"
              placeholder="50000"
              placeholderTextColor={Theme.textSecondary}
            />
          </View>

          <View style={styles.presetRow}>
            {NGN_PRESETS.map((amt) => (
              <TouchableOpacity
                key={amt}
                style={styles.presetChip}
                onPress={() => setNgnAmount(String(amt))}
              >
                <Text style={styles.presetText}>₦{(amt / 1000).toFixed(0)}k</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.quoteSub}>
            Estimated {selectedCoin} debited: {cryptoNeeded.toFixed(selectedCoin === 'BTC' ? 6 : 4)}{' '}
            {selectedCoin} (@ ₦{ngnRate.toLocaleString('en-NG')}/$)
          </Text>
        </View>

        <View style={styles.card}>
          {savedAccounts.length > 0 && (
            <>
              <View style={styles.savedHeader}>
                <Sparkles size={14} color={Theme.neonCyan} />
                <Text style={styles.label}>SAVED NGN PAYOUT ACCOUNTS (ONE-TAP)</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.savedScroll}>
                {savedAccounts.map((acc) => (
                  <TouchableOpacity
                    key={acc.id}
                    style={styles.savedChip}
                    onPress={() => handleSelectSavedAccount(acc)}
                  >
                    <Text style={styles.savedBank}>{acc.bankName}</Text>
                    <Text style={styles.savedAcct}>
                      {acc.accountNumber} • {acc.accountName}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </>
          )}

          <Text style={styles.label}>SELECT NIGERIAN BANK</Text>
          <View style={styles.bankGrid}>
            {NIGERIAN_BANKS.map((bank) => {
              const active = selectedBank.code === bank.code;
              return (
                <TouchableOpacity
                  key={bank.code}
                  style={[styles.bankChip, active && styles.bankChipActive]}
                  onPress={() => setSelectedBank(bank)}
                >
                  <Text style={[styles.bankText, active && styles.bankTextActive]}>{bank.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.label, { marginTop: 14 }]}>10-DIGIT ACCOUNT NUMBER</Text>
          <TextInput
            style={styles.acctInput}
            value={accountNumber}
            onChangeText={(txt) => setAccountNumber(txt.replace(/\D/g, '').slice(0, 10))}
            keyboardType="number-pad"
            maxLength={10}
            placeholder="0123456789"
            placeholderTextColor={Theme.textSecondary}
          />

          {resolving && (
            <View style={styles.resolveRow}>
              <ActivityIndicator size="small" color={Theme.neonCyan} />
              <Text style={styles.resolveText}>Resolving bank account name...</Text>
            </View>
          )}

          {resolvedName && !resolving && (
            <View
              style={[
                styles.resolvedBox,
                nameMatchesNin === false ? styles.mismatchBox : styles.matchedBox,
              ]}
            >
              {nameMatchesNin === false ? (
                <AlertTriangle size={16} color="#FF6B6B" />
              ) : (
                <CheckCircle2 size={16} color={Theme.neonGreen} />
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.resolvedName}>{resolvedName}</Text>
                <Text style={styles.resolvedHint}>
                  {mismatchReason || 'Verified account holder matches your NIN profile.'}
                </Text>
              </View>
            </View>
          )}
        </View>

        <TouchableOpacity
          style={[styles.payoutBtn, (submitting || nameMatchesNin === false) && { opacity: 0.6 }]}
          disabled={submitting || nameMatchesNin === false}
          onPress={handleExecutePayout}
        >
          {submitting ? (
            <ActivityIndicator color={Theme.darkTextOnNeon} />
          ) : (
            <>
              <Landmark size={18} color={Theme.darkTextOnNeon} />
              <Text style={styles.payoutBtnText}>
                Transfer ₦{numericNgn.toLocaleString('en-NG')} to Bank
              </Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  headerTitle: { color: Theme.textPrimary, fontSize: 19, fontWeight: '800' },
  verifiedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#07291E',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: Theme.neonGreen,
    marginBottom: 14,
  },
  verifiedText: { color: Theme.textPrimary, fontSize: 12, fontWeight: '700', flex: 1 },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#071F29',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    marginBottom: 14,
  },
  warningText: { color: Theme.neonCyan, fontSize: 12, fontWeight: '700', flex: 1 },
  card: {
    backgroundColor: Theme.card,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 16,
  },
  label: { color: Theme.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.7, marginBottom: 8 },
  coinRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  coinChip: {
    paddingHorizontal: 13,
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
  currencyPrefix: { color: Theme.neonCyan, fontSize: 22, fontWeight: '900', marginRight: 6 },
  amountInput: { flex: 1, color: Theme.textPrimary, fontSize: 24, fontWeight: '900', paddingVertical: 12 },
  presetRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  presetChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
    alignItems: 'center',
  },
  presetText: { color: Theme.neonGreen, fontSize: 12, fontWeight: '800' },
  quoteSub: { color: Theme.neonCyan, fontSize: 12, marginTop: 12, fontWeight: '700' },
  savedHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  savedScroll: { marginBottom: 14 },
  savedChip: {
    backgroundColor: '#071F29',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    marginRight: 8,
    maxWidth: 220,
  },
  savedBank: { color: Theme.neonCyan, fontSize: 12, fontWeight: '800' },
  savedAcct: { color: Theme.textPrimary, fontSize: 11, marginTop: 2 },
  bankGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bankChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  bankChipActive: { backgroundColor: '#071F29', borderColor: Theme.neonCyan },
  bankText: { color: Theme.textSecondary, fontSize: 12, fontWeight: '700' },
  bankTextActive: { color: Theme.neonCyan },
  acctInput: {
    backgroundColor: Theme.cardElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Theme.border,
    color: Theme.textPrimary,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  resolveRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  resolveText: { color: Theme.neonCyan, fontSize: 12 },
  resolvedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  matchedBox: { backgroundColor: '#07291E', borderColor: Theme.neonGreen },
  mismatchBox: { backgroundColor: '#2B0D0D', borderColor: '#FF6B6B' },
  resolvedName: { color: Theme.textPrimary, fontSize: 13, fontWeight: '900' },
  resolvedHint: { color: Theme.textSecondary, fontSize: 11, marginTop: 2 },
  payoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.neonGreen,
    paddingVertical: 15,
    borderRadius: 16,
  },
  payoutBtnText: { color: Theme.darkTextOnNeon, fontSize: 15, fontWeight: '900' },
});
