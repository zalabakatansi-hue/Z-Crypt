import * as SecureStore from 'expo-secure-store';

const KYC_STORAGE_KEY = 'zcrypt_verified_nin_profile';

export interface VerifiedNinProfile {
  nin: string;
  fullName: string;
  verifiedAt: string;
}

export async function saveVerifiedNinProfile(profile: VerifiedNinProfile): Promise<void> {
  await SecureStore.setItemAsync(KYC_STORAGE_KEY, JSON.stringify(profile));
}

export async function getVerifiedNinProfile(): Promise<VerifiedNinProfile | null> {
  try {
    const raw = await SecureStore.getItemAsync(KYC_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as VerifiedNinProfile;
  } catch {
    return null;
  }
}
