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
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ShieldCheck,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Theme } from '../constants/theme';
import { useAuth } from '../services/authContext';
import {
  registerUser,
  verifyEmailOtp,
  saveBiometricSession,
} from '../services/authApi';

type Step = 'REGISTER' | 'VERIFY_OTP';

export default function SignUpScreen() {
  const router = useRouter();
  const { signIn } = useAuth();

  const [step, setStep] = useState<Step>('REGISTER');
  const [lastName, setLastName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [rawTag, setRawTag] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [otpCode, setOtpCode] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const sanitizedTag = rawTag
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/\.zc$/, '')
    .replace(/[^a-z0-9_]/g, '');

  const combinedFullName = [
    lastName.trim(),
    middleName.trim(),
    firstName.trim(),
  ]
    .filter(Boolean)
    .join(' ');

  const handleCreateAccount = async () => {
    const cleanLast = lastName.trim();
    const cleanMiddle = middleName.trim();
    const cleanFirst = firstName.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanLast.length < 2) {
      Alert.alert('Last Name Required', 'Enter your legal last name (surname) as shown on your NIN.');
      return;
    }
    if (cleanFirst.length < 2) {
      Alert.alert('First Name Required', 'Enter your legal first name as shown on your NIN.');
      return;
    }
    if (sanitizedTag.length < 3) {
      Alert.alert(
        'Invalid Z-Crypt Handle',
        'Choose a handle with at least 3 letters, numbers, or underscores.'
      );
      return;
    }
    if (!cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      Alert.alert('Valid Email Required', 'Enter a valid email address for verification.');
      return;
    }
    if (password.length < 8) {
      Alert.alert(
        'Password Too Short',
        'Use at least 8 characters to protect your Z-Crypt account.'
      );
      return;
    }

    const fullNameToSubmit = [cleanLast, cleanMiddle, cleanFirst]
      .filter(Boolean)
      .join(' ');

    setSubmitting(true);
    try {
      const response = await registerUser({
        fullName: fullNameToSubmit,
        zcryptTag: sanitizedTag,
        email: cleanEmail,
        password,
      });

      if (response.devOtp) {
        setDevOtpHint(response.devOtp);
      }

      if (response.requiresOtp !== false && !response.token) {
        setStep('VERIFY_OTP');
        return;
      }

      if (response.token && response.user) {
        await signIn(response.token, response.user, {
          refreshToken: response.refreshToken,
        });
        if (response.refreshToken) {
          await saveBiometricSession(response.refreshToken).catch(() => {});
        }
        router.replace('/');
      }
    } catch (err: any) {
      Alert.alert(
        'Sign Up Failed',
        err?.message || 'Unable to create your account right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async () => {
    const cleanCode = otpCode.replace(/\D/g, '').trim();
    if (cleanCode.length !== 6) {
      Alert.alert('6-Digit Code Required', 'Enter the 6-digit verification code sent to your email.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await verifyEmailOtp(email.trim().toLowerCase(), cleanCode);
      await signIn(response.token, response.user, {
        refreshToken: response.refreshToken,
      });
      if (response.refreshToken) {
        await saveBiometricSession(response.refreshToken).catch(() => {});
      }
      router.replace('/');
    } catch (err: any) {
      Alert.alert(
        'Verification Failed',
        err?.message || 'Invalid or expired 6-digit verification code.'
      );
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
          {step === 'VERIFY_OTP' && (
            <TouchableOpacity
              style={styles.backBtn}
              onPress={() => {
                setStep('REGISTER');
                setOtpCode('');
              }}
            >
              <ArrowLeft size={18} color={Theme.textPrimary} />
            </TouchableOpacity>
          )}

          <View style={styles.pillBadge}>
            <View style={styles.pillDot} />
            <Text style={styles.pillText}>
              {step === 'REGISTER'
                ? 'NEW ACCOUNT • HANDLE & EMAIL'
                : 'STEP 2 OF 2 • EMAIL VERIFICATION'}
            </Text>
          </View>

          <Text style={styles.heroTitle}>
            {step === 'REGISTER' ? 'Create your account.' : 'Verify your email.'}
          </Text>
          <Text style={styles.heroSubtitle}>
            {step === 'REGISTER'
              ? 'Reserve your @tag.zc handle and link your profile with your non-custodial wallet.'
              : `Enter the 6-digit code sent to ${email.trim().toLowerCase()} to activate @${
                  sanitizedTag || 'yourtag'
                }.zc.`}
          </Text>

          {step === 'REGISTER' ? (
            <View style={styles.formCard}>
              <Text style={styles.fieldLabel}>LAST NAME (SURNAME • MATCHES NIN)</Text>
              <View style={styles.inputRow}>
                <TextInput
                  style={styles.input}
                  value={lastName}
                  onChangeText={setLastName}
                  placeholder="e.g. Zalabaka"
                  placeholderTextColor={Theme.textSecondary}
                  autoCapitalize="words"
                  returnKeyType="next"
                />
              </View>

              <Text style={styles.fieldLabel}>MIDDLE NAME (MATCHES NIN)</Text>
              <View style={styles.inputRow}>
                <TextInput
                  style={styles.input}
                  value={middleName}
                  onChangeText={setMiddleName}
                  placeholder="e.g. Cyril (optional if none)"
                  placeholderTextColor={Theme.textSecondary}
                  autoCapitalize="words"
                  returnKeyType="next"
                />
              </View>

              <Text style={styles.fieldLabel}>FIRST NAME (MATCHES NIN)</Text>
              <View style={styles.inputRow}>
                <TextInput
                  style={styles.input}
                  value={firstName}
                  onChangeText={setFirstName}
                  placeholder="e.g. Tansi"
                  placeholderTextColor={Theme.textSecondary}
                  autoCapitalize="words"
                  returnKeyType="next"
                />
              </View>

              <Text style={styles.fieldLabel}>CLAIM Z-CRYPT HANDLE</Text>
              <View style={styles.inputRow}>
                <Text style={styles.tagPrefix}>@</Text>
                <TextInput
                  style={styles.input}
                  value={rawTag}
                  onChangeText={(txt) =>
                    setRawTag(txt.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                  }
                  placeholder="CEO"
                  placeholderTextColor={Theme.textSecondary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={24}
                />
                <Text style={styles.tagSuffix}>.zc</Text>
              </View>

              <Text style={styles.fieldLabel}>EMAIL ADDRESS</Text>
              <View style={styles.inputRow}>
                <Mail size={16} color={Theme.textSecondary} />
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="zalabakatansi@gmail.com"
                  placeholderTextColor={Theme.textSecondary}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>

              <Text style={styles.fieldLabel}>PASSWORD</Text>
              <View style={styles.inputRow}>
                <Lock size={16} color={Theme.textSecondary} />
                <TextInput
                  style={styles.input}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Minimum 8 characters"
                  placeholderTextColor={Theme.textSecondary}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                />
                <TouchableOpacity
                  onPress={() => setShowPassword((prev) => !prev)}
                  hitSlop={10}
                >
                  {showPassword ? (
                    <EyeOff size={17} color={Theme.textSecondary} />
                  ) : (
                    <Eye size={17} color={Theme.textSecondary} />
                  )}
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[styles.primaryBtn, submitting && styles.primaryBtnDisabled]}
                activeOpacity={0.85}
                onPress={handleCreateAccount}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color={Theme.darkTextOnNeon} />
                ) : (
                  <Text style={styles.primaryBtnText}>Create Account</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.formCard}>
              <View style={styles.otpHeaderRow}>
                <ShieldCheck size={18} color={Theme.neonGreen} />
                <Text style={styles.otpHeaderText}>6-Digit Security Code</Text>
              </View>

              {combinedFullName ? (
                <Text style={styles.otpSubMeta}>Profile: {combinedFullName}</Text>
              ) : null}

              {devOtpHint ? (
                <TouchableOpacity
                  style={styles.devOtpBanner}
                  onPress={() => setOtpCode(devOtpHint)}
                >
                  <Text style={styles.devOtpText}>
                    Dev OTP: <Text style={styles.devOtpCode}>{devOtpHint}</Text> (tap to fill)
                  </Text>
                </TouchableOpacity>
              ) : null}

              <Text style={styles.fieldLabel}>VERIFICATION CODE</Text>
              <TextInput
                style={styles.otpInput}
                value={otpCode}
                onChangeText={(txt) => setOtpCode(txt.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                placeholderTextColor={Theme.textSecondary}
                keyboardType="number-pad"
                maxLength={6}
                textAlign="center"
              />

              <TouchableOpacity
                style={[styles.primaryBtn, submitting && styles.primaryBtnDisabled]}
                activeOpacity={0.85}
                onPress={handleVerifyOtp}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color={Theme.darkTextOnNeon} />
                ) : (
                  <View style={styles.rowGap}>
                    <CheckCircle2 size={17} color={Theme.darkTextOnNeon} />
                    <Text style={styles.primaryBtnText}>Verify & Launch Wallet</Text>
                  </View>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.resendBtn}
                onPress={handleCreateAccount}
                disabled={submitting}
              >
                <Text style={styles.resendText}>Edit Details or Resend Code</Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>Already have an account? </Text>
            <TouchableOpacity onPress={() => router.push('/sign-in' as any)}>
              <Text style={styles.footerLink}>Sign In</Text>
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
    paddingTop: 28,
    paddingBottom: 40,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: Theme.card,
    borderWidth: 1,
    borderColor: Theme.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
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
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  heroSubtitle: {
    color: Theme.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
    marginBottom: 22,
  },
  formCard: {
    backgroundColor: Theme.card,
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  fieldLabel: {
    color: Theme.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginTop: 12,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Theme.cardElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Theme.border,
    paddingHorizontal: 14,
    height: 50,
  },
  input: {
    flex: 1,
    color: Theme.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  tagPrefix: {
    color: Theme.textSecondary,
    fontSize: 15,
    fontWeight: '700',
  },
  tagSuffix: {
    color: Theme.neonGreen,
    fontSize: 14,
    fontWeight: '800',
  },
  primaryBtn: {
    backgroundColor: Theme.neonGreen,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  primaryBtnDisabled: {
    opacity: 0.7,
  },
  primaryBtnText: {
    color: Theme.darkTextOnNeon,
    fontSize: 15,
    fontWeight: '900',
  },
  rowGap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  otpHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  otpHeaderText: {
    color: Theme.textPrimary,
    fontSize: 15,
    fontWeight: '800',
  },
  otpSubMeta: {
    color: Theme.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  devOtpBanner: {
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    borderRadius: 12,
    padding: 10,
    marginTop: 10,
  },
  devOtpText: {
    color: Theme.textPrimary,
    fontSize: 12,
  },
  devOtpCode: {
    color: Theme.neonCyan,
    fontWeight: '900',
    fontFamily: 'monospace',
  },
  otpInput: {
    backgroundColor: Theme.cardElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Theme.neonGreen,
    color: Theme.neonGreen,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 10,
    height: 58,
    fontFamily: 'monospace',
  },
  resendBtn: {
    alignItems: 'center',
    marginTop: 14,
    paddingVertical: 6,
  },
  resendText: {
    color: Theme.neonCyan,
    fontSize: 13,
    fontWeight: '700',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 22,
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
