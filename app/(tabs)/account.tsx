// File: app/(tabs)/account.tsx
import React, { useState, useCallback, useMemo } from 'react';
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
  Sun,
  Moon,
} from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../_layout';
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
  const {
    theme,
    colorScheme,
    isUserOverride,
    setThemeChoice,
    clearThemeOverride,
  } = useAppTheme();
  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);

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

  const handleThemeToggle = (choice: 'light' | 'dark') => {
    if (isUserOverride && colorScheme === choice) {
      clearThemeOverride();
    } else {
      setThemeChoice(choice);
    }
  };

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

  const isLightSelected = isUserOverride && colorScheme === 'light';
  const isDarkSelected = isUserOverride && colorScheme === 'dark';

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.pageTitle}>Account & Security</Text>

        {isAuthenticated && user ? (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={styles.rowGap}>
                <UserCheck size={20} color={theme.neonGreen} />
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
                <UserCheck size={20} color={theme.neonCyan} />
                <View>
                  <Text style={styles.cardTitle}>Sign In or Reserve @tag.zc</Text>
                  <Text style={styles.cardSub}>
                    Link your account for sync &amp; NGN settlement receipts
                  </Text>
                </View>
              </View>
              <ChevronRight size={18} color={theme.textSecondary} />
            </View>
          </TouchableOpacity>
        )}

        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              {colorScheme === 'dark' ? (
                <Moon size={20} color={theme.neonCyan} />
              ) : (
                <Sun size={20} color={theme.neonGreen} />
              )}
              <View>
                <Text style={styles.cardTitle}>Appearance</Text>
                <Text style={styles.cardSub}>
                  {isUserOverride
                    ? `${colorScheme === 'dark' ? 'Dark' : 'Light'} override • Tap again for phone theme`
                    : `Following phone theme (${colorScheme === 'dark' ? 'Dark' : 'Light'})`}
                </Text>
              </View>
            </View>
            <View style={styles.themePills}>
              <TouchableOpacity
                style={[
                  styles.themePill,
                  isLightSelected && styles.themePillActive,
                ]}
                onPress={() => handleThemeToggle('light')}
              >
                <Text
                  style={[
                    styles.themePillText,
                    isLightSelected && styles.themePillTextActive,
                  ]}
                >
                  Light
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.themePill,
                  isDarkSelected && styles.themePillActive,
                ]}
                onPress={() => handleThemeToggle('dark')}
              >
                <Text
                  style={[
                    styles.themePillText,
                    isDarkSelected && styles.themePillTextActive,
                  ]}
                >
                  Dark
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              <KeyRound size={20} color={theme.neonGreen} />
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
                color={kycVerified ? theme.neonGreen : theme.neonCyan}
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
            <ChevronRight size={18} color={theme.textSecondary} />
          </View>
        </TouchableOpacity>

        <TouchableOpacity style={styles.card} onPress={() => router.push('/transactions')}>
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              <History size={20} color={theme.neonCyan} />
              <View>
                <Text style={styles.cardTitle}>Transaction & Alert History</Text>
                <Text style={styles.cardSub}>View all NGN orders, swaps & notifications</Text>
              </View>
            </View>
            <ChevronRight size={18} color={theme.textSecondary} />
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
              <Copy size={16} color={theme.neonCyan} />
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
              <Copy size={16} color={theme.neonCyan} />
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
              <Copy size={16} color={theme.neonCyan} />
            </TouchableOpacity>
          </>
        )}

        <View style={styles.footerRow}>
          <Lock size={14} color={theme.textSecondary} />
          <Text style={styles.footerText}>
            Z-Crypt never stores your private keys on any server.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(t: AppTheme, scheme: 'light' | 'dark') {
  const pillBg = scheme === 'dark' ? '#07291E' : '#DCFCE7';

  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 16, paddingBottom: 40 },
    pageTitle: {
      color: t.textPrimary,
      fontSize: 22,
      fontWeight: '900',
      marginBottom: 16,
    },
    card: {
      backgroundColor: t.card,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 12,
    },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    rowGap: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
    cardTitle: { color: t.textPrimary, fontSize: 15, fontWeight: '800' },
    cardSub: { color: t.textSecondary, fontSize: 12, marginTop: 2 },
    themePills: {
      flexDirection: 'row',
      backgroundColor: t.cardElevated,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: t.border,
      padding: 3,
      gap: 3,
    },
    themePill: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
    },
    themePillActive: {
      backgroundColor: t.neonGreen,
    },
    themePillText: {
      color: t.textSecondary,
      fontSize: 12,
      fontWeight: '800',
    },
    themePillTextActive: {
      color: t.darkTextOnNeon,
    },
    pillBtn: {
      backgroundColor: pillBg,
      borderWidth: 1,
      borderColor: t.neonGreen,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 999,
    },
    pillBtnText: { color: t.neonGreen, fontSize: 12, fontWeight: '900' },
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
      color: t.textSecondary,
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
      backgroundColor: t.card,
      borderRadius: 15,
      padding: 14,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 10,
    },
    addrTitle: { color: t.textPrimary, fontSize: 13, fontWeight: '800' },
    addrValue: { color: t.textSecondary, fontSize: 12, marginTop: 2 },
    footerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      marginTop: 18,
    },
    footerText: { color: t.textSecondary, fontSize: 12 },
  });
}
