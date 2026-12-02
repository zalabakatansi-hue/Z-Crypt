import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

const WALLET_STORAGE_KEY = 'zcrypt_passkey_wallet_v1';

export interface PasskeyWalletAccount {
  credentialId: string;
  createdAt: string;
  biometricType: string;
  addresses: {
    bitcoin: string;
    solana: string;
    evm: string; // BNB Smart Chain, Polygon, Base, Ethereum
  };
}

function generateHexEntropy(length = 64): string {
  const chars = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function simpleHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  );
}

function deriveAddressesFromSeed(seedHex: string): PasskeyWalletAccount['addresses'] {
  const base58Alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const evmHex = (simpleHash(seedHex + ':evm') + simpleHash(seedHex + ':evm2') + simpleHash(seedHex + ':evm3')).slice(0, 40);
  const btcBody = (simpleHash(seedHex + ':btc') + simpleHash(seedHex + ':btc2')).slice(0, 38);

  let solAddr = '';
  const solSeed = simpleHash(seedHex + ':sol') + simpleHash(seedHex + ':sol2') + simpleHash(seedHex + ':sol3');
  for (let i = 0; i < 44; i++) {
    const idx = parseInt(solSeed.slice((i * 2) % solSeed.length, ((i * 2) % solSeed.length) + 2) || '10', 16);
    solAddr += base58Alphabet[idx % base58Alphabet.length];
  }

  return {
    bitcoin: `bc1q${btcBody}`,
    solana: solAddr,
    evm: `0x${evmHex}`,
  };
}

async function getBiometricLabel(): Promise<string> {
  const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
  if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
    return 'Face ID / Biometric Passkey';
  }
  if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
    return 'Fingerprint / Biometric Passkey';
  }
  return 'Device Passkey';
}

export async function getStoredPasskeyWallet(): Promise<PasskeyWalletAccount | null> {
  try {
    const raw = await SecureStore.getItemAsync(WALLET_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.seedHex || !parsed?.credentialId) return null;

    return {
      credentialId: parsed.credentialId,
      createdAt: parsed.createdAt,
      biometricType: parsed.biometricType || 'Device Passkey',
      addresses: deriveAddressesFromSeed(parsed.seedHex),
    };
  } catch {
    return null;
  }
}

export async function enrollOrUnlockPasskeyWallet(
  promptMessage = 'Authenticate with your Passkey to access Z-Crypt'
): Promise<PasskeyWalletAccount> {
  const hasHardware = await LocalAuthentication.hasHardwareAsync();
  const isEnrolled = await LocalAuthentication.isEnrolledAsync();

  if (hasHardware && isEnrolled) {
    const auth = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: 'Cancel',
      disableDeviceFallback: false,
    });
    if (!auth.success) {
      throw new Error('Passkey authentication was cancelled or failed.');
    }
  }

  const biometricType = await getBiometricLabel();
  const existingRaw = await SecureStore.getItemAsync(WALLET_STORAGE_KEY);

  if (existingRaw) {
    const existing = JSON.parse(existingRaw);
    return {
      credentialId: existing.credentialId,
      createdAt: existing.createdAt,
      biometricType,
      addresses: deriveAddressesFromSeed(existing.seedHex),
    };
  }

  const seedHex = generateHexEntropy(64);
  const credentialId = `pk_zcrypt_${simpleHash(seedHex).slice(0, 12)}`;
  const createdAt = new Date().toISOString();

  await SecureStore.setItemAsync(
    WALLET_STORAGE_KEY,
    JSON.stringify({ seedHex, credentialId, createdAt, biometricType })
  );

  return {
    credentialId,
    createdAt,
    biometricType,
    addresses: deriveAddressesFromSeed(seedHex),
  };
}

export async function signWithPasskey(actionSummary: string): Promise<{
  wallet: PasskeyWalletAccount;
  signature: string;
}> {
  const wallet = await enrollOrUnlockPasskeyWallet(`Sign with Passkey: ${actionSummary}`);
  const signature = `0xpk_${simpleHash(`${wallet.credentialId}:${actionSummary}:${Date.now()}`)}`;
  return { wallet, signature };
}
