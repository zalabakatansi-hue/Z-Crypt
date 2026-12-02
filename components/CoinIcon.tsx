import React from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Circle, Path, Polygon, Text as SvgText } from 'react-native-svg';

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

export function CoinIcon({ symbol, size = 36 }: CoinIconProps) {
  const sym = symbol.toUpperCase();

  const renderBadge = () => {
    switch (sym) {
      case 'NGN':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Circle cx="18" cy="18" r="18" fill="#0A7B3E" />
            <Circle
              cx="18"
              cy="18"
              r="15.5"
              stroke="rgba(255,255,255,0.25)"
              strokeWidth="1"
              fill="none"
            />
            <SvgText
              x="18"
              y="24"
              fill="#FFFFFF"
              fontSize="19"
              fontWeight="900"
              textAnchor="middle"
            >
              ₦
            </SvgText>
          </Svg>
        );

      case 'BTC':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Circle cx="18" cy="18" r="18" fill="#F7931A" />
            <Circle
              cx="18"
              cy="18"
              r="15.5"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="1"
              fill="none"
            />
            <SvgText
              x="18"
              y="24"
              fill="#FFFFFF"
              fontSize="19"
              fontWeight="900"
              textAnchor="middle"
            >
              ₿
            </SvgText>
          </Svg>
        );

      case 'ETH':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Circle cx="18" cy="18" r="18" fill="#4F67E8" />
            <Polygon points="18,6.5 11.2,18 18,22 24.8,18" fill="#FFFFFF" />
            <Polygon points="18,23.8 11.2,19.8 18,29.5 24.8,19.8" fill="#C7D2FE" />
          </Svg>
        );

      case 'SOL':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Circle cx="18" cy="18" r="18" fill="#0F141E" />
            <Path d="M11 11.5H23L25 13.7H13L11 11.5Z" fill="#14F195" />
            <Path d="M13 16.9H25L23 19.1H11L13 16.9Z" fill="#00D1FF" />
            <Path d="M11 22.3H23L25 24.5H13L11 22.3Z" fill="#9945FF" />
          </Svg>
        );

      case 'TON':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Circle cx="18" cy="18" r="18" fill="#0098EA" />
            <Path
              d="M10.8 12.2H25.2L18 25.6L10.8 12.2Z"
              stroke="#FFFFFF"
              strokeWidth="2.4"
              strokeLinejoin="round"
              fill="none"
            />
            <Path d="M18 12.2V25" stroke="#FFFFFF" strokeWidth="2" />
          </Svg>
        );

      case 'BNB':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Circle cx="18" cy="18" r="18" fill="#14171F" />
            <Polygon points="18,14.2 21.8,18 18,21.8 14.2,18" fill="#F0B90B" />
            <Polygon points="18,7.2 21.3,10.5 18,13.8 14.7,10.5" fill="#F0B90B" />
            <Polygon points="18,22.2 21.3,25.5 18,28.8 14.7,25.5" fill="#F0B90B" />
            <Polygon points="10.5,14.7 13.8,18 10.5,21.3 7.2,18" fill="#F0B90B" />
            <Polygon points="25.5,14.7 28.8,18 25.5,21.3 22.2,18" fill="#F0B90B" />
          </Svg>
        );

      case 'USDC':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Circle cx="18" cy="18" r="18" fill="#2775CA" />
            <Circle
              cx="18"
              cy="18"
              r="11.5"
              stroke="#FFFFFF"
              strokeWidth="1.8"
              strokeDasharray="15 6"
              fill="none"
            />
            <SvgText
              x="18"
              y="23.2"
              fill="#FFFFFF"
              fontSize="16"
              fontWeight="900"
              textAnchor="middle"
            >
              $
            </SvgText>
          </Svg>
        );

      case 'USDT':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Circle cx="18" cy="18" r="18" fill="#26A17B" />
            <SvgText
              x="18"
              y="24"
              fill="#FFFFFF"
              fontSize="18"
              fontWeight="900"
              textAnchor="middle"
            >
              ₮
            </SvgText>
          </Svg>
        );

      default:
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Circle cx="18" cy="18" r="18" fill="#1E293B" />
            <SvgText
              x="18"
              y="22.5"
              fill="#00FFA3"
              fontSize="12"
              fontWeight="900"
              textAnchor="middle"
            >
              {sym.slice(0, 3)}
            </SvgText>
          </Svg>
        );
    }
  };

  return <View style={[styles.wrap, { width: size, height: size }]}>{renderBadge()}</View>;
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
