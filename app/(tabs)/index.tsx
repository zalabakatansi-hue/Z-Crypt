import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  StatusBar,
  Modal,
  ActivityIndicator,
  Image,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ShieldCheck,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  Landmark,
  Wallet,
  Send,
  PlusCircle,
  X,
  History,
  RefreshCw,
  Bell,
  Menu,
  UserPlus,
  Headphones,
  HelpCircle,
  MessageSquarePlus,
  ChevronRight,
  Layers,
  AtSign,
  Pencil,
} from 'lucide-react-native';
import * as SecureStore from 'expo-secure-store';
import { useRouter, useFocusEffect } from 'expo-router';
import { Theme } from '../../constants/theme';
import { CoinIcon } from '../../components/CoinIcon';
import * as MarketApi from '../../services/marketApi';
import * as PasskeyWallet from '../../services/passkeyWallet';
import * as KycStorage from '../../services/kycStorage';
import * as TransactionsApi from '../../services/transactionsApi';
import * as ChainBalances from '../../services/chainBalances';
import * as AlertsStorage from '../../services/alertsStorage';

const BANNER_DURATION_MS = 15_000;
const NICKNAME_STORAGE_KEY = 'zcrypt_user_crypto_nickname_v1';
const BALANCES_OVERRIDE_KEY = 'zcrypt_wallet_balances_v1';
const CHAIN_SYNC_TIMEOUT_MS = 6_000;

interface AssetItem {
  symbol: 'USDC' | 'USDT' | 'BTC' | 'SOL' | 'BNB';
  name: string;
  network: string;
  balance: number;
  usdPrice: number;
  change24h: number;
}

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
    const clean = value.trim();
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

async function getStoredBalanceCredits(): Promise<Record<string, number>> {
  try {
    if (typeof SecureStore.getItemAsync === 'function') {
      const raw = await SecureStore.getItemAsync(BALANCES_OVERRIDE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    }
  } catch {
    // Ignore storage read error
  }
  return {};
}

export default function WalletHomeScreen() {
  const router = useRouter();
  const [ninDisplayName, setNinDisplayName] = useState<string>('');
  const [cryptoNickname, setCryptoNickname] = useState<string>('');
  const [nicknameModalVisible, setNicknameModalVisible] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState('');
  const [isKycVerified, setIsKycVerified] = useState(false);
  const [recentTx, setRecentTx] = useState<TransactionsApi.ZCryptTransaction[]>([]);
  const [activeBanner, setActiveBanner] = useState<AlertsStorage.StatusAlertItem | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<AssetItem | null>(null);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [assetsModalVisible, setAssetsModalVisible] = useState(false);
  const [syncingChain, setSyncingChain] = useState(false);
  const [chainLive, setChainLive] = useState(false);

  const shownAlertIdsRef = useRef<Set<string>>(new Set());
  const syncRequestIdRef = useRef(0);
  const isMountedRef = useRef(true);

  const [assets, setAssets] = useState<AssetItem[]>([
    { symbol: 'USDC', name: 'USD Coin', network: 'BNB / Base / SOL', balance: 0, usdPrice: 1.0, change24h: 0.01 },
    { symbol: 'USDT', name: 'Tether USD', network: 'BNB / Tron / SOL', balance: 0, usdPrice: 1.0, change24h: 0.0 },
    { symbol: 'BTC', name: 'Bitcoin', network: 'Bitcoin Native', balance: 0, usdPrice: 92400, change24h: 2.4 },
    { symbol: 'SOL', name: 'Solana', network: 'Solana Mainnet', balance: 0, usdPrice: 185, change24h: 4.1 },
    { symbol: 'BNB', name: 'BNB', network: 'BNB Smart Chain', balance: 0, usdPrice: 640, change24h: 1.7 },
  ]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const fundedAssets = assets.filter((item) => Number(item.balance ?? 0) > 0);
  const resolvedHeaderName = cryptoNickname || ninDisplayName || 'Set Nickname';

  const loadMarketData = useCallback(async () => {
    try {
      if (typeof MarketApi.fetchLiveMarketPrices !== 'function') return;
      const live = await MarketApi.fetchLiveMarketPrices();
      if (!live || !isMountedRef.current) return;
