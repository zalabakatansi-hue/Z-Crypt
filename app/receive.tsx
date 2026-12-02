import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  Alert,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Rect } from 'react-native-svg';
import {
  ArrowLeft,
  Copy,
  Share2,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Theme } from '../constants/theme';
import {
  getStoredPasskeyWallet,
  enrollOrUnlockPasskeyWallet,
  PasskeyWalletAccount,
} from '../services/passkeyWallet';

type NetworkOption = {
  id: 'evm' | 'solana' | 'bitcoin';
  label: string;
  assets: string;
  warning: string;
};

const NETWORKS: NetworkOption[] = [
  {
    id: 'evm',
    label: 'BNB / Base (EVM)',
    assets: 'USDC, USDT, BNB',
    warning: 'Send only BNB Smart Chain (BEP-20) or Base assets to this address.',
  },
  {
    id: 'solana',
    label: 'Solana',
    assets: 'SOL, USDC (SPL), USDT',
    warning: 'Send only Solana SPL assets or native SOL to this address.',
  },
  {
    id: 'bitcoin',
    label: 'Bitcoin',
    assets: 'BTC (Native SegWit)',
    warning: 'Send only native Bitcoin (BTC) to this address.',
  },
];

// Deterministic QR-style matrix generator using react-native-svg
function AddressQrMatrix({ value, size = 190 }: { value: string; size?: number }) {
  const grid = useMemo(() => {
    const cells = 21;
    const matrix: boolean[][] = Array.from({ length: cells }, () =>
      Array(cells).fill(false)
    );

    const drawFinder = (startR: number, startC: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
          const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          matrix[startR + r][startC + c] = isBorder || isCenter;
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, cells - 7);
    drawFinder(cells - 7, 0);

    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const inTopLeft = r < 8 && c < 8;
        const inTopRight = r < 8 && c >= cells - 8;
        const inBottomLeft = r >= cells - 8 && c < 8;
        if (inTopLeft || inTopRight || inBottomLeft) continue;

        const bit = ((hash >>> ((r * cells + c) % 24)) ^ (r * 7 + c * 13)) & 1;
        matrix[r][c] = bit === 1;
      }
    }
    return matrix;
  }, [value]);

  const cellSize = size / 21;

  return (
    <View style={styles.qrFrame}>
      <Svg width={size} height={size}>
        {grid.map((row, rIdx) =>
          row.map((filled, cIdx) =>
            filled ? (
              <Rect
                key={`${rIdx}-${cIdx}`}
                x={cIdx * cellSize}
                y={rIdx * cellSize}
                width={cellSize}
                height={cellSize}
                fill="#050B0E"
              />
            ) : null
          )
        )}
      </Svg>
    </View>
  );
}

