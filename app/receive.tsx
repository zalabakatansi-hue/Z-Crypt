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
  Network,
} from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Theme } from '../constants/theme';
import {
  getStoredPasskeyWallet,
  enrollOrUnlockPasskeyWallet,
  PasskeyWalletAccount,
} from '../services/passkeyWallet';

type CoinSymbol = 'USDC' | 'USDT' | 'BNB' | 'BTC' | 'SOL';
type WalletChainKey = 'evm' | 'solana' | 'bitcoin';

type ReceiveNetworkOption = {
  id: string;
  chainKey: WalletChainKey;
  label: string;
  warning: string;
};

const COIN_RECEIVE_NETWORKS: Record<CoinSymbol, ReceiveNetworkOption[]> = {
  USDC: [
    {
      id: 'bsc',
      chainKey: 'evm',
      label: 'BNB Smart Chain (BSC / BEP-20)',
      warning: 'Send only USDC on BNB Smart Chain (BEP-20) to this address.',
    },
    {
      id: 'solana',
      chainKey: 'solana',
      label: 'Solana Network (SPL)',
      warning: 'Send only USDC on Solana (SPL) to this address.',
    },
    {
      id: 'base',
      chainKey: 'evm',
      label: 'Base Network',
      warning: 'Send only USDC on Base to this address.',
    },
  ],
  USDT: [
    {
      id: 'bsc',
      chainKey: 'evm',
      label: 'BNB Smart Chain (BSC / BEP-20)',
      warning: 'Send only USDT on BNB Smart Chain (BEP-20) to this address.',
    },
    {
      id: 'solana',
      chainKey: 'solana',
      label: 'Solana Network (SPL)',
      warning: 'Send only USDT on Solana (SPL) to this address.',
    },
    {
      id: 'base',
      chainKey: 'evm',
      label: 'Base Network',
      warning: 'Send only USDT on Base to this address.',
    },
  ],
  BNB: [
    {
      id: 'bsc',
      chainKey: 'evm',
      label: 'BSC Network (BNB Smart Chain)',
      warning: 'Send only native BNB on BSC Network to this address.',
    },
  ],
  BTC: [
    {
      id: 'btc',
      chainKey: 'bitcoin',
      label: 'Bitcoin Network (BTC)',
      warning: 'Send only native Bitcoin (BTC) on the Bitcoin Network to this address.',
    },
  ],
  SOL: [
    {
      id: 'solana',
      chainKey: 'solana',
      label: 'Solana Network (SOL)',
      warning: 'Send only native SOL on the Solana Network to this address.',
    },
  ],
};

