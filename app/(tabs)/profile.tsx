import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  Alert,
  Share,
  Switch,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import * as ImagePicker from 'expo-image-picker';
import {
  KeyRound,
  ShieldCheck,
  Landmark,
  ArrowUpRight,
  Copy,
  UserCheck,
  Lock,
  PlusCircle,
  CheckCircle2,
  Globe,
  AtSign,
  Camera,
  Trash2,
  LogOut,
  Sun,
  Moon,
} from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../_layout';
import {
  getStoredPasskeyWallet,
  enrollOrUnlockPasskeyWallet,
  PasskeyWalletAccount,
} from '../../services/passkeyWallet';
import * as KycStorage from '../../services/kycStorage';
import { useAuth } from '../../services/authContext';

const APP_LOCK_PREF_KEY = 'zcrypt_app_lock_enabled';
const DISPLAY_FX_PREF_KEY = 'zcrypt_display_fx_mode';
const NICKNAME_STORAGE_KEY = 'zcrypt_user_crypto_nickname_v1';
const AVATAR_STORAGE_KEY = 'zcrypt_user_avatar_uri_v1';
const DEFAULT_APP_ICON = require('../../assets/images/icon.png');

async function loadSavedNickname(): Promise<string> {
  try {
    if (typeof SecureStore.getItemAsync === 'function') {
      const value = await SecureStore.getItemAsync(NICKNAME_STORAGE_KEY);
      return value ? value.trim() : '';
    }
  } catch {
    // Ignore storage read error
  }
  return '';
}

async function persistNickname(value: string): Promise<void> {
  try {
    const clean = value.replace(/\s+/g, ' ').trim();
    if (!clean) {
      if (typeof SecureStore.deleteItemAsync === 'function') {
        await SecureStore.deleteItemAsync(NICKNAME_STORAGE_KEY);
      }
      return;
    }
    if (typeof SecureStore.setItemAsync === 'function') {
      await SecureStore.setItemAsync(NICKNAME_STORAGE_KEY, clean);
    }
  } catch {
    // Ignore storage write error
  }
}

async function loadSavedAvatar(): Promise<string> {
  try {
    if (typeof SecureStore.getItemAsync === 'function') {
      const uri = await SecureStore.getItemAsync(AVATAR_STORAGE_KEY);
      return uri ? uri.trim() : '';
    }
  } catch {
    // Ignore storage read error
  }
  return '';
}

async function persistAvatar(uri: string): Promise<void> {
  try {
    const clean = uri.trim();
    if (!clean) {
      if (typeof SecureStore.deleteItemAsync === 'function') {
        await SecureStore.deleteItemAsync(AVATAR_STORAGE_KEY);
      }
      return;
    }
    if (typeof SecureStore.setItemAsync === 'function') {
      await SecureStore.setItemAsync(AVATAR_STORAGE_KEY, clean);
    }
  } catch {
    // Ignore storage write error
  }
}