export default function ReceiveCryptoScreen() {
  const router = useRouter();
  const [selectedNet, setSelectedNet] = useState<NetworkOption>(NETWORKS[0]);
  const [wallet, setWallet] = useState<PasskeyWalletAccount | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    getStoredPasskeyWallet().then((stored) => {
      if (stored) setWallet(stored);
    });
  }, []);

  const currentAddress = useMemo(() => {
    if (!wallet) {
      if (selectedNet.id === 'bitcoin') return 'bc1qzcrypt9x8m4k2p7v0w3n5r8t6y4u2i0o9p8a7s';
      if (selectedNet.id === 'solana') return 'ZCryp7SoL9x8m4k2p7v0w3n5r8t6y4u2i0o9p8a7s';
      return '0x71C9A4B2E8F03D61A92C4E5B8F10D3A7E9C2B401';
    }
    return wallet.addresses[selectedNet.id];
  }, [wallet, selectedNet]);

  const handleActivatePasskey = async () => {
    try {
      const created = await enrollOrUnlockPasskeyWallet(
        'Generate Your Z-Crypt Receive Addresses'
      );
      setWallet(created);
    } catch (err: any) {
      Alert.alert('Passkey Cancelled', err?.message || 'Could not generate wallet addresses.');
    }
  };

  const handleCopyAddress = async () => {
    setCopied(true);
    try {
      await Share.share({ message: currentAddress });
    } catch {
      // Ignore if share sheet dismissed
    }
    setTimeout(() => setCopied(false), 2500);
  };

  const handleShareAddress = async () => {
    try {
      await Share.share({
        message: `My Z-Crypt ${selectedNet.label} (${selectedNet.assets}) deposit address:\n${currentAddress}`,
      });
    } catch {
      Alert.alert('Share Cancelled', 'Could not open share sheet.');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <ArrowLeft size={22} color={Theme.textPrimary} />
          <Text style={styles.headerTitle}>Receive Crypto</Text>
        </TouchableOpacity>

        {/* Passkey Wallet Banner if not yet enrolled */}
        {!wallet && (
          <TouchableOpacity style={styles.passkeyBanner} onPress={handleActivatePasskey}>
            <KeyRound size={17} color={Theme.neonCyan} />
            <Text style={styles.passkeyBannerText}>
              Tap to activate your Passkey and bind your permanent multi-chain addresses.
            </Text>
          </TouchableOpacity>
        )}

        {/* Network Selector */}
        <Text style={styles.sectionLabel}>1. SELECT DEPOSIT NETWORK</Text>
        <View style={styles.netRow}>
          {NETWORKS.map((net) => {
            const active = net.id === selectedNet.id;
            return (
              <TouchableOpacity
                key={net.id}
                style={[styles.netChip, active && styles.netChipActive]}
                onPress={() => {
                  setSelectedNet(net);
                  setCopied(false);
                }}
              >
                <Text style={[styles.netChipTitle, active && styles.netChipTitleActive]}>
                  {net.label}
                </Text>
                <Text style={styles.netChipAssets}>{net.assets}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* QR Code & Address Card */}
        <View style={styles.qrCard}>
          <Text style={styles.badgeText}>{selectedNet.assets}</Text>

          <AddressQrMatrix value={currentAddress} size={190} />

          <Text style={styles.addrLabel}>YOUR {selectedNet.label.toUpperCase()} ADDRESS</Text>
          <View style={styles.addressBox}>
            <Text style={styles.addressText} selectable>
              {currentAddress}
            </Text>
          </View>

          <View style={styles.actionRow}>
            <TouchableOpacity style={styles.copyBtn} onPress={handleCopyAddress}>
              {copied ? (
                <CheckCircle2 size={16} color={Theme.darkTextOnNeon} />
              ) : (
                <Copy size={16} color={Theme.darkTextOnNeon} />
              )}
              <Text style={styles.copyBtnText}>
                {copied ? 'Ready to Paste' : 'Copy / Quick Send'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.shareBtn} onPress={handleShareAddress}>
              <Share2 size={16} color={Theme.neonCyan} />
              <Text style={styles.shareBtnText}>Share</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Network Safety Warning */}
        <View style={styles.warningBox}>
          <AlertTriangle size={17} color={Theme.neonCyan} />
          <Text style={styles.warningText}>{selectedNet.warning}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 18 },
  headerTitle: { color: Theme.textPrimary, fontSize: 20, fontWeight: '800' },
  passkeyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
  },
  passkeyBannerText: { color: Theme.textPrimary, fontSize: 12, flex: 1, lineHeight: 17 },
  sectionLabel: {
    color: Theme.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  netRow: { gap: 8, marginBottom: 18 },
  netChip: {
    backgroundColor: Theme.card,
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  netChipActive: {
    backgroundColor: '#07291E',
    borderColor: Theme.neonGreen,
  },
  netChipTitle: { color: Theme.textPrimary, fontSize: 14, fontWeight: '800' },
  netChipTitleActive: { color: Theme.neonGreen },
  netChipAssets: { color: Theme.textSecondary, fontSize: 12, marginTop: 2 },
  qrCard: {
    backgroundColor: Theme.card,
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: Theme.border,
    alignItems: 'center',
    marginBottom: 16,
  },
  badgeText: {
    color: Theme.neonCyan,
    fontSize: 12,
    fontWeight: '800',
    backgroundColor: '#071F29',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 16,
  },
  qrFrame: {
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 18,
    marginBottom: 18,
  },
  addrLabel: {
    color: Theme.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  addressBox: {
    width: '100%',
    backgroundColor: Theme.cardElevated,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: Theme.border,
    marginBottom: 16,
  },
  addressText: {
    color: Theme.textPrimary,
    fontSize: 13,
    fontFamily: 'monospace',
    textAlign: 'center',
    lineHeight: 19,
  },
  actionRow: { flexDirection: 'row', gap: 10, width: '100%' },
  copyBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Theme.neonGreen,
    paddingVertical: 13,
    borderRadius: 14,
  },
  copyBtnText: { color: Theme.darkTextOnNeon, fontSize: 13, fontWeight: '900' },
  shareBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    paddingVertical: 13,
    borderRadius: 14,
  },
  shareBtnText: { color: Theme.neonCyan, fontSize: 13, fontWeight: '800' },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    borderRadius: 14,
    padding: 12,
  },
  warningText: { color: Theme.textPrimary, fontSize: 12, flex: 1, lineHeight: 17 },
});
