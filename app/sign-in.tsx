import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Theme } from '../constants/theme';
import { useAuth } from '../services/authContext';
import {
  loginWithEmail,
  requestPasswordReset,
  saveBiometricSession,
} from '../services/authApi';

export default function SignInScreen() {
  const router = useRouter();
  const { signIn, authenticateBiometric } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSignIn = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes('@') || !password) {
      Alert.alert('Missing Credentials', 'Enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await loginWithEmail(cleanEmail, password);
      await signIn(response.token, response.user, {
        refreshToken: response.refreshToken,
      });
      if (response.refreshToken) {
        await saveBiometricSession(response.refreshToken).catch(() => {});
      }
      router.replace('/');
    } catch (err: any) {
      Alert.alert(
        'Sign In Failed',
        err?.message || 'Unable to sign in right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes('@')) {
      Alert.alert(
        'Enter Email First',
        'Type your account email address in the email field, then tap Forgot password?'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await requestPasswordReset(cleanEmail);
      Alert.alert(
        'Reset Link Sent',
        res?.message || 'If an account exists for that email, a reset link has been sent.'
      );
    } catch (err: any) {
      Alert.alert(
        'Reset Request Failed',
        err?.message || 'Could not request a password reset right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handlePreviewTester = async () => {
    setSubmitting(true);
    try {
      const authed = await authenticateBiometric();
      if (!authed) return;

      await signIn(
        'preview_session_token',
        {
          id: 'usr_preview_tester',
          email: 'preview@zcrypt.ng',
          fullName: 'Z-Crypt Tester',
          zcryptTag: 'preview.zc',
          kycStatus: 'UNVERIFIED',
        },
        { refreshToken: null }
      );
      router.replace('/');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.pillBadge}>
            <View style={styles.pillDot} />
            <Text style={styles.pillText}>Z-CRYPT • NON-CUSTODIAL WALLET</Text>
          </View>

          <Text style={styles.heroTitle}>Welcome back.</Text>
          <Text style={styles.heroSubtitle}>
            Sign in to hold, swap, and sell BTC, ETH, SOL &amp; USDC into Naira.
          </Text>

          <View style={styles.formCard}>
            <Text style={styles.fieldLabel}>EMAIL ADDRESS</Text>
            <View style={styles.inputBox}>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="you@domain.com"
                placeholderTextColor={Theme.textSecondary}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>

            <View style={styles.labelRow}>
              <Text style={styles.fieldLabel}>PASSWORD</Text>
              <TouchableOpacity
                onPress={handleForgotPassword}
                disabled={submitting}
                hitSlop={8}
              >
                <Text style={styles.forgotLink}>Forgot password?</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.inputBox}>
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={Theme.textSecondary}
                secureTextEntry
                autoCapitalize="none"
              />
            </View>

            <TouchableOpacity
              style={[styles.primaryBtn, submitting && styles.btnDisabled]}
              activeOpacity={0.85}
              onPress={handleSignIn}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={Theme.darkTextOnNeon} />
              ) : (
                <Text style={styles.primaryBtnText}>Sign In</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.previewBtn}
              activeOpacity={0.75}
              onPress={handlePreviewTester}
              disabled={submitting}
            >
              <Text style={styles.previewBtnText}>Continue as Tester (Preview)</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>New to Z-Crypt? </Text>
            <TouchableOpacity onPress={() => router.push('/sign-up' as any)}>
              <Text style={styles.footerLink}>Create Wallet Account</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Theme.bg,
  },
  scroll: {
    padding: 20,
    paddingTop: 32,
    paddingBottom: 40,
  },
  pillBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#07291E',
    borderWidth: 1,
    borderColor: '#134E3A',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    marginBottom: 16,
  },
  pillDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: Theme.neonGreen,
  },
  pillText: {
    color: Theme.neonGreen,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  heroTitle: {
    color: Theme.textPrimary,
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  heroSubtitle: {
    color: Theme.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 8,
    marginBottom: 24,
  },
  formCard: {
    backgroundColor: Theme.card,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 8,
  },
  fieldLabel: {
    color: Theme.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginTop: 4,
  },
  forgotLink: {
    color: Theme.neonCyan,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
  },
  inputBox: {
    backgroundColor: Theme.cardElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Theme.border,
    paddingHorizontal: 14,
    height: 52,
    justifyContent: 'center',
  },
  input: {
    color: Theme.textPrimary,
    fontSize: 15,
    fontWeight: '500',
  },
  primaryBtn: {
    backgroundColor: Theme.neonGreen,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  btnDisabled: {
    opacity: 0.7,
  },
  primaryBtnText: {
    color: Theme.darkTextOnNeon,
    fontSize: 15,
    fontWeight: '900',
  },
  previewBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    marginTop: 6,
  },
  previewBtnText: {
    color: Theme.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 24,
  },
  footerText: {
    color: Theme.textSecondary,
    fontSize: 13,
  },
  footerLink: {
    color: Theme.neonCyan,
    fontSize: 13,
    fontWeight: '800',
  },
});
