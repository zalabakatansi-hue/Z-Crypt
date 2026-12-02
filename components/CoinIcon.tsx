import React from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Circle, Path, Rect, Text as SvgText } from 'react-native-svg';

export type CoinSymbol = 'BTC' | 'ETH' | 'SOL' | 'TON' | 'BNB' | 'USDC' | 'USDT' | string;

interface CoinIconProps {
  symbol: CoinSymbol;
  size?: number;
}

export function CoinIcon({ symbol, size = 36 }: CoinIconProps) {
  const sym = symbol.toUpperCase();

  const renderBadge = () => {
    switch (sym) {
      case 'BTC':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Circle cx="18" cy="18" r="18" fill="#F7931A" />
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
            <Circle cx="18" cy="18" r="18" fill="#627EEA" />
            <Path d="M18 7L11.5 18.2L18 22L24.5 18.2L18 7Z" fill="#FFFFFF" />
            <Path d="M18 23.6L11.5 19.8L18 29L24.5 19.8L18 23.6Z" fill="#DCE4FF" />
          </Svg>
        );

      case 'SOL':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Circle cx="18" cy="18" r="18" fill="#141923" />
            <Path d="M11 12.5H23.5L25.5 10.5H13L11 12.5Z" fill="#14F195" />
            <Path d="M13 19H25.5L23.5 17H11L13 19Z" fill="#00C2FF" />
            <Path d="M11 25.5H23.5L25.5 23.5H13L11 25.5Z" fill="#9945FF" />
          </Svg>
        );

      case 'TON':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Circle cx="18" cy="18" r="18" fill="#0098EA" />
            <Path
              d="M11.5 12.5H24.5L18 25.5L11.5 12.5Z"
              stroke="#FFFFFF"
              strokeWidth="2.3"
              fill="none"
            />
            <Path d="M18 12.5V25" stroke="#FFFFFF" strokeWidth="2" />
          </Svg>
        );

      case 'BNB':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Circle cx="18" cy="18" r="18" fill="#F3BA2F" />
            <Path d="M18 9.5L21.2 12.7L18 15.9L14.8 12.7L18 9.5Z" fill="#181A20" />
            <Path d="M18 20.1L21.2 23.3L18 26.5L14.8 23.3L18 20.1Z" fill="#181A20" />
            <Path d="M12.7 14.8L15.9 18L12.7 21.2L9.5 18L12.7 14.8Z" fill="#181A20" />
            <Path d="M23.3 14.8L26.5 18L23.3 21.2L20.1 18L23.3 14.8Z" fill="#181A20" />
            <Rect
              x="16.2"
              y="16.2"
              width="3.6"
              height="3.6"
              transform="rotate(45 18 18)"
              fill="#181A20"
            />
          </Svg>
        );

      case 'USDC':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Circle cx="18" cy="18" r="18" fill="#2775CA" />
            <Circle
              cx="18"
              cy="18"
              r="12"
              stroke="#FFFFFF"
              strokeWidth="1.7"
              strokeDasharray="14 6"
              fill="none"
            />
            <SvgText
              x="18"
              y="23"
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
              fontSize="13"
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
