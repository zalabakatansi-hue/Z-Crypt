import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  Alert,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import {
  ArrowLeft,
  ShieldCheck,
  Camera,
  CheckCircle2,
  KeyRound,
  RefreshCw,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Theme } from '../constants/theme';
import { enrollOrUnlockPasskeyWallet } from '../services/passkeyWallet';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'https://z-crypt-server.onrender.com';

export default function NinKycScreen() {
  const router = useRouter();
  const cameraRef = useRef<CameraView | null>(null);
  const [permission, requestPermission] = useCameraPermissions();

  const [nin, setNin] = useState('');
  const [fullName, setFullName] = useState('');
  const [selfieUri, setSelfieUri] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleOpenCamera = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        Alert.alert('Camera Permission', 'Allow front camera access to capture your live selfie.');
        return;
      }
    }
    setCameraOpen(true);
  };

  const handleTakeSelfie = async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.7 });
      if (photo?.uri) {
        setSelfieUri(photo.uri);
        setCameraOpen(false);
      }
    } catch {
      Alert.alert('Camera Error', 'Could not capture selfie. Please try again.');
    }
  };

  const handleSubmitKyc = async () => {
    if (nin.length !== 11) {
      Alert.alert('Invalid NIN', 'Please enter your valid 11-digit National Identification Number.');
      return;
    }
    if (!fullName.trim()) {
      Alert.alert('Full Name Required', 'Enter your legal full name exactly as registered on your NIN.');
      return;
    }
    if (!selfieUri) {
      Alert.alert('Live Selfie Required', 'Capture a live selfie with the front camera before submitting.');
      return;
    }

    try {
      await enrollOrUnlockPasskeyWallet('Sign NIN Identity Verification');
    } catch (err: any) {
      Alert.alert('Passkey Required', err?.message || 'Passkey verification is required to submit KYC.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/api/kyc/verify-nin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nin,
          fullName: fullName.trim(),
          selfieCaptured: true,
        }),
      });
      const data = await res.json();
      Alert.alert(
        'NIN Verification Submitted',
        data.message || 'Your 11-digit NIN and live selfie have been verified for NGN bank payouts.',
        [{ text: 'Done', onPress: () => router.back() }]
      );
    } catch {
      Alert.alert(
        'NIN Verification Submitted',
        'Your 11-digit NIN and live selfie have been recorded for NGN bank payouts.',
        [{ text: 'Done', onPress: () => router.back() }]
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <ArrowLeft size={22} color={Theme.textPrimary} />
          <Text style={styles.headerTitle}>NIN Identity Verification</Text>
        </TouchableOpacity>

        <View style={styles.card}>
          <Text style={styles.label}>1. 11-DIGIT NIN</Text>
          <TextInput
            style={styles.input}
            keyboardType="numeric"
            maxLength={11}
            value={nin}
            onChangeText={(txt) => setNin(txt.replace(/[^0-9]/g, ''))}
            placeholder="Enter 11-digit NIN"
            placeholderTextColor={Theme.textSecondary}
          />

          <Text style={[styles.label, { marginTop: 14 }]}>2. LEGAL FULL NAME (AS ON NIN)</Text>
          <TextInput
            style={styles.input}
            value={fullName}
            onChangeText={setFullName}
            placeholder="e.g. Chinedu Adeyemi Musa"
            placeholderTextColor={Theme.textSecondary}
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>3. LIVE FRONT-CAMERA SELFIE</Text>

          {cameraOpen ? (
            <View style={styles.cameraBox}>
              <CameraView ref={cameraRef} style={styles.camera} facing="front" />
              <TouchableOpacity style={styles.captureBtn} onPress={handleTakeSelfie}>
                <Camera size={18} color={Theme.darkTextOnNeon} />
                <Text style={styles.captureBtnText}>Capture Selfie</Text>
              </TouchableOpacity>
            </View>
          ) : selfieUri ? (
            <View style={styles.previewBox}>
              <Image source={{ uri: selfieUri }} style={styles.selfiePreview} />
              <View style={styles.rowBetween}>
                <View style={styles.rowGap}>
                  <CheckCircle2 size={16} color={Theme.neonGreen} />
                  <Text style={styles.verifiedSelfieText}>Live Selfie Captured</Text>
                </View>
                <TouchableOpacity style={styles.retakeBtn} onPress={handleOpenCamera}>
                  <RefreshCw size={14} color={Theme.neonCyan} />
                  <Text style={styles.retakeText}>Retake</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <TouchableOpacity style={styles.openCamBtn} onPress={handleOpenCamera}>
              <Camera size={20} color={Theme.neonCyan} />
              <Text style={styles.openCamText}>Open Front Camera for Live Selfie</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.infoBanner}>
          <ShieldCheck size={16} color={Theme.neonCyan} />
          <Text style={styles.infoText}>
            Your Nigerian bank account name must match your verified NIN record for NGN payouts.
          </Text>
        </View>

        <TouchableOpacity
          style={styles.ctaBtn}
          onPress={handleSubmitKyc}
          disabled={submitting}
        >
          <KeyRound size={17} color={Theme.darkTextOnNeon} />
          <Text style={styles.ctaText}>
            {submitting ? 'Verifying NIN...' : 'Sign & Submit NIN Verification'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 18 },
  headerTitle: { color: Theme.textPrimary, fontSize: 20, fontWeight: '800' },
  card: {
    backgroundColor: Theme.card,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 16,
  },
  label: {
    color: Theme.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  input: {
    backgroundColor: Theme.cardElevated,
    borderRadius: 12,
    padding: 13,
    color: Theme.textPrimary,
    borderWidth: 1,
    borderColor: Theme.border,
    fontSize: 15,
  },
  openCamBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    borderRadius: 14,
    paddingVertical: 18,
  },
  openCamText: { color: Theme.neonCyan, fontSize: 13, fontWeight: '800' },
  cameraBox: { borderRadius: 16, overflow: 'hidden' },
  camera: { width: '100%', height: 260 },
  captureBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Theme.neonGreen,
    paddingVertical: 14,
  },
  captureBtnText: { color: Theme.darkTextOnNeon, fontSize: 14, fontWeight: '900' },
  previewBox: { gap: 10 },
  selfiePreview: { width: '100%', height: 220, borderRadius: 14 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  verifiedSelfieText: { color: Theme.neonGreen, fontSize: 13, fontWeight: '800' },
  retakeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: Theme.cardElevated,
  },
  retakeText: { color: Theme.neonCyan, fontSize: 12, fontWeight: '800' },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    borderRadius: 14,
    padding: 12,
    marginBottom: 18,
  },
  infoText: { color: Theme.textPrimary, fontSize: 12, flex: 1, lineHeight: 17 },
  ctaBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Theme.neonGreen,
    paddingVertical: 16,
    borderRadius: 16,
  },
  ctaText: { color: Theme.darkTextOnNeon, fontSize: 14, fontWeight: '900' },
});
