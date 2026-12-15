import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  Share,
  Clipboard,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Copy,
  Check,
  Share2,
  ShieldAlert,
  QrCode,
  RefreshCw,
} from 'lucide-react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from './_layout';
import { CoinIcon } from '../components/CoinIcon';
import {
  getStoredPasskeyWallet,
  enrollOrUnlockPasskeyWallet,
  PasskeyWalletAccount,
} from '../services/passkeyWallet';
import { SupportedAsset } from '../services/feeEngine';
import { quidaxApi } from '../services/quidaxApi';
import { useAuth } from '../services/authContext';

type ChainKey = 'evm' | 'solana' | 'tron' | 'bitcoin' | 'ton';

interface NetworkOption {
  id: string;
  label: string;
  fullName: string;
  chainKey: ChainKey;
}

const STABLECOIN_NETWORKS: Record<'USDC' | 'USDT', readonly NetworkOption[]> = {
  USDC: [
    { id: 'bsc', label: 'BNB Smart Chain', fullName: 'BNB Smart Chain (BEP-20)', chainKey: 'evm' },
    { id: 'base', label: 'Base', fullName: 'Base Mainnet', chainKey: 'evm' },
    { id: 'eth', label: 'Ethereum', fullName: 'Ethereum Mainnet (ERC-20)', chainKey: 'evm' },
    { id: 'sol', label: 'Solana', fullName: 'Solana Mainnet', chainKey: 'solana' },
  ],
  USDT: [
    { id: 'bsc', label: 'BNB Smart Chain', fullName: 'BNB Smart Chain (BEP-20)', chainKey: 'evm' },
    { id: 'tron', label: 'Tron', fullName: 'Tron Network (TRC-20)', chainKey: 'tron' },
    { id: 'sol', label: 'Solana', fullName: 'Solana Mainnet', chainKey: 'solana' },
    { id: 'eth', label: 'Ethereum', fullName: 'Ethereum Mainnet (ERC-20)', chainKey: 'evm' },
  ],
};

const RECEIVE_ASSETS = [
  {
    symbol: 'USDC',
    name: 'USD Coin',
    network: 'BNB Smart Chain (BEP-20)',
    chainKey: 'evm' as ChainKey,
  },
  {
    symbol: 'USDT',
    name: 'Tether USD',
    network: 'BNB Smart Chain (BEP-20)',
    chainKey: 'evm' as ChainKey,
  },
  {
    symbol: 'BTC',
    name: 'Bitcoin',
    network: 'Bitcoin Native (SegWit)',
    chainKey: 'bitcoin' as ChainKey,
  },
  {
    symbol: 'SOL',
    name: 'Solana',
    network: 'Solana Mainnet',
    chainKey: 'solana' as ChainKey,
  },
  {
    symbol: 'BNB',
    name: 'BNB',
    network: 'BNB Smart Chain (BEP-20)',
    chainKey: 'evm' as ChainKey,
  },
  {
    symbol: 'ETH',
    name: 'Ethereum',
    network: 'Ethereum Mainnet (ERC-20)',
    chainKey: 'evm' as ChainKey,
  },
  {
    symbol: 'TON',
    name: 'Toncoin',
    network: 'TON Mainnet',
    chainKey: 'ton' as ChainKey,
  },
] as const;

