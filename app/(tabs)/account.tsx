import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  Clipboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  KeyRound,
  ShieldCheck,
  Copy,
  History,
  ChevronRight,
  Lock,
  LogOut,
  UserCheck,
} from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Theme } from '../../constants/theme';
import { CoinIcon } from '../../components/CoinIcon';
import {
  getStoredPasskeyWallet,
  enrollOrUnlockPasskeyWallet,
  PasskeyWalletAccount,
} from '../../services/passkeyWallet';
import { getVerifiedNinProfile } from '../../services/kycStorage';
import { useAuth } from '../../services/authContext';

export default function AccountSecurityScreen() {
  const router = useRouter();
  const { user, isAuthenticated, signOut } = useAuth();
  const [wallet, setWallet] = useState<PasskeyWalletAccount | null>(null);
  const [kycVerified, setKycVerified] = useState(false);

  useFocusEffect(
    useCallback(() => {
      getStoredPasskeyWallet().then(setWallet).catch(() => {});
      getVerifiedNinProfile()
        .then((p) => setKycVerified(Boolean(p)))
        .catch(() => {});
    }, [])
  );

  const handleActivatePasskey = async () => {
    try {
      const updated = await enrollOrUnlockPasskeyWallet(
        wallet ? 'Verify Passkey Biometrics' : 'Activate Z-Crypt Passkey Wallet'
      );
      setWallet(updated);
      Alert.alert('Passkey Verified', `${updated.biometricType} security is active.`);
    } catch (err: any) {
      Alert.alert('Cancelled', err?.message || 'Biometric verification was cancelled.');
    }
  };

  const handleSignOut = () => {
    Alert.alert(
      'Sign Out of Z-Crypt?',
      'Your local MPC passkey vault and public addresses stay on this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            await signOut();
          },
        },
      ]
    );
  };

  const copyAddress = (label: string, address?: string) => {
    if (!address) return;
    Clipboard.setString(address);
    Alert.alert('Copied', `${label} address copied to clipboard.`);
  };

  const formattedTag = user?.zcryptTag
    ? `@${user.zcryptTag.replace(/^@/, '')}`
    : null;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.pageTitle}>Account & Security</Text>

        {isAuthenticated && user ? (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={styles.rowGap}>
                <UserCheck size={20} color={Theme.neonGreen} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {formattedTag || user.fullName || user.email}
                  </Text>
                  <Text style={styles.cardSub} numberOfLines={1}>
                    {user.email}
                  </Text>
                </View>
              </View>
              <TouchableOpacity style={styles.signOutBtn} onPress={handleSignOut}>
                <LogOut size={14} color="#F87171" />
                <Text style={styles.signOutText}>Sign Out</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <TouchableOpacity
            style={styles.card}
            onPress={() => router.push('/(auth)/sign-in')}
          >
            <View style={styles.rowBetween}>
              <View style={styles.rowGap}>
                <UserCheck size={20} color={Theme.neonCyan} />
                <View>
                  <Text style={styles.cardTitle}>Sign In or Reserve @tag.zc</Text>
                  <Text style={styles.cardSub}>
                    Link your account for sync &amp; NGN settlement receipts
                  </Text>
                </View>
              </View>
              <ChevronRight size={18} color={Theme.textSecondary} />
            </View>
          </TouchableOpacity>
        )}

        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              <KeyRound size={20} color={Theme.neonGreen} />
              <View>
                <Text style={styles.cardTitle}>MPC Passkey Vault</Text>
                <Text style={styles.cardSub}>
                  {wallet
                    ? `${wallet.biometricType} • Hardware-Backed`
                    : 'Not activated yet'}
                </Text>
              </View>
            </View>
            <TouchableOpacity style={styles.pillBtn} onPress={handleActivatePasskey}>
              <Text style={styles.pillBtnText}>{wallet ? 'Verify' : 'Activate'}</Text>
            </TouchableOpacity>
          </View>
        </View>

        <TouchableOpacity style={styles.card} onPress={() => router.push('/kyc')}>
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              <ShieldCheck
                size={20}
                color={kycVerified ? Theme.neonGreen : Theme.neonCyan}
              />
              <View>
                <Text style={styles.cardTitle}>NIN & Liveness Compliance</Text>
                <Text style={styles.cardSub}>
                  {kycVerified
                    ? 'Verified • Full NGN Limits Unlocked'
                    : 'Pending • Tap to complete verification'}
                </Text>
              </View>
            </View>
            <ChevronRight size={18} color={Theme.textSecondary} />
          </View>
        </TouchableOpacity>

        <TouchableOpacity style={styles.card} onPress={() => router.push('/transactions')}>
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              <History size={20} color={Theme.neonCyan} />
              <View>
                <Text style={styles.cardTitle}>Transaction & Alert History</Text>
                <Text style={styles.cardSub}>View all NGN orders, swaps & notifications</Text>
              </View>
            </View>
            <ChevronRight size={18} color={Theme.textSecondary} />
          </View>
        </TouchableOpacity>

        {wallet && (
          <>
            <Text style={styles.sectionLabel}>SELF-CUSTODIAL PUBLIC ADDRESSES</Text>

            <TouchableOpacity
              style={styles.addrCard}
              onPress={() => copyAddress('BNB / EVM', wallet.addresses.evm)}
            >
              <View style={styles.rowGap}>
                <CoinIcon symbol="BNB" size={28} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.addrTitle}>BNB / Ethereum / USDC / USDT</Text>
                  <Text style={styles.addrValue} numberOfLines={1}>
                    {wallet.addresses.evm}
                  </Text>
                </View>
              </View>
              <Copy size={16} color={Theme.neonCyan} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.addrCard}
              onPress={() => copyAddress('Solana', wallet.addresses.solana)}
            >
              <View style={styles.rowGap}>
                <CoinIcon symbol="SOL" size={28} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.addrTitle}>Solana Mainnet</Text>
                  <Text style={styles.addrValue} numberOfLines={1}>
                    {wallet.addresses.solana}
                  </Text>
                </View>
              </View>
              <Copy size={16} color={Theme.neonCyan} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.addrCard}
              onPress={() => copyAddress('Bitcoin', wallet.addresses.bitcoin)}
            >
              <View style={styles.rowGap}>
                <CoinIcon symbol="BTC" size={28} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.addrTitle}>Bitcoin Native</Text>
                  <Text style={styles.addrValue} numberOfLines={1}>
                    {wallet.addresses.bitcoin}
                  </Text>
                </View>
              </View>
              <Copy size={16} color={Theme.neonCyan} />
            </TouchableOpacity>
          </>
        )}

        <View style={styles.footerRow}>
          <Lock size={14} color={Theme.textSecondary} />
          <Text style={styles.footerText}>
            Z-Crypt never stores your private keys on any server.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  pageTitle: {
    color: Theme.textPrimary,
    fontSize: 22,
    fontWeight: '900',
    marginBottom: 16,
  },
  card: {
    backgroundColor: Theme.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 12,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  cardTitle: { color: Theme.textPrimary, fontSize: 15, fontWeight: '800' },
  cardSub: { color: Theme.textSecondary, fontSize: 12, marginTop: 2 },
  pillBtn: {
    backgroundColor: '#07291E',
    borderWidth: 1,
    borderColor: Theme.neonGreen,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  pillBtnText: { color: Theme.neonGreen, fontSize: 12, fontWeight: '900' },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(248, 113, 113, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  signOutText: { color: '#F87171', fontSize: 12, fontWeight: '800' },
  sectionLabel: {
    color: Theme.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: 10,
    marginBottom: 10,
  },
  addrCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: Theme.card,
    borderRadius: 15,
    padding: 14,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 10,
  },
  addrTitle: { color: Theme.textPrimary, fontSize: 13, fontWeight: '800' },
  addrValue: { color: Theme.textSecondary, fontSize: 12, marginTop: 2 },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 18,
  },
  footerText: { color: Theme.textSecondary, fontSize: 12 },
});
