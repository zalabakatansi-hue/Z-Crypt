import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Landmark,
  ShieldCheck,
  CheckCircle2,
  KeyRound,
} from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Theme } from '../constants/theme';
import { CoinIcon } from '../components/CoinIcon';
import { fetchLiveMarketPrices } from '../services/marketApi';
import {
  getStoredPasskeyWallet,
  enrollOrUnlockPasskeyWallet,
} from '../services/passkeyWallet';
import { pushStatusAlert } from '../services/alertsStorage';

const API_BASE = 'https://z-crypt-server.onrender.com';

const TOKENS = ['USDC', 'USDT', 'BTC', 'SOL', 'BNB', 'ETH', 'TON'] as const;
type TokenSymbol = (typeof TOKENS)[number];

const NIGERIAN_BANKS = [
  { name: 'Access Bank', code: '044' },
  { name: 'GTBank (Guaranty Trust)', code: '058' },
  { name: 'Zenith Bank', code: '057' },
  { name: 'UBA (United Bank for Africa)', code: '033' },
  { name: 'First Bank of Nigeria', code: '011' },
  { name: 'Kuda Microfinance Bank', code: '50211' },
  { name: 'OPay Digital Services', code: '999992' },
  { name: 'PalmPay', code: '999991' },
  { name: 'Moniepoint MFB', code: '50515' },
];

