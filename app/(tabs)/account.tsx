import React, { useState, useCallback } from 'react';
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
  FileText,
  Shield,
  Scale,
  Trash2,
  ChevronRight,
  History,
} from 'lucide-react-native';
import * as SecureStore from 'expo-secure-store';
import { useRouter, useFocusEffect } from 'expo-router';
import { Theme } from '../../constants/theme';
import {
  getStoredPasskeyWallet,
  enrollOrUnlockPasskeyWallet,
  PasskeyWalletAccount,
} from '../../services/passkeyWallet';
import { getVerifiedNinProfile, VerifiedNinProfile } from '../../services/kycStorage';
import { getSavedPayoutAccounts } from '../../services/payoutAccountsStorage';

export default function AccountSecurityScreen() {
  const router = useRouter();
  const [wallet, setWallet] = useState<PasskeyWalletAccount | null>(null);
  const [ninProfile, setNinProfile] = useState<VerifiedNinProfile | null>(null);
  const [savedBanksCount, setSavedBanksCount] = useState(0);

  const loadAccountState = useCallback(async () => {
    const [w, kyc, banks] = await Promise.all([
      getStoredPasskeyWallet(),
      getVerifiedNinProfile(),
      getSavedPayoutAccounts(),
    ]);
    setWallet(w);
    setNinProfile(kyc);
    setSavedBanksCount(banks.length);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadAccountState();
    }, [loadAccountState])
  );

  const handleManagePasskey = async () => {
    try {
      const updated = await enrollOrUnlockPasskeyWallet(
        wallet ? 'Verify Z-Crypt Passkey' : 'Enroll Z-Crypt Self-Custodial Passkey'
      );
      setWallet(updated);
      Alert.alert(
        'Passkey Verified',
        `Biometric Type: ${updated.biometricType}\nEVM Address: ${updated.addresses.evm}`
      );
    } catch (err: any) {
      Alert.alert('Authentication Cancelled', err?.message || 'Passkey check cancelled.');
    }
  };

  const handleResetLocalData = () => {
    Alert.alert(
      'Reset Local App Data?',
      'This will permanently remove your local passkey session, cached NIN verification status, saved NGN bank accounts, and in-app alerts from this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset Device Data',
          style: 'destructive',
          onPress: async () => {
            await Promise.all([
              SecureStore.deleteItemAsync('zcrypt_passkey_wallet_v1').catch(() => {}),
              SecureStore.deleteItemAsync('zcrypt_verified_nin_profile').catch(() => {}),
              SecureStore.deleteItemAsync('zcrypt_saved_ngn_payout_accounts').catch(() => {}),
              SecureStore.deleteItemAsync('zcrypt_in_app_status_alerts').catch(() => {}),
            ]);
            setWallet(null);
            setNinProfile(null);
            setSavedBanksCount(0);
            Alert.alert('Device Data Cleared', 'All local Z-Crypt profile data has been wiped.');
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.headerTitle}>Account & Security</Text>
        <Text style={styles.headerSub}>Self-custody keys, identity status, and store compliance</Text>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>WALLET & IDENTITY</Text>

          <TouchableOpacity style={styles.rowItem} onPress={handleManagePasskey}>
            <View style={styles.rowLeft}>
              <KeyRound size={18} color={Theme.neonGreen} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>MPC Passkey Enclave</Text>
                <Text style={styles.rowSub}>
                  {wallet
                    ? `${wallet.biometricType} • ${wallet.addresses.evm.slice(0, 10)}...`
                    : 'Not enrolled yet — tap to activate'}
                </Text>
              </View>
            </View>
            <ChevronRight size={18} color={Theme.textSecondary} />
          </TouchableOpacity>

          <TouchableOpacity style={styles.rowItem} onPress={() => router.push('/kyc')}>
            <View style={styles.rowLeft}>
              <ShieldCheck size={18} color={ninProfile ? Theme.neonGreen : Theme.neonCyan} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>11-Digit NIN + Selfie KYC</Text>
                <Text style={styles.rowSub}>
                  {ninProfile
                    ? `Verified (${ninProfile.fullName})`
                    : 'Pending — required for NGN payouts'}
                </Text>
              </View>
            </View>
            <ChevronRight size={18} color={Theme.textSecondary} />
          </TouchableOpacity>

          <TouchableOpacity style={styles.rowItem} onPress={() => router.push('/offramp')}>
            <View style={styles.rowLeft}>
              <Landmark size={18} color={Theme.neonCyan} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Saved NGN Payout Accounts</Text>
                <Text style={styles.rowSub}>
                  {savedBanksCount > 0
                    ? `${savedBanksCount} verified Nigerian bank account(s) saved`
                    : 'No saved payout accounts yet'}
                </Text>
              </View>
            </View>
            <ChevronRight size={18} color={Theme.textSecondary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.rowItem, { borderBottomWidth: 0, paddingBottom: 0 }]}
            onPress={() => router.push('/transactions')}
          >
            <View style={styles.rowLeft}>
              <History size={18} color={Theme.neonGreen} />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Live Transaction History</Text>
                <Text style={styles.rowSub}>View all Buy, Sell, Send & Swap receipts</Text>
              </View>
            </View>
            <ChevronRight size={18} color={Theme.textSecondary} />
          </TouchableOpacity>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>LEGAL & COMPLIANCE</Text>

          <TouchableOpacity
            style={styles.rowItem}
            onPress={() => router.push({ pathname: '/legal', params: { tab: 'privacy' } })}
          >
            <View style={styles.rowLeft}>
              <Shield size={18} color={Theme.neonCyan} />
              <Text style={styles.rowTitle}>Privacy Policy (NDPR & Self-Custody)</Text>
            </View>
            <ChevronRight size={18} color={Theme.textSecondary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.rowItem}
            onPress={() => router.push({ pathname: '/legal', params: { tab: 'terms' } })}
          >
            <View style={styles.rowLeft}>
              <FileText size={18} color={Theme.neonCyan} />
              <Text style={styles.rowTitle}>Terms of Service</Text>
            </View>
            <ChevronRight size={18} color={Theme.textSecondary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.rowItem, { borderBottomWidth: 0, paddingBottom: 0 }]}
            onPress={() => router.push({ pathname: '/legal', params: { tab: 'risk' } })}
          >
            <View style={styles.rowLeft}>
              <Scale size={18} color={Theme.neonCyan} />
              <Text style={styles.rowTitle}>Digital Asset & Rate Disclosures</Text>
            </View>
            <ChevronRight size={18} color={Theme.textSecondary} />
          </TouchableOpacity>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>DEVICE DATA & ACCOUNT CONTROLS</Text>
          <TouchableOpacity style={styles.dangerBtn} onPress={handleResetLocalData}>
            <Trash2 size={17} color="#FF6B6B" />
            <Text style={styles.dangerBtnText}>Reset Local App Data & Wallet Session</Text>
          </TouchableOpacity>
          <Text style={styles.versionFoot}>Z-Crypt v1.0.0 • Production Build Ready</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  headerTitle: { color: Theme.textPrimary, fontSize: 22, fontWeight: '900' },
  headerSub: { color: Theme.textSecondary, fontSize: 12, marginTop: 3, marginBottom: 18 },
  card: {
    backgroundColor: Theme.card,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 16,
  },
  sectionLabel: {
    color: Theme.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    marginBottom: 12,
  },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: Theme.border,
  },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, paddingRight: 8 },
  rowTitle: { color: Theme.textPrimary, fontSize: 14, fontWeight: '800' },
  rowSub: { color: Theme.textSecondary, fontSize: 11, marginTop: 2 },
  dangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#2B0D0D',
    borderWidth: 1,
    borderColor: '#FF6B6B',
    paddingVertical: 13,
    borderRadius: 14,
  },
  dangerBtnText: { color: '#FF6B6B', fontSize: 13, fontWeight: '800' },
  versionFoot: {
    color: Theme.textSecondary,
    fontSize: 11,
    textAlign: 'center',
    marginTop: 14,
  },
});
