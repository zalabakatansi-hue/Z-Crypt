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
import {
  ArrowLeft,
  Landmark,
  ShieldCheck,
  KeyRound,
  CheckCircle2,
  BookmarkCheck,
} from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Theme } from '../constants/theme';
import { fetchLiveMarketPrices } from '../services/marketApi';
import { enrollOrUnlockPasskeyWallet } from '../services/passkeyWallet';
import { getVerifiedNinProfile, VerifiedNinProfile } from '../services/kycStorage';
import {
  getSavedPayoutAccounts,
  savePayoutAccount,
  SavedPayoutAccount,
} from '../services/payoutAccountsStorage';

type SellCoin = 'USDC' | 'USDT' | 'BTC' | 'ETH' | 'SOL' | 'TON' | 'BNB';

const COINS: SellCoin[] = ['USDC', 'USDT', 'BTC', 'ETH', 'SOL', 'TON', 'BNB'];

const COIN_DEFAULT_PRICES: Record<SellCoin, number> = {
  USDC: 1.0,
  USDT: 1.0,
  BTC: 92400,
  ETH: 3380,
  SOL: 185,
  TON: 6.45,
  BNB: 640,
};

const PRESET_NGN = ['5000', '10000', '50000', '100000'];
const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://z-crypt-server.onrender.com';

