import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Stack } from 'expo-router';
import { KeyRound, ShieldCheck } from 'lucide-react-native';
import { Theme } from '../constants/theme';
import {
  getStoredPasskeyWallet,
  enrollOrUnlockPasskeyWallet,
} from '../services/passkeyWallet';

export default function RootLayout() {
  const [locked, setLocked] = useState(true);
  const [checking, setChecking] = useState(true);

  const unlockApp = async () => {
    try {
      const existing = await getStoredPasskeyWallet();
      if (!existing) {
        setLocked(false);
        setChecking(false);
        return;
      }
      await enrollOrUnlockPasskeyWallet('Unlock Z-Crypt Wallet');
      setLocked(false);
    } catch {
      setLocked(true);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    unlockApp();
  }, []);

  if (checking) {
    return (
      <View style={styles.lockScreen}>
        <ShieldCheck size={36} color={Theme.neonGreen} />
        <Text style={styles.lockTitle}>Z-CRYPT</Text>
      </View>
    );
  }

  if (locked) {
    return (
      <View style={styles.lockScreen}>
        <KeyRound size={42} color={Theme.neonGreen} />
        <Text style={styles.lockTitle}>Z-Crypt Locked</Text>
        <Text style={styles.lockSub}>
          Verify with your Passkey / Biometrics to access your wallet.
        </Text>
        <TouchableOpacity style={styles.unlockBtn} onPress={unlockApp}>
          <Text style={styles.unlockBtnText}>Unlock with Passkey</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}

const styles = StyleSheet.create({
  lockScreen: {
    flex: 1,
    backgroundColor: Theme.bg,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 14,
  },
  lockTitle: { color: Theme.textPrimary, fontSize: 24, fontWeight: '900' },
  lockSub: {
    color: Theme.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  unlockBtn: {
    marginTop: 10,
    backgroundColor: Theme.neonGreen,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 16,
  },
  unlockBtnText: { color: Theme.darkTextOnNeon, fontSize: 15, fontWeight: '900' },
});
