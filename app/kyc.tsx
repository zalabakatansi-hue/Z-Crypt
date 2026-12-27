// File: app/kyc.tsx
import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  Image,
  Modal,
  Alert,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Camera,
  Image as ImageIcon,
  FileText,
  CheckCircle2,
  MoveLeft,
  MoveRight,
  MoveDown,
  MoveUp,
  KeyRound,
  X,
  ShieldCheck,
  ExternalLink,
  Clock,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from './_layout';
import { ZCryptBackdrop } from '../components/ZCryptBackdrop';
import {
  getVerifiedNinProfile,
  syncNinjaSummaryToStorage,
  HeadPoseDirection,
} from '../services/kycStorage';
import {
  createIdempotencyKey,
  createNinjaHostedLink,
  fetchNinjaStatus,
  isValidNin,
  maskNin,
  normalizeNin,
  NinjaProfileSummary,
  submitNinVerification,
} from '../services/ninjaKycApi';
import { pushStatusAlert } from '../services/alertsStorage';
import { quidaxApi } from '../services/quidaxApi';
import { useAuth } from '../services/authContext';

/**
 * Enable only after Ninja approves Advanced fields (selfie image matching & DOB check).
 */
const NINJA_ADVANCED_ENABLED = false;
const PRIVACY_NOTICE_URL = 'https://zcrypt.ng/privacy';

type KycUiState = 'IDLE' | 'PENDING' | 'VERIFIED' | 'FAILED' | 'UNDERAGE';

const POSE_STEPS: readonly {
  key: HeadPoseDirection;
  label: string;
  instruction: string;
  icon: React.ComponentType<{ size?: number; color?: string }>;
}[] = [
  {
    key: 'left',
    label: 'Left',
    instruction: 'Tilt / turn your head to the LEFT',
    icon: MoveLeft,
  },
  {
    key: 'right',
    label: 'Right',
    instruction: 'Tilt / turn your head to the RIGHT',
    icon: MoveRight,
  },
  {
    key: 'down',
    label: 'Down',
    instruction: 'Tilt your head DOWN',
    icon: MoveDown,
  },
  {
    key: 'up',
    label: 'Up',
    instruction: 'Tilt your head UP',
    icon: MoveUp,
  },
] as const;

function splitFullName(rawName?: string | null): {
  lastName: string;
  middleName: string;
  firstName: string;
} {
  const parts = (rawName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return { lastName: '', middleName: '', firstName: '' };
  }
  if (parts.length === 1) {
    return { lastName: parts[0], middleName: '', firstName: '' };
  }
  if (parts.length === 2) {
    return { lastName: parts[0], middleName: '', firstName: parts[1] };
  }
  return {
    lastName: parts[0],
    middleName: parts.slice(1, -1).join(' '),
    firstName: parts[parts.length - 1],
  };
}

function extractAgeFromSummary(summary: NinjaProfileSummary | null): number | null {
  if (!summary) return null;
  const record = summary as unknown as Record<string, unknown>;
  const rawAge = record.age ?? record.userAge;
  if (typeof rawAge === 'number' && Number.isFinite(rawAge)) return rawAge;
  if (typeof rawAge === 'string' && rawAge.trim()) {
    const n = Number(rawAge);
    if (Number.isFinite(n)) return n;
  }
  const rawDob = record.dob ?? record.dateOfBirth ?? record.birthDate;
  if (typeof rawDob === 'string' && rawDob.trim()) {
    const parsed = Date.parse(rawDob);
    if (!Number.isNaN(parsed)) {
      const dobDate = new Date(parsed);
      const now = new Date();
      let age = now.getFullYear() - dobDate.getFullYear();
      const monthDiff = now.getMonth() - dobDate.getMonth();
      if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < dobDate.getDate())) {
        age -= 1;
      }
      return age;
    }
  }
  return null;
}