export default function ReceiveCryptoScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ coin?: string }>();
  const { user } = useAuth();
  const { theme, colorScheme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);

  const [selectedSymbol, setSelectedSymbol] = useState<string>(params.coin || 'USDC');
  const [selectedNetworkId, setSelectedNetworkId] = useState<string>('bsc');
  const [wallet, setWallet] = useState<PasskeyWalletAccount | null>(null);
  const [quidaxAddress, setQuidaxAddress] = useState<string>('');
  const [loadingAddress, setLoadingAddress] = useState<boolean>(false);
  const [copied, setCopied] = useState(false);

  const currentAsset =
    RECEIVE_ASSETS.find((a) => a.symbol === selectedSymbol) || RECEIVE_ASSETS[0];

  const isMultiNetworkStablecoin =
    currentAsset.symbol === 'USDC' || currentAsset.symbol === 'USDT';

  const networkChoices = useMemo<readonly NetworkOption[]>(() => {
    if (currentAsset.symbol === 'USDC' || currentAsset.symbol === 'USDT') {
      return STABLECOIN_NETWORKS[currentAsset.symbol];
    }
    return [];
  }, [currentAsset.symbol]);

  const activeNetworkOption = useMemo<NetworkOption>(() => {
    if (isMultiNetworkStablecoin) {
      return (
        networkChoices.find((n) => n.id === selectedNetworkId) || networkChoices[0]
      );
    }
    return {
      id: currentAsset.chainKey,
      label: currentAsset.network,
      fullName: currentAsset.network,
      chainKey: currentAsset.chainKey,
    };
  }, [isMultiNetworkStablecoin, networkChoices, selectedNetworkId, currentAsset]);

  const activeNetworkLabel = activeNetworkOption.fullName;
  const activeChainKey = activeNetworkOption.chainKey;
  const formattedTag = user?.zcryptTag ? `@${user.zcryptTag.replace(/^@/, '')}` : '';

  useEffect(() => {
    if (isMultiNetworkStablecoin && networkChoices.length > 0) {
      const stillValid = networkChoices.some((n) => n.id === selectedNetworkId);
      if (!stillValid) {
        setSelectedNetworkId(networkChoices[0].id);
      }
    }
  }, [isMultiNetworkStablecoin, networkChoices, selectedNetworkId]);

  const getPasskeyAddressForChain = useCallback(
    (acct: PasskeyWalletAccount | null): string => {
      if (!acct?.addresses) return '';
      const addrMap = acct.addresses as Record<string, string | undefined>;
      if (activeChainKey === 'bitcoin') return addrMap.bitcoin || '';
      if (activeChainKey === 'solana') return addrMap.solana || '';
      if (activeChainKey === 'tron') return addrMap.tron || addrMap.evm || '';
      if (activeChainKey === 'ton') return addrMap.ton || addrMap.solana || '';
      return addrMap.evm || '';
    },
    [activeChainKey]
  );

  const loadDepositAddress = useCallback(
    async (acct: PasskeyWalletAccount | null) => {
      const fallbackAddr = getPasskeyAddressForChain(acct);
      setLoadingAddress(true);
      try {
        const depositInfo = await (quidaxApi.getDepositAddress as (
          asset: SupportedAsset,
          network?: string
        ) => Promise<{ address?: string } | null | undefined>)(
          currentAsset.symbol as SupportedAsset,
          activeNetworkOption.id
        );
        const resolved = String(depositInfo?.address || '').trim();
        setQuidaxAddress(resolved || fallbackAddr);
      } catch {
        setQuidaxAddress(fallbackAddr);
      } finally {
        setLoadingAddress(false);
      }
    },
    [currentAsset.symbol, activeNetworkOption.id, getPasskeyAddressForChain]
  );

  useEffect(() => {
    let mounted = true;
    getStoredPasskeyWallet()
      .then((stored) => {
        if (!mounted) return;
        if (stored) setWallet(stored);
        loadDepositAddress(stored || null).catch(() => {});
      })
      .catch(() => {
        if (mounted) loadDepositAddress(null).catch(() => {});
      });

    return () => {
      mounted = false;
    };
  }, [loadDepositAddress]);

  const activeAddress =
    quidaxAddress ||
    getPasskeyAddressForChain(wallet) ||
    'Tap below to activate your Passkey Wallet address';

  const hasUsableAddress = Boolean(
    quidaxAddress || getPasskeyAddressForChain(wallet)
  );

  const handleCopy = async () => {
    if (!hasUsableAddress) {
      const created = await enrollOrUnlockPasskeyWallet('Generate Z-Crypt Deposit Addresses');
      setWallet(created);
      await loadDepositAddress(created);
      return;
    }
    Clipboard.setString(activeAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleShare = async () => {
    if (!hasUsableAddress) return;
    const ownerPrefix = formattedTag ? `${formattedTag} ` : '';
    await Share.share({
      message: `My ${ownerPrefix}Z-Crypt ${currentAsset.symbol} (${activeNetworkLabel}) address:\n${activeAddress}`,
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor={theme.bg}
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <ArrowLeft size={20} color={theme.textPrimary} />
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Receive Crypto</Text>
            {formattedTag ? <Text style={styles.headerTag}>{formattedTag}</Text> : null}
          </View>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => loadDepositAddress(wallet)}
            disabled={loadingAddress}
          >
            <RefreshCw size={17} color={theme.neonCyan} />
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionLabel}>SELECT ASSET</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip}>
          {RECEIVE_ASSETS.map((item) => {
            const active = item.symbol === currentAsset.symbol;
            return (
              <TouchableOpacity
                key={item.symbol}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => {
                  setSelectedSymbol(item.symbol);
                  setCopied(false);
                }}
              >
                <CoinIcon symbol={item.symbol} size={22} />
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {item.symbol}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {isMultiNetworkStablecoin && (
          <>
            <Text style={styles.sectionLabel}>SELECT {currentAsset.symbol} NETWORK</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip}>
              {networkChoices.map((net) => {
                const active = net.id === activeNetworkOption.id;
                return (
                  <TouchableOpacity
                    key={net.id}
                    style={[styles.netChip, active && styles.netChipActive]}
                    onPress={() => {
                      setSelectedNetworkId(net.id);
                      setCopied(false);
                    }}
                  >
                    <Text style={[styles.netChipText, active && styles.netChipTextActive]}>
                      {net.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </>
        )}

        <View style={styles.qrCard}>
          <View style={styles.assetHeader}>
            <CoinIcon symbol={currentAsset.symbol} size={36} />
            <View>
              <Text style={styles.assetTitle}>
                {currentAsset.name} ({currentAsset.symbol})
              </Text>
              <Text style={styles.assetNet}>{activeNetworkLabel}</Text>
            </View>
          </View>

          <View style={styles.qrFrame}>
            {loadingAddress ? (
              <ActivityIndicator size="large" color={theme.neonGreen} />
            ) : (
              <QrCode size={150} color={theme.neonGreen} />
            )}
            <Text style={styles.qrHint}>
              {quidaxAddress
                ? 'QUIDAX & SELF-CUSTODIAL DEPOSIT ADDRESS'
                : 'SELF-CUSTODIAL MPC DEPOSIT ADDRESS'}
            </Text>
          </View>

          <View style={styles.addressBox}>
            <Text style={styles.addressText} selectable>
              {activeAddress}
            </Text>
          </View>

          <View style={styles.btnRow}>
            <TouchableOpacity style={styles.copyBtn} onPress={handleCopy}>
              {copied ? (
                <>
                  <Check size={16} color={theme.darkTextOnNeon} />
                  <Text style={styles.copyBtnText}>Copied!</Text>
                </>
              ) : (
                <>
                  <Copy size={16} color={theme.darkTextOnNeon} />
                  <Text style={styles.copyBtnText}>
                    {hasUsableAddress ? 'Copy Address' : 'Activate Wallet'}
                  </Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.shareBtn}
              onPress={handleShare}
              disabled={!hasUsableAddress}
            >
              <Share2 size={16} color={theme.neonCyan} />
              <Text style={styles.shareBtnText}>Share</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.warningCard}>
          <ShieldAlert size={18} color={theme.neonCyan} />
          <Text style={styles.warningText}>
            Only send {currentAsset.symbol} on {activeNetworkLabel} to this address. Sending unsupported tokens or wrong networks may result in permanent loss.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(t: AppTheme, scheme: 'light' | 'dark') {
  const isDark = scheme === 'dark';
  const emeraldTintBg = isDark ? '#07291E' : '#DCFCE7';
  const cyanTintBg = isDark ? '#071F29' : '#E0F2FE';

  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 16, paddingBottom: 40 },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 18,
    },
    headerCenter: { alignItems: 'center' },
    backBtn: {
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: t.card,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: t.border,
    },
    headerTitle: { color: t.textPrimary, fontSize: 17, fontWeight: '900' },
    headerTag: { color: t.neonGreen, fontSize: 11, fontWeight: '800', marginTop: 1 },
    sectionLabel: {
      color: t.textSecondary,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.8,
      marginBottom: 10,
    },
    strip: { marginBottom: 16 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: t.card,
      borderWidth: 1,
      borderColor: t.border,
      paddingHorizontal: 13,
      paddingVertical: 9,
      borderRadius: 14,
      marginRight: 8,
    },
    chipActive: { backgroundColor: emeraldTintBg, borderColor: t.neonGreen },
    chipText: { color: t.textPrimary, fontSize: 13, fontWeight: '800' },
    chipTextActive: { color: t.neonGreen },
    netChip: {
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.cardElevated,
      borderWidth: 1,
      borderColor: t.border,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 12,
      marginRight: 8,
    },
    netChipActive: { backgroundColor: cyanTintBg, borderColor: t.neonCyan },
    netChipText: { color: t.textSecondary, fontSize: 12, fontWeight: '800' },
    netChipTextActive: { color: t.neonCyan },
    qrCard: {
      backgroundColor: t.card,
      borderRadius: 22,
      padding: 20,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 16,
    },
    assetHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
    assetTitle: { color: t.textPrimary, fontSize: 16, fontWeight: '900' },
    assetNet: { color: t.neonCyan, fontSize: 12, fontWeight: '700', marginTop: 2 },
    qrFrame: {
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: cyanTintBg,
      borderRadius: 18,
      paddingVertical: 24,
      borderWidth: 1,
      borderColor: t.neonCyan,
      marginBottom: 16,
    },
    qrHint: {
      color: t.textSecondary,
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 0.8,
      marginTop: 12,
    },
    addressBox: {
      backgroundColor: t.cardElevated,
      borderRadius: 14,
      padding: 14,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 14,
    },
    addressText: {
      color: t.textPrimary,
      fontSize: 13,
      fontWeight: '700',
      textAlign: 'center',
      lineHeight: 20,
    },
    btnRow: { flexDirection: 'row', gap: 10 },
    copyBtn: {
      flex: 2,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: t.neonGreen,
      borderRadius: 14,
      paddingVertical: 13,
    },
    copyBtnText: { color: t.darkTextOnNeon, fontSize: 14, fontWeight: '900' },
    shareBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: cyanTintBg,
      borderWidth: 1,
      borderColor: t.neonCyan,
      borderRadius: 14,
      paddingVertical: 13,
    },
    shareBtnText: { color: t.neonCyan, fontSize: 14, fontWeight: '800' },
    warningCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: cyanTintBg,
      borderRadius: 15,
      padding: 14,
      borderWidth: 1,
      borderColor: t.border,
    },
    warningText: { color: t.textSecondary, fontSize: 12, flex: 1, lineHeight: 17 },
  });
}
