import * as SecureStore from 'expo-secure-store';
import {
  maskNin,
  NinjaProfileSummary,
  NinjaVerificationStatus,
} from './ninjaKycApi';

const KYC_STORAGE_KEY = 'zcrypt_verified_nin_profile_v2';
const LEGACY_KYC_STORAGE_KEY = 'zcrypt_verified_nin_profile_v1';

export type HeadPoseDirection = 'left' | 'right' | 'down' | 'up';

export interface VerifiedNinProfile {
  /** Always masked (e.g. *******1234). Raw 11-digit NIN is never stored on device. */
  maskedNin: string;
  fullName: string;
  ninDocumentUri?: string;
  selfieUri?: string;
  livenessPoses: HeadPoseDirection[];
  verifiedAt: string;
  status: NinjaVerificationStatus;
  reference?: string;
  reason?: string;
}

function sanitizeProfile(input: Partial<VerifiedNinProfile> & { nin?: string }): VerifiedNinProfile {
  const rawNin = typeof input.nin === 'string' ? input.nin : '';
  const maskedNin = input.maskedNin ? input.maskedNin : maskNin(rawNin);

  return {
    maskedNin,
    fullName: typeof input.fullName === 'string' ? input.fullName.trim() : '',
    ninDocumentUri: typeof input.ninDocumentUri === 'string' ? input.ninDocumentUri : undefined,
    selfieUri: typeof input.selfieUri === 'string' ? input.selfieUri : undefined,
    livenessPoses: Array.isArray(input.livenessPoses) ? input.livenessPoses : [],
    verifiedAt: typeof input.verifiedAt === 'string' ? input.verifiedAt : '',
    status: input.status || 'UNVERIFIED',
    reference: typeof input.reference === 'string' ? input.reference : undefined,
    reason: typeof input.reason === 'string' ? input.reason : undefined,
  };
}

export async function saveVerifiedNinProfile(
  profile: Omit<VerifiedNinProfile, 'maskedNin'> & { maskedNin?: string; nin?: string }
): Promise<VerifiedNinProfile> {
  const safeProfile = sanitizeProfile(profile);
  try {
    if (typeof SecureStore.setItemAsync === 'function') {
      await SecureStore.setItemAsync(KYC_STORAGE_KEY, JSON.stringify(safeProfile));
    }
    if (typeof SecureStore.deleteItemAsync === 'function') {
      await SecureStore.deleteItemAsync(LEGACY_KYC_STORAGE_KEY).catch(() => {});
    }
  } catch (err) {
    console.warn('[kycStorage] Failed to save profile:', err);
  }
  return safeProfile;
}

export async function syncNinjaSummaryToStorage(
  summary: NinjaProfileSummary,
  existing?: Partial<VerifiedNinProfile>
): Promise<VerifiedNinProfile> {
  return saveVerifiedNinProfile({
    maskedNin: summary.maskedNin || existing?.maskedNin,
    fullName: summary.fullName || existing?.fullName || '',
    ninDocumentUri: existing?.ninDocumentUri,
    selfieUri: existing?.selfieUri,
    livenessPoses: existing?.livenessPoses || [],
    verifiedAt: summary.verifiedAt || existing?.verifiedAt || '',
    status: summary.status,
    reference: summary.reference || existing?.reference,
    reason: summary.reason,
  });
}

export async function getVerifiedNinProfile(): Promise<VerifiedNinProfile | null> {
  try {
    if (typeof SecureStore.getItemAsync !== 'function') return null;

    const raw = await SecureStore.getItemAsync(KYC_STORAGE_KEY);
    if (raw) {
      return sanitizeProfile(JSON.parse(raw));
    }

    // One-time migration from v1 (strips raw NIN before re-saving to v2)
    const legacyRaw = await SecureStore.getItemAsync(LEGACY_KYC_STORAGE_KEY);
    if (!legacyRaw) return null;

    const legacy = JSON.parse(legacyRaw) as Record<string, any>;
    const migratedStatus: NinjaVerificationStatus =
      legacy.status === 'verified'
        ? 'VERIFIED'
        : legacy.status === 'submitted'
          ? 'PENDING'
          : 'UNVERIFIED';

    const migrated = await saveVerifiedNinProfile({
      nin: legacy.nin,
      maskedNin: legacy.maskedNin,
      fullName: legacy.fullName || '',
      ninDocumentUri: legacy.ninDocumentUri,
      selfieUri: legacy.selfieUri,
      livenessPoses: legacy.livenessPoses || [],
      verifiedAt: legacy.verifiedAt || '',
      status: migratedStatus,
      reference: legacy.reference,
    });

    return migrated;
  } catch {
    return null;
  }
}

export async function clearVerifiedNinProfile(): Promise<void> {
  try {
    if (typeof SecureStore.deleteItemAsync === 'function') {
      await Promise.allSettled([
        SecureStore.deleteItemAsync(KYC_STORAGE_KEY),
        SecureStore.deleteItemAsync(LEGACY_KYC_STORAGE_KEY),
      ]);
    }
  } catch {
    // Ignore storage clear errors
  }
}
