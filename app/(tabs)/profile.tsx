import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  Alert,
  Share,
  Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import {
  KeyRound,
  ShieldCheck,
  Landmark,
  ArrowUpRight,
  Copy,
  UserCheck,
  Lock,
  PlusCircle,
  Sparkles,
  CheckCircle2,
  Globe,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Theme } from '../../constants/theme';
import {
  getStoredPasskeyWallet,
  enrollOrUnlockPasskeyWallet,
  PasskeyWalletAccount,
} from '../../services/passkeyWallet';

const APP_LOCK_PREF_KEY = 'zcrypt_app_lock_enabled';
const DISPLAY_FX_PREF_KEY = 'zcrypt_display_fx_mode';

export default function ProfileTabScreen() {
  const router = useRouter();
  const [wallet, setWallet] = useState<PasskeyWalletAccount | null>(null);
  const [appLockEnabled, setAppLockEnabled] = useState(true);
  const [primaryCurrency, setPrimaryCurrency] = useState<'NGN' | 'USD'>('NGN');
  const [copiedChain, setCopiedChain] = useState<string | null>(null);

  useEffect(() => {
    getStoredPasskeyWallet().then((stored) => {
      if (stored) setWallet(stored);
    });
    SecureStore.getItemAsync(APP_LOCK_PREF_KEY).then((val) => {
      if (val !== null) setAppLockEnabled(val === 'true');
    });
    SecureStore.getItemAsync(DISPLAY_FX_PREF_KEY).then((val) => {
      if (val === 'USD' || val === 'NGN') setPrimaryCurrency(val);
    });
  }, []);

  const handlePasskeySetup = async () => {
    try {
      const unlocked = await enrollOrUnlockPasskeyWallet(
        wallet ? 'Unlock Z-Crypt Passkey' : 'Create Z-Crypt Passkey Wallet'
      );
      setWallet(unlocked);
      Alert.alert(
        `${unlocked.biometricType} Ready`,
        `Credential ID: ${unlocked.credentialId}`
      );
    } catch (err: any) {
      Alert.alert('Passkey Cancelled', err?.message || 'Authentication cancelled.');
    }
  };

  const handleToggleAppLock = async (nextVal: boolean) => {
    setAppLockEnabled(nextVal);
    await SecureStore.setItemAsync(APP_LOCK_PREF_KEY, String(nextVal));
  };

  const handleSwitchCurrency = async (mode: 'NGN' | 'USD') => {
    setPrimaryCurrency(mode);
    await SecureStore.setItemAsync(DISPLAY_FX_PREF_KEY, mode);
  };

  const handleCopyAddr = async (label: string, address: string) => {
    setCopiedChain(label);
    try {
      await Share.share({ message: address });
    } catch {
      // Ignore if share sheet dismissed
    }
    setTimeout(() => setCopiedChain(null), 2000);
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <UserCheck size={22} color={Theme.neonCyan} />
          <Text style={styles.headerTitle}>Account & Security</Text>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.avatarCircle}>
              <Sparkles size={22} color={Theme.darkTextOnNeon} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroName}>Z-Crypt Member</Text>
              <Text style={styles.heroSub}>
                Non-Custodial MPC Passkey • Nigeria (NGN)
              </Text>
            </View>
            <View style={styles.noBvnPill}>
              <Text style={styles.noBvnText}>NO BVN</Text>
            </View>
          </View>

          <View style={styles.statsStrip}>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>AUTH</Text>
              <Text style={styles.statValue}>
                {wallet ? wallet.biometricType : 'Passkey Ready'}
              </Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>KYC TIER</Text>
              <Text style={[styles.statValue, { color: Theme.neonGreen }]}>
                11-Digit NIN
              </Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>PAYOUTS</Text>
              <Text style={[styles.statValue, { color: Theme.neonCyan }]}>
                NIN Name Lock
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              <KeyRound size={18} color={Theme.neonGreen} />
              <Text style={styles.cardTitle}>Self-Custodial Passkey Wallet</Text>
            </View>
            <TouchableOpacity style={styles.pillBtn} onPress={handlePasskeySetup}>
              <Text style={styles.pillBtnText}>
                {wallet ? 'Verify Key' : 'Activate'}
              </Text>
            </TouchableOpacity>
          </View>

          {wallet ? (
            <View style={styles.addrBlock}>
              <Text style={styles.metaText}>Key ID: {wallet.credentialId}</Text>

              {(
                [
                  { label: 'BTC', addr: wallet.addresses.bitcoin },
                  { label: 'SOL', addr: wallet.addresses.solana },
                  { label: 'BNB / EVM', addr: wallet.addresses.evm },
                ] as const
              ).map((item) => {
                const isCopied = copiedChain === item.label;
                return (
                  <TouchableOpacity
                    key={item.label}
                    style={styles.addrRow}
                    onPress={() => handleCopyAddr(item.label, item.addr)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.chainTag}>{item.label}</Text>
                      <Text style={styles.addrText} numberOfLines={1}>
                        {item.addr}
                      </Text>
                    </View>
                    {isCopied ? (
                      <CheckCircle2 size={16} color={Theme.neonGreen} />
                    ) : (
                      <Copy size={16} color={Theme.neonCyan} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <Text style={styles.subText}>
              Activate your Passkey to generate your non-custodial multi-chain addresses and sign Send, Sell Crypto, and NIN KYC actions.
            </Text>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionMini}>SECURITY & DISPLAY PREFERENCES</Text>

          <View style={styles.prefRow}>
            <View style={styles.rowGap}>
              <Lock size={17} color={Theme.neonGreen} />
              <View>
                <Text style={styles.prefTitle}>Lock App on Launch</Text>
                <Text style={styles.prefSub}>Require Passkey / biometrics when opening</Text>
              </View>
            </View>
            <Switch
              value={appLockEnabled}
              onValueChange={handleToggleAppLock}
              trackColor={{ false: Theme.border, true: '#07291E' }}
              thumbColor={appLockEnabled ? Theme.neonGreen : Theme.textSecondary}
            />
          </View>

          <View style={[styles.prefRow, { marginTop: 14, borderTopWidth: 1, borderTopColor: Theme.border, paddingTop: 14 }]}>
            <View style={styles.rowGap}>
              <Globe size={17} color={Theme.neonCyan} />
              <View>
                <Text style={styles.prefTitle}>Primary Fiat Display</Text>
                <Text style={styles.prefSub}>Highlight NGN or USD across balances</Text>
              </View>
            </View>

            <View style={styles.fxToggleGroup}>
              {(['NGN', 'USD'] as const).map((cur) => {
                const active = primaryCurrency === cur;
                return (
                  <TouchableOpacity
                    key={cur}
                    style={[styles.fxToggleBtn, active && styles.fxToggleBtnActive]}
                    onPress={() => handleSwitchCurrency(cur)}
                  >
                    <Text style={[styles.fxToggleText, active && styles.fxToggleTextActive]}>
                      {cur}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>

        <TouchableOpacity style={styles.navCard} onPress={() => router.push('/kyc')}>
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              <ShieldCheck size={19} color={Theme.neonGreen} />
              <Text style={styles.cardTitle}>NIN Identity Verification (No BVN)</Text>
            </View>
            <ArrowUpRight size={18} color={Theme.textSecondary} />
          </View>
          <Text style={styles.subText}>
            Submit 11-digit NIN + live front-camera selfie with Passkey signing to unlock NGN bank payouts.
          </Text>
        </TouchableOpacity>

        <View style={styles.dualActionRow}>
          <TouchableOpacity style={styles.buyShortcut} onPress={() => router.push('/buy')}>
            <PlusCircle size={17} color={Theme.darkTextOnNeon} />
            <Text style={styles.buyShortcutText}>Buy Crypto</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.sellShortcut} onPress={() => router.push('/offramp')}>
            <Landmark size={17} color={Theme.neonCyan} />
            <Text style={styles.sellShortcutText}>Sell Crypto</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  headerTitle: { color: Theme.textPrimary, fontSize: 22, fontWeight: '900' },
  heroCard: {
    backgroundColor: Theme.card,
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 14,
  },
  heroTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Theme.neonGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroName: { color: Theme.textPrimary, fontSize: 17, fontWeight: '900' },
  heroSub: { color: Theme.textSecondary, fontSize: 12, marginTop: 2 },
  noBvnPill: {
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  noBvnText: { color: Theme.neonCyan, fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: Theme.border,
  },
  statBox: { flex: 1, alignItems: 'center' },
  statDivider: { width: 1, height: 28, backgroundColor: Theme.border },
  statLabel: { color: Theme.textSecondary, fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  statValue: { color: Theme.textPrimary, fontSize: 12, fontWeight: '800', marginTop: 3 },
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
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 10 },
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
  addrBlock: { marginTop: 12, gap: 8 },
  metaText: { color: Theme.neonGreen, fontSize: 12, fontWeight: '700' },
  addrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Theme.cardElevated,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: Theme.border,
    gap: 10,
  },
  chainTag: { color: Theme.neonCyan, fontSize: 10, fontWeight: '800' },
  addrText: { color: Theme.textPrimary, fontSize: 12, fontFamily: 'monospace', marginTop: 2 },
  sectionMini: {
    color: Theme.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 12,
  },
  prefRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  prefTitle: { color: Theme.textPrimary, fontSize: 13, fontWeight: '800' },
  prefSub: { color: Theme.textSecondary, fontSize: 11, marginTop: 2 },
  fxToggleGroup: { flexDirection: 'row', gap: 6 },
  fxToggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  fxToggleBtnActive: { backgroundColor: '#071F29', borderColor: Theme.neonCyan },
  fxToggleText: { color: Theme.textSecondary, fontSize: 11, fontWeight: '800' },
  fxToggleTextActive: { color: Theme.neonCyan },
  dualActionRow: { flexDirection: 'row', gap: 10 },
  buyShortcut: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Theme.neonGreen,
    paddingVertical: 14,
    borderRadius: 16,
  },
  buyShortcutText: { color: Theme.darkTextOnNeon, fontSize: 13, fontWeight: '900' },
  sellShortcut: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    paddingVertical: 14,
    borderRadius: 16,
  },
  sellShortcutText: { color: Theme.neonCyan, fontSize: 13, fontWeight: '900' },
});