export default function NinKycScreen() {
  const router = useRouter();
  const { user, refreshUser } = useAuth();
  const { theme, colorScheme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);

  const cameraRef = useRef<CameraView | null>(null);
  const attemptIdempotencyRef = useRef<string>(createIdempotencyKey('nin_kyc'));
  const isMountedRef = useRef(true);

  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const [existingVerifiedLabel, setExistingVerifiedLabel] = useState<string | null>(null);
  const [ninjaSummary, setNinjaSummary] = useState<NinjaProfileSummary | null>(null);
  const [kycState, setKycState] = useState<KycUiState>('IDLE');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Unchecked consent checkbox directly above Verify Identity (never pre-ticked)
  const [consentChecked, setConsentChecked] = useState(false);

  // Step 1: 11-digit NIN + Separated Legal Name + NIN Photo (Camera / Gallery / Files)
  const [nin, setNin] = useState('');
  const [lastName, setLastName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [dobInput, setDobInput] = useState('');
  const [ninDocUri, setNinDocUri] = useState<string | null>(null);
  const [ninDocName, setNinDocName] = useState('');
  const [ninDocSource, setNinDocSource] = useState<'camera' | 'gallery' | 'files'>('camera');
  const [ninSubmitted, setNinSubmitted] = useState(false);
  const [submittingStep1, setSubmittingStep1] = useState(false);

  // Advanced / Biometric slot (disabled behind NINJA_ADVANCED_ENABLED until approved)
  const [biometricModalVisible, setBiometricModalVisible] = useState(false);
  const [completedPoses, setCompletedPoses] = useState<Record<HeadPoseDirection, boolean>>({
    left: false,
    right: false,
    down: false,
    up: false,
  });
  const [activePoseIndex, setActivePoseIndex] = useState(0);
  const [selfieUri, setSelfieUri] = useState<string | null>(null);
  const [selfieBase64, setSelfieBase64] = useState<string | undefined>(undefined);
  const [capturingSelfie, setCapturingSelfie] = useState(false);

  // Final Submission & Hosted Fallback
  const [submittingFinal, setSubmittingFinal] = useState(false);
  const [openingHostedLink, setOpeningHostedLink] = useState(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!user?.fullName) return;
    const parsed = splitFullName(user.fullName);
    setLastName((prev) => prev || parsed.lastName);
    setMiddleName((prev) => prev || parsed.middleName);
    setFirstName((prev) => prev || parsed.firstName);
  }, [user?.fullName]);

  useEffect(() => {
    let active = true;

    (async () => {
      const cached = await getVerifiedNinProfile();
      if (active && cached && (cached.status === 'VERIFIED' || cached.fullName)) {
        const suffix = cached.maskedNin ? ` (${cached.maskedNin})` : '';
        setExistingVerifiedLabel(`${cached.fullName || 'NIN Profile'}${suffix} • ${cached.status}`);
        if (cached.status === 'VERIFIED') {
          setKycState('VERIFIED');
          setStatusMessage('Identity verified via Ninja Basic.');
        }
      }

      const liveStatus = await fetchNinjaStatus().catch(() => null);
      if (!active || !liveStatus) return;

      setNinjaSummary(liveStatus);
      const synced = await syncNinjaSummaryToStorage(liveStatus, cached || undefined);
      if (!active) return;

      const suffix = synced.maskedNin ? ` (${synced.maskedNin})` : '';
      setExistingVerifiedLabel(`${synced.fullName || 'NIN Profile'}${suffix} • ${synced.status}`);

      if (liveStatus.status === 'VERIFIED') {
        setKycState('VERIFIED');
        setStatusMessage('Identity verified via Ninja Basic.');
      } else if (liveStatus.status === 'PENDING') {
        setKycState('PENDING');
        setStatusMessage(liveStatus.reason || 'Verification is pending confirmation.');
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const allPosesDone =
    completedPoses.left &&
    completedPoses.right &&
    completedPoses.down &&
    completedPoses.up;

  const getFormattedFullName = () =>
    [lastName.trim(), middleName.trim(), firstName.trim()].filter(Boolean).join(' ');

  const resetStep1Confirmation = () => {
    if (ninSubmitted) {
      setNinSubmitted(false);
      setSelfieUri(null);
      setSelfieBase64(undefined);
      attemptIdempotencyRef.current = createIdempotencyKey('nin_kyc');
    }
  };

  const handleOpenPrivacyNotice = async () => {
    try {
      const supported = await Linking.canOpenURL(PRIVACY_NOTICE_URL);
      if (supported) {
        await Linking.openURL(PRIVACY_NOTICE_URL);
      } else {
        Alert.alert('Privacy Notice', `Visit ${PRIVACY_NOTICE_URL} to read our Privacy Notice.`);
      }
    } catch {
      Alert.alert('Privacy Notice', `Visit ${PRIVACY_NOTICE_URL} to read our Privacy Notice.`);
    }
  };

  const takeNinPhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Camera Required', 'Allow camera access to capture a live photo of your NIN.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsEditing: true,
    });
    if (!result.canceled && result.assets[0]) {
      setNinDocUri(result.assets[0].uri);
      setNinDocName('NIN Live Photo');
      setNinDocSource('camera');
      resetStep1Confirmation();
    }
  };

  const pickNinFromGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Gallery Access Needed', 'Allow gallery access to select your NIN photo.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsEditing: true,
    });
    if (!result.canceled && result.assets[0]) {
      setNinDocUri(result.assets[0].uri);
      setNinDocName(result.assets[0].fileName || 'NIN Gallery Photo');
      setNinDocSource('gallery');
      resetStep1Confirmation();
    }
  };

  const pickNinFromFiles = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['image/*'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (!result.canceled && result.assets[0]) {
      setNinDocUri(result.assets[0].uri);
      setNinDocName(result.assets[0].name || 'NIN File');
      setNinDocSource('files');
      resetStep1Confirmation();
    }
  };

  const handleSubmitNinStep = async () => {
    const cleanNin = normalizeNin(nin);
    const cleanLast = lastName.trim();
    const cleanFirst = firstName.trim();

    if (!isValidNin(cleanNin)) {
      Alert.alert('Invalid NIN', 'Please enter your 11-digit National Identification Number.');
      return;
    }
    if (cleanLast.length < 2 || cleanFirst.length < 2) {
      Alert.alert(
        'Missing Legal Name',
        'Please enter your legal Last Name (Surname) and First Name as shown on your NIN.'
      );
      return;
    }
    if (!ninDocUri) {
      Alert.alert(
        'NIN Photo Required',
        'Please capture a live photo or choose an image/file of your NIN before continuing.'
      );
      return;
    }

    setSubmittingStep1(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 120));
      if (!isMountedRef.current) return;
      setNin(cleanNin);
      setNinSubmitted(true);
    } finally {
      if (isMountedRef.current) setSubmittingStep1(false);
    }
  };

  const openBiometricSelfieModal = async () => {
    if (!NINJA_ADVANCED_ENABLED) {
      Alert.alert(
        'Advanced Verification Disabled',
        'Selfie image matching and DOB comparison are enabled once Ninja approves Advanced access.'
      );
      return;
    }
    if (!cameraPermission?.granted) {
      const res = await requestCameraPermission();
      if (!res.granted) {
        Alert.alert(
          'Front Camera Permission Needed',
          'Enable camera access to complete your live biometric selfie.'
        );
        return;
      }
    }

    setCompletedPoses({ left: false, right: false, down: false, up: false });
    setActivePoseIndex(0);
    setBiometricModalVisible(true);
  };

  const markCurrentPoseComplete = () => {
    const current = POSE_STEPS[activePoseIndex];
    if (!current) return;

    const updated = { ...completedPoses, [current.key]: true };
    setCompletedPoses(updated);

    const nextIndex = POSE_STEPS.findIndex((step) => !updated[step.key]);
    if (nextIndex !== -1) {
      setActivePoseIndex(nextIndex);
    }
  };

  const captureBiometricSelfie = async () => {
    if (!allPosesDone) {
      Alert.alert(
        'Complete All 4 Head Movements',
        'Tilt/turn your head Left, Right, Down, and Up before capturing the live selfie.'
      );
      return;
    }
    if (!cameraRef.current) return;

    setCapturingSelfie(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.7,
        base64: true,
      });
      if (photo?.uri && isMountedRef.current) {
        setSelfieUri(photo.uri);
        setSelfieBase64(photo.base64);
        setBiometricModalVisible(false);
      }
    } catch {
      if (isMountedRef.current) {
        Alert.alert('Capture Failed', 'Could not capture your live selfie. Please try again.');
      }
    } finally {
      if (isMountedRef.current) setCapturingSelfie(false);
    }
  };

  const handleOpenHostedFallback = async () => {
    setOpeningHostedLink(true);
    try {
      const hostedUrl =
        ninjaSummary?.hostedUrl ||
        (await createNinjaHostedLink(createIdempotencyKey('nin_link'))).hostedUrl;
      const supported = await Linking.canOpenURL(hostedUrl);
      if (!supported) {
        Alert.alert('Unsupported Link', 'Unable to open the Ninja verification page on this device.');
        return;
      }
      await Linking.openURL(hostedUrl);
    } catch (err: unknown) {
      if (isMountedRef.current) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Could not generate a Ninja hosted link right now.';
        Alert.alert('Hosted Verification Unavailable', msg);
      }
    } finally {
      if (isMountedRef.current) setOpeningHostedLink(false);
    }
  };

  const handleVerifyIdentity = async () => {
    const cleanNin = normalizeNin(nin);
    const cleanLast = lastName.trim();
    const cleanFirst = firstName.trim();

    if (!consentChecked) {
      Alert.alert(
        'Consent Required',
        'Tick the consent checkbox above "Verify Identity" before submitting your NIN.'
      );
      return;
    }
    if (!isValidNin(cleanNin)) {
      Alert.alert('Invalid NIN', 'Please enter your 11-digit National Identification Number.');
      return;
    }
    if (cleanLast.length < 2 || cleanFirst.length < 2) {
      Alert.alert(
        'Missing Legal Name',
        'Please enter your legal Last Name (Surname) and First Name as shown on your NIN.'
      );
      return;
    }
    if (!ninSubmitted || !ninDocUri) {
      Alert.alert('Step 1 Incomplete', 'Confirm your 11-digit NIN and NIN photo first.');
      return;
    }

    setSubmittingFinal(true);
    setKycState('PENDING');
    setStatusMessage('Checking your NIN with Ninja Basic…');

    try {
      const cleanFullName = getFormattedFullName();
      const verifiedAt = new Date().toISOString();

      const summary = await submitNinVerification({
        nin: cleanNin,
        consentGiven: true,
        selfieBase64: NINJA_ADVANCED_ENABLED ? selfieBase64 : undefined,
        idempotencyKey: attemptIdempotencyRef.current,
      });

      if (!isMountedRef.current) return;
      setNinjaSummary(summary);

      // Enforce 18+ age gate immediately when age or DOB is returned
      const age = extractAgeFromSummary(summary);
      if (age !== null && age < 18) {
        setKycState('UNDERAGE');
        setStatusMessage(
          `Verification blocked: Z-Crypt requires users to be 18 or older (detected age: ${age}).`
        );
        return;
      }

      const synced = await syncNinjaSummaryToStorage(
        {
          ...summary,
          fullName: summary.fullName || cleanFullName,
          maskedNin: summary.maskedNin || maskNin(cleanNin),
          verifiedAt: summary.verifiedAt || verifiedAt,
        },
        {
          fullName: cleanFullName,
          ninDocumentUri: ninDocUri,
          selfieUri: NINJA_ADVANCED_ENABLED ? selfieUri || undefined : undefined,
          livenessPoses: NINJA_ADVANCED_ENABLED ? ['left', 'right', 'down', 'up'] : undefined,
        }
      );

      if (!isMountedRef.current) return;
      setExistingVerifiedLabel(
        `${synced.fullName || cleanFullName} (${synced.maskedNin}) • ${synced.status}`
      );

      const quidaxAny = quidaxApi as unknown as Record<string, unknown>;
      if (summary.status === 'VERIFIED' && typeof quidaxAny.syncKycStatus === 'function') {
        await (quidaxAny.syncKycStatus as (data: Record<string, unknown>) => Promise<unknown>)({
          status: summary.status,
          reference: summary.reference,
          maskedNin: synced.maskedNin,
          fullName: synced.fullName || cleanFullName,
          userId: user?.id,
          zcryptTag: user?.zcryptTag,
        }).catch(() => null);
      }

      if (typeof refreshUser === 'function') {
        await refreshUser().catch(() => null);
      }

      if (summary.status === 'VERIFIED') {
        setKycState('VERIFIED');
        setStatusMessage('Identity verified via Ninja Basic. Full NGN limits are active.');
        await pushStatusAlert(
          'NIN KYC Verified',
          `${synced.fullName || cleanFullName} • NGN on/off-ramp limits active`
        );
        return;
      }

      if (summary.status === 'PENDING') {
        setKycState('PENDING');
        setStatusMessage(
          summary.reason || 'Your NIN check is pending confirmation. Refresh or check back shortly.'
        );
        await pushStatusAlert(
          'NIN Verification Pending',
          `${synced.maskedNin} • Awaiting Ninja confirmation`
        );
        return;
      }

      setKycState('FAILED');
      setStatusMessage(
        summary.reason ||
          'Ninja could not verify your NIN details. Check your 11-digit NIN and retry.'
      );
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      const msg =
        err instanceof Error ? err.message : 'Could not complete NIN verification.';
      setKycState('FAILED');
      setStatusMessage(msg);
    } finally {
      if (isMountedRef.current) setSubmittingFinal(false);
    }
  };

  const handleRetryReset = () => {
    attemptIdempotencyRef.current = createIdempotencyKey('nin_kyc');
    setNinSubmitted(false);
    setKycState('IDLE');
    setStatusMessage(null);
  };

  const currentPose = POSE_STEPS[activePoseIndex] || POSE_STEPS[0];
  const CurrentPoseIcon = currentPose.icon;

  const canVerifyIdentity =
    consentChecked &&
    ninSubmitted &&
    Boolean(ninDocUri) &&
    isValidNin(normalizeNin(nin)) &&
    !submittingFinal;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar
        barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor="transparent"
        translucent
      />
      <ZCryptBackdrop theme={theme} showCandles />

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.headerRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <ArrowLeft size={20} color={theme.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>NIN Identity Verification</Text>
          <View style={{ width: 38 }} />
        </View>

        {existingVerifiedLabel && (
          <View style={styles.verifiedBanner}>
            <ShieldCheck size={18} color={theme.neonGreen} />
            <Text style={styles.verifiedBannerText} numberOfLines={1}>
              Ninja Profile: {existingVerifiedLabel}
            </Text>
          </View>
        )}

        {/* VERIFICATION STATE CARD (Pending / Verified / Failed / Underage) */}
        {kycState !== 'IDLE' && (
          <View
            style={[
              styles.stateCard,
              kycState === 'VERIFIED' && styles.stateCardVerified,
              kycState === 'PENDING' && styles.stateCardPending,
              (kycState === 'FAILED' || kycState === 'UNDERAGE') && styles.stateCardFailed,
            ]}
          >
            <View style={styles.rowBetween}>
              <View style={styles.rowGap}>
                {kycState === 'VERIFIED' ? (
                  <CheckCircle2 size={20} color={theme.neonGreen} />
                ) : kycState === 'PENDING' ? (
                  <Clock size={20} color={theme.neonCyan} />
                ) : (
                  <AlertTriangle size={20} color="#F87171" />
                )}
                <Text style={styles.stateTitle}>
                  {kycState === 'VERIFIED'
                    ? 'Verified'
                    : kycState === 'PENDING'
                      ? 'Pending Verification'
                      : kycState === 'UNDERAGE'
                        ? '18+ Requirement Not Met'
                        : 'Verification Failed'}
                </Text>
              </View>
              {kycState !== 'VERIFIED' && (
                <TouchableOpacity style={styles.retryChip} onPress={handleRetryReset}>
                  <RotateCcw size={13} color={theme.textPrimary} />
                  <Text style={styles.retryChipText}>Retry</Text>
                </TouchableOpacity>
              )}
            </View>
            {statusMessage ? (
              <Text style={styles.stateMessage}>{statusMessage}</Text>
            ) : null}
          </View>
        )}

        {/* STEP 1: NIN NUMBER, SEPARATED NAME & NIN PHOTO */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.stepLabel}>STEP 1 • NIN BASIC &amp; DOCUMENT</Text>
            {ninSubmitted && <CheckCircle2 size={16} color={theme.neonGreen} />}
          </View>

          <Text style={[styles.fieldLabel, { marginTop: 12 }]}>11-DIGIT NIN</Text>
          <TextInput
            style={[styles.input, styles.tabularNums]}
            value={nin}
            onChangeText={(t) => {
              setNin(normalizeNin(t));
              resetStep1Confirmation();
            }}
            keyboardType="number-pad"
            placeholder="Enter 11-digit NIN"
            placeholderTextColor={theme.textSecondary}
            editable={!ninSubmitted}
          />

          <Text style={[styles.fieldLabel, { marginTop: 12 }]}>
            LAST NAME (SURNAME • MATCHES NIN)
          </Text>
          <TextInput
            style={styles.input}
            value={lastName}
            onChangeText={(t) => {
              setLastName(t);
              resetStep1Confirmation();
            }}
            placeholder="e.g. Okafor"
            placeholderTextColor={theme.textSecondary}
            autoCapitalize="words"
            editable={!ninSubmitted}
          />

          <Text style={[styles.fieldLabel, { marginTop: 12 }]}>MIDDLE NAME (MATCHES NIN)</Text>
          <TextInput
            style={styles.input}
            value={middleName}
            onChangeText={(t) => {
              setMiddleName(t);
              resetStep1Confirmation();
            }}
            placeholder="Optional if none"
            placeholderTextColor={theme.textSecondary}
            autoCapitalize="words"
            editable={!ninSubmitted}
          />

          <Text style={[styles.fieldLabel, { marginTop: 12 }]}>FIRST NAME (MATCHES NIN)</Text>
          <TextInput
            style={styles.input}
            value={firstName}
            onChangeText={(t) => {
              setFirstName(t);
              resetStep1Confirmation();
            }}
            placeholder="e.g. Chinedu"
            placeholderTextColor={theme.textSecondary}
            autoCapitalize="words"
            editable={!ninSubmitted}
          />

          <Text style={[styles.fieldLabel, { marginTop: 12 }]}>
            NIN PHOTO (LIVE PHOTO, GALLERY, OR FILES)
          </Text>

          {!ninSubmitted && (
            <View style={styles.pickerRow}>
              <TouchableOpacity style={styles.pickerBtn} onPress={takeNinPhoto}>
                <Camera size={16} color={theme.neonGreen} />
                <Text style={styles.pickerBtnText}>Take Photo</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.pickerBtn} onPress={pickNinFromGallery}>
                <ImageIcon size={16} color={theme.neonCyan} />
                <Text style={styles.pickerBtnText}>Gallery</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.pickerBtn} onPress={pickNinFromFiles}>
                <FileText size={16} color={theme.textPrimary} />
                <Text style={styles.pickerBtnText}>Files</Text>
              </TouchableOpacity>
            </View>
          )}

          {ninDocUri && (
            <View style={styles.previewBox}>
              <Image source={{ uri: ninDocUri }} style={styles.docThumb} resizeMode="cover" />
              <View style={{ flex: 1 }}>
                <Text style={styles.previewTitle} numberOfLines={1}>
                  {ninDocName || 'NIN Document Attached'}
                </Text>
                <Text style={styles.previewSub}>Source: {ninDocSource.toUpperCase()}</Text>
              </View>
            </View>
          )}

          {!ninSubmitted ? (
            <TouchableOpacity
              style={[styles.secondaryActionBtn, submittingStep1 && styles.disabledBtn]}
              disabled={submittingStep1}
              onPress={handleSubmitNinStep}
            >
              {submittingStep1 ? (
                <ActivityIndicator color={theme.neonGreen} />
              ) : (
                <Text style={styles.secondaryActionText}>Confirm NIN &amp; Photo</Text>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.editLinkBtn} onPress={handleRetryReset}>
              <Text style={styles.editLinkText}>Change NIN or Photo</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* FEATURE-FLAGGED ADVANCED SLOT (DISABLED UNTIL NINJA APPROVES) */}
        <View style={[styles.card, !NINJA_ADVANCED_ENABLED && styles.lockedCard]}>
          <View style={styles.rowBetween}>
            <Text style={styles.stepLabel}>
              ADVANCED SLOT • SELFIE &amp; DOB CHECK
            </Text>
            <Text style={styles.flagBadge}>
              {NINJA_ADVANCED_ENABLED ? 'ENABLED' : 'PENDING APPROVAL'}
            </Text>
          </View>

          <Text style={styles.helperText}>
            {NINJA_ADVANCED_ENABLED
              ? 'Capture a live biometric selfie with Left, Right, Down, and Up head tilts and confirm your date of birth.'
              : 'Disabled until Ninja approves Advanced access. Basic NIN verification (names, gender, 18+ age gate) is active above.'}
          </Text>

          {NINJA_ADVANCED_ENABLED && (
            <>
              <TextInput
                style={[styles.input, styles.tabularNums]}
                value={dobInput}
                onChangeText={setDobInput}
                placeholder="YYYY-MM-DD (DOB comparison)"
                placeholderTextColor={theme.textSecondary}
              />
              <TouchableOpacity
                style={styles.biometricOpenBtn}
                onPress={openBiometricSelfieModal}
              >
                <Camera size={18} color={theme.darkTextOnNeon} />
                <Text style={styles.biometricOpenText}>
                  {selfieUri ? 'Retake Live Selfie' : 'Open Live Selfie Capture'}
                </Text>
              </TouchableOpacity>
              {selfieUri && (
                <View style={styles.previewBox}>
                  <Image source={{ uri: selfieUri }} style={styles.selfieThumb} resizeMode="cover" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.previewTitle}>Live Biometric Photo Captured</Text>
                    <Text style={styles.previewSub}>Head movements: Left • Right • Down • Up</Text>
                  </View>
                </View>
              )}
            </>
          )}
        </View>

        {/* UNCHECKED CONSENT CHECKBOX DIRECTLY ABOVE VERIFY IDENTITY */}
        <View style={styles.consentCard}>
          <TouchableOpacity
            style={styles.consentRow}
            activeOpacity={0.8}
            onPress={() => setConsentChecked((prev) => !prev)}
          >
            <View style={[styles.consentBox, consentChecked && styles.consentBoxActive]}>
              {consentChecked && <CheckCircle2 size={14} color={theme.darkTextOnNeon} />}
            </View>
            <Text style={styles.consentText}>
              I agree to let ZCRYPT LABS LIMITED verify my identity using my NIN through Ninja, and I
              have read the Privacy Notice.
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.privacyLinkRow} onPress={handleOpenPrivacyNotice}>
            <Text style={styles.privacyLinkText}>Read Privacy Notice (zcrypt.ng/privacy)</Text>
            <ExternalLink size={13} color={theme.neonCyan} />
          </TouchableOpacity>
        </View>

        {/* PRIMARY VERIFY IDENTITY BUTTON */}
        <TouchableOpacity
          style={[styles.submitBtn, !canVerifyIdentity && styles.disabledBtn]}
          disabled={!canVerifyIdentity}
          onPress={handleVerifyIdentity}
        >
          {submittingFinal ? (
            <ActivityIndicator color={theme.darkTextOnNeon} />
          ) : (
            <>
              <KeyRound size={17} color={theme.darkTextOnNeon} />
              <Text style={styles.submitBtnText}>Verify Identity</Text>
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.hostedFallbackBtn, openingHostedLink && styles.disabledBtn]}
          disabled={openingHostedLink}
          onPress={handleOpenHostedFallback}
        >
          {openingHostedLink ? (
            <ActivityIndicator color={theme.neonCyan} />
          ) : (
            <>
              <ExternalLink size={16} color={theme.neonCyan} />
              <Text style={styles.hostedFallbackText}>Use Ninja Hosted Verification Link</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>

      {/* FEATURE-FLAGGED LIVE BIOMETRIC MODAL */}
      <Modal
        visible={biometricModalVisible && NINJA_ADVANCED_ENABLED}
        animationType="slide"
        statusBarTranslucent
        hardwareAccelerated
        onRequestClose={() => setBiometricModalVisible(false)}
      >
        <SafeAreaView style={styles.modalContainer} edges={['top', 'left', 'right', 'bottom']}>
          <StatusBar
            barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'}
            backgroundColor="transparent"
            translucent
          />
          <ZCryptBackdrop theme={theme} showCandles={false} />

          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Live Biometric Selfie</Text>
            <TouchableOpacity onPress={() => setBiometricModalVisible(false)}>
              <X size={22} color={theme.textPrimary} />
            </TouchableOpacity>
          </View>

          <View style={styles.posePillsRow}>
            {POSE_STEPS.map((p, idx) => {
              const done = completedPoses[p.key];
              const isCurrent = idx === activePoseIndex && !done;
              return (
                <TouchableOpacity
                  key={p.key}
                  style={[
                    styles.posePill,
                    done && styles.posePillDone,
                    isCurrent && styles.posePillActive,
                  ]}
                  onPress={() => setActivePoseIndex(idx)}
                >
                  <Text
                    style={[
                      styles.posePillText,
                      done && styles.posePillTextDone,
                      isCurrent && styles.posePillTextActive,
                    ]}
                  >
                    {done ? `✓ ${p.label}` : p.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.cameraWrapper}>
            <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="front" />
          </View>

          <View style={styles.instructionCard}>
            <View style={styles.instructionTop}>
              <CurrentPoseIcon size={20} color={theme.neonCyan} />
              <Text style={styles.instructionTitle}>
                {allPosesDone
                  ? 'Left, Right, Down & Up complete — take your live photo now'
                  : currentPose.instruction}
              </Text>
            </View>

            {!allPosesDone ? (
              <TouchableOpacity style={styles.poseCheckBtn} onPress={markCurrentPoseComplete}>
                <Text style={styles.poseCheckBtnText}>
                  Mark Head {currentPose.label} Complete
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.capturePhotoBtn}
                disabled={capturingSelfie}
                onPress={captureBiometricSelfie}
              >
                {capturingSelfie ? (
                  <ActivityIndicator color={theme.darkTextOnNeon} />
                ) : (
                  <Text style={styles.capturePhotoBtnText}>Take &amp; Save Live Photo</Text>
                )}
              </TouchableOpacity>
            )}
          </View>
        </SafeAreaView>
      </Modal>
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
  const emeraldTintBg = isDark ? 'rgba(7, 41, 30, 0.9)' : 'rgba(220, 252, 231, 0.94)';
  const cyanTintBg = isDark ? 'rgba(7, 31, 41, 0.9)' : 'rgba(224, 242, 254, 0.94)';

  return StyleSheet.create({
    tabularNums: { fontVariant: ['tabular-nums'] },
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 16 },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14,
    },
    backBtn: {
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: cardBg,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: t.borderStrong ?? t.border,
    },
    headerTitle: { color: t.textPrimary, fontSize: 17, fontWeight: '900' },
    verifiedBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: emeraldTintBg,
      borderWidth: 1,
      borderColor: t.neonGreen,
      borderRadius: 16,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginBottom: 14,
    },
    verifiedBannerText: { color: t.neonGreen, fontSize: 12, fontWeight: '800', flex: 1 },
    stateCard: {
      borderRadius: 18,
      padding: 14,
      borderWidth: 1,
      marginBottom: 14,
    },
    stateCardVerified: {
      backgroundColor: emeraldTintBg,
      borderColor: t.neonGreen,
    },
    stateCardPending: {
      backgroundColor: cyanTintBg,
      borderColor: t.neonCyan,
    },
    stateCardFailed: {
      backgroundColor: 'rgba(248, 113, 113, 0.12)',
      borderColor: 'rgba(248, 113, 113, 0.5)',
    },
    stateTitle: { color: t.textPrimary, fontSize: 14, fontWeight: '900' },
    stateMessage: { color: t.textSecondary, fontSize: 12, lineHeight: 18, marginTop: 8 },
    retryChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: elevatedBg,
      borderWidth: 1,
      borderColor: t.border,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    retryChipText: { color: t.textPrimary, fontSize: 11, fontWeight: '800' },
    card: {
      backgroundColor: cardBg,
      borderRadius: 20,
      padding: 16,
      borderWidth: 1,
      borderColor: t.borderStrong ?? t.border,
      marginBottom: 14,
    },
    lockedCard: { opacity: 0.72 },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
    stepLabel: { color: t.neonCyan, fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
    flagBadge: {
      color: t.textSecondary,
      fontSize: 10,
      fontWeight: '800',
      backgroundColor: elevatedBg,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: t.border,
    },
    fieldLabel: { color: t.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
    input: {
      color: t.textPrimary,
      fontSize: 16,
      fontWeight: '700',
      backgroundColor: elevatedBg,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderWidth: 1,
      borderColor: t.border,
      marginTop: 8,
    },
    consentCard: {
      backgroundColor: cardBg,
      borderRadius: 18,
      padding: 14,
      borderWidth: 1,
      borderColor: t.borderStrong ?? t.border,
      marginBottom: 10,
    },
    consentRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
    },
    consentBox: {
      width: 20,
      height: 20,
      borderRadius: 6,
      borderWidth: 1.5,
      borderColor: t.neonCyan,
      backgroundColor: elevatedBg,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 1,
    },
    consentBoxActive: {
      borderColor: t.neonGreen,
      backgroundColor: t.neonGreen,
    },
    consentText: {
      flex: 1,
      color: t.textPrimary,
      fontSize: 12,
      lineHeight: 18,
      fontWeight: '600',
    },
    privacyLinkRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginTop: 8,
      paddingLeft: 30,
    },
    privacyLinkText: { color: t.neonCyan, fontSize: 12, fontWeight: '700' },
    pickerRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
    pickerBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: elevatedBg,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 14,
      paddingVertical: 11,
    },
    pickerBtnText: { color: t.textPrimary, fontSize: 12, fontWeight: '800' },
    previewBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: cyanTintBg,
      borderRadius: 14,
      padding: 10,
      borderWidth: 1,
      borderColor: t.border,
      marginTop: 12,
    },
    docThumb: { width: 64, height: 44, borderRadius: 8 },
    selfieThumb: { width: 48, height: 48, borderRadius: 24 },
    previewTitle: { color: t.textPrimary, fontSize: 13, fontWeight: '800' },
    previewSub: { color: t.textSecondary, fontSize: 11, marginTop: 2 },
    secondaryActionBtn: {
      marginTop: 14,
      backgroundColor: emeraldTintBg,
      borderWidth: 1,
      borderColor: t.neonGreen,
      borderRadius: 999,
      paddingVertical: 13,
      alignItems: 'center',
    },
    secondaryActionText: { color: t.neonGreen, fontSize: 13, fontWeight: '900' },
    editLinkBtn: { marginTop: 12, alignItems: 'center', paddingVertical: 6 },
    editLinkText: { color: t.neonCyan, fontSize: 12, fontWeight: '800' },
    helperText: {
      color: t.textSecondary,
      fontSize: 12,
      lineHeight: 18,
      marginTop: 8,
    },
    biometricOpenBtn: {
      marginTop: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: t.neonGreen,
      borderRadius: 999,
      paddingVertical: 13,
      paddingHorizontal: 14,
    },
    biometricOpenText: { color: t.darkTextOnNeon, fontSize: 13, fontWeight: '900' },
    submitBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: t.neonGreen,
      borderRadius: 999,
      paddingVertical: 15,
      marginTop: 4,
    },
    submitBtnText: { color: t.darkTextOnNeon, fontSize: 15, fontWeight: '900' },
    hostedFallbackBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: cyanTintBg,
      borderWidth: 1,
      borderColor: t.neonCyan,
      borderRadius: 999,
      paddingVertical: 13,
      marginTop: 10,
    },
    hostedFallbackText: { color: t.neonCyan, fontSize: 13, fontWeight: '800' },
    disabledBtn: { opacity: 0.45 },
    modalContainer: { flex: 1, backgroundColor: t.bg, padding: 16 },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    modalTitle: { color: t.textPrimary, fontSize: 18, fontWeight: '900' },
    posePillsRow: {
      flexDirection: 'row',
      gap: 8,
      marginBottom: 14,
    },
    posePill: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: 12,
      backgroundColor: cardBg,
      borderWidth: 1,
      borderColor: t.border,
      alignItems: 'center',
    },
    posePillActive: {
      borderColor: t.neonCyan,
      backgroundColor: cyanTintBg,
    },
    posePillDone: {
      borderColor: t.neonGreen,
      backgroundColor: emeraldTintBg,
    },
    posePillText: { color: t.textSecondary, fontSize: 12, fontWeight: '800' },
    posePillTextActive: { color: t.neonCyan },
    posePillTextDone: { color: t.neonGreen },
    cameraWrapper: {
      flex: 1,
      borderRadius: 20,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: t.borderStrong ?? t.border,
      backgroundColor: cardBg,
      marginBottom: 14,
    },
    instructionCard: {
      backgroundColor: cardBg,
      borderRadius: 20,
      padding: 16,
      borderWidth: 1,
      borderColor: t.borderStrong ?? t.border,
    },
    instructionTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginBottom: 14,
    },
    instructionTitle: { color: t.textPrimary, fontSize: 14, fontWeight: '800', flex: 1 },
    poseCheckBtn: {
      backgroundColor: elevatedBg,
      borderWidth: 1,
      borderColor: t.neonCyan,
      borderRadius: 999,
      paddingVertical: 13,
      alignItems: 'center',
    },
    poseCheckBtnText: { color: t.neonCyan, fontSize: 13, fontWeight: '900' },
    capturePhotoBtn: {
      backgroundColor: t.neonGreen,
      borderRadius: 999,
      paddingVertical: 14,
      alignItems: 'center',
    },
    capturePhotoBtnText: { color: t.darkTextOnNeon, fontSize: 14, fontWeight: '900' },
  });
}