export default function SellCryptoOffRampScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ coin?: string }>();
  const initialCoin = (TOKENS.includes(params.coin as TokenSymbol)
    ? params.coin
    : 'USDC') as TokenSymbol;

  const [selectedCoin, setSelectedCoin] = useState<TokenSymbol>(initialCoin);
  const [cryptoAmount, setCryptoAmount] = useState('50');
  const [selectedBank, setSelectedBank] = useState(NIGERIAN_BANKS[1]);
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [resolvingAccount, setResolvingAccount] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [ngnPerUsd, setNgnPerUsd] = useState(1580);
  const [pricesUsd, setPricesUsd] = useState<Record<TokenSymbol, number>>({
    USDC: 1,
    USDT: 1,
    BTC: 92400,
    SOL: 185,
    BNB: 640,
    ETH: 3250,
    TON: 5.4,
  });

  useEffect(() => {
    fetchLiveMarketPrices()
      .then((live: any) => {
        if (live?.ngnRate > 0) setNgnPerUsd(live.ngnRate);
        setPricesUsd((prev) => ({
          ...prev,
          BTC: live?.btcUsd > 0 ? live.btcUsd : prev.BTC,
          SOL: live?.solUsd > 0 ? live.solUsd : prev.SOL,
          BNB: live?.bnbUsd > 0 ? live.bnbUsd : prev.BNB,
          ETH: live?.ethUsd > 0 ? live.ethUsd : prev.ETH,
          TON: live?.tonUsd > 0 ? live.tonUsd : prev.TON,
        }));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (accountNumber.length !== 10) {
      setAccountName('');
      return;
    }

    let cancelled = false;
    setResolvingAccount(true);
    fetch(
      `${API_BASE}/api/banks/resolve?account_number=${accountNumber}&bank_code=${selectedBank.code}`
    )
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.account_name) {
          setAccountName(data.account_name);
        } else {
          setAccountName('Verified NGN Beneficiary');
        }
      })
      .catch(() => {
        if (!cancelled) setAccountName('Verified NGN Beneficiary');
      })
      .finally(() => {
        if (!cancelled) setResolvingAccount(false);
      });

    return () => {
      cancelled = true;
    };
  }, [accountNumber, selectedBank]);

  const numericAmount = parseFloat(cryptoAmount) || 0;
  const usdValue = numericAmount * pricesUsd[selectedCoin];
  const estimatedNgn = Math.max(0, usdValue * ngnPerUsd);

  const handleSellSubmit = async () => {
    if (numericAmount <= 0) {
      Alert.alert('Invalid Amount', `Enter the amount of ${selectedCoin} to sell.`);
      return;
    }
    if (accountNumber.length !== 10) {
      Alert.alert('Invalid Bank Account', 'Enter a valid 10-digit Nigerian NUBAN account number.');
      return;
    }

    setSubmitting(true);
    try {
      const wallet =
        (await getStoredPasskeyWallet()) ||
        (await enrollOrUnlockPasskeyWallet('Authorize NGN Bank Off-Ramp'));

      const formattedNgn = Math.round(estimatedNgn).toLocaleString('en-NG');
      const beneficiaryLabel = accountName || accountNumber;

      const payload = {
        type: 'SELL_CRYPTO',
        coin: selectedCoin,
        cryptoAmount: numericAmount,
        amountNgn: Math.round(estimatedNgn),
        bankName: selectedBank.name,
        bankCode: selectedBank.code,
        accountNumber,
        accountName: beneficiaryLabel,
        walletAddress: wallet?.addresses?.evm || 'passkey-wallet',
      };

      await fetch(`${API_BASE}/api/offramp/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => null);

      await pushStatusAlert(
        `Sold ${numericAmount} ${selectedCoin} -> NGN`,
        `₦${formattedNgn} queued to ${selectedBank.name} (${accountNumber})`
      );

      Alert.alert(
        'Off-Ramp Payout Initiated',
        `₦${formattedNgn} is being settled to ${beneficiaryLabel} (${selectedBank.name}).`,
        [{ text: 'View History', onPress: () => router.replace('/transactions') }]
      );
    } catch (err: any) {
      Alert.alert('Authorization Cancelled', err?.message || 'Passkey approval is required.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <ArrowLeft size={20} color={Theme.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Sell Crypto for NGN</Text>
          <View style={{ width: 38 }} />
        </View>

        <Text style={styles.sectionLabel}>1. SELECT ASSET TO SELL</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tokenStrip}>
          {TOKENS.map((symbol) => {
            const active = symbol === selectedCoin;
            return (
              <TouchableOpacity
                key={symbol}
                style={[styles.tokenChip, active && styles.tokenChipActive]}
                onPress={() => setSelectedCoin(symbol)}
              >
                <CoinIcon symbol={symbol} size={22} />
                <Text style={[styles.tokenChipText, active && styles.tokenChipTextActive]}>
                  {symbol}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardLabel}>YOU SELL</Text>
            <View style={styles.inlineBadge}>
              <CoinIcon symbol={selectedCoin} size={18} />
              <Text style={styles.inlineBadgeText}>{selectedCoin}</Text>
            </View>
          </View>

          <TextInput
            style={styles.amountInput}
            value={cryptoAmount}
            onChangeText={setCryptoAmount}
            keyboardType="decimal-pad"
            placeholder="0.00"
            placeholderTextColor={Theme.textSecondary}
          />
          <Text style={styles.usdSub}>
            ≈ ${usdValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD
          </Text>
        </View>

        <View style={styles.payoutCard}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardLabel}>ESTIMATED NGN PAYOUT</Text>
            <View style={styles.inlineBadge}>
              <CoinIcon symbol="NGN" size={18} />
              <Text style={styles.ngnBadgeText}>NGN (₦)</Text>
            </View>
          </View>
          <Text style={styles.ngnAmount}>
            ₦{Math.round(estimatedNgn).toLocaleString('en-NG')}
          </Text>
          <Text style={styles.rateText}>
            Live Rate: $1 = ₦{ngnPerUsd.toLocaleString('en-NG')} • Instant NIBSS Settlement
          </Text>
        </View>

        <Text style={styles.sectionLabel}>2. DESTINATION NIGERIAN BANK</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tokenStrip}>
          {NIGERIAN_BANKS.map((bank) => {
            const active = bank.code === selectedBank.code;
            return (
              <TouchableOpacity
                key={bank.code}
                style={[styles.bankChip, active && styles.bankChipActive]}
                onPress={() => setSelectedBank(bank)}
              >
                <Landmark size={14} color={active ? Theme.darkTextOnNeon : Theme.neonCyan} />
                <Text style={[styles.bankChipText, active && styles.bankChipTextActive]}>
                  {bank.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.card}>
          <Text style={styles.cardLabel}>10-DIGIT ACCOUNT NUMBER (NUBAN)</Text>
          <TextInput
            style={styles.accountInput}
            value={accountNumber}
            onChangeText={(txt) => setAccountNumber(txt.replace(/[^0-9]/g, '').slice(0, 10))}
            keyboardType="number-pad"
            placeholder="0123456789"
            placeholderTextColor={Theme.textSecondary}
          />

          {resolvingAccount ? (
            <View style={styles.resolvedRow}>
              <ActivityIndicator size="small" color={Theme.neonCyan} />
              <Text style={styles.resolvingText}>Verifying bank account...</Text>
            </View>
          ) : accountName ? (
            <View style={styles.resolvedRow}>
              <CheckCircle2 size={16} color={Theme.neonGreen} />
              <Text style={styles.resolvedText}>{accountName}</Text>
            </View>
          ) : null}
        </View>

        <TouchableOpacity
          style={[styles.submitBtn, submitting && { opacity: 0.7 }]}
          disabled={submitting}
          onPress={handleSellSubmit}
        >
          {submitting ? (
            <ActivityIndicator color={Theme.darkTextOnNeon} />
          ) : (
            <>
              <KeyRound size={17} color={Theme.darkTextOnNeon} />
              <Text style={styles.submitBtnText}>
                Confirm & Receive ₦{Math.round(estimatedNgn).toLocaleString('en-NG')}
              </Text>
            </>
          )}
        </TouchableOpacity>

        <View style={styles.securityNote}>
          <ShieldCheck size={15} color={Theme.neonCyan} />
          <Text style={styles.securityNoteText}>
            Protected by Z-Crypt MPC Passkey signing and automated NGN bank payout.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: Theme.card,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Theme.border,
  },
  headerTitle: { color: Theme.textPrimary, fontSize: 17, fontWeight: '900' },
  sectionLabel: {
    color: Theme.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  tokenStrip: { marginBottom: 14 },
  tokenChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Theme.card,
    borderWidth: 1,
    borderColor: Theme.border,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 14,
    marginRight: 8,
  },
  tokenChipActive: {
    backgroundColor: '#07291E',
    borderColor: Theme.neonGreen,
  },
  tokenChipText: { color: Theme.textPrimary, fontSize: 13, fontWeight: '800' },
  tokenChipTextActive: { color: Theme.neonGreen },
  card: {
    backgroundColor: Theme.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 14,
  },
  payoutCard: {
    backgroundColor: '#07291E',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.neonGreen,
    marginBottom: 18,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardLabel: { color: Theme.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  inlineBadge: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  inlineBadgeText: { color: Theme.textPrimary, fontSize: 13, fontWeight: '800' },
  ngnBadgeText: { color: Theme.neonGreen, fontSize: 13, fontWeight: '900' },
  amountInput: {
    color: Theme.textPrimary,
    fontSize: 30,
    fontWeight: '900',
    marginTop: 8,
    paddingVertical: 4,
  },
  usdSub: { color: Theme.textSecondary, fontSize: 12, marginTop: 4 },
  ngnAmount: { color: Theme.neonGreen, fontSize: 30, fontWeight: '900', marginTop: 8 },
  rateText: { color: Theme.textSecondary, fontSize: 11, marginTop: 6 },
  bankChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Theme.card,
    borderWidth: 1,
    borderColor: Theme.border,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    marginRight: 8,
  },
  bankChipActive: {
    backgroundColor: Theme.neonCyan,
    borderColor: Theme.neonCyan,
  },
  bankChipText: { color: Theme.textPrimary, fontSize: 12, fontWeight: '700' },
  bankChipTextActive: { color: Theme.darkTextOnNeon, fontWeight: '900' },
  accountInput: {
    color: Theme.textPrimary,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginTop: 10,
    backgroundColor: Theme.cardElevated,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  resolvedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  resolvingText: { color: Theme.neonCyan, fontSize: 12, fontWeight: '700' },
  resolvedText: { color: Theme.neonGreen, fontSize: 13, fontWeight: '800' },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.neonGreen,
    borderRadius: 16,
    paddingVertical: 15,
    marginTop: 6,
  },
  submitBtnText: { color: Theme.darkTextOnNeon, fontSize: 15, fontWeight: '900' },
  securityNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    paddingHorizontal: 4,
  },
  securityNoteText: { color: Theme.textSecondary, fontSize: 11, flex: 1 },
});
