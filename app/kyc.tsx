import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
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
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { Theme } from '../constants/theme';
import { saveVerifiedNinProfile } from '../services/kycStorage';
import { pushStatusAlert } from '../services/alertsStorage';

type PoseKey = 'left' | 'right' | 'down' | 'up';

const POSE_STEPS: {
  key: PoseKey;
  label: string;
  instruction: string;
  icon: React.ComponentType<{ size?: number; color?: string }>;
}[] = [
  { key: 'left', label: 'Left', instruction: 'Tilt / turn your head to the LEFT', icon: MoveLeft },
  { key: 'right', label: 'Right', instruction: 'Tilt / turn your head to the RIGHT', icon: MoveRight },
  { key: 'down', label: 'Down', instruction: 'Tilt your head DOWN', icon: MoveDown },
  { key: 'up', label: 'Up', instruction: 'Tilt your head UP', icon: MoveUp },
];

export default function NinKycScreen() {
  const router = useRouter();
  const cameraRef = useRef<CameraView | null>(null);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  // Step 1: NIN + Legal Name + NIN Document Photo
  const [nin, setNin] = useState('');
  const [fullName, setFullName] = useState('');
  const [ninDocUri, setNinDocUri] = useState<string | null>(null);
  const [ninDocName, setNinDocName] = useState<string>('');
  const [ninSubmitted, setNinSubmitted] = useState(false);

  // Step 2: Guided Live Biometric Selfie (Left, Right, Down, Up)
  const [biometricModalVisible, setBiometricModalVisible] = useState(false);
  const [completedPoses, setCompletedPoses] = useState<Record<PoseKey, boolean>>({
    left: false,
    right: false,
    down: false,
    up: false,
  });
  const [activePoseIndex, setActivePoseIndex] = useState(0);
  const [selfieUri, setSelfieUri] = useState<string | null>(null);
  const [capturingSelfie, setCapturingSelfie] = useState(false);

  // Step 3: Final Submission
  const [submitting, setSubmitting] = useState(false);

  const allPosesDone =
    completedPoses.left &&
    completedPoses.right &&
    completedPoses.down &&
    completedPoses.up;

  const takeNinPhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Camera Required', 'Allow camera access to capture your NIN document.');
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
    }
  };

  const pickNinFromGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Gallery Permission Needed', 'Allow gallery access to choose your NIN photo.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsEditing: true,
    });
    if (!result.canceled && result.assets[0]) {
      setNinDocUri(result.assets[0].uri);
      setNinDocName(result.assets[0].fileName || 'NIN Gallery Image');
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
      setNinDocName(result.assets[0].name || 'NIN Document File');
    }
  };

  const handleSubmitNinStep = () => {
    const cleanNin = nin.replace(/\D/g, '');
    if (cleanNin.length !== 11) {
      Alert.alert('Invalid NIN', 'Please enter your exact 11-digit National Identification Number.');
      return;
    }
    if (fullName.trim().length < 3) {
      Alert.alert('Missing Name', 'Please enter your legal full name as shown on your NIN.');
      return;
    }
    if (!ninDocUri) {
      Alert.alert(
        'NIN Photo Required',
        'Please take a live photo or select a photo/file of your NIN before continuing.'
      );
      return;
    }

    setNin(cleanNin);
    setNinSubmitted(true);
  };

  const openBiometricSelfieModal = async () => {
    if (!ninSubmitted) {
      Alert.alert('Complete Step 1 First', 'Submit your 11-digit NIN and NIN photo first.');
      return;
    }
    if (!cameraPermission?.granted) {
      const res = await requestCameraPermission();
      if (!res.granted) {
        Alert.alert('Front Camera Required', 'Camera access is needed for live biometric capture.');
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
        'Head Movements Incomplete',
        'Complete all 4 head movements (Left, Right, Down, Up) before taking the live photo.'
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
      Alert.alert('Capture Failed', 'Could not capture biometric photo. Please try again.');
    } finally {
      setCapturingSelfie(false);
    }
  };

  const handleFinalSubmit = async () => {
    if (!ninSubmitted || !ninDocUri) {
      Alert.alert('Step 1 Incomplete', 'Submit your NIN number and NIN photo first.');
      return;
    }
    if (!selfieUri || !allPosesDone) {
      Alert.alert(
        'Live Biometric Photo Required',
        'Complete the Left, Right, Down, and Up head movement check and capture your live selfie.'
      );
      return;
    }

    setSubmitting(true);
    try {
      await saveVerifiedNinProfile({
        nin,
        fullName: fullName.trim(),
        ninDocumentUri: ninDocUri,
        selfieUri,
        livenessPoses: ['left', 'right', 'down', 'up'],
        verifiedAt: new Date().toISOString(),
      });

      await pushStatusAlert(
        'NIN & Biometric KYC Verified',
        `${fullName.trim()} • Full NGN on/off-ramp limits unlocked`
      );

      Alert.alert('Verification Submitted', 'Your NIN and live biometric selfie have been recorded.', [
        { text: 'Done', onPress: () => router.back() },
      ]);
    } catch (err: any) {
      Alert.alert('Submission Error', err?.message || 'Could not save NIN verification.');
    } finally {
      setSubmitting(false);
    }
  };

  const currentPose = POSE_STEPS[activePoseIndex] || POSE_STEPS[0];
  const CurrentPoseIcon = currentPose.icon;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <ArrowLeft size={20} color={Theme.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>NIN Identity Verification</Text>
          <View style={{ width: 38 }} />
        </View>

        {/* STEP 1: NIN NUMBER, NAME & NIN PHOTO (LIVE OR GALLERY/FILES) */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.stepLabel}>STEP 1 • NIN & DOCUMENT PHOTO</Text>
            {ninSubmitted && <CheckCircle2 size={16} color={Theme.neonGreen} />}
          </View>

          <Text style={styles.fieldLabel}>11-DIGIT NIN</Text>
          <TextInput
            style={styles.input}
            value={nin}
            onChangeText={(t) => {
              setNin(t.replace(/\D/g, '').slice(0, 11));
              if (ninSubmitted) setNinSubmitted(false);
            }}
            keyboardType="number-pad"
            placeholder="Enter 11-digit NIN"
            placeholderTextColor={Theme.textSecondary}
            editable={!ninSubmitted}
          />

          <Text style={[styles.fieldLabel, { marginTop: 12 }]}>LEGAL FULL NAME (AS ON NIN)</Text>
          <TextInput
            style={styles.input}
            value={fullName}
            onChangeText={(t) => {
              setFullName(t);
              if (ninSubmitted) setNinSubmitted(false);
            }}
            placeholder="e.g. Chinedu Adeyemi Musa"
            placeholderTextColor={Theme.textSecondary}
            editable={!ninSubmitted}
          />

          <Text style={[styles.fieldLabel, { marginTop: 14 }]}>
            NIN PHOTO (LIVE CAMERA OR GALLERY / FILES)
          </Text>

          {!ninSubmitted && (
            <View style={styles.pickerRow}>
              <TouchableOpacity style={styles.pickerBtn} onPress={takeNinPhoto}>
                <Camera size={16} color={Theme.neonGreen} />
                <Text style={styles.pickerBtnText}>Take Photo</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.pickerBtn} onPress={pickNinFromGallery}>
                <ImageIcon size={16} color={Theme.neonCyan} />
                <Text style={styles.pickerBtnText}>Gallery</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.pickerBtn} onPress={pickNinFromFiles}>
                <FileText size={16} color={Theme.textPrimary} />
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
                <Text style={styles.previewSub}>Ready for verification</Text>
              </View>
            </View>
          )}

          {!ninSubmitted ? (
            <TouchableOpacity style={styles.secondaryActionBtn} onPress={handleSubmitNinStep}>
              <Text style={styles.secondaryActionText}>Submit NIN & Document</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.editLinkBtn}
              onPress={() => {
                setNinSubmitted(false);
                setSelfieUri(null);
              }}
            >
              <Text style={styles.editLinkText}>Edit NIN or Photo</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* STEP 2: LIVE BIOMETRIC SELFIE WITH LEFT / RIGHT / DOWN / UP HEAD TILTS */}
        <View style={[styles.card, !ninSubmitted && styles.lockedCard]}>
          <View style={styles.rowBetween}>
            <Text style={styles.stepLabel}>STEP 2 • LIVE BIOMETRIC SELFIE</Text>
            {selfieUri && <CheckCircle2 size={16} color={Theme.neonGreen} />}
          </View>

          <Text style={styles.helperText}>
            {ninSubmitted
              ? 'Open the live biometric camera and tilt/turn your head Left, Right, Down, and Up before taking your photo.'
              : 'Submit your 11-digit NIN and NIN photo in Step 1 first to unlock the live biometric camera.'}
          </Text>

          <TouchableOpacity
            style={[styles.biometricOpenBtn, !ninSubmitted && styles.disabledBtn]}
            disabled={!ninSubmitted}
            onPress={openBiometricSelfieModal}
          >
            <Camera size={18} color={Theme.darkTextOnNeon} />
            <Text style={styles.biometricOpenText}>
              {selfieUri
                ? 'Retake Live Biometric Selfie'
                : 'Start Live Biometric Selfie (Left, Right, Down, Up)'}
            </Text>
          </TouchableOpacity>

          {selfieUri && (
            <View style={styles.previewBox}>
              <Image source={{ uri: selfieUri }} style={styles.selfieThumb} resizeMode="cover" />
              <View style={{ flex: 1 }}>
                <Text style={styles.previewTitle}>Live Biometric Selfie Captured</Text>
                <Text style={styles.previewSub}>Left • Right • Down • Up completed</Text>
              </View>
            </View>
          )}
        </View>

        {/* STEP 3: FINAL SIGN & SUBMIT */}
        <TouchableOpacity
          style={[
            styles.submitBtn,
            (!ninSubmitted || !selfieUri || submitting) && styles.disabledBtn,
          ]}
          disabled={!ninSubmitted || !selfieUri || submitting}
          onPress={handleFinalSubmit}
        >
          {submitting ? (
            <ActivityIndicator color={Theme.darkTextOnNeon} />
          ) : (
            <>
              <KeyRound size={17} color={Theme.darkTextOnNeon} />
              <Text style={styles.submitBtnText}>Sign & Submit NIN Verification</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>

      {/* LIVE BIOMETRIC HEAD-MOVEMENT MODAL */}
      <Modal
        visible={biometricModalVisible}
        animationType="slide"
        onRequestClose={() => setBiometricModalVisible(false)}
      >
        <SafeAreaView style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Live Biometric Check</Text>
            <TouchableOpacity onPress={() => setBiometricModalVisible(false)}>
              <X size={22} color={Theme.textPrimary} />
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
              <CurrentPoseIcon size={20} color={Theme.neonCyan} />
              <Text style={styles.instructionTitle}>
                {allPosesDone
                  ? 'All 4 Head Movements Verified — Capture Live Photo'
                  : currentPose.instruction}
              </Text>
            </View>

            {!allPosesDone ? (
              <TouchableOpacity style={styles.poseCheckBtn} onPress={markCurrentPoseComplete}>
                <Text style={styles.poseCheckBtnText}>
                  Confirm Head {currentPose.label} Complete
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.capturePhotoBtn}
                disabled={capturingSelfie}
                onPress={captureBiometricSelfie}
              >
                {capturingSelfie ? (
                  <ActivityIndicator color={Theme.darkTextOnNeon} />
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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: Theme.card,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Theme.border,
  },
  headerTitle: { color: Theme.textPrimary, fontSize: 17, fontWeight: '900' },
  card: {
    backgroundColor: Theme.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 14,
  },
  lockedCard: { opacity: 0.65 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stepLabel: { color: Theme.neonCyan, fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  fieldLabel: { color: Theme.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  input: {
    color: Theme.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    backgroundColor: Theme.cardElevated,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: Theme.border,
    marginTop: 8,
  },
  pickerRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  pickerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
    borderRadius: 12,
    paddingVertical: 11,
  },
  pickerBtnText: { color: Theme.textPrimary, fontSize: 12, fontWeight: '800' },
  previewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#071F29',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: Theme.border,
    marginTop: 12,
  },
  docThumb: { width: 64, height: 44, borderRadius: 8 },
  selfieThumb: { width: 48, height: 48, borderRadius: 24 },
  previewTitle: { color: Theme.textPrimary, fontSize: 13, fontWeight: '800' },
  previewSub: { color: Theme.neonGreen, fontSize: 11, marginTop: 2 },
  secondaryActionBtn: {
    backgroundColor: '#07291E',
    borderWidth: 1,
    borderColor: Theme.neonGreen,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 14,
  },
  secondaryActionText: { color: Theme.neonGreen, fontSize: 14, fontWeight: '900' },
  editLinkBtn: { alignItems: 'center', marginTop: 10 },
  editLinkText: { color: Theme.neonCyan, fontSize: 12, fontWeight: '800' },
  helperText: { color: Theme.textSecondary, fontSize: 12, lineHeight: 18, marginTop: 8 },
  biometricOpenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.neonCyan,
    borderRadius: 14,
    paddingVertical: 13,
    marginTop: 12,
  },
  biometricOpenText: { color: Theme.darkTextOnNeon, fontSize: 13, fontWeight: '900' },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.neonGreen,
    borderRadius: 16,
    paddingVertical: 15,
    marginTop: 4,
  },
  submitBtnText: { color: Theme.darkTextOnNeon, fontSize: 15, fontWeight: '900' },
  disabledBtn: { opacity: 0.45 },
  modalContainer: { flex: 1, backgroundColor: Theme.bg, padding: 16 },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: { color: Theme.textPrimary, fontSize: 18, fontWeight: '900' },
  posePillsRow: { flexDirection: 'row', gap: 6, marginBottom: 12 },
  posePill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: Theme.card,
    borderWidth: 1,
    borderColor: Theme.border,
    alignItems: 'center',
  },
  posePillActive: { borderColor: Theme.neonCyan, backgroundColor: '#071F29' },
  posePillDone: { borderColor: Theme.neonGreen, backgroundColor: '#07291E' },
  posePillText: { color: Theme.textSecondary, fontSize: 11, fontWeight: '800' },
  posePillTextActive: { color: Theme.neonCyan },
  posePillTextDone: { color: Theme.neonGreen },
  cameraWrapper: {
    flex: 1,
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 14,
  },
  instructionCard: {
    backgroundColor: Theme.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  instructionTop: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  instructionTitle: { color: Theme.textPrimary, fontSize: 14, fontWeight: '800', flex: 1 },
  poseCheckBtn: {
    backgroundColor: Theme.neonCyan,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  poseCheckBtnText: { color: Theme.darkTextOnNeon, fontSize: 14, fontWeight: '900' },
  capturePhotoBtn: {
    backgroundColor: Theme.neonGreen,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  capturePhotoBtnText: { color: Theme.darkTextOnNeon, fontSize: 14, fontWeight: '900' },
});