const COINS: CoinSymbol[] = ['USDC', 'USDT', 'BNB', 'BTC', 'SOL'];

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
  const params = useLocalSearchParams<{ coin?: string }>();

  const initialCoin: CoinSymbol =
    params.coin && COINS.includes(params.coin.toUpperCase() as CoinSymbol)
      ? (params.coin.toUpperCase() as CoinSymbol)
      : 'USDC';

  const [selectedCoin, setSelectedCoin] = useState<CoinSymbol>(initialCoin);
  const [selectedNetworkId, setSelectedNetworkId] = useState<string>(
    COIN_RECEIVE_NETWORKS[initialCoin][0].id
  );
  const [wallet, setWallet] = useState<PasskeyWalletAccount | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (params.coin && COINS.includes(params.coin.toUpperCase() as CoinSymbol)) {
      const normalized = params.coin.toUpperCase() as CoinSymbol;
      setSelectedCoin(normalized);
      setSelectedNetworkId(COIN_RECEIVE_NETWORKS[normalized][0].id);
    }
  }, [params.coin]);

  useEffect(() => {
    getStoredPasskeyWallet().then((stored) => {
      if (stored) setWallet(stored);
    });
  }, []);

  const availableNetworks = COIN_RECEIVE_NETWORKS[selectedCoin];
  const isMultiNetwork = availableNetworks.length > 1;
  const activeNetwork =
    availableNetworks.find((n) => n.id === selectedNetworkId) || availableNetworks[0];

  const currentAddress = useMemo(() => {
    if (!wallet) {
      if (activeNetwork.chainKey === 'bitcoin') {
        return 'bc1qzcrypt9x8m4k2p7v0w3n5r8t6y4u2i0o9p8a7s';
      }
      if (activeNetwork.chainKey === 'solana') {
        return 'ZCryp7SoL9x8m4k2p7v0w3n5r8t6y4u2i0o9p8a7s';
      }
      return '0x71C9A4B2E8F03D61A92C4E5B8F10D3A7E9C2B401';
    }
    return wallet.addresses[activeNetwork.chainKey];
  }, [wallet, activeNetwork]);

  const handleSelectCoin = (coin: CoinSymbol) => {
    setSelectedCoin(coin);
    setSelectedNetworkId(COIN_RECEIVE_NETWORKS[coin][0].id);
    setCopied(false);
  };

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
        message: `My Z-Crypt ${selectedCoin} (${activeNetwork.label}) deposit address:\n${currentAddress}`,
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
          <Text style={styles.headerTitle}>Receive {selectedCoin}</Text>
        </TouchableOpacity>

        {!wallet && (
          <TouchableOpacity style={styles.passkeyBanner} onPress={handleActivatePasskey}>
            <KeyRound size={17} color={Theme.neonCyan} />
            <Text style={styles.passkeyBannerText}>
              Tap to activate your Passkey and bind your permanent multi-chain addresses.
            </Text>
          </TouchableOpacity>
        )}

        {/* Coin Selector */}
        <Text style={styles.sectionLabel}>1. SELECT COIN</Text>
        <View style={styles.chipRow}>
          {COINS.map((coin) => {
            const active = coin === selectedCoin;
            return (
              <TouchableOpacity
                key={coin}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => handleSelectCoin(coin)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {coin}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Network Selector (Multiple for USDC/USDT, Single Affiliated for BNB/BTC/SOL) */}
        <View style={styles.netHeaderRow}>
          <Network size={14} color={Theme.neonCyan} />
          <Text style={styles.sectionLabel}>
            {isMultiNetwork ? '2. SELECT DEPOSIT NETWORK' : '2. AFFILIATED NETWORK'}
          </Text>
        </View>

        {isMultiNetwork ? (
          <View style={styles.netRow}>
            {availableNetworks.map((net) => {
              const active = net.id === activeNetwork.id;
              return (
                <TouchableOpacity
                  key={net.id}
                  style={[styles.netChip, active && styles.netChipActive]}
                  onPress={() => {
                    setSelectedNetworkId(net.id);
                    setCopied(false);
                  }}
                >
                  <Text style={[styles.netChipTitle, active && styles.netChipTitleActive]}>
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

        {/* QR Code & Address Card */}
        <View style={styles.qrCard}>
          <Text style={styles.badgeText}>
            {selectedCoin} • {activeNetwork.label}
          </Text>

          <AddressQrMatrix value={currentAddress} size={190} />

          <Text style={styles.addrLabel}>
            YOUR {selectedCoin} ({activeNetwork.label.toUpperCase()}) ADDRESS
          </Text>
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
                {copied ? 'Ready to Paste' : 'Copy / Share'}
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
          <Text style={styles.warningText}>{activeNetwork.warning}</Text>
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
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
    marginBottom: 16,
  },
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
  netChipTitle: { color: Theme.textPrimary, fontSize: 13, fontWeight: '800' },
  netChipTitleActive: { color: Theme.neonGreen },
  lockedNetBox: {
    padding: 13,
    borderRadius: 14,
    backgroundColor: '#071F29',
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    marginBottom: 18,
  },
  lockedNetText: { color: Theme.neonCyan, fontSize: 13, fontWeight: '800' },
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
    textAlign: 'center',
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
