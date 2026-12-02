import React, { useState, useEffect } from 'react';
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
import { ArrowLeft, Send, KeyRound, Network } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Theme } from '../constants/theme';
import { enrollOrUnlockPasskeyWallet } from '../services/passkeyWallet';

type CoinSymbol = 'USDC' | 'USDT' | 'BNB' | 'BTC' | 'SOL';

type NetworkOption = {
  id: string;
  label: string;
  placeholder: string;
};

const COIN_NETWORKS: Record<CoinSymbol, NetworkOption[]> = {
  USDC: [
    {
      id: 'bsc',
      label: 'BNB Smart Chain (BSC)',
      placeholder: '0x... (BSC / BEP-20 address)',
    },
    {
      id: 'solana',
      label: 'Solana Network',
      placeholder: 'Solana wallet address (SPL)',
    },
    {
      id: 'base',
      label: 'Base Network',
      placeholder: '0x... (Base / EVM address)',
    },
  ],
  USDT: [
    {
      id: 'bsc',
      label: 'BNB Smart Chain (BSC)',
      placeholder: '0x... (BSC / BEP-20 address)',
    },
    {
      id: 'solana',
      label: 'Solana Network',
      placeholder: 'Solana wallet address (SPL)',
    },
    {
      id: 'base',
      label: 'Base Network',
      placeholder: '0x... (Base / EVM address)',
    },
  ],
  BNB: [
    {
      id: 'bsc',
      label: 'BSC Network (BNB Smart Chain)',
      placeholder: '0x... (BSC wallet address)',
    },
  ],
  BTC: [
    {
      id: 'btc',
      label: 'Bitcoin Network (BTC)',
      placeholder: 'bc1... or 1... / 3... (BTC address)',
    },
  ],
  SOL: [
    {
      id: 'solana',
      label: 'Solana Network (SOL)',
      placeholder: 'Solana wallet address',
    },
  ],
};

const ASSETS: CoinSymbol[] = ['USDC', 'USDT', 'BNB', 'BTC', 'SOL'];

export default function SendCryptoScreen() {
  const router = useRouter();
  const [selectedAsset, setSelectedAsset] = useState<CoinSymbol>('USDC');
  const [selectedNetworkId, setSelectedNetworkId] = useState<string>(
    COIN_NETWORKS.USDC[0].id
  );
  const [recipient, setRecipient] = useState('');
  const [amount, setAmount] = useState('');
  const [sending, setSending] = useState(false);

  const availableNetworks = COIN_NETWORKS[selectedAsset];
  const isMultiNetwork = availableNetworks.length > 1;
  const activeNetwork =
    availableNetworks.find((n) => n.id === selectedNetworkId) || availableNetworks[0];

  useEffect(() => {
    setSelectedNetworkId(COIN_NETWORKS[selectedAsset][0].id);
  }, [selectedAsset]);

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
        `Authorize sending ${numericAmount} ${selectedAsset} via ${activeNetwork.label}`
      );
      Alert.alert(
        'Transfer Authorized & Broadcast',
        `Sent ${numericAmount} ${selectedAsset} on ${activeNetwork.label} to ${recipient.trim().slice(0, 12)}...`,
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
          <Text style={styles.label}>1. SELECT ASSET</Text>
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

          <View style={styles.netHeaderRow}>
            <Network size={14} color={Theme.neonCyan} />
            <Text style={styles.netHeaderLabel}>
              {isMultiNetwork ? '2. SELECT NETWORK' : '2. NETWORK'}
            </Text>
          </View>

          {isMultiNetwork ? (
            <View style={styles.netList}>
              {availableNetworks.map((net) => {
                const active = net.id === activeNetwork.id;
                return (
                  <TouchableOpacity
                    key={net.id}
                    style={[styles.netOption, active && styles.netOptionActive]}
                    onPress={() => setSelectedNetworkId(net.id)}
                  >
                    <Text
                      style={[
                        styles.netOptionText,
                        active && styles.netOptionTextActive,
                      ]}
                    >
                      {net.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <View style={styles.lockedNetBox}>
              <Text style={styles.lockedNetText}>{activeNetwork.label}</Text>
            </View>
          )}

          <Text style={[styles.label, { marginTop: 18 }]}>RECIPIENT ADDRESS</Text>
          <TextInput
            style={styles.input}
            value={recipient}
            onChangeText={setRecipient}
            placeholder={activeNetwork.placeholder}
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
            Passkey signature required before sending {selectedAsset} on {activeNetwork.label}.
          </Text>
        </View>

        <TouchableOpacity
          style={styles.ctaBtn}
          onPress={handleSendWithPasskey}
          disabled={sending}
        >
          <Send size={17} color={Theme.darkTextOnNeon} />
          <Text style={styles.ctaText}>
            {sending
              ? 'Awaiting Passkey...'
              : `Sign with Passkey & Send ${selectedAsset}`}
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
  netHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 18,
    marginBottom: 10,
  },
  netHeaderLabel: {
    color: Theme.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  netList: { gap: 8 },
  netOption: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  netOptionActive: {
    backgroundColor: '#071F29',
    borderColor: Theme.neonCyan,
  },
  netOptionText: { color: Theme.textSecondary, fontSize: 13, fontWeight: '700' },
  netOptionTextActive: { color: Theme.neonCyan, fontWeight: '800' },
  lockedNetBox: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
  },
  lockedNetText: { color: Theme.neonCyan, fontSize: 13, fontWeight: '800' },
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
  securityText: { color: Theme.textPrimary, fontSize: 12, flex: 1, lineHeight: 17 },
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
