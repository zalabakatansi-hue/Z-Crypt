// File: app/(auth)/sign-in.tsx
import { Link } from 'expo-router';
import { Eye, EyeOff } from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../_layout';
import { ZCryptBackdrop } from '../../components/ZCryptBackdrop';
import { useAuth } from '../../services/authContext';
import {
  isBiometricSessionAvailable,
  loginWithEmail,
  refreshWithBiometrics,
  requestPasswordReset,
  saveBiometricSession,
} from '../../services/authApi';

const ALLOW_TESTER_BYPASS =
  __DEV__ && process.env.EXPO_PUBLIC_ENABLE_TESTER_BYPASS === 'true';

export default function SignInScreen() {
  const { signIn, authenticateBiometric } = useAuth();
  const { theme, colorScheme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [biometricReady, setBiometricReady] = useState(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    isBiometricSessionAvailable()
      .then((ready) => {
        if (isMountedRef.current) setBiometricReady(ready);
      })
      .catch(() => {});

    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handleSignIn = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      Alert.alert('Missing Fields', 'Enter your email address and password.');
      return;
    }

    try {
      setLoading(true);
      const res = await loginWithEmail(normalizedEmail, password);

      if (res.refreshToken && !biometricReady) {
        const passed = await authenticateBiometric();
        if (passed) {
          await saveBiometricSession(res.refreshToken);
          if (isMountedRef.current) setBiometricReady(true);
        }
      }

      await signIn(res.token, res.user);
    } catch (err: any) {
      if (isMountedRef.current) {
        Alert.alert('Sign In Failed', err?.message || 'Unable to sign in right now.');
      }
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  };

  const handleBiometricUnlock = async () => {
    try {
      setLoading(true);
      const res = await refreshWithBiometrics();
      await signIn(res.token, res.user);
    } catch (err: any) {
      if (isMountedRef.current) {
        Alert.alert('Biometric Unlock Failed', err?.message || 'Sign in with your password.');
      }
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      Alert.alert('Enter Email', 'Type your account email first so we can send a reset link.');
      return;
    }
    try {
      setLoading(true);
      await requestPasswordReset(normalizedEmail);
      if (isMountedRef.current) {
        Alert.alert('Check Your Inbox', `Password reset instructions sent to ${normalizedEmail}.`);
      }
    } catch (err: any) {
      if (isMountedRef.current) {
        Alert.alert('Reset Failed', err?.message || 'Could not send reset email.');
      }
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  };

  const handleTesterBypass = async () => {
    if (!ALLOW_TESTER_BYPASS || loading) return;
    try {
      setLoading(true);
      await signIn('tester_preview_session', {
        id: 'tester_user',
        email: 'tester@zcrypt.ng',
        fullName: 'Z-Crypt Tester',
        zcryptTag: 'tester.zc',
        kycStatus: 'UNVERIFIED',
      });
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar
        barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor="transparent"
        translucent
      />
      <ZCryptBackdrop theme={theme} showCandles />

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
            Sign in to hold, swap, and sell BTC, ETH, SOL &amp; USDC into Naira.
          </Text>

          <View style={styles.card}>
            <Text style={styles.label}>EMAIL ADDRESS</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@domain.com"
              placeholderTextColor={theme.textSecondary}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
            />

            <View style={styles.rowBetween}>
              <Text style={styles.label}>PASSWORD</Text>
              <Pressable disabled={loading} onPress={handleForgotPassword}>
                <Text style={styles.link}>Forgot password?</Text>
              </Pressable>
            </View>
            <View style={styles.passwordInputRow}>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={theme.textSecondary}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.passwordInput}
              />
              <Pressable
                onPress={() => setShowPassword((prev) => !prev)}
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                hitSlop={8}
                style={styles.eyeBtn}
              >
                {showPassword ? (
                  <EyeOff size={18} color={theme.textSecondary} />
                ) : (
                  <Eye size={18} color={theme.textSecondary} />
                )}
              </Pressable>
            </View>

            <Pressable
              disabled={loading}
              onPress={handleSignIn}
              style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.9 }]}
            >
              {loading ? (
                <ActivityIndicator color={theme.darkTextOnNeon} />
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

            {ALLOW_TESTER_BYPASS && (
              <Pressable disabled={loading} onPress={handleTesterBypass} style={styles.previewBtn}>
                <Text style={styles.previewText}>Continue as Tester (Preview)</Text>
              </Pressable>
            )}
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

function createStyles(t: AppTheme, scheme: 'light' | 'dark') {
  const isDark = scheme === 'dark';
  const cardBg =
    t.bgCard ?? (t as unknown as { card?: string }).card ?? (isDark ? '#0B131E' : '#FFFFFF');
  const elevatedBg =
    t.bgCardElevated ??
    (t as unknown as { cardElevated?: string }).cardElevated ??
    (isDark ? '#111C2B' : '#F1F5F9');

  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: t.bg },
    flex: { flex: 1 },
    container: { flexGrow: 1, justifyContent: 'center', padding: 24 },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.14)' : 'rgba(220, 252, 231, 0.92)',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(52, 245, 155, 0.35)' : t.neonGreen,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 6,
      marginBottom: 14,
    },
    dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: t.neonGreen, marginRight: 8 },
    badgeText: { color: t.neonGreen, fontSize: 10, fontWeight: '800', letterSpacing: 1.3 },
    title: { color: t.textPrimary, fontSize: 32, fontWeight: '800', letterSpacing: -0.5 },
    subtitle: { color: t.textSecondary, fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 22 },
    card: {
      backgroundColor: cardBg,
      borderRadius: 24,
      padding: 20,
      borderWidth: 1,
      borderColor: t.borderStrong ?? t.border,
    },
    label: {
      color: t.textSecondary,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1,
      marginBottom: 6,
    },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    link: { color: t.neonCyan, fontSize: 12, fontWeight: '700' },
    input: {
      backgroundColor: elevatedBg,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 13,
      color: t.textPrimary,
      fontSize: 15,
      marginBottom: 16,
    },
    passwordInputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: elevatedBg,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 14,
      marginBottom: 16,
      paddingRight: 10,
    },
    passwordInput: {
      flex: 1,
      paddingHorizontal: 14,
      paddingVertical: 13,
      color: t.textPrimary,
      fontSize: 15,
    },
    eyeBtn: {
      padding: 4,
    },
    primaryBtn: {
      backgroundColor: t.neonGreen,
      borderRadius: 999,
      paddingVertical: 15,
      alignItems: 'center',
      marginTop: 4,
    },
    primaryBtnText: { color: t.darkTextOnNeon, fontSize: 15, fontWeight: '800' },
    biometricBtn: {
      marginTop: 12,
      borderRadius: 999,
      paddingVertical: 13,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(52, 245, 155, 0.35)' : t.neonGreen,
      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.10)' : 'rgba(220, 252, 231, 0.92)',
    },
    biometricText: { color: t.neonGreen, fontSize: 13, fontWeight: '700' },
    previewBtn: { marginTop: 12, alignItems: 'center', paddingVertical: 6 },
    previewText: { color: t.textSecondary, fontSize: 12, fontWeight: '700' },
    footerRow: { flexDirection: 'row', justifyContent: 'center', marginTop: 22 },
    footerText: { color: t.textSecondary, fontSize: 13 },
  });
}
