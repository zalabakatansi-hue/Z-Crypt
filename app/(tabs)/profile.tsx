import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  KeyRound,
  ShieldCheck,
  Landmark,
  ArrowUpRight,
  Copy,
  UserCheck,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Theme } from '../../constants/theme';
import {
  getStoredPasskeyWallet,
  enrollOrUnlockPasskeyWallet,
  PasskeyWalletAccount,
} from '../../services/passkeyWallet';

export default function ProfileTabScreen() {
  const router = useRouter();
  const [wallet, setWallet] = useState<PasskeyWalletAccount | null>(null);

  useEffect(() => {
    getStoredPasskeyWallet().then((stored) => {
      if (stored) setWallet(stored);
    });
  }, []);

  const handlePasskeySetup = async () => {
    try {
      const unlocked = await enrollOrUnlockPasskeyWallet(
        wallet ? 'Unlock Z-Crypt Passkey' : 'Create Z-Crypt Passkey Wallet'
      );
      setWallet(unlocked);
      Alert.alert('Passkey Active', `Credential ID: ${unlocked.credentialId}`);
    } catch (err: any) {
      Alert.alert('Passkey Cancelled', err?.message || 'Authentication cancelled.');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <UserCheck size={22} color={Theme.neonCyan} />
          <Text style={styles.headerTitle}>Account & Security</Text>
        </View>

        {/* Self-Custodial Passkey Card */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              <KeyRound size={18} color={Theme.neonGreen} />
              <Text style={styles.cardTitle}>Self-Custodial Passkey</Text>
            </View>
            <TouchableOpacity style={styles.pillBtn} onPress={handlePasskeySetup}>
              <Text style={styles.pillBtnText}>
                {wallet ? 'Unlock' : 'Activate'}
              </Text>
            </TouchableOpacity>
          </View>

          {wallet ? (
            <View style={styles.addrBlock}>
              <Text style={styles.metaText}>ID: {wallet.credentialId}</Text>
              <Text style={styles.addrText} numberOfLines={1}>
                BTC: {wallet.addresses.bitcoin}
              </Text>
              <Text style={styles.addrText} numberOfLines={1}>
                SOL: {wallet.addresses.solana}
              </Text>
              <Text style={styles.addrText} numberOfLines={1}>
                BNB/EVM: {wallet.addresses.evm}
              </Text>
            </View>
          ) : (
            <Text style={styles.subText}>
              Activate Face ID / Fingerprint passkey to generate your non-custodial multi-chain addresses.
            </Text>
          )}
        </View>

        {/* NIN KYC Verification */}
        <TouchableOpacity style={styles.navCard} onPress={() => router.push('/kyc')}>
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              <ShieldCheck size={19} color={Theme.neonGreen} />
              <Text style={styles.cardTitle}>NIN Verification (No BVN)</Text>
            </View>
            <ArrowUpRight size={18} color={Theme.textSecondary} />
          </View>
          <Text style={styles.subText}>
            Submit 11-digit NIN + live liveness selfie to unlock NGN bank withdrawals.
          </Text>
        </TouchableOpacity>

        {/* NGN Bank Cash Out */}
        <TouchableOpacity style={styles.navCard} onPress={() => router.push('/offramp')}>
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              <Landmark size={19} color={Theme.neonCyan} />
              <Text style={styles.cardTitle}>NGN Bank Payouts</Text>
            </View>
            <ArrowUpRight size={18} color={Theme.textSecondary} />
          </View>
          <Text style={styles.subText}>
            Withdraw USDC directly to your Nigerian bank account matching your NIN name.
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 18 },
  headerTitle: { color: Theme.textPrimary, fontSize: 22, fontWeight: '900' },
  card: {
    backgroundColor: Theme.card,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 14,
  },
  navCard: {
    backgroundColor: Theme.card,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 14,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { color: Theme.textPrimary, fontSize: 15, fontWeight: '800' },
  subText: { color: Theme.textSecondary, fontSize: 12, marginTop: 8, lineHeight: 18 },
  pillBtn: {
    backgroundColor: '#07291E',
    borderWidth: 1,
    borderColor: Theme.neonGreen,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  pillBtnText: { color: Theme.neonGreen, fontSize: 12, fontWeight: '800' },
  addrBlock: { marginTop: 12, gap: 6 },
  metaText: { color: Theme.neonGreen, fontSize: 12, fontWeight: '700' },
  addrText: { color: Theme.textSecondary, fontSize: 12, fontFamily: 'monospace' },
});
