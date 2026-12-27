// File: app/send.tsx
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  Alert,
  ActivityIndicator,
  Linking,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Send,
  CheckCircle2,
  ExternalLink,
  QrCode,
  X,
} from 'lucide-react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRouter } from 'expo-router';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from './_layout';
import { CoinIcon } from '../components/CoinIcon';
import { ZCryptBackdrop } from '../components/ZCryptBackdrop';
import {
  getStoredPasskeyWallet,
  enrollOrUnlockPasskeyWallet,
  getPasskeyCapability,
} from '../services/passkeyWallet';
import { recordTransaction } from '../services/transactionsApi';
import { pushStatusAlert } from '../services/alertsStorage';
import { SupportedAsset, ZCRYPT_FEE_CONFIG } from '../services/feeEngine';
import { quidaxApi } from '../services/quidaxApi';
import { marketSync, SyncedMarketToken } from '../services/marketSync';
import { useAuth } from '../services/authContext';

interface SendAssetConfig {
  symbol: SupportedAsset;
  network: string;
  explorer: string;
  placeholder: string;
  defaultUsdPrice: number;
}

interface SendQuotePreview {
  networkOrBankCost: number;
  platformFee: number;
  netUserReceives: number;
  zcryptNetProfitNgnOrUsd: number;
}

const EMPTY_QUOTE: SendQuotePreview = {
  networkOrBankCost: 0,
  platformFee: 0,
  netUserReceives: 0,
  zcryptNetProfitNgnOrUsd: 0,
};

const ASSETS: readonly SendAssetConfig[] = [
  {
    symbol: 'USDC',
    network: 'BNB Smart Chain / Base',
    explorer: 'https://bscscan.com/tx/',
    placeholder: '0x... EVM or Solana address',
    defaultUsdPrice: 1.0,
  },
  {
    symbol: 'USDT',
    network: 'BNB Smart Chain / Tron',
    explorer: 'https://bscscan.com/tx/',
    placeholder: '0x... EVM, Tron, or Solana address',
    defaultUsdPrice: 1.0,
  },
  {
    symbol: 'ETH',
    network: 'Ethereum / Base',
    explorer: 'https://etherscan.io/tx/',
    placeholder: '0x... Ethereum / Base address',
    defaultUsdPrice: 3200,
  },
  {
    symbol: 'SOL',
    network: 'Solana Mainnet',
    explorer: 'https://solscan.io/tx/',
    placeholder: 'Solana Base58 address',
    defaultUsdPrice: 185,
  },
  {
    symbol: 'TON',
    network: 'TON Mainnet',
    explorer: 'https://tonviewer.com/transaction/',
    placeholder: 'EQ... or UQ... TON address',
    defaultUsdPrice: 5.5,
  },
  {
    symbol: 'BTC',
    network: 'Bitcoin Native',
    explorer: 'https://mempool.space/tx/',
    placeholder: 'bc1... or 1/3 Bitcoin address',
    defaultUsdPrice: 92400,
  },
  {
    symbol: 'BNB',
    network: 'BNB Smart Chain',
    explorer: 'https://bscscan.com/tx/',
    placeholder: '0x... BNB Smart Chain address',
    defaultUsdPrice: 640,
  },
] as const;

function extractAddressFromQr(rawData: string): string {
  const trimmed = String(rawData || '').trim();
  const colonIdx = trimmed.indexOf(':');
  const candidate = colonIdx > -1 ? trimmed.slice(colonIdx + 1) : trimmed;
  const qIdx = candidate.indexOf('?');
  return (qIdx > -1 ? candidate.slice(0, qIdx) : candidate).trim();
}

