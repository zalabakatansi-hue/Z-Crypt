import { Link } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Theme } from '../../constants/theme';
import { useAuth } from '../../services/authContext';
import {
  isBiometricSessionAvailable,
  loginWithEmail,
  refreshWithBiometrics,
  requestPasswordReset,
  saveBiometricSession,
} from '../../services/authApi';

export default function SignInScreen() {
  const { signIn, authenticateBiometric } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [biometricReady, setBiometricReady] = useState(false);

  useEffect(() => {
    isBiometricSessionAvailable().then(setBiometricReady).catch(() => {});
  }, []);

  const handleSignIn = async () => {
    if (!email.trim() || !password) {
      Alert.alert('Missing Fields', 'Enter your email address and password.');
      return;
    }

    try {
      setLoading(true);
      const res = await loginWithEmail(email, password);

      if (res.refreshToken && !biometricReady) {
        const passed = await authenticateBiometric();
        if (passed) {
          await saveBiometricSession(res.refreshToken);
        }
      }

      await signIn(res.token, res.user);
    } catch (err: any) {
      Alert.alert('Sign In Failed', err?.message || 'Unable to sign in right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleBiometricUnlock = async () => {
    try {
      setLoading(true);
      const res = await refreshWithBiometrics();
      await signIn(res.token, res.user);
    } catch (err: any) {
      Alert.alert('Biometric Unlock Failed', err?.message || 'Sign in with your password.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      Alert.alert('Enter Email', 'Type your account email first so we can send a reset link.');
      return;
    }
    try {
      setLoading(true);
      await requestPasswordReset(email);
      Alert.alert('Check Your Inbox', `Password reset instructions sent to ${email.trim()}.`);
    } catch (err: any) {
      Alert.alert('Reset Failed', err?.message || 'Could not send reset email.');
    } finally {
      setLoading(false);
    }
  };

  const handleTesterBypass = async () => {
    await signIn('tester_preview_session', {
      id: 'tester_user',
      email: 'tester@zcrypt.ng',
      fullName: 'Z-Crypt Tester',
      zcryptTag: 'tester.zc',
      kycStatus: 'UNVERIFIED',
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.badge}>
            <View style={styles.dot} />
            <Text style={styles.badgeText}>Z-CRYPT • NON-CUSTODIAL WALLET</Text>
          </View>

          <Text style={styles.title}>Welcome back.</Text>
          <Text style={styles.subtitle}>
            Sign in to hold, swap, and settle BTC, ETH, SOL &amp; USDC into Naira.
          </Text>

          <View style={styles.card}>
            <Text style={styles.label}>EMAIL ADDRESS</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@domain.com"
              placeholderTextColor={Theme.textSecondary}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />

            <View style={styles.rowBetween}>
              <Text style={styles.label}>PASSWORD</Text>
              <Pressable onPress={handleForgotPassword}>
                <Text style={styles.link}>Forgot password?</Text>
              </Pressable>
            </View>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              placeholderTextColor={Theme.textSecondary}
              secureTextEntry
              style={styles.input}
            />

            <Pressable
              disabled={loading}
              onPress={handleSignIn}
              style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.9 }]}
            >
              {loading ? (
                <ActivityIndicator color={Theme.darkTextOnNeon} />
              ) : (
                <Text style={styles.primaryBtnText}>Sign In</Text>
              )}
            </Pressable>

            {biometricReady && (
              <Pressable
                disabled={loading}
                onPress={handleBiometricUnlock}
                style={styles.biometricBtn}
              >
                <Text style={styles.biometricText}>Unlock with Face ID / Fingerprint</Text>
              </Pressable>
            )}

            <Pressable onPress={handleTesterBypass} style={styles.previewBtn}>
              <Text style={styles.previewText}>Continue as Tester (Preview)</Text>
            </Pressable>
          </View>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>New to Z-Crypt? </Text>
            <Link href="/(auth)/sign-up" asChild>
              <Pressable>
                <Text style={styles.link}>Create Wallet Account</Text>
              </Pressable>
            </Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Theme.bg },
  flex: { flex: 1 },
  container: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(52, 245, 155, 0.3)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 14,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Theme.neonGreen, marginRight: 8 },
  badgeText: { color: Theme.neonGreen, fontSize: 10, fontWeight: '800', letterSpacing: 1.3 },
  title: { color: Theme.textPrimary, fontSize: 32, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { color: Theme.textSecondary, fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 22 },
  card: {
    backgroundColor: Theme.card,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  label: { color: Theme.textSecondary, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { color: Theme.neonCyan, fontSize: 12, fontWeight: '700' },
  input: {
    backgroundColor: Theme.bg,
    borderWidth: 1,
    borderColor: Theme.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 13,
    color: Theme.textPrimary,
    fontSize: 15,
    marginBottom: 16,
  },
  primaryBtn: {
    backgroundColor: Theme.neonGreen,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: Theme.darkTextOnNeon, fontSize: 15, fontWeight: '800' },
  biometricBtn: {
    marginTop: 12,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(52, 245, 155, 0.35)',
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
  },
  biometricText: { color: Theme.neonGreen, fontSize: 13, fontWeight: '700' },
  previewBtn: { marginTop: 12, alignItems: 'center', paddingVertical: 6 },
  previewText: { color: Theme.textSecondary, fontSize: 12, fontWeight: '700' },
  footerRow: { flexDirection: 'row', justifyContent: 'center', marginTop: 22 },
  footerText: { color: Theme.textSecondary, fontSize: 13 },
});
