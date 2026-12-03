import * as LocalAuthentication from 'expo-local-authentication';

export interface BiometricCapability {
  available: boolean;
  label: 'Face ID' | 'Fingerprint' | 'Biometrics' | 'Device Passcode';
  hasHardware: boolean;
  isEnrolled: boolean;
}

/**
 * Detects whether Face ID, Fingerprint, or Device Passcode is ready on the device.
 */
export async function getBiometricCapability(): Promise<BiometricCapability> {
  const hasHardware = await LocalAuthentication.hasHardwareAsync();
  const isEnrolled = await LocalAuthentication.isEnrolledAsync();
  const types = await LocalAuthentication.supportedAuthenticationTypesAsync();

  const hasFace = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
  const hasFingerprint = types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT);

  let label: BiometricCapability['label'] = 'Device Passcode';
  if (hasHardware && isEnrolled) {
    if (hasFace && hasFingerprint) {
      label = 'Biometrics';
    } else if (hasFace) {
      label = 'Face ID';
    } else if (hasFingerprint) {
      label = 'Fingerprint';
    } else {
      label = 'Biometrics';
    }
  }

  return {
    available: hasHardware && isEnrolled,
    label,
    hasHardware,
    isEnrolled,
  };
}

/**
 * Triggers native Face ID or Fingerprint prompt first, with automatic fallback
 * to device PIN / pattern / passcode so users are never locked out.
 */
export async function authorizeWithPasskey(
  reason = 'Authorize Z-Crypt Passkey'
): Promise<{ success: boolean; error?: string; methodLabel: string }> {
  const capability = await getBiometricCapability();

  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: reason,
    promptSubtitle: capability.available
      ? `Verify with ${capability.label}`
      : 'Enter your device PIN or passcode',
    promptDescription: 'Quick biometric authorization for your self-custodial Z-Crypt wallet',
    fallbackLabel: 'Use Phone Passcode',
    cancelLabel: 'Cancel',
    disableDeviceFallback: false,
    requireConfirmation: false,
  });

  if (result.success) {
    return {
      success: true,
      methodLabel: capability.label,
    };
  }

  return {
    success: false,
    error:
      result.error === 'user_cancel' || result.error === 'system_cancel'
        ? 'Authorization cancelled.'
        : 'Biometric verification failed. Please try again.',
    methodLabel: capability.label,
  };
}