export default function SellCryptoScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ coin?: string }>();

  const initialCoin: SellCoin =
    params.coin && COINS.includes(params.coin.toUpperCase() as SellCoin)
      ? (params.coin.toUpperCase() as SellCoin)
      : 'USDC';

  const [selectedCoin, setSelectedCoin] = useState<SellCoin>(initialCoin);
  const [ngnInput, setNgnInput] = useState('50000');
  const [ngnRate, setNgnRate] = useState(1620);
  const [coinPrices, setCoinPrices] = useState<Record<SellCoin, number>>(COIN_DEFAULT_PRICES);
  const [kycProfile, setKycProfile] = useState<VerifiedNinProfile | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<SavedPayoutAccount[]>([]);
  const [bankCode, setBankCode] = useState('058');
  const [bankName, setBankName] = useState('GTBank Nigeria');
  const [accountNumber, setAccountNumber] = useState('');
  const [resolvedName, setResolvedName] = useState('');
  const [resolving, setResolving] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (params.coin && COINS.includes(params.coin.toUpperCase() as SellCoin)) {
      setSelectedCoin(params.coin.toUpperCase() as SellCoin);
    }
  }, [params.coin]);

  useEffect(() => {
    getVerifiedNinProfile().then((profile) => {
      if (profile) setKycProfile(profile);
    });
    getSavedPayoutAccounts().then((list) => {
      setSavedAccounts(list);
      if (list.length > 0 && !accountNumber) {
        const latest = list[0];
        setBankCode(latest.bankCode);
        setBankName(latest.bankName);
        setAccountNumber(latest.accountNumber);
        setResolvedName(latest.accountName);
      }
    });
    fetchLiveMarketPrices().then((live) => {
      if (live.ngnPerUsd > 0) setNgnRate(live.ngnPerUsd);
      setCoinPrices((prev) => ({
        ...prev,
        BTC: live.btcUsd > 0 ? live.btcUsd : prev.BTC,
        SOL: live.solUsd > 0 ? live.solUsd : prev.SOL,
        BNB: live.bnbUsd > 0 ? live.bnbUsd : prev.BNB,
      }));
    });
  }, []);

  const handleSelectSavedAccount = (item: SavedPayoutAccount) => {
    setBankCode(item.bankCode);
    setBankName(item.bankName);
    setAccountNumber(item.accountNumber);
    setResolvedName(item.accountName);
  };

  const numericNgn = parseFloat(ngnInput.replace(/,/g, '')) || 0;
  const usdEquivalent = ngnRate > 0 ? numericNgn / ngnRate : 0;
  const unitPriceUsd = coinPrices[selectedCoin] || 1;
  const cryptoNeeded = unitPriceUsd > 0 ? usdEquivalent / unitPriceUsd : 0;
  const formattedCrypto = cryptoNeeded >= 1 ? cryptoNeeded.toFixed(4) : cryptoNeeded.toFixed(6);

  const handleResolveAccount = async () => {
    if (accountNumber.length !== 10) {
      Alert.alert('Invalid Account', 'Enter a 10-digit Nigerian bank account number.');
      return;
    }
    setResolving(true);
    try {
      const res = await fetch(`${API_BASE}/api/bank/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bankCode,
          accountNumber,
          nin: kycProfile?.nin || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.resolved) {
        throw new Error(data.error || 'Could not resolve bank account.');
      }
      if (data.ninVerified && data.nameMatchesNin === false) {
        Alert.alert(
          'Account Name Mismatch',
          data.mismatchReason || 'Bank account name must match your verified profile.'
        );
      }
      setResolvedName(data.accountName);
    } catch (err: any) {
      Alert.alert('Resolution Failed', err?.message || 'Unable to verify bank account.');
    } finally {
      setResolving(false);
    }
  };

  const handleConfirmSell = async () => {
    if (!kycProfile) {
      Alert.alert(
        'One-Time KYC Required',
        'Complete your quick one-time NIN verification first to unlock NGN bank payouts.',
        [
          { text: 'Verify Now', onPress: () => router.push('/kyc') },
          { text: 'Cancel', style: 'cancel' },
        ]
      );
      return;
    }
    if (numericNgn < 1000) {
      Alert.alert('Minimum Amount', 'Enter at least ₦1,000 NGN to sell crypto.');
      return;
    }
    if (accountNumber.length !== 10) {
      Alert.alert('Bank Account Required', 'Enter a valid 10-digit NGN payout account.');
      return;
    }

    try {
      await enrollOrUnlockPasskeyWallet(`Authorize Sell ${formattedCrypto} ${selectedCoin} for NGN`);
    } catch (err: any) {
      Alert.alert('Passkey Required', err?.message || 'Biometric passkey verification is required.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/api/offramp/payout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nin: kycProfile.nin,
          coin: selectedCoin,
          cryptoAmount: Number(formattedCrypto),
          amountNgn: numericNgn,
          bankCode,
          bankName,
          accountNumber,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Payout failed.');
      }

      const finalAcctName = data.payout?.accountName || resolvedName || kycProfile.fullName;
      const updatedList = await savePayoutAccount({
        bankCode,
        bankName,
        accountNumber,
        accountName: finalAcctName,
      });
      setSavedAccounts(updatedList);

      Alert.alert(
        `Payout ${data.payout?.id || 'Initiated'}`,
        `Sold ${formattedCrypto} ${selectedCoin} for ₦${numericNgn.toLocaleString('en-NG')} to ${finalAcctName} (${bankName}).`,
        [{ text: 'Done', onPress: () => router.back() }]
      );
    } catch (err: any) {
      Alert.alert('Payout Error', err?.message || 'Unable to process NGN payout.');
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
          <Text style={styles.headerTitle}>Sell {selectedCoin} for NGN</Text>
        </TouchableOpacity>

        <Text style={styles.sectionLabel}>1. SELECT CRYPTO TO SELL</Text>
        <View style={styles.chipRow}>
          {COINS.map((coin) => {
            const active = coin === selectedCoin;
            return (
              <TouchableOpacity
                key={coin}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setSelectedCoin(coin)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{coin}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>2. YOU RECEIVE IN BANK (NIGERIAN NAIRA - NGN)</Text>
          <View style={styles.ngnInputRow}>
            <Text style={styles.currencyPrefix}>₦</Text>
            <TextInput
              style={styles.amountInput}
              keyboardType="numeric"
              value={ngnInput}
              onChangeText={(txt) => setNgnInput(txt.replace(/[^0-9]/g, ''))}
              placeholder="50000"
              placeholderTextColor={Theme.textSecondary}
            />
          </View>

          <View style={styles.presetRow}>
            {PRESET_NGN.map((amt) => {
              const active = ngnInput === amt;
              return (
                <TouchableOpacity
                  key={amt}
                  style={[styles.presetChip, active && styles.presetChipActive]}
                  onPress={() => setNgnInput(amt)}
                >
                  <Text style={[styles.presetText, active && styles.presetTextActive]}>
                    ₦{Number(amt).toLocaleString('en-NG')}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.sellSummary}>
            <Text style={styles.summaryLabel}>CRYPTO DEDUCTED FROM WALLET</Text>
            <Text style={styles.summaryCrypto}>
              {formattedCrypto} {selectedCoin}
            </Text>
            <Text style={styles.summaryMeta}>
              ≈ ${usdEquivalent.toFixed(2)} USD • Payout Rate: ₦{ngnRate.toLocaleString('en-NG')}/$
            </Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>3. NIGERIAN BANK ACCOUNT</Text>

          {savedAccounts.length > 0 && (
            <View style={styles.savedSection}>
              <View style={styles.savedHeader}>
                <BookmarkCheck size={14} color={Theme.neonGreen} />
                <Text style={styles.savedTitle}>SAVED PAYOUT ACCOUNTS (TAP TO USE)</Text>
              </View>
              {savedAccounts.map((item) => {
                const isSelected =
                  item.accountNumber === accountNumber && item.bankCode === bankCode;
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[styles.savedCard, isSelected && styles.savedCardActive]}
                    onPress={() => handleSelectSavedAccount(item)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.savedBankLine}>
                        {item.bankName} • {item.accountNumber}
                      </Text>
                      <Text style={styles.savedHolder}>{item.accountName}</Text>
                    </View>
                    {isSelected && <CheckCircle2 size={16} color={Theme.neonGreen} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          <View style={styles.bankRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={bankCode}
              onChangeText={(val) => {
                setBankCode(val);
                setResolvedName('');
              }}
              placeholder="Code (e.g. 058)"
              placeholderTextColor={Theme.textSecondary}
            />
            <TextInput
              style={[styles.input, { flex: 2 }]}
              value={bankName}
              onChangeText={(val) => {
                setBankName(val);
                setResolvedName('');
              }}
              placeholder="Bank Name"
              placeholderTextColor={Theme.textSecondary}
            />
          </View>

          <TextInput
            style={[styles.input, { marginTop: 10 }]}
            keyboardType="numeric"
            maxLength={10}
            value={accountNumber}
            onChangeText={(txt) => {
              setAccountNumber(txt.replace(/[^0-9]/g, ''));
              setResolvedName('');
            }}
            placeholder="10-digit NUBAN account number"
            placeholderTextColor={Theme.textSecondary}
          />

          <TouchableOpacity style={styles.resolveBtn} onPress={handleResolveAccount}>
            <Text style={styles.resolveBtnText}>
              {resolving ? 'Resolving Account...' : 'Verify Bank Account Name'}
            </Text>
          </TouchableOpacity>

          {resolvedName ? (
            <View style={styles.resolvedBox}>
              <CheckCircle2 size={16} color={Theme.neonGreen} />
              <Text style={styles.resolvedText}>{resolvedName}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.infoBanner}>
          <ShieldCheck size={16} color={Theme.neonCyan} />
          <Text style={styles.infoText}>
            {kycProfile
              ? `Verified as ${kycProfile.fullName}. Authorize payout with your Passkey.`
              : 'Requires Passkey signature. Payouts settle to your verified bank account.'}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.ctaBtn}
          onPress={handleConfirmSell}
          disabled={submitting}
        >
          <KeyRound size={17} color={Theme.darkTextOnNeon} />
          <Landmark size={17} color={Theme.darkTextOnNeon} />
          <Text style={styles.ctaText}>
            {submitting
              ? 'Processing Sell Order...'
              : `Sell ${formattedCrypto} ${selectedCoin} • Get ₦${numericNgn.toLocaleString('en-NG')}`}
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
  sectionLabel: {
    color: Theme.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  chipActive: { backgroundColor: '#07291E', borderColor: Theme.neonGreen },
  chipText: { color: Theme.textSecondary, fontSize: 13, fontWeight: '800' },
  chipTextActive: { color: Theme.neonGreen },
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
  ngnInputRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  currencyPrefix: { color: Theme.neonCyan, fontSize: 28, fontWeight: '900' },
  amountInput: { flex: 1, color: Theme.textPrimary, fontSize: 30, fontWeight: '900' },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  presetChipActive: { backgroundColor: '#071F29', borderColor: Theme.neonCyan },
  presetText: { color: Theme.textSecondary, fontSize: 11, fontWeight: '700' },
  presetTextActive: { color: Theme.neonCyan, fontWeight: '800' },
  sellSummary: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: Theme.border,
  },
  summaryLabel: {
    color: Theme.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  summaryCrypto: { color: Theme.neonCyan, fontSize: 22, fontWeight: '900', marginTop: 4 },
  summaryMeta: { color: Theme.textSecondary, fontSize: 12, marginTop: 4 },
  savedSection: { marginBottom: 14, gap: 8 },
  savedHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  savedTitle: { color: Theme.neonGreen, fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  savedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 11,
    borderRadius: 12,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  savedCardActive: {
    backgroundColor: '#07291E',
    borderColor: Theme.neonGreen,
  },
  savedBankLine: { color: Theme.textPrimary, fontSize: 13, fontWeight: '800' },
  savedHolder: { color: Theme.textSecondary, fontSize: 11, marginTop: 2 },
  bankRow: { flexDirection: 'row', gap: 8 },
  input: {
    backgroundColor: Theme.cardElevated,
    borderRadius: 12,
    padding: 12,
    color: Theme.textPrimary,
    borderWidth: 1,
    borderColor: Theme.border,
    fontSize: 14,
  },
  resolveBtn: {
    marginTop: 10,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  resolveBtnText: { color: Theme.neonCyan, fontSize: 12, fontWeight: '800' },
  resolvedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#07291E',
    borderWidth: 1,
    borderColor: Theme.neonGreen,
  },
  resolvedText: { color: Theme.neonGreen, fontSize: 12, fontWeight: '800' },
  infoBanner: {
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
  infoText: { color: Theme.textPrimary, fontSize: 12, flex: 1, lineHeight: 17 },
  ctaBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Theme.neonGreen,
    paddingVertical: 16,
    borderRadius: 16,
  },
  ctaText: { color: Theme.darkTextOnNeon, fontSize: 13, fontWeight: '900' },
});
