import * as SecureStore from 'expo-secure-store';

const KYC_STORAGE_KEY = 'zcrypt_verified_nin_profile_v1';

export type HeadPoseDirection = 'left' | 'right' | 'down' | 'up';

export interface VerifiedNinProfile {
  nin: string;
  fullName: string;
  ninDocumentUri: string;
  selfieUri: string;
  livenessPoses: HeadPoseDirection[];
  verifiedAt: string;
  status?: 'submitted' | 'verified';
}

export async function saveVerifiedNinProfile(profile: VerifiedNinProfile): Promise<void> {
  await SecureStore.setItemAsync(KYC_STORAGE_KEY, JSON.stringify(profile));
}

export async function getVerifiedNinProfile(): Promise<VerifiedNinProfile | null> {
  const raw = await SecureStore.getItemAsync(KYC_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as VerifiedNinProfile;
  } catch {
    return null;
  }
}

export async function clearVerifiedNinProfile(): Promise<void> {
  await SecureStore.deleteItemAsync(KYC_STORAGE_KEY);
}
