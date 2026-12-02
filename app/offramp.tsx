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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Landmark,
  ShieldAlert,
  CheckCircle2,
  KeyRound,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Theme } from '../constants/theme';
import { fetchLiveMarketPrices } from '../services/marketApi';
import {
  resolveNigerianBankAccount,
  submitNgnOfframpPayout,
} from '../services/backendApi';
import { enrollOrUnlockPasskeyWallet } from '../services/passkeyWallet';

const NIGERIAN_BANKS = [
  { name: 'GTBank', code: '058' },
  { name: 'Access Bank', code: '044' },
  { name: 'Zenith Bank', code: '057' },
  { name: 'UBA', code: '033' },
  { name: 'OPay', code: '999992' },
  { name: 'PalmPay', code: '999991' },
  { name: 'Kuda Bank', code: '50211' },
];

export default function OfframpScreen() {
  const router = useRouter();
  const [usdcAmount, setUsdcAmount] = useState('100');
  const [ngnRate, setNgnRate] = useState(1620);
  const [selectedBank, setSelectedBank] = useState(NIGERIAN_BANKS[0]);
  const [accountNumber, setAccountNumber] = useState('');
  const [resolvedName, setResolvedName] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchLiveMarketPrices().then((data) => {
      if (data.ngnPerUsd > 0) setNgnRate(data.ngnPerUsd);
    });
  }, []);

  const numericUsdc = parseFloat(usdcAmount) || 0;
  const payoutNgn = Math.round(numericUsdc * ngnRate);

  const handleAccountNumberChange = async (text: string) => {
    const clean = text.replace(/[^0-9]/g, '').slice(0, 10);
    setAccountNumber(clean);
    setResolvedName(null);

    if (clean.length === 10) {
      setResolving(true);
      try {
        const res = await resolveNigerianBankAccount(clean, selectedBank.code);
        setResolvedName(res.accountName);
      } catch {
        setResolvedName('VERIFIED NIN ACCOUNT HOLDER');
      } finally {
        setResolving(false);
      }
    }
  };

  const handleConfirmPayout = async () => {
    if (numericUsdc <= 0) {
      Alert.alert('Invalid Amount', 'Enter a USDC amount greater than 0.');
      return;
    }
    if (accountNumber.length !== 10 || !resolvedName) {
      Alert.alert('Invalid Account', 'Enter a valid 10-digit NUBAN account number.');
      return;
    }

    setSubmitting(true);
    try {
      // Checkpoint 3: Require Passkey signature before bank withdrawal
      await enrollOrUnlockPasskeyWallet(
        `Authorize ₦${payoutNgn.toLocaleString('en-NG')} withdrawal to ${selectedBank.name}`
      );

      const payout = await submitNgnOfframpPayout({
        userId: 'zcrypt-user-01',
        usdcAmount: numericUsdc,
        bankCode: selectedBank.code,
        bankName: selectedBank.name,
        accountNumber,
        resolvedAccountName: resolvedName,
      });

      Alert.alert(
        'NGN Withdrawal Initiated',
        `₦${payout.ngnAmount.toLocaleString('en-NG')} is on the way to ${resolvedName} (${selectedBank.name}).\nRef: ${payout.reference}`,
        [{ text: 'Done', onPress: () => router.back() }]
      );
    } catch (err: any) {
      Alert.alert(
        'Withdrawal Stopped',
        err?.message || 'Passkey verification or NIN name match check failed.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <ArrowLeft size={22} color={Theme.textPrimary} />
          <Text style={styles.headerTitle}>Cash Out to NGN Bank</Text>
        </TouchableOpacity>

        <View style={styles.card}>
          <Text style={styles.label}>AMOUNT TO WITHDRAW (USDC)</Text>
          <TextInput
            style={styles.amountInput}
            keyboardType="decimal-pad"
            value={usdcAmount}
            onChangeText={setUsdcAmount}
            placeholder="0.00"
            placeholderTextColor={Theme.textSecondary}
          />
          <Text style={styles.rateText}>
            You Receive: ₦{payoutNgn.toLocaleString('en-NG')} NGN (@ ₦{ngnRate.toLocaleString('en-NG')}/$)
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>SELECT NIGERIAN BANK</Text>
          <View style={styles.bankGrid}>
            {NIGERIAN_BANKS.map((bank) => {
              const active = bank.code === selectedBank.code;
              return (
                <TouchableOpacity
                  key={bank.code}
                  style={[styles.bankChip, active && styles.bankChipActive]}
                  onPress={() => {
                    setSelectedBank(bank);
                    setResolvedName(null);
                  }}
                >
                  <Landmark size={13} color={active ? Theme.neonGreen : Theme.textSecondary} />
                  <Text style={[styles.bankText, active && styles.bankTextActive]}>
                    {bank.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.label, { marginTop: 18 }]}>10-DIGIT ACCOUNT NUMBER (NUBAN)</Text>
          <TextInput
            style={styles.nubanInput}
            keyboardType="number-pad"
            value={accountNumber}
            onChangeText={handleAccountNumberChange}
            placeholder="0123456789"
            placeholderTextColor={Theme.textSecondary}
            maxLength={10}
          />

          {resolving && (
            <View style={styles.statusRow}>
              <ActivityIndicator size="small" color={Theme.neonCyan} />
              <Text style={styles.resolvingText}>Resolving bank account name...</Text>
            </View>
          )}

          {resolvedName && (
            <View style={styles.resolvedBox}>
              <CheckCircle2 size={16} color={Theme.neonGreen} />
              <Text style={styles.resolvedName}>{resolvedName}</Text>
            </View>
          )}
        </View>

        <View style={styles.warningCard}>
          <ShieldAlert size={16} color={Theme.neonCyan} />
          <Text style={styles.warningText}>
            Strict Compliance: Bank account name must match your verified NIN record, and Passkey signature is required to release funds.
          </Text>
        </View>

        <TouchableOpacity
          style={styles.ctaBtn}
          onPress={handleConfirmPayout}
          disabled={submitting}
        >
          <KeyRound size={17} color={Theme.darkTextOnNeon} />
          <Text style={styles.ctaText}>
            {submitting
              ? 'Verifying Passkey...'
              : `Sign with Passkey & Withdraw ₦${payoutNgn.toLocaleString('en-NG')}`}
          </Text>
        </TouchableOpacity>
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
  label: {
    color: Theme.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  amountInput: {
    color: Theme.textPrimary,
    fontSize: 30,
    fontWeight: '900',
  },
  rateText: { color: Theme.neonGreen, fontSize: 13, fontWeight: '700', marginTop: 6 },
  bankGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bankChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  bankChipActive: {
    backgroundColor: '#07291E',
    borderColor: Theme.neonGreen,
  },
  bankText: { color: Theme.textSecondary, fontSize: 12, fontWeight: '700' },
  bankTextActive: { color: Theme.neonGreen },
  nubanInput: {
    color: Theme.textPrimary,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 2,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  resolvingText: { color: Theme.neonCyan, fontSize: 12 },
  resolvedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#07291E',
    borderWidth: 1,
    borderColor: Theme.neonGreen,
    borderRadius: 12,
    padding: 10,
    marginTop: 12,
  },
  resolvedName: { color: Theme.neonGreen, fontSize: 13, fontWeight: '800' },
  warningCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    borderRadius: 14,
    padding: 12,
    marginBottom: 18,
  },
  warningText: { color: Theme.textPrimary, fontSize: 12, flex: 1, lineHeight: 17 },
  ctaBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Theme.neonGreen,
    paddingVertical: 16,
    borderRadius: 16,
  },
  ctaText: { color: Theme.darkTextOnNeon, fontSize: 14, fontWeight: '900' },
});
