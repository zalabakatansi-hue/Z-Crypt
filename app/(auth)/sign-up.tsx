// File: app/(auth)/sign-up.tsx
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
  registerUser,
  resendEmailOtp,
  saveBiometricSession,
  verifyEmailOtp,
} from '../../services/authApi';

function isValidPassword(pw: string): boolean {
  if (pw.length < 8) return false;
  const hasLower = /[a-z]/.test(pw);
  const hasUpper = /[A-Z]/.test(pw);
  const hasNumber = /\d/.test(pw);
  return hasLower && hasUpper && hasNumber;
}

export default function SignUpScreen() {
  const { signIn, authenticateBiometric } = useAuth();
  const { theme, colorScheme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);

  const [step, setStep] = useState<'form' | 'otp'>('form');
  const [lastName, setLastName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [zcryptTag, setZcryptTag] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const persistOptionalBiometrics = async (refreshToken?: string) => {
    if (!refreshToken) return;
    try {
      const passed = await authenticateBiometric();
      if (passed) {
        await saveBiometricSession(refreshToken);
      }
    } catch (bioErr) {
      console.warn('[SignUp] Skipping biometric enrollment:', bioErr);
    }
  };

  const handleRegister = async () => {
    const cleanLast = lastName.trim();
    const cleanMiddle = middleName.trim();
    const cleanFirst = firstName.trim();
    const cleanTag = zcryptTag.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    const cleanEmail = email.trim().toLowerCase();

    if (cleanLast.length < 2 || cleanFirst.length < 2 || cleanTag.length < 3 || !cleanEmail) {
      Alert.alert(
        'Incomplete Details',
        'Enter your last name, first name, a @tag (min 3 characters), and a valid email.'
      );
      return;
    }

    if (!isValidPassword(password)) {
      Alert.alert(
        'Weak Password',
        'Password must be at least 8 characters and include at least one uppercase letter, one lowercase letter, and one number (symbols are optional).'
      );
      return;
    }

    if (password !== confirmPassword) {
      Alert.alert('Password Mismatch', 'Password and confirm password must match.');
      return;
    }

    const fullName = [cleanLast, cleanMiddle, cleanFirst].filter(Boolean).join(' ');

    try {
      setLoading(true);
      const res = await registerUser({
        fullName,
        lastName: cleanLast,
        middleName: cleanMiddle,
        firstName: cleanFirst,
        zcryptTag: cleanTag,
        email: cleanEmail,
        password,
      });

      if (!isMountedRef.current) return;

      if (res.requiresOtp) {
        setEmail(cleanEmail);
        setOtp('');
        setStep('otp');
        setResendCooldown(30);
        return;
      }

      await persistOptionalBiometrics(res.refreshToken);
      await signIn(res.token, res.user);
    } catch (err: any) {
      if (isMountedRef.current) {
        Alert.alert('Sign Up Failed', err?.message || 'Unable to create account.');
      }
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    const cleanOtp = otp.replace(/\D/g, '');
    const cleanEmail = email.trim().toLowerCase();

    if (cleanOtp.length < 6) {
      Alert.alert('Invalid Code', 'Enter the 6-digit verification code sent to your email.');
      return;
    }

    try {
      setLoading(true);
      const res = await verifyEmailOtp(cleanEmail, cleanOtp);
      if (!isMountedRef.current) return;
      await persistOptionalBiometrics(res.refreshToken);
      await signIn(res.token, res.user);
    } catch (err: any) {
      if (isMountedRef.current) {
        Alert.alert('Verification Failed', err?.message || 'Invalid or expired code.');
      }
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resending || resendCooldown > 0) return;
    const cleanEmail = email.trim().toLowerCase();
    try {
      setResending(true);
      const res = await resendEmailOtp(cleanEmail);
      if (!isMountedRef.current) return;
      setResendCooldown(30);
      Alert.alert(
        'Code Sent',
        res?.message || `A fresh 6-digit verification code was sent to ${cleanEmail}.`
      );
    } catch (err: any) {
      if (isMountedRef.current) {
        Alert.alert('Resend Failed', err?.message || 'Could not resend verification code.');
      }
    } finally {
      if (isMountedRef.current) setResending(false);
    }
  };

  const isBusy = loading || resending;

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
            <Text style={styles.badgeText}>NEW ACCOUNT • HANDLE &amp; EMAIL</Text>
          </View>

          <Text style={styles.title}>
            {step === 'form' ? 'Create your account.' : 'Verify your email.'}
          </Text>
          <Text style={styles.subtitle}>
            {step === 'form'
              ? 'Reserve your @tag.zc handle and link your profile with your non-custodial wallet.'
              : `Enter the 6-digit verification code sent to ${email.trim().toLowerCase()}.`}
          </Text>

          <View style={styles.card}>
            {step === 'form' ? (
              <>
                <Text style={styles.label}>LAST NAME (SURNAME)</Text>
                <TextInput
                  value={lastName}
                  onChangeText={setLastName}
                  placeholder="Okafor"
                  placeholderTextColor={theme.textSecondary}
                  autoCapitalize="words"
                  style={styles.input}
                />

                <Text style={styles.label}>MIDDLE NAME</Text>
                <TextInput
                  value={middleName}
                  onChangeText={setMiddleName}
                  placeholder="Optional if none"
                  placeholderTextColor={theme.textSecondary}
                  autoCapitalize="words"
                  style={styles.input}
                />

                <Text style={styles.label}>FIRST NAME</Text>
                <TextInput
                  value={firstName}
                  onChangeText={setFirstName}
                  placeholder="Chinedu"
                  placeholderTextColor={theme.textSecondary}
                  autoCapitalize="words"
                  style={styles.input}
                />

                <Text style={styles.label}>CLAIM Z-CRYPT HANDLE</Text>
                <View style={styles.tagRow}>
                  <Text style={styles.tagPrefix}>@</Text>
                  <TextInput
                    value={zcryptTag}
                    onChangeText={setZcryptTag}
                    placeholder="chinedu"
                    placeholderTextColor={theme.textSecondary}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[styles.input, styles.tagInput]}
                  />
                  <Text style={styles.tagSuffix}>.zc</Text>
                </View>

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

                <Text style={styles.label}>PASSWORD</Text>
                <View style={styles.passwordInputRow}>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Min 8 chars, upper, lower & number"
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
                <Text style={styles.hintText}>
                  Must include uppercase, lowercase &amp; a number (symbol optional).
                </Text>

                <Text style={styles.label}>CONFIRM PASSWORD</Text>
                <View style={styles.passwordInputRow}>
                  <TextInput
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    placeholder="Re-enter your password"
                    placeholderTextColor={theme.textSecondary}
                    secureTextEntry={!showConfirmPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={styles.passwordInput}
                  />
                  <Pressable
                    onPress={() => setShowConfirmPassword((prev) => !prev)}
                    accessibilityLabel={
                      showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                    }
                    hitSlop={8}
                    style={styles.eyeBtn}
                  >
                    {showConfirmPassword ? (
                      <EyeOff size={18} color={theme.textSecondary} />
                    ) : (
                      <Eye size={18} color={theme.textSecondary} />
                    )}
                  </Pressable>
                </View>

                <Pressable
                  disabled={isBusy}
                  onPress={handleRegister}
                  style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.9 }]}
                >
                  {loading ? (
                    <ActivityIndicator color={theme.darkTextOnNeon} />
                  ) : (
                    <Text style={styles.primaryBtnText}>Create Account</Text>
                  )}
                </Pressable>
              </>
            ) : (
              <>
                <Text style={styles.label}>6-DIGIT EMAIL CODE</Text>
                <TextInput
                  value={otp}
                  onChangeText={(text) => setOtp(text.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  placeholderTextColor={theme.textSecondary}
                  keyboardType="number-pad"
                  maxLength={6}
                  style={[styles.input, styles.otpInput, styles.tabularNums]}
                />

                <Pressable
                  disabled={isBusy}
                  onPress={handleVerifyOtp}
                  style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.9 }]}
                >
                  {loading ? (
                    <ActivityIndicator color={theme.darkTextOnNeon} />
                  ) : (
                    <Text style={styles.primaryBtnText}>Verify &amp; Continue</Text>
                  )}
                </Pressable>

                <Pressable
                  disabled={isBusy || resendCooldown > 0}
                  onPress={handleResendOtp}
                  style={styles.resendBtn}
                >
                  <Text
                    style={[
                      styles.link,
                      styles.tabularNums,
                      resendCooldown > 0 && { opacity: 0.55 },
                    ]}
                  >
                    {resending
                      ? 'Sending new code...'
                      : resendCooldown > 0
                        ? `Resend code in ${resendCooldown}s`
                        : 'Resend 6-digit code'}
                  </Text>
                </Pressable>

                <Pressable
                  disabled={isBusy}
                  onPress={() => {
                    setOtp('');
                    setStep('form');
                  }}
                  style={styles.backBtn}
                >
                  <Text style={styles.link}>← Edit registration details</Text>
                </Pressable>
              </>
            )}
          </View>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>Already have an account? </Text>
            <Link href="/(auth)/sign-in" asChild>
              <Pressable disabled={isBusy}>
                <Text style={styles.link}>Sign In</Text>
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
    tabularNums: { fontVariant: ['tabular-nums'] },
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
    hintText: {
      color: t.textSecondary,
      fontSize: 11,
      marginTop: -10,
      marginBottom: 16,
    },
    tagRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: elevatedBg,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 14,
      paddingHorizontal: 14,
      marginBottom: 16,
    },
    tagPrefix: { color: t.neonGreen, fontSize: 15, fontWeight: '800' },
    tagInput: { flex: 1, borderWidth: 0, marginBottom: 0, paddingHorizontal: 4, backgroundColor: 'transparent' },
    tagSuffix: { color: t.neonCyan, fontSize: 14, fontWeight: '800' },
    otpInput: { fontSize: 22, fontWeight: '800', letterSpacing: 8, textAlign: 'center' },
    primaryBtn: {
      backgroundColor: t.neonGreen,
      borderRadius: 999,
      paddingVertical: 15,
      alignItems: 'center',
      marginTop: 4,
    },
    primaryBtnText: { color: t.darkTextOnNeon, fontSize: 15, fontWeight: '800' },
    resendBtn: { marginTop: 14, alignItems: 'center' },
    backBtn: { marginTop: 12, alignItems: 'center' },
    link: { color: t.neonCyan, fontSize: 12, fontWeight: '700' },
    footerRow: { flexDirection: 'row', justifyContent: 'center', marginTop: 22 },
    footerText: { color: t.textSecondary, fontSize: 13 },
  });
}
