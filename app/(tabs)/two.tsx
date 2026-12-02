import React, { useState, useEffect, useCallback } from 'react';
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
import { useFocusEffect } from 'expo-router';
import { ArrowDownUp, ShieldCheck, Zap } from 'lucide-react-native';
import { Theme } from '../../constants/theme';
import {
  fetchLiveMarketPrices,
  fetchLiveSwapQuote,
  LivePrices,
} from '../../services/marketApi';

const TOKENS = ['SOL', 'USDC (BSC)', 'USDC (SOL)', 'BNB', 'BTC'] as const;
type TokenSymbol = (typeof TOKENS)[number];

export default function SwapScreen() {
  const [payToken, setPayToken] = useState<TokenSymbol>('SOL');
  const [receiveToken, setReceiveToken] = useState<TokenSymbol>('USDC (BSC)');
  const [payAmount, setPayAmount] = useState('1');

  const [market, setMarket] = useState<LivePrices>({
    btcUsd: 61000,
    btcChange: 0,
    solUsd: 73.0,
    solChange: 0,
    bnbUsd: 565.0,
    bnbChange: 0,
    ngnPerUsd: 1620,
    isLive: false,
    source: 'Cached Baseline',
  });

  const [liveQuoteOut, setLiveQuoteOut] = useState<number | null>(null);
  const [routeName, setRouteName] = useState<string>('Live Market Estimate');

  const refreshMarket = useCallback(() => {
    fetchLiveMarketPrices().then((latest) => {
      setMarket(latest);
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshMarket();
    }, [refreshMarket])
  );

  const tokenUsdPrice: Record<TokenSymbol, number> = {
    SOL: market.solUsd,
    BNB: market.bnbUsd,
    BTC: market.btcUsd,
    'USDC (BSC)': 1.0,
    'USDC (SOL)': 1.0,
  };

  const numericPay = parseFloat(payAmount || '0');
  const validPay = isNaN(numericPay) || numericPay < 0 ? 0 : numericPay;
  const usdValue = validPay * tokenUsdPrice[payToken];
  const fallbackReceive =
    tokenUsdPrice[receiveToken] > 0 ? usdValue / tokenUsdPrice[receiveToken] : 0;

  useEffect(() => {
    let active = true;
    if (!validPay || validPay <= 0 || payToken === receiveToken) {
      setLiveQuoteOut(null);
      setRouteName(market.isLive ? `${market.source} Rate` : 'Live Market Estimate');
      return;
    }

    fetchLiveSwapQuote(payToken, receiveToken, validPay).then((quote) => {
      if (!active) return;
      if (quote && quote.estimatedOut > 0) {
        setLiveQuoteOut(quote.estimatedOut);
        setRouteName(quote.routeTool);
      } else {
        setLiveQuoteOut(null);
        setRouteName(market.isLive ? `${market.source} Rate` : 'Live Market Estimate');
      }
    });

    return () => {
      active = false;
    };
  }, [payToken, receiveToken, validPay, market]);

  const finalReceive = liveQuoteOut ?? fallbackReceive;

  const flipTokens = () => {
    const prevPay = payToken;
    setPayToken(receiveToken);
    setReceiveToken(prevPay);
  };

  const handleSwap = () => {
    if (!validPay || validPay <= 0) {
      Alert.alert('Enter Amount', 'Please enter a valid amount to swap.');
      return;
    }
    if (payToken === receiveToken) {
      Alert.alert('Same Asset', 'Pick two different tokens or chains to swap.');
      return;
    }

    Alert.alert(
      'Passkey Sign Required',
      `Swap ${validPay} ${payToken} for ~${finalReceive.toFixed(
        receiveToken.startsWith('USDC') ? 2 : 5
      )} ${receiveToken} via ${routeName}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Approve with Passkey',
          onPress: () =>
            Alert.alert(
              'Swap Submitted',
              `Route queued via ${routeName}: ${validPay} ${payToken} → ${receiveToken}.`
            ),
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={Theme.bg} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <Text style={styles.title}>Z-CRYPT // SWAP</Text>
          <View style={styles.badge}>
            <Zap size={13} color={Theme.neonGreen} />
            <Text style={styles.badgeText}>Multi-Chain Route</Text>
          </View>
        </View>

        {/* Pay Card */}
        <View style={styles.box}>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>YOU PAY</Text>
            <Text style={styles.usdSub}>≈ ${usdValue.toFixed(2)} USD</Text>
          </View>

          <TextInput
            style={styles.input}
            keyboardType="decimal-pad"
            value={payAmount}
            onChangeText={setPayAmount}
            placeholder="0.00"
            placeholderTextColor={Theme.textSecondary}
          />

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
            {TOKENS.map((token) => (
              <TouchableOpacity
                key={token}
                style={[styles.chip, payToken === token && styles.chipActiveGreen]}
                onPress={() => setPayToken(token)}
              >
                <Text
                  style={[
                    styles.chipText,
                    payToken === token && styles.chipTextActiveGreen,
                  ]}
                >
                  {token}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Flip Button */}
        <TouchableOpacity style={styles.flipBtn} onPress={flipTokens}>
          <ArrowDownUp size={20} color={Theme.neonCyan} />
        </TouchableOpacity>

        {/* Receive Card */}
        <View style={styles.box}>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>YOU RECEIVE (EST.)</Text>
            <Text style={styles.usdSub}>≈ ${usdValue.toFixed(2)} USD</Text>
          </View>

          <Text style={styles.receiveOutput}>
            {finalReceive.toFixed(receiveToken.startsWith('USDC') ? 2 : 5)}
          </Text>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
            {TOKENS.map((token) => (
              <TouchableOpacity
                key={token}
                style={[
                  styles.chip,
                  receiveToken === token && styles.chipActiveCyan,
                ]}
                onPress={() => setReceiveToken(token)}
              >
                <Text
                  style={[
                    styles.chipText,
                    receiveToken === token && styles.chipTextActiveCyan,
                  ]}
                >
                  {token}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Route Info */}
        <View style={styles.infoCard}>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Active Route</Text>
            <Text style={styles.infoVal}>{routeName}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Execution Mode</Text>
            <Text style={styles.infoVal}>Self-Custody Passkey</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoKey}>Off-Ramp Ready</Text>
            <View style={styles.inlineVerified}>
              <ShieldCheck size={14} color={Theme.neonGreen} />
              <Text style={styles.infoValGreen}>Instant NGN Cash Out</Text>
            </View>
          </View>
        </View>

        <TouchableOpacity style={styles.ctaBtn} onPress={handleSwap}>
          <Text style={styles.ctaText}>
            Swap {payToken} → {receiveToken}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: { color: Theme.textPrimary, fontSize: 18, fontWeight: '800', letterSpacing: 0.6 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#07291E',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.neonGreen,
  },
  badgeText: { color: Theme.neonGreen, fontSize: 11, fontWeight: '700' },
  box: {
    backgroundColor: Theme.card,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.border,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { color: Theme.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  usdSub: { color: Theme.textSecondary, fontSize: 12, fontWeight: '600' },
  input: { color: Theme.textPrimary, fontSize: 32, fontWeight: '900', marginTop: 8 },
  receiveOutput: { color: Theme.neonCyan, fontSize: 32, fontWeight: '900', marginTop: 8 },
  chipRow: { marginTop: 14 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.border,
    marginRight: 8,
  },
  chipActiveGreen: { backgroundColor: '#07291E', borderColor: Theme.neonGreen },
  chipActiveCyan: { backgroundColor: '#071F29', borderColor: Theme.neonCyan },
  chipText: { color: Theme.textSecondary, fontSize: 12, fontWeight: '700' },
  chipTextActiveGreen: { color: Theme.neonGreen },
  chipTextActiveCyan: { color: Theme.neonCyan },
  flipBtn: {
    alignSelf: 'center',
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: Theme.cardElevated,
    borderWidth: 1,
    borderColor: Theme.neonCyan,
    justifyContent: 'center',
    alignItems: 'center',
    marginVertical: -12,
    zIndex: 2,
  },
  infoCard: {
    backgroundColor: Theme.card,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: Theme.border,
    marginTop: 16,
    gap: 10,
  },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  infoKey: { color: Theme.textSecondary, fontSize: 13 },
  infoVal: { color: Theme.textPrimary, fontSize: 13, fontWeight: '700' },
  inlineVerified: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  infoValGreen: { color: Theme.neonGreen, fontSize: 13, fontWeight: '700' },
  ctaBtn: {
    backgroundColor: Theme.neonGreen,
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
    marginTop: 20,
  },
  ctaText: { color: Theme.darkTextOnNeon, fontSize: 15, fontWeight: '900' },
});
