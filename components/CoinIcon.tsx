import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../app/_layout';

export type CoinSymbol =
  | 'BTC'
  | 'ETH'
  | 'SOL'
  | 'TON'
  | 'BNB'
  | 'USDC'
  | 'USDT'
  | 'NGN'
  | string;

interface CoinIconProps {
  symbol: CoinSymbol;
  size?: number;
}

const TOKEN_CDN_ICONS: Record<string, string> = {
  BTC: 'https://assets.coingecko.com/coins/images/1/large/bitcoin.png',
  ETH: 'https://assets.coingecko.com/coins/images/279/large/ethereum.png',
  SOL: 'https://assets.coingecko.com/coins/images/4128/large/solana.png',
  USDC: 'https://assets.coingecko.com/coins/images/6319/large/usdc.png',
  USDT: 'https://assets.coingecko.com/coins/images/325/large/Tether.png',
  BNB: 'https://assets.coingecko.com/coins/images/825/large/bnb-icon2_2x.png',
  TON: 'https://assets.coingecko.com/coins/images/17980/large/ton_symbol.png',
};

function renderFallbackSvg(
  sym: string,
  size: number,
  theme: AppTheme,
  colorScheme: 'light' | 'dark'
) {
  switch (sym) {
    case 'BTC':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#F7931A" />
          <Path
            fill="#FFFFFF"
            d="M22.5 14.1c.3-2-1.2-3.1-3.3-3.8l.7-2.7-1.6-.4-.7 2.6c-.4-.1-.9-.2-1.3-.3l.7-2.6-1.6-.4-.7 2.7c-.3-.1-.7-.2-1-.2l-2.2-.6-.4 1.7s1.2.3 1.2.3c.7.2.8.6.8 1l-.8 3.2c.1 0 .2.1.3.1l-.3-.1-1.1 4.5c-.1.2-.3.5-.8.4 0 0-1.2-.3-1.2-.3l-.8 1.9 2.1.5c.4.1.8.2 1.2.3l-.7 2.8 1.6.4.7-2.7c.4.1.9.2 1.3.3l-.7 2.7 1.6.4.7-2.8c2.8.5 4.9.3 5.8-2.2.7-2-.1-3.2-1.5-3.9 1.1-.3 1.9-1 2.1-2.5zm-3.8 5.3c-.5 2-3.9.9-5 .7l.9-3.6c1.1.3 4.6.8 4.1 2.9zm.5-5.3c-.5 1.8-3.3.9-4.2.7l.8-3.2c.9.2 3.9.7 3.4 2.5z"
          />
        </Svg>
      );

    case 'ETH':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#627EEA" />
          <Path fill="#FFFFFF" fillOpacity={0.6} d="M16.5 4v8.9l7.5 3.3z" />
          <Path fill="#FFFFFF" d="M16.5 4L9 16.2l7.5-3.3z" />
          <Path fill="#FFFFFF" fillOpacity={0.6} d="M16.5 22v6l7.5-10.4z" />
          <Path fill="#FFFFFF" d="M16.5 28v-6L9 17.6z" />
          <Path fill="#FFFFFF" fillOpacity={0.2} d="M16.5 20.6l7.5-4.4-7.5-3.3z" />
          <Path fill="#FFFFFF" fillOpacity={0.6} d="M9 16.2l7.5 4.4v-7.7z" />
        </Svg>
      );

    case 'SOL':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Defs>
            <LinearGradient id="solCoinGrad" x1="0" y1="0" x2="32" y2="32">
              <Stop offset="0%" stopColor="#9945FF" />
              <Stop offset="100%" stopColor="#14F195" />
            </LinearGradient>
          </Defs>
          <Circle cx="16" cy="16" r="16" fill="#0B101B" />
          <Path
            fill="url(#solCoinGrad)"
            d="M9.5 20.5h11.2l2.3-2.3H11.8l-2.3 2.3zm0-9.2h11.2l2.3 2.3H11.8L9.5 11.3zm13.5 4.6H11.8l-2.3 2.3h11.2l2.3-2.3z"
          />
        </Svg>
      );

    case 'USDC':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#2775CA" />
          <Path
            fill="#FFFFFF"
            d="M16 6.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19zm.8 14.3v1.5h-1.6v-1.5c-1.7-.2-2.9-1.1-3.1-2.5h1.7c.2.8.8 1.2 2.2 1.2 1.3 0 2-.5 2-1.3 0-.7-.5-1.1-2.1-1.4-2.1-.4-3.5-1.1-3.5-2.8 0-1.4 1.1-2.4 2.8-2.6V9.7h1.6v1.5c1.5.2 2.6 1.1 2.8 2.4h-1.7c-.2-.7-.8-1.1-1.9-1.1-1.2 0-1.8.5-1.8 1.2 0 .7.6 1 2.1 1.3 2.2.4 3.5 1.1 3.5 2.9 0 1.5-1.2 2.5-3 2.7z"
          />
        </Svg>
      );

    case 'USDT':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#26A17B" />
          <Path
            fill="#FFFFFF"
            d="M17.9 17.1v-.1c-.1 0-.7.1-1.9.1-1 0-1.7-.1-1.9-.1v.1c-3.6-.2-6.3-.9-6.3-1.7 0-.8 2.7-1.5 6.3-1.7v2.7c.2 0 .9.1 1.9.1 1.2 0 1.8-.1 1.9-.1v-2.7c3.6.2 6.3.9 6.3 1.7 0 .8-2.7 1.5-6.3 1.7zm0-3.7V11h5.3V7.8H8.8V11h5.3v2.4c-4.1.2-7.2 1.1-7.2 2.2s3.1 2 7.2 2.2v7.8h3.8v-7.8c4.1-.2 7.2-1.1 7.2-2.2s-3.1-2-7.2-2.2z"
          />
        </Svg>
      );

    case 'BNB':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#F3BA2F" />
          <Path
            fill="#FFFFFF"
            d="M16 7.5l2.6 2.6-4.7 4.7-2.6-2.6L16 7.5zm5.9 5.9l2.6 2.6-8.5 8.5-8.5-8.5 2.6-2.6 5.9 5.9 5.9-5.9zM7.5 16l2.6-2.6 2.6 2.6-2.6 2.6L7.5 16zm11.8 0l2.6-2.6 2.6 2.6-2.6 2.6-2.6-2.6z"
          />
        </Svg>
      );

    case 'TON':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle cx="16" cy="16" r="16" fill="#0098EA" />
          <Path
            fill="#FFFFFF"
            d="M21.8 9.5H10.2c-1.5 0-2.4 1.6-1.7 2.9l6.7 11.4c.4.7 1.3.7 1.7 0l6.7-11.4c.7-1.3-.2-2.9-1.8-2.9zm-6.5 10.7l-4.2-7.3c-.2-.4.1-.9.5-.9h3.7v8.2zm5.6-7.3l-4.2 7.3V12h3.7c.4 0 .7.5.5.9z"
          />
        </Svg>
      );

    case 'NGN':
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Defs>
            <LinearGradient id="ngnCoinGrad" x1="0" y1="0" x2="32" y2="32">
              <Stop offset="0%" stopColor="#059669" />
              <Stop offset="100%" stopColor="#10B981" />
            </LinearGradient>
          </Defs>
          <Circle cx="16" cy="16" r="16" fill="url(#ngnCoinGrad)" />
          <Path
            fill="#FFFFFF"
            d="M10.5 23V9h2.4l6.2 9.4V9h2.4v14h-2.3l-6.3-9.5V23h-2.4z"
          />
          <Rect x="8.5" y="13.5" width="15" height="1.6" fill="#FFFFFF" />
          <Rect x="8.5" y="16.9" width="15" height="1.6" fill="#FFFFFF" />
        </Svg>
      );

    default: {
      const badgeFill = colorScheme === 'dark' ? theme.cardElevated : '#DCFCE7';
      const badgeStroke = colorScheme === 'dark' ? theme.border : theme.neonGreen;
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32">
          <Circle
            cx="16"
            cy="16"
            r="15"
            fill={badgeFill}
            stroke={badgeStroke}
            strokeWidth="1.5"
          />
          <SvgText
            x="16"
            y="20.2"
            fill={theme.neonGreen}
            fontSize="10.5"
            fontWeight="900"
            textAnchor="middle"
          >
            {sym.slice(0, 3)}
          </SvgText>
        </Svg>
      );
    }
  }
}

export function CoinIcon({ symbol, size = 36 }: CoinIconProps) {
  const { theme, colorScheme } = useAppTheme();
  const sym = symbol.toUpperCase();
  const uri = TOKEN_CDN_ICONS[sym];
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [sym]);

  const showRemoteImage = Boolean(uri) && !failed;
  const remoteBg = useMemo(
    () => (colorScheme === 'dark' ? 'rgba(0, 0, 0, 0.2)' : theme.cardElevated),
    [colorScheme, theme.cardElevated]
  );

  return (
    <View
      style={[
        styles.wrap,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: showRemoteImage ? remoteBg : 'transparent',
        },
      ]}
    >
      {showRemoteImage ? (
        <Image
          source={{ uri }}
          style={{ width: size, height: size, borderRadius: size / 2 }}
          contentFit="cover"
          transition={150}
          onError={() => setFailed(true)}
        />
      ) : (
        renderFallbackSvg(sym, size, theme, colorScheme)
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