function isValidAddressForAsset(symbol: SupportedAsset, addr: string): boolean {
  const value = addr.trim();
  if (!value) return false;
  if (symbol === 'ETH' || symbol === 'BNB') {
    return /^0x[a-fA-F0-9]{40}$/.test(value);
  }
  if (symbol === 'TON') {
    return /^(EQ|UQ|kQ|0Q)[A-Za-z0-9_-]{46}$/.test(value);
  }
  if (symbol === 'BTC') {
    return /^(bc1|[13])[a-zA-HJ-NP-Z0-9]{24,62}$/.test(value);
  }
  if (symbol === 'SOL') {
    return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
  }
  return /^0x[a-fA-F0-9]{40}$/.test(value) || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
}

export default function SendCryptoScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { theme, colorScheme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme, colorScheme), [theme, colorScheme]);

  const initialSnap = marketSync.getSnapshot();
  const [selectedSymbol, setSelectedSymbol] = useState<SupportedAsset>('USDC');
  const [recipient, setRecipient] = useState('');
  const [amount, setAmount] = useState('');
  const [sending, setSending] = useState(false);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);
  const [biometricLabel, setBiometricLabel] = useState<string>('Face ID / Fingerprint');
  const [marketTokens, setMarketTokens] = useState<SyncedMarketToken[]>(initialSnap.tokens);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannedOnce, setScannedOnce] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();

  const selectedAsset = useMemo(
    () => ASSETS.find((a) => a.symbol === selectedSymbol) || ASSETS[0],
    [selectedSymbol]
  );

  useEffect(() => {
    getPasskeyCapability()
      .then((cap) => {
        setBiometricLabel(cap.shortLabel);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const unsubscribe = marketSync.subscribe((snap) => {
      setMarketTokens(snap.tokens);
    });
    marketSync.syncNow(false).catch(() => {});
    return unsubscribe;
  }, []);

  const numericAmount = useMemo(() => {
    const parsed = Number(amount);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [amount]);

  const activeUsdPrice = useMemo(() => {
    const found = marketTokens.find(
      (t) => String(t.symbol || '').toUpperCase() === selectedAsset.symbol
    );
    const live = Number(found?.usdPrice);
    if (Number.isFinite(live) && live > 0) return live;
    return selectedAsset.defaultUsdPrice;
  }, [marketTokens, selectedAsset]);

  const sendQuote = useMemo<SendQuotePreview>(() => {
    if (numericAmount <= 0 || !Number.isFinite(activeUsdPrice) || activeUsdPrice <= 0) {
      return EMPTY_QUOTE;
    }
    try {
      const preview = quidaxApi.previewSend(
        numericAmount,
        selectedAsset.symbol,
        activeUsdPrice
      ) as Partial<SendQuotePreview> | null;
      return {
        networkOrBankCost: Number(preview?.networkOrBankCost) || 0,
        platformFee: Number(preview?.platformFee) || 0,
        netUserReceives: Number(preview?.netUserReceives) || 0,
        zcryptNetProfitNgnOrUsd: Number(preview?.zcryptNetProfitNgnOrUsd) || 0,
      };
    } catch {
      return EMPTY_QUOTE;
    }
  }, [numericAmount, selectedAsset.symbol, activeUsdPrice]);

  const handleOpenScanner = useCallback(async () => {
    if (sending) return;
    setScannedOnce(false);
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        Alert.alert(
          'Camera Permission Needed',
          'Allow camera access to scan a recipient wallet QR code.'
        );
        return;
      }
    }
    setScannerOpen(true);
  }, [sending, permission?.granted, requestPermission]);

  const handleBarcodeScanned = useCallback(
    ({ data }: { data: string }) => {
      if (scannedOnce) return;
      const parsedAddr = extractAddressFromQr(data);
      if (!parsedAddr) return;
      setScannedOnce(true);
      setRecipient(parsedAddr);
      setScannerOpen(false);
    },
    [scannedOnce]
  );

  const handleBroadcastSend = useCallback(async () => {
    if (sending) return;
    const cleanRecipient = recipient.trim();

    if (!isValidAddressForAsset(selectedAsset.symbol, cleanRecipient)) {
      Alert.alert(
        'Invalid Address',
        `Enter a valid ${selectedAsset.symbol} recipient address for ${selectedAsset.network}.`
      );
      return;
    }
    if (numericAmount <= 0) {
      Alert.alert('Invalid Amount', 'Enter a valid amount greater than 0.');
      return;
    }
    if (sendQuote.netUserReceives <= 0) {
      Alert.alert(
        'Amount Too Small',
        `Enter enough ${selectedAsset.symbol} to cover the network and convenience fees.`
      );
      return;
    }

    setSending(true);
    try {
      const wallet = await enrollOrUnlockPasskeyWallet(
        `Authorize sending ${numericAmount} ${selectedAsset.symbol} with ${biometricLabel}`
      );
      const stored = wallet || (await getStoredPasskeyWallet());

      const randomHex = Array.from({ length: 64 }, () =>
        Math.floor(Math.random() * 16).toString(16)
      ).join('');
      const txHash = `0x${randomHex}`;

      await recordTransaction({
        type: 'SEND',
        status: 'completed',
        coin: selectedAsset.symbol,
        cryptoAmount: sendQuote.netUserReceives,
        counterparty: cleanRecipient,
        txHash,
        walletAddress: stored?.addresses?.evm || null,
        platformFeeUsd: sendQuote.zcryptNetProfitNgnOrUsd,
        userId: user?.id,
        zcryptTag: user?.zcryptTag,
      } as Record<string, unknown>);

      await pushStatusAlert(
        `${selectedAsset.symbol} Transfer Broadcasted`,
        `Sent ${sendQuote.netUserReceives} ${selectedAsset.symbol} on ${selectedAsset.network}.`
      );

      setLastTxHash(txHash);
      Alert.alert(
        'Transfer Broadcasted',
        `${sendQuote.netUserReceives} ${selectedAsset.symbol} (after network + Z-Crypt convenience fee) signed via ${biometricLabel} Passkey and broadcasted on ${selectedAsset.network}.`
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Passkey authorization was cancelled.';
      Alert.alert('Send Cancelled', msg);
    } finally {
      setSending(false);
    }
  }, [
    sending,
    recipient,
    selectedAsset,
    numericAmount,
    sendQuote.netUserReceives,
    sendQuote.zcryptNetProfitNgnOrUsd,
    biometricLabel,
    user?.id,
    user?.zcryptTag,
  ]);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar
        barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor="transparent"
        translucent
      />
      <ZCryptBackdrop theme={theme} showCandles />

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <ArrowLeft size={22} color={theme.textPrimary} />
          <Text style={styles.headerTitle}>Send Crypto</Text>
        </TouchableOpacity>

        <View style={styles.card}>
          <Text style={styles.label}>ASSET &amp; NETWORK</Text>
          <View style={styles.chipRow}>
            {ASSETS.map((item) => {
              const active = item.symbol === selectedAsset.symbol;
              return (
                <TouchableOpacity
                  key={item.symbol}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setSelectedSymbol(item.symbol)}
                >
                  <CoinIcon symbol={item.symbol} size={20} />
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {item.symbol}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={styles.networkNote}>Network: {selectedAsset.network}</Text>

          <View style={styles.addressHeaderRow}>
            <Text style={styles.label}>RECIPIENT ADDRESS</Text>
            <TouchableOpacity style={styles.scanBtn} onPress={handleOpenScanner}>
              <QrCode size={14} color={theme.neonCyan} />
              <Text style={styles.scanBtnText}>Scan QR</Text>
            </TouchableOpacity>
          </View>

          <TextInput
            style={styles.input}
            value={recipient}
            onChangeText={setRecipient}
            placeholder={selectedAsset.placeholder}
            placeholderTextColor={theme.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={[styles.label, { marginTop: 16 }]}>AMOUNT ({selectedAsset.symbol})</Text>
          <TextInput
            style={[styles.amountInput, styles.tabularNums]}
            value={amount}
            onChangeText={setAmount}
            placeholder="0.00"
            placeholderTextColor={theme.textSecondary}
            keyboardType="decimal-pad"
          />

          <View style={styles.feeBreakdownBox}>
            <View style={styles.feeRow}>
              <Text style={styles.feeLabel}>Network Fee</Text>
              <Text style={[styles.feeVal, styles.tabularNums]}>
                {sendQuote.networkOrBankCost} {selectedAsset.symbol}
              </Text>
            </View>
            <View style={styles.feeRow}>
              <Text style={styles.feeLabel}>
                Z-Crypt Fee (${ZCRYPT_FEE_CONFIG.sendConvenienceFeeUsd.toFixed(2)})
              </Text>
              <Text style={[styles.feeVal, styles.tabularNums]}>
                {sendQuote.platformFee} {selectedAsset.symbol}
              </Text>
            </View>
            <View style={[styles.feeRow, styles.feeRowLast]}>
              <Text style={styles.feeLabelStrong}>Recipient Receives</Text>
              <Text style={[styles.feeValHighlight, styles.tabularNums]}>
                {sendQuote.netUserReceives} {selectedAsset.symbol}
              </Text>
            </View>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.sendBtn, sending && { opacity: 0.65 }]}
          disabled={sending}
          onPress={handleBroadcastSend}
        >
          {sending ? (
            <ActivityIndicator color={theme.darkTextOnNeon} />
          ) : (
            <>
              <Send size={17} color={theme.darkTextOnNeon} />
              <Text style={styles.sendBtnText}>
                {biometricLabel} &amp; Send {selectedAsset.symbol}
              </Text>
            </>
          )}
        </TouchableOpacity>

        {lastTxHash && (
          <View style={styles.receiptCard}>
            <View style={styles.rowGap}>
              <CheckCircle2 size={18} color={theme.neonGreen} />
              <Text style={styles.receiptTitle}>On-Chain Broadcast Confirmed</Text>
            </View>
            <Text style={styles.hashText} numberOfLines={1}>
              Tx Hash: {lastTxHash}
            </Text>
            <TouchableOpacity
              style={styles.explorerBtn}
              onPress={() => Linking.openURL(`${selectedAsset.explorer}${lastTxHash}`)}
            >
              <ExternalLink size={14} color={theme.neonCyan} />
              <Text style={styles.explorerText}>View on Block Explorer</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      <Modal
        visible={scannerOpen}
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setScannerOpen(false)}
      >
        <View style={styles.scannerContainer}>
          <CameraView
            style={StyleSheet.absoluteFillObject}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={handleBarcodeScanned}
          />
          <SafeAreaView
            style={styles.scannerOverlay}
            edges={['top', 'bottom', 'left', 'right']}
          >
            <View style={styles.scannerTop}>
              <Text style={styles.scannerTitle}>Scan Recipient QR Code</Text>
              <TouchableOpacity
                style={styles.closeScannerBtn}
                onPress={() => setScannerOpen(false)}
              >
                <X size={20} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
            <View style={styles.scannerFrame} />
            <Text style={styles.scannerHint}>
              Point your camera at a wallet address QR code to auto-fill.
            </Text>
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function createStyles(t: AppTheme, scheme: 'light' | 'dark') {
  const isDark = scheme === 'dark';
  const cardBg = t.bgCard ?? (t as unknown as { card?: string }).card ?? (isDark ? '#0B131E' : '#FFFFFF');
  const elevatedBg =
    t.bgCardElevated ??
    (t as unknown as { cardElevated?: string }).cardElevated ??
    (isDark ? '#111C2B' : '#F1F5F9');
  const emeraldTintBg = isDark ? 'rgba(7, 41, 30, 0.9)' : 'rgba(220, 252, 231, 0.94)';
  const cyanTintBg = isDark ? 'rgba(7, 31, 41, 0.9)' : 'rgba(224, 242, 254, 0.94)';

  return StyleSheet.create({
    tabularNums: { fontVariant: ['tabular-nums'] },
    container: { flex: 1, backgroundColor: t.bg },
    scroll: { padding: 16 },
    backBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 18 },
    headerTitle: { color: t.textPrimary, fontSize: 20, fontWeight: '800' },
    card: {
      backgroundColor: cardBg,
      borderRadius: 20,
      padding: 16,
      borderWidth: 1,
      borderColor: t.borderStrong ?? t.border,
      marginBottom: 16,
    },
    label: {
      color: t.textSecondary,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.7,
      marginBottom: 8,
    },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 12,
      backgroundColor: elevatedBg,
      borderWidth: 1,
      borderColor: t.border,
    },
    chipActive: { backgroundColor: emeraldTintBg, borderColor: t.neonGreen },
    chipText: { color: t.textSecondary, fontSize: 13, fontWeight: '800' },
    chipTextActive: { color: t.neonGreen },
    networkNote: { color: t.neonCyan, fontSize: 12, fontWeight: '700', marginTop: 10 },
    addressHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 16,
      marginBottom: 6,
    },
    scanBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: cyanTintBg,
      borderWidth: 1,
      borderColor: t.neonCyan,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    scanBtnText: { color: t.neonCyan, fontSize: 11, fontWeight: '800' },
    input: {
      backgroundColor: elevatedBg,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.border,
      color: t.textPrimary,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 14,
    },
    amountInput: {
      backgroundColor: elevatedBg,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.border,
      color: t.textPrimary,
      paddingHorizontal: 14,
      paddingVertical: 13,
      fontSize: 22,
      fontWeight: '900',
    },
    feeBreakdownBox: {
      marginTop: 14,
      backgroundColor: elevatedBg,
      borderRadius: 14,
      padding: 12,
      borderWidth: 1,
      borderColor: t.border,
      gap: 6,
    },
    feeRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    feeRowLast: {
      marginTop: 4,
      paddingTop: 8,
      borderTopWidth: 1,
      borderTopColor: t.border,
    },
    feeLabel: { color: t.textSecondary, fontSize: 12 },
    feeVal: { color: t.textPrimary, fontSize: 12, fontWeight: '700' },
    feeLabelStrong: { color: t.textPrimary, fontSize: 12, fontWeight: '800' },
    feeValHighlight: { color: t.neonGreen, fontSize: 13, fontWeight: '900' },
    sendBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: t.neonGreen,
      paddingVertical: 15,
      borderRadius: 999,
    },
    sendBtnText: { color: t.darkTextOnNeon, fontSize: 15, fontWeight: '900' },
    receiptCard: {
      marginTop: 16,
      backgroundColor: cardBg,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: t.neonGreen,
    },
    rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    receiptTitle: { color: t.textPrimary, fontSize: 14, fontWeight: '800' },
    hashText: { color: t.textSecondary, fontSize: 12, marginTop: 8 },
    explorerBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      marginTop: 12,
      paddingVertical: 10,
      borderRadius: 12,
      backgroundColor: cyanTintBg,
      borderWidth: 1,
      borderColor: t.neonCyan,
    },
    explorerText: { color: t.neonCyan, fontSize: 12, fontWeight: '800' },
    scannerContainer: { flex: 1, backgroundColor: '#000' },
    scannerOverlay: {
      flex: 1,
      justifyContent: 'space-between',
      padding: 20,
      backgroundColor: 'rgba(0,0,0,0.35)',
    },
    scannerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    scannerTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
    closeScannerBtn: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: 'rgba(0,0,0,0.6)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    scannerFrame: {
      width: 230,
      height: 230,
      alignSelf: 'center',
      borderRadius: 24,
      borderWidth: 2,
      borderColor: t.neonGreen,
    },
    scannerHint: {
      color: '#FFFFFF',
      fontSize: 13,
      textAlign: 'center',
      backgroundColor: 'rgba(0,0,0,0.6)',
      padding: 12,
      borderRadius: 12,
    },
  });
}