export default function ProfileTabScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const { theme, colorScheme, setThemeChoice } = useAppTheme();
  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);

  const [wallet, setWallet] = useState<PasskeyWalletAccount | null>(null);
  const [appLockEnabled, setAppLockEnabled] = useState(true);
  const [primaryCurrency, setPrimaryCurrency] = useState<'NGN' | 'USD'>('NGN');
  const [copiedChain, setCopiedChain] = useState<string | null>(null);
  const [nickname, setNickname] = useState('');
  const [nicknameDraft, setNicknameDraft] = useState('');
  const [ninDisplayName, setNinDisplayName] = useState('');
  const [avatarUri, setAvatarUri] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const showBriefStatus = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(''), 2200);
  };

  useEffect(() => {
    getStoredPasskeyWallet().then((stored) => {
      if (stored) setWallet(stored);
    });
    SecureStore.getItemAsync(APP_LOCK_PREF_KEY).then((val) => {
      if (val !== null) setAppLockEnabled(val === 'true');
    });
    SecureStore.getItemAsync(DISPLAY_FX_PREF_KEY).then((val) => {
      if (val === 'USD' || val === 'NGN') setPrimaryCurrency(val);
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadSavedNickname().then((saved) => {
        setNickname(saved);
        setNicknameDraft(saved);
      });

      loadSavedAvatar().then((savedUri) => {
        setAvatarUri(savedUri);
      });

      if (typeof KycStorage.getVerifiedNinProfile === 'function') {
        KycStorage.getVerifiedNinProfile()
          .then((profile: any) => {
            const derived =
              profile?.fullName ||
              profile?.name ||
              [profile?.firstName, profile?.lastName].filter(Boolean).join(' ') ||
              profile?.firstName ||
              '';
            setNinDisplayName(String(derived).trim());
          })
          .catch(() => {});
      }
    }, [])
  );

  const handlePickAvatar = async () => {
    try {
      if (typeof ImagePicker?.requestMediaLibraryPermissionsAsync === 'function') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (perm && perm.granted === false) {
          Alert.alert('Permission Needed', 'Allow photo library access to choose or change your avatar.');
          return;
        }
      }

      if (typeof ImagePicker?.launchImageLibraryAsync !== 'function') {
        Alert.alert('Photo Picker Unavailable', 'Image picker is not available on this build.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });

      if (result.canceled || !result.assets?.[0]?.uri) return;
      const chosenUri = result.assets[0].uri;
      await persistAvatar(chosenUri);
      setAvatarUri(chosenUri);
      showBriefStatus('Profile picture updated');
    } catch (err: any) {
      Alert.alert('Could Not Load Photo', err?.message || 'Unable to select image.');
    }
  };

  const handleRemoveAvatar = async () => {
    await persistAvatar('');
    setAvatarUri('');
    showBriefStatus('Reverted to default app icon');
  };

  const handleSaveNickname = async () => {
    const cleaned = nicknameDraft.replace(/\s+/g, ' ').trim();
    await persistNickname(cleaned);
    setNickname(cleaned);
    setNicknameDraft(cleaned);
    showBriefStatus('Display name saved');
  };

  const handleClearNickname = async () => {
    await persistNickname('');
    setNickname('');
    setNicknameDraft('');
    showBriefStatus('Display name cleared');
  };

  const handlePasskeySetup = async () => {
    try {
      const unlocked = await enrollOrUnlockPasskeyWallet(
        wallet ? 'Unlock Z-Crypt Passkey' : 'Create Z-Crypt Passkey Wallet'
      );
      setWallet(unlocked);
      Alert.alert(
        `${unlocked.biometricType} Ready`,
        `Credential ID: ${unlocked.credentialId}`
      );
    } catch (err: any) {
      Alert.alert('Passkey Cancelled', err?.message || 'Authentication cancelled.');
    }
  };

  const handleToggleAppLock = async (nextVal: boolean) => {
    setAppLockEnabled(nextVal);
    await SecureStore.setItemAsync(APP_LOCK_PREF_KEY, String(nextVal));
  };

  const handleSwitchCurrency = async (mode: 'NGN' | 'USD') => {
    setPrimaryCurrency(mode);
    await SecureStore.setItemAsync(DISPLAY_FX_PREF_KEY, mode);
  };

  const handleCopyAddr = async (label: string, address: string) => {
    setCopiedChain(label);
    try {
      await Share.share({ message: address });
    } catch {
      // Ignore if share sheet dismissed
    }
    setTimeout(() => setCopiedChain(null), 2000);
  };

  const handleSignOut = () => {
    Alert.alert(
      'Sign Out of Z-Crypt?',
      'Your self-custodial passkey wallet stays protected on this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            await signOut();
          },
        },
      ]
    );
  };

  const resolvedMemberName =
    nickname || ninDisplayName || user?.fullName || 'Z-Crypt Member';
  const formattedTag = user?.zcryptTag
    ? `@${user.zcryptTag.replace(/^@/, '')}`
    : null;
  const avatarSource = avatarUri ? { uri: avatarUri } : DEFAULT_APP_ICON;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor={theme.bg}
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <UserCheck size={22} color={theme.neonCyan} />
          <Text style={styles.headerTitle}>Profile & Account</Text>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <TouchableOpacity
              style={styles.avatarCircle}
              onPress={handlePickAvatar}
              activeOpacity={0.8}
            >
              <Image source={avatarSource} style={styles.avatarImg} resizeMode="cover" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroName} numberOfLines={1}>
                {resolvedMemberName}
              </Text>
              {formattedTag ? (
                <Text style={styles.heroTag} numberOfLines={1}>
                  {formattedTag} {user?.email ? `• ${user.email}` : ''}
                </Text>
              ) : (
                <Text style={styles.heroSub}>
                  Non-Custodial MPC Passkey • Nigeria (NGN)
                </Text>
              )}
            </View>
            <View style={styles.tierPill}>
              <Text style={styles.tierText}>NIN KYC</Text>
            </View>
          </View>

          <View style={styles.statsStrip}>
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>AUTH</Text>
              <Text style={styles.statValue}>
                {wallet ? wallet.biometricType : 'Passkey Ready'}
              </Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>IDENTITY</Text>
              <Text style={[styles.statValue, { color: theme.neonGreen }]}>
                11-Digit NIN
              </Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statBox}>
              <Text style={styles.statLabel}>PAYOUTS</Text>
              <Text style={[styles.statValue, { color: theme.neonCyan }]}>
                NIN Name Lock
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.rowGap}>
            <AtSign size={18} color={theme.neonCyan} />
            <Text style={styles.cardTitle}>Profile & Portfolio Name</Text>
          </View>
          <Text style={styles.subText}>
            {ninDisplayName
              ? `Your app icon is used as the default avatar until you choose a photo. Display name appears before “Portfolio” (e.g., “Emma’s Portfolio”), or falls back to ${ninDisplayName}.`
              : 'Your app icon is used as the default avatar until you choose a photo. Display name appears before “Portfolio” on your home screen (e.g., “Emma’s Portfolio”).'}
          </Text>

          <View style={styles.avatarActionRow}>
            <TouchableOpacity style={styles.photoBtn} onPress={handlePickAvatar}>
              <Camera size={15} color={theme.neonCyan} />
              <Text style={styles.photoBtnText}>
                {avatarUri ? 'Change Photo' : 'Choose Photo'}
              </Text>
            </TouchableOpacity>

            {Boolean(avatarUri) && (
              <TouchableOpacity style={styles.removePhotoBtn} onPress={handleRemoveAvatar}>
                <Trash2 size={14} color={theme.textSecondary} />
                <Text style={styles.removePhotoText}>Use App Icon</Text>
              </TouchableOpacity>
            )}
          </View>

          <TextInput
            style={styles.nameInput}
            value={nicknameDraft}
            onChangeText={setNicknameDraft}
            placeholder="e.g. Emma or Big CEO"
            placeholderTextColor={theme.textSecondary}
            maxLength={24}
          />

          <View style={styles.nameBtnRow}>
            {Boolean(nickname) && (
              <TouchableOpacity style={styles.clearNameBtn} onPress={handleClearNickname}>
                <Text style={styles.clearNameBtnText}>Clear</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.saveNameBtn} onPress={handleSaveNickname}>
              <Text style={styles.saveNameBtnText}>Save Display Name</Text>
            </TouchableOpacity>
          </View>

          {Boolean(statusMessage) && (
            <View style={styles.savedRow}>
              <CheckCircle2 size={14} color={theme.neonGreen} />
              <Text style={styles.savedText}>{statusMessage}</Text>
            </View>
          )}
        </View>

        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              <KeyRound size={18} color={theme.neonGreen} />
              <Text style={styles.cardTitle}>Self-Custodial Passkey Wallet</Text>
            </View>
            <TouchableOpacity style={styles.pillBtn} onPress={handlePasskeySetup}>
              <Text style={styles.pillBtnText}>
                {wallet ? 'Verify Key' : 'Activate'}
              </Text>
            </TouchableOpacity>
          </View>

          {wallet ? (
            <View style={styles.addrBlock}>
              <Text style={styles.metaText}>Key ID: {wallet.credentialId}</Text>

              {(
                [
                  { label: 'BTC', addr: wallet.addresses.bitcoin },
                  { label: 'SOL', addr: wallet.addresses.solana },
                  { label: 'BNB / EVM', addr: wallet.addresses.evm },
                ] as const
              ).map((item) => {
                const isCopied = copiedChain === item.label;
                return (
                  <TouchableOpacity
                    key={item.label}
                    style={styles.addrRow}
                    onPress={() => handleCopyAddr(item.label, item.addr)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.chainTag}>{item.label}</Text>
                      <Text style={styles.addrText} numberOfLines={1}>
                        {item.addr}
                      </Text>
                    </View>
                    {isCopied ? (
                      <CheckCircle2 size={16} color={theme.neonGreen} />
                    ) : (
                      <Copy size={16} color={theme.neonCyan} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <Text style={styles.subText}>
              Activate your Passkey to generate your non-custodial multi-chain addresses and sign Send, Sell Crypto, and NIN KYC actions.
            </Text>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionMini}>SECURITY & DISPLAY PREFERENCES</Text>

          <View style={styles.prefRow}>
            <View style={styles.rowGap}>
              {colorScheme === 'dark' ? (
                <Moon size={17} color={theme.neonCyan} />
              ) : (
                <Sun size={17} color={theme.neonGreen} />
              )}
              <View>
                <Text style={styles.prefTitle}>Appearance</Text>
                <Text style={styles.prefSub}>Switch between Light and Dark theme</Text>
              </View>
            </View>

            <View style={styles.fxToggleGroup}>
              {(['light', 'dark'] as const).map((choice) => {
                const active = colorScheme === choice;
                return (
                  <TouchableOpacity
                    key={choice}
                    style={[styles.fxToggleBtn, active && styles.themeToggleBtnActive]}
                    onPress={() => setThemeChoice(choice)}
                  >
                    <Text
                      style={[
                        styles.fxToggleText,
                        active && styles.themeToggleTextActive,
                      ]}
                    >
                      {choice === 'light' ? 'Light' : 'Dark'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={[styles.prefRow, styles.prefDividerRow]}>
            <View style={styles.rowGap}>
              <Lock size={17} color={theme.neonGreen} />
              <View>
                <Text style={styles.prefTitle}>Lock App on Launch</Text>
                <Text style={styles.prefSub}>Require Passkey / biometrics when opening</Text>
              </View>
            </View>
            <Switch
              value={appLockEnabled}
              onValueChange={handleToggleAppLock}
              trackColor={{ false: theme.border, true: colorScheme === 'dark' ? '#07291E' : '#A7F3D0' }}
              thumbColor={appLockEnabled ? theme.neonGreen : theme.textSecondary}
            />
          </View>

          <View style={[styles.prefRow, styles.prefDividerRow]}>
            <View style={styles.rowGap}>
              <Globe size={17} color={theme.neonCyan} />
              <View>
                <Text style={styles.prefTitle}>Primary Fiat Display</Text>
                <Text style={styles.prefSub}>Highlight NGN or USD across balances</Text>
              </View>
            </View>

            <View style={styles.fxToggleGroup}>
              {(['NGN', 'USD'] as const).map((cur) => {
                const active = primaryCurrency === cur;
                return (
                  <TouchableOpacity
                    key={cur}
                    style={[styles.fxToggleBtn, active && styles.fxToggleBtnActive]}
                    onPress={() => handleSwitchCurrency(cur)}
                  >
                    <Text style={[styles.fxToggleText, active && styles.fxToggleTextActive]}>
                      {cur}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>

        <TouchableOpacity style={styles.navCard} onPress={() => router.push('/kyc')}>
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              <ShieldCheck size={19} color={theme.neonGreen} />
              <Text style={styles.cardTitle}>NIN Identity Verification</Text>
            </View>
            <ArrowUpRight size={18} color={theme.textSecondary} />
          </View>
          <Text style={styles.subText}>
            Submit your 11-digit NIN + live front-camera selfie with Passkey signing to unlock NGN bank payouts.
          </Text>
        </TouchableOpacity>

        <View style={styles.dualActionRow}>
          <TouchableOpacity style={styles.buyShortcut} onPress={() => router.push('/buy')}>
            <PlusCircle size={17} color={theme.darkTextOnNeon} />
            <Text style={styles.buyShortcutText}>Buy Crypto</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.sellShortcut} onPress={() => router.push('/offramp')}>
            <Landmark size={17} color={theme.neonCyan} />
            <Text style={styles.sellShortcutText}>Sell Crypto</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.signOutBtn} onPress={handleSignOut}>
          <LogOut size={16} color="#F87171" />
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(t: AppTheme, scheme: 'light' | 'dark') {
  const isDark = scheme === 'dark';
  const cyanTintBg = isDark ? '#071F29' : '#E0F2FE';
  const emeraldTintBg = isDark ? '#07291E' : '#DCFCE7';

  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 16, paddingBottom: 40 },
    headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
    headerTitle: { color: t.textPrimary, fontSize: 22, fontWeight: '900' },
    heroCard: {
      backgroundColor: t.card,
      borderRadius: 22,
      padding: 18,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 14,
    },
    heroTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    avatarCircle: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.border,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    avatarImg: { width: 48, height: 48, borderRadius: 24 },
    heroName: { color: t.textPrimary, fontSize: 17, fontWeight: '900' },
    heroTag: { color: t.neonGreen, fontSize: 12, fontWeight: '700', marginTop: 2 },
    heroSub: { color: t.textSecondary, fontSize: 12, marginTop: 2 },
    tierPill: {
      backgroundColor: cyanTintBg,
      borderWidth: 1,
      borderColor: t.neonCyan,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    tierText: { color: t.neonCyan, fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
    statsStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 16,
      paddingTop: 14,
      borderTopWidth: 1,
      borderTopColor: t.border,
    },
    statBox: { flex: 1, alignItems: 'center' },
    statDivider: { width: 1, height: 28, backgroundColor: t.border },
    statLabel: { color: t.textSecondary, fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
    statValue: { color: t.textPrimary, fontSize: 12, fontWeight: '800', marginTop: 3 },
    card: {
      backgroundColor: t.card,
      borderRadius: 20,
      padding: 16,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 14,
    },
    navCard: {
      backgroundColor: t.card,
      borderRadius: 20,
      padding: 16,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 14,
    },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    rowGap: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    cardTitle: { color: t.textPrimary, fontSize: 15, fontWeight: '800' },
    subText: { color: t.textSecondary, fontSize: 12, marginTop: 8, lineHeight: 18 },
    avatarActionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
    photoBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: cyanTintBg,
      borderWidth: 1,
      borderColor: t.neonCyan,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: 11,
    },
    photoBtnText: { color: t.neonCyan, fontSize: 12, fontWeight: '800' },
    removePhotoBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.border,
      paddingHorizontal: 11,
      paddingVertical: 9,
      borderRadius: 11,
    },
    removePhotoText: { color: t.textSecondary, fontSize: 12, fontWeight: '700' },
    nameInput: {
      backgroundColor: t.cardElevated,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: t.border,
      color: t.textPrimary,
      paddingHorizontal: 13,
      paddingVertical: 11,
      fontSize: 14,
      fontWeight: '700',
      marginTop: 12,
    },
    nameBtnRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
    saveNameBtn: {
      flex: 1,
      backgroundColor: t.neonGreen,
      paddingVertical: 11,
      borderRadius: 12,
      alignItems: 'center',
    },
    saveNameBtnText: { color: t.darkTextOnNeon, fontSize: 13, fontWeight: '900' },
    clearNameBtn: {
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.border,
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderRadius: 12,
      justifyContent: 'center',
    },
    clearNameBtnText: { color: t.textPrimary, fontSize: 12, fontWeight: '800' },
    savedRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
    savedText: { color: t.neonGreen, fontSize: 12, fontWeight: '800' },
    pillBtn: {
      backgroundColor: emeraldTintBg,
      borderWidth: 1,
      borderColor: t.neonGreen,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
    },
    pillBtnText: { color: t.neonGreen, fontSize: 12, fontWeight: '800' },
    addrBlock: { marginTop: 12, gap: 8 },
    metaText: { color: t.neonGreen, fontSize: 12, fontWeight: '700' },
    addrRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: t.cardElevated,
      borderRadius: 12,
      padding: 10,
      borderWidth: 1,
      borderColor: t.border,
      gap: 10,
    },
    chainTag: { color: t.neonCyan, fontSize: 10, fontWeight: '800' },
    addrText: { color: t.textPrimary, fontSize: 12, fontFamily: 'monospace', marginTop: 2 },
    sectionMini: {
      color: t.textSecondary,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.8,
      marginBottom: 12,
    },
    prefRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    prefDividerRow: {
      marginTop: 14,
      borderTopWidth: 1,
      borderTopColor: t.border,
      paddingTop: 14,
    },
    prefTitle: { color: t.textPrimary, fontSize: 13, fontWeight: '800' },
    prefSub: { color: t.textSecondary, fontSize: 11, marginTop: 2 },
    fxToggleGroup: { flexDirection: 'row', gap: 6 },
    fxToggleBtn: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.border,
    },
    fxToggleBtnActive: { backgroundColor: cyanTintBg, borderColor: t.neonCyan },
    fxToggleText: { color: t.textSecondary, fontSize: 11, fontWeight: '800' },
    fxToggleTextActive: { color: t.neonCyan },
    themeToggleBtnActive: { backgroundColor: t.neonGreen, borderColor: t.neonGreen },
    themeToggleTextActive: { color: t.darkTextOnNeon },
    dualActionRow: { flexDirection: 'row', gap: 10 },
    buyShortcut: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: t.neonGreen,
      paddingVertical: 14,
      borderRadius: 16,
    },
    buyShortcutText: { color: t.darkTextOnNeon, fontSize: 13, fontWeight: '900' },
    sellShortcut: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: cyanTintBg,
      borderWidth: 1,
      borderColor: t.neonCyan,
      paddingVertical: 14,
      borderRadius: 16,
    },
    sellShortcutText: { color: t.neonCyan, fontSize: 13, fontWeight: '900' },
    signOutBtn: {
      marginTop: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: 'rgba(248, 113, 113, 0.08)',
      borderWidth: 1,
      borderColor: 'rgba(248, 113, 113, 0.3)',
      paddingVertical: 14,
      borderRadius: 16,
    },
    signOutText: { color: '#F87171', fontSize: 13, fontWeight: '800' },
  });
}
