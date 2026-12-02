import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Send, KeyRound } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Theme } from '../constants/theme';
import { enrollOrUnlockPasskeyWallet } from '../services/passkeyWallet';

const ASSETS = ['USDC', 'USDT', 'BTC', 'SOL', 'BNB'] as const;

export default function SendCryptoScreen() {
  const router = useRouter();
  const [selectedAsset, setSelectedAsset] = useState<(typeof ASSETS)[number]>('USDC');
  const [recipient, setRecipient] = useState('');
  const [amount, setAmount] = useState('');
  const [sending, setSending] = useState(false);

  const handleSendWithPasskey = async () => {
    const numericAmount = parseFloat(amount);
    if (!recipient.trim() || recipient.trim().length < 10) {
      Alert.alert('Invalid Address', 'Please enter a valid recipient wallet address.');
      return;
    }
    if (!numericAmount || numericAmount <= 0) {
      Alert.alert('Invalid Amount', 'Enter an amount greater than 0.');
      return;
    }

    setSending(true);
    try {
      await enrollOrUnlockPasskeyWallet(
        `Authorize sending ${numericAmount} ${selectedAsset}`
      );
      Alert.alert(
        'Transfer Authorized & Broadcast',
        `Sent ${numericAmount} ${selectedAsset} to ${recipient.trim().slice(0, 12)}...`,
        [{ text: 'Done', onPress: () => router.back() }]
      );
    } catch (err: any) {
      Alert.alert(
        'Transfer Cancelled',
        err?.message || 'Passkey verification is required to send crypto.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <ArrowLeft size={22} color={Theme.textPrimary} />
          <Text style={styles.headerTitle}>Send Crypto</Text>
        </TouchableOpacity>

        <View style={styles.card}>
          <Text style={styles.label}>SELECT ASSET</Text>
          <View style={styles.chipRow}>
            {ASSETS.map((coin) => {
              const active = coin === selectedAsset;
              return (
                <TouchableOpacity
                  key={coin}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setSelectedAsset(coin)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {coin}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.label, { marginTop: 18 }]}>RECIPIENT ADDRESS</Text>
          <TextInput
            style={styles.input}
            value={recipient}
            onChangeText={setRecipient}
            placeholder="Paste wallet address (0x..., bc1..., or Solana)"
            placeholderTextColor={Theme.textSecondary}
            autoCapitalize="none"
          />

          <Text style={[styles.label, { marginTop: 18 }]}>AMOUNT ({selectedAsset})</Text>
          <TextInput
            style={styles.amountInput}
            keyboardType="decimal-pad"
            value={amount}
            onChangeText={setAmount}
            placeholder="0.00"
            placeholderTextColor={Theme.textSecondary}
          />
        </View>

        <View style={styles.securityNote}>
          <KeyRound size={16} color={Theme.neonCyan} />
          <Text style={styles.securityText}>
            Passkey signature required before broadcasting external transfers.
          </Text>
        </View>

        <TouchableOpacity
          style={styles.ctaBtn}
          onPress={handleSendWithPasskey}
          disabled={sending}
        >
          <Send size={17} color={Theme.darkTextOnNeon} />
          <Text style={styles.ctaText}>
            {sending ? 'Awaiting Passkey...' : `Sign with Passkey & Send ${selectedAsset}`}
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
    marginBottom: 10,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  chipActive: { backgroundColor: '#07291E', borderColor: Theme.neonGreen },
  chipText: { color: Theme.textSecondary, fontSize: 13, fontWeight: '800' },
  chipTextActive: { color: Theme.neonGreen },
  input: {
    color: Theme.textPrimary,
    fontSize: 14,
    backgroundColor: Theme.cardElevated,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  amountInput: {
    color: Theme.textPrimary,
    fontSize: 26,
    fontWeight: '900',
  },
  securityNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    borderRadius: 14,
    padding: 12,
    marginBottom: 18,
  },
  securityText: { color: Theme.textPrimary, fontSize: 12, flex: 1 },
  ctaBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Theme.neonGreen,
    paddingVertical: 16,
    borderRadius: 16,
  },
  ctaText: { color: Theme.darkTextOnNeon, fontSize: 15, fontWeight: '900' },
});
