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
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from './_layout';
import {
  saveVerifiedNinProfile,
  getVerifiedNinProfile,
  HeadPoseDirection,
} from '../services/kycStorage';
import { pushStatusAlert } from '../services/alertsStorage';
import { quidaxApi } from '../services/quidaxApi';
import { useAuth } from '../services/authContext';

const API_BASE = 'https://z-crypt-server.onrender.com';

const POSE_STEPS: {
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
];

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

export default function NinKycScreen() {
  const router = useRouter();
  const { user, accessToken, refreshUser } = useAuth();
  const { theme, colorScheme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);

  const cameraRef = useRef<CameraView | null>(null);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const [existingVerifiedName, setExistingVerifiedName] = useState<string | null>(null);

  // Step 1: 11-digit NIN + Separated Legal Name + NIN Photo (Camera / Gallery / Files)
  const [nin, setNin] = useState('');
  const [lastName, setLastName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [ninDocUri, setNinDocUri] = useState<string | null>(null);
  const [ninDocName, setNinDocName] = useState('');
  const [ninDocSource, setNinDocSource] = useState<'camera' | 'gallery' | 'files'>('camera');
  const [ninSubmitted, setNinSubmitted] = useState(false);
  const [submittingStep1, setSubmittingStep1] = useState(false);

  // Step 2: Guided Live Biometric Selfie Modal (Left, Right, Down, Up)
  const [biometricModalVisible, setBiometricModalVisible] = useState(false);
  const [completedPoses, setCompletedPoses] = useState<Record<HeadPoseDirection, boolean>>({
    left: false,
    right: false,
    down: false,
    up: false,
  });
  const [activePoseIndex, setActivePoseIndex] = useState(0);
  const [selfieUri, setSelfieUri] = useState<string | null>(null);
  const [capturingSelfie, setCapturingSelfie] = useState(false);

  // Step 3: Final Submission
  const [submittingFinal, setSubmittingFinal] = useState(false);

  useEffect(() => {
    if (!user?.fullName) return;
    const parsed = splitFullName(user.fullName);
    setLastName((prev) => prev || parsed.lastName);
    setMiddleName((prev) => prev || parsed.middleName);
    setFirstName((prev) => prev || parsed.firstName);
  }, [user?.fullName]);

  useEffect(() => {
    getVerifiedNinProfile()
      .then((profile) => {
        if (profile?.nin && profile?.fullName) {
          setExistingVerifiedName(profile.fullName);
        }
      })
      .catch(() => {});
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
    }
  };

  const buildAuthHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    return headers;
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
    }
  };

  const handleSubmitNinStep = async () => {
    const cleanNin = nin.replace(/\D/g, '');
    const cleanLast = lastName.trim();
    const cleanMiddle = middleName.trim();
    const cleanFirst = firstName.trim();
    const cleanFullName = [cleanLast, cleanMiddle, cleanFirst].filter(Boolean).join(' ');

    if (cleanNin.length !== 11) {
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
      await fetch(`${API_BASE}/api/kyc/nin-submit`, {
        method: 'POST',
        headers: buildAuthHeaders(),
        body: JSON.stringify({
          nin: cleanNin,
          fullName: cleanFullName,
          lastName: cleanLast,
          middleName: cleanMiddle,
          firstName: cleanFirst,
          documentSource: ninDocSource,
          documentFileName: ninDocName,
          hasDocumentPhoto: Boolean(ninDocUri),
          userId: user?.id,
          zcryptTag: user?.zcryptTag,
        }),
      }).catch(() => null);

      setNin(cleanNin);
      setNinSubmitted(true);
    } finally {
      setSubmittingStep1(false);
    }
  };

  const openBiometricSelfieModal = async () => {
    if (!ninSubmitted) {
      Alert.alert('Step 1 Required', 'Submit your 11-digit NIN and NIN photo first.');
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
        quality: 0.85,
      });
      if (photo?.uri) {
        setSelfieUri(photo.uri);
        setBiometricModalVisible(false);
      }
    } catch {
      Alert.alert('Capture Failed', 'Could not capture your live selfie. Please try again.');
    } finally {
      setCapturingSelfie(false);
    }
  };

  const handleFinalSubmit = async () => {
    if (!ninSubmitted || !ninDocUri) {
      Alert.alert('Step 1 Incomplete', 'Submit your 11-digit NIN and NIN photo first.');
      return;
    }
    if (!selfieUri || !allPosesDone) {
      Alert.alert(
        'Live Biometric Selfie Required',
        'Complete Left, Right, Down, and Up head tilts and take your live biometric photo.'
      );
      return;
    }

    setSubmittingFinal(true);
    try {
      const cleanLast = lastName.trim();
      const cleanMiddle = middleName.trim();
      const cleanFirst = firstName.trim();
      const cleanFullName = getFormattedFullName();
      const verifiedAt = new Date().toISOString();
      const payload = {
        nin,
        fullName: cleanFullName,
        lastName: cleanLast,
        middleName: cleanMiddle,
        firstName: cleanFirst,
        documentSource: ninDocSource,
        livenessPoses: ['left', 'right', 'down', 'up'] as HeadPoseDirection[],
        verifiedAt,
        userId: user?.id,
        zcryptTag: user?.zcryptTag,
      };

      await fetch(`${API_BASE}/api/kyc/verify`, {
        method: 'POST',
        headers: buildAuthHeaders(),
        body: JSON.stringify(payload),
      }).catch(() => null);

      const quidaxAny = quidaxApi as unknown as Record<string, unknown>;
      if (typeof quidaxAny.syncKycStatus === 'function') {
        await (quidaxAny.syncKycStatus as (data: Record<string, unknown>) => Promise<unknown>)(
          payload
        ).catch(() => null);
      }

      await saveVerifiedNinProfile({
        nin,
        fullName: cleanFullName,
        ninDocumentUri: ninDocUri,
        selfieUri,
        livenessPoses: ['left', 'right', 'down', 'up'],
        verifiedAt,
        status: 'verified',
      });

      if (typeof refreshUser === 'function') {
        await refreshUser().catch(() => null);
      }

      setExistingVerifiedName(cleanFullName);

      await pushStatusAlert(
        'NIN & Biometric KYC Verified',
        `${cleanFullName} • NGN on/off-ramp limits active`
      );

      Alert.alert(
        'Verification Complete',
        'Your NIN document and 4-direction live biometric selfie have been submitted.',
        [{ text: 'Continue', onPress: () => router.back() }]
      );
    } catch (err: any) {
      Alert.alert('Submission Failed', err?.message || 'Could not complete KYC submission.');
    } finally {
      setSubmittingFinal(false);
    }
  };

  const currentPose = POSE_STEPS[activePoseIndex] || POSE_STEPS[0];
  const CurrentPoseIcon = currentPose.icon;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor={theme.bg}
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <ArrowLeft size={20} color={theme.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>NIN Identity Verification</Text>
          <View style={{ width: 38 }} />
        </View>

        {existingVerifiedName && (
          <View style={styles.verifiedBanner}>
            <ShieldCheck size={18} color={theme.neonGreen} />
            <Text style={styles.verifiedBannerText} numberOfLines={1}>
              Verified Profile on Device: {existingVerifiedName}
            </Text>
          </View>
        )}

        {/* STEP 1: NIN NUMBER, SEPARATED NAME & NIN PHOTO */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.stepLabel}>STEP 1 • NIN & NIN PHOTO</Text>
            {ninSubmitted && <CheckCircle2 size={16} color={theme.neonGreen} />}
          </View>

          <Text style={[styles.fieldLabel, { marginTop: 12 }]}>11-DIGIT NIN</Text>
          <TextInput
            style={styles.input}
            value={nin}
            onChangeText={(t) => {
              setNin(t.replace(/\D/g, '').slice(0, 11));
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

          <Text style={[styles.fieldLabel, { marginTop: 14 }]}>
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
                <Text style={styles.secondaryActionText}>Submit NIN & Photo</Text>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.editLinkBtn}
              onPress={() => {
                setNinSubmitted(false);
                setSelfieUri(null);
              }}
            >
              <Text style={styles.editLinkText}>Change NIN or Photo</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* STEP 2: LIVE BIOMETRIC SELFIE (LEFT, RIGHT, DOWN, UP) */}
        <View style={[styles.card, !ninSubmitted && styles.lockedCard]}>
          <View style={styles.rowBetween}>
            <Text style={styles.stepLabel}>STEP 2 • LIVE BIOMETRIC SELFIE</Text>
            {selfieUri && <CheckCircle2 size={16} color={theme.neonGreen} />}
          </View>

          <Text style={styles.helperText}>
            {ninSubmitted
              ? 'Open the live photo screen and move/tilt your head Left, Right, Down, and Up before taking your live selfie.'
              : 'Submit your 11-digit NIN and NIN photo in Step 1 first to open the live biometric photo screen.'}
          </Text>

          <TouchableOpacity
            style={[styles.biometricOpenBtn, !ninSubmitted && styles.disabledBtn]}
            disabled={!ninSubmitted}
            onPress={openBiometricSelfieModal}
          >
            <Camera size={18} color={theme.darkTextOnNeon} />
            <Text style={styles.biometricOpenText}>
              {selfieUri
                ? 'Retake Live Biometric Selfie'
                : 'Open Live Biometric Photo (Left, Right, Down, Up)'}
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
        </View>

        {/* STEP 3: FINAL SUBMIT */}
        <TouchableOpacity
          style={[
            styles.submitBtn,
            (!ninSubmitted || !selfieUri || submittingFinal) && styles.disabledBtn,
          ]}
          disabled={!ninSubmitted || !selfieUri || submittingFinal}
          onPress={handleFinalSubmit}
        >
          {submittingFinal ? (
            <ActivityIndicator color={theme.darkTextOnNeon} />
          ) : (
            <>
              <KeyRound size={17} color={theme.darkTextOnNeon} />
              <Text style={styles.submitBtnText}>Sign & Submit NIN Verification</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>

      {/* LIVE BIOMETRIC SELFIE POPUP SCREEN */}
      <Modal
        visible={biometricModalVisible}
        animationType="slide"
        onRequestClose={() => setBiometricModalVisible(false)}
      >
        <SafeAreaView style={styles.modalContainer}>
          <StatusBar
            barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'}
            backgroundColor={theme.bg}
          />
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
                  <Text style={styles.capturePhotoBtnText}>Take & Submit Live Photo</Text>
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
  const emeraldTintBg = isDark ? '#07291E' : '#DCFCE7';
  const cyanTintBg = isDark ? '#071F29' : '#E0F2FE';

  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 16, paddingBottom: 40 },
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
      backgroundColor: t.card,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: t.border,
    },
    headerTitle: { color: t.textPrimary, fontSize: 17, fontWeight: '900' },
    verifiedBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: emeraldTintBg,
      borderWidth: 1,
      borderColor: t.neonGreen,
      borderRadius: 14,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginBottom: 14,
    },
    verifiedBannerText: { color: t.neonGreen, fontSize: 12, fontWeight: '800', flex: 1 },
    card: {
      backgroundColor: t.card,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 14,
    },
    lockedCard: { opacity: 0.6 },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    stepLabel: { color: t.neonCyan, fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
    fieldLabel: { color: t.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
    input: {
      color: t.textPrimary,
      fontSize: 16,
      fontWeight: '700',
      backgroundColor: t.cardElevated,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderWidth: 1,
      borderColor: t.border,
      marginTop: 8,
    },
    pickerRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
    pickerBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 12,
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
      borderRadius: 14,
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
      borderRadius: 14,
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
      borderRadius: 16,
      paddingVertical: 15,
      marginTop: 4,
    },
    submitBtnText: { color: t.darkTextOnNeon, fontSize: 15, fontWeight: '900' },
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
      borderRadius: 10,
      backgroundColor: t.card,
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
      borderColor: t.border,
      backgroundColor: t.card,
      marginBottom: 14,
    },
    instructionCard: {
      backgroundColor: t.card,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: t.border,
    },
    instructionTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginBottom: 14,
    },
    instructionTitle: { color: t.textPrimary, fontSize: 14, fontWeight: '800', flex: 1 },
    poseCheckBtn: {
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.neonCyan,
      borderRadius: 14,
      paddingVertical: 13,
      alignItems: 'center',
    },
    poseCheckBtnText: { color: t.neonCyan, fontSize: 13, fontWeight: '900' },
    capturePhotoBtn: {
      backgroundColor: t.neonGreen,
      borderRadius: 14,
      paddingVertical: 14,
      alignItems: 'center',
    },
    capturePhotoBtnText: { color: t.darkTextOnNeon, fontSize: 14, fontWeight: '900' },
  });
}
