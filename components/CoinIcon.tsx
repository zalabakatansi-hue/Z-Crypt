import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient,
  Path,
  Polygon,
  Stop,
  Text as SvgText,
} from 'react-native-svg';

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
            <Defs>
              <LinearGradient id="ngnGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#16A34A" />
                <Stop offset="100%" stopColor="#065F46" />
              </LinearGradient>
            </Defs>
            <Circle cx="18" cy="18" r="18" fill="url(#ngnGrad)" />
            <Circle
              cx="18"
              cy="18"
              r="16.8"
              stroke="#34F59B"
              strokeOpacity="0.35"
              strokeWidth="1"
              fill="none"
            />
            <Path
              d="M11.5 25.5V10.5L24.5 25.5V10.5"
              stroke="#FFFFFF"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <Path
              d="M9.5 16.5H26.5M9.5 20.5H26.5"
              stroke="#A7F3D0"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
          </Svg>
        );

      case 'BTC':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Defs>
              <LinearGradient id="btcGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#FFA726" />
                <Stop offset="100%" stopColor="#E67700" />
              </LinearGradient>
            </Defs>
            <Circle cx="18" cy="18" r="18" fill="url(#btcGrad)" />
            <Circle
              cx="18"
              cy="18"
              r="16.8"
              stroke="#FFF3BF"
              strokeOpacity="0.3"
              strokeWidth="1"
              fill="none"
            />
            <SvgText
              x="18.2"
              y="24.2"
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
            <Defs>
              <LinearGradient id="ethGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#6E85F7" />
                <Stop offset="100%" stopColor="#3B4FD8" />
              </LinearGradient>
            </Defs>
            <Circle cx="18" cy="18" r="18" fill="url(#ethGrad)" />
            <Circle
              cx="18"
              cy="18"
              r="16.8"
              stroke="#E0E7FF"
              strokeOpacity="0.28"
              strokeWidth="1"
              fill="none"
            />
            <Polygon points="18,6.2 11.4,17.3 18,21.2 24.6,17.3" fill="#FFFFFF" />
            <Polygon
              points="18,6.2 18,21.2 24.6,17.3"
              fill="#DBEAFE"
              fillOpacity="0.75"
            />
            <Polygon points="18,23.2 11.4,19.3 18,29.8 24.6,19.3" fill="#C7D2FE" />
            <Polygon
              points="18,23.2 18,29.8 24.6,19.3"
              fill="#A5B4FC"
              fillOpacity="0.8"
            />
          </Svg>
        );

      case 'SOL':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Defs>
              <LinearGradient id="solBg" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#141B2D" />
                <Stop offset="100%" stopColor="#090D16" />
              </LinearGradient>
              <LinearGradient id="solBar" x1="0%" y1="0%" x2="100%" y2="0%">
                <Stop offset="0%" stopColor="#9945FF" />
                <Stop offset="50%" stopColor="#00D1FF" />
                <Stop offset="100%" stopColor="#14F195" />
              </LinearGradient>
            </Defs>
            <Circle cx="18" cy="18" r="18" fill="url(#solBg)" />
            <Circle
              cx="18"
              cy="18"
              r="16.8"
              stroke="#34F59B"
              strokeOpacity="0.25"
              strokeWidth="1"
              fill="none"
            />
            <Path d="M11.2 11.4H23.2L24.8 13.4H12.8L11.2 11.4Z" fill="url(#solBar)" />
            <Path d="M12.8 17H24.8L23.2 19H11.2L12.8 17Z" fill="url(#solBar)" />
            <Path d="M11.2 22.6H23.2L24.8 24.6H12.8L11.2 22.6Z" fill="url(#solBar)" />
          </Svg>
        );

      case 'TON':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Defs>
              <LinearGradient id="tonGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#29B6F6" />
                <Stop offset="100%" stopColor="#0277BD" />
              </LinearGradient>
            </Defs>
            <Circle cx="18" cy="18" r="18" fill="url(#tonGrad)" />
            <Circle
              cx="18"
              cy="18"
              r="16.8"
              stroke="#E0F2FE"
              strokeOpacity="0.3"
              strokeWidth="1"
              fill="none"
            />
            <Path
              d="M10.6 12.2H25.4L18 25.8L10.6 12.2Z"
              stroke="#FFFFFF"
              strokeWidth="2.3"
              strokeLinejoin="round"
              fill="none"
            />
            <Path
              d="M18 12.2V25.2"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </Svg>
        );

      case 'BNB':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Defs>
              <LinearGradient id="bnbBg" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#1B202C" />
                <Stop offset="100%" stopColor="#0C0F16" />
              </LinearGradient>
              <LinearGradient id="bnbGold" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#FCD535" />
                <Stop offset="100%" stopColor="#E5A900" />
              </LinearGradient>
            </Defs>
            <Circle cx="18" cy="18" r="18" fill="url(#bnbBg)" />
            <Circle
              cx="18"
              cy="18"
              r="16.8"
              stroke="#F0B90B"
              strokeOpacity="0.32"
              strokeWidth="1"
              fill="none"
            />
            <G fill="url(#bnbGold)">
              <Polygon points="18,14.2 21.8,18 18,21.8 14.2,18" />
              <Polygon points="18,7.4 21.1,10.5 18,13.6 14.9,10.5" />
              <Polygon points="18,22.4 21.1,25.5 18,28.6 14.9,25.5" />
              <Polygon points="10.5,14.9 13.6,18 10.5,21.1 7.4,18" />
              <Polygon points="25.5,14.9 28.6,18 25.5,21.1 22.4,18" />
            </G>
          </Svg>
        );

      case 'USDC':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Defs>
              <LinearGradient id="usdcGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#3B8EE6" />
                <Stop offset="100%" stopColor="#1D5FA8" />
              </LinearGradient>
            </Defs>
            <Circle cx="18" cy="18" r="18" fill="url(#usdcGrad)" />
            <Circle
              cx="18"
              cy="18"
              r="16.8"
              stroke="#DBEAFE"
              strokeOpacity="0.3"
              strokeWidth="1"
              fill="none"
            />
            <Circle
              cx="18"
              cy="18"
              r="11.2"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeDasharray="14.5 5.5"
              fill="none"
            />
            <Path
              d="M18 11.5V24.5M20.6 14.3C20.6 13.1 19.4 12.4 18 12.4C16.5 12.4 15.4 13.2 15.4 14.4C15.4 15.7 16.5 16.3 18.2 16.7C20 17.1 21 17.9 21 19.4C21 20.9 19.7 21.8 18 21.8C16.3 21.8 15 20.9 14.9 19.5"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinecap="round"
              fill="none"
            />
          </Svg>
        );

      case 'USDT':
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Defs>
              <LinearGradient id="usdtGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#34C396" />
                <Stop offset="100%" stopColor="#1A7F60" />
              </LinearGradient>
            </Defs>
            <Circle cx="18" cy="18" r="18" fill="url(#usdtGrad)" />
            <Circle
              cx="18"
              cy="18"
              r="16.8"
              stroke="#D1FAE5"
              strokeOpacity="0.3"
              strokeWidth="1"
              fill="none"
            />
            <Path
              d="M11.5 12.5H24.5M18 12.5V25"
              stroke="#FFFFFF"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <Path
              d="M13 17.5C14.5 18.2 16.2 18.5 18 18.5C19.8 18.5 21.5 18.2 23 17.5"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinecap="round"
              fill="none"
            />
          </Svg>
        );

      default:
        return (
          <Svg width={size} height={size} viewBox="0 0 36 36">
            <Defs>
              <LinearGradient id="fallbackGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#1E293B" />
                <Stop offset="100%" stopColor="#0F172A" />
              </LinearGradient>
            </Defs>
            <Circle cx="18" cy="18" r="18" fill="url(#fallbackGrad)" />
            <Circle
              cx="18"
              cy="18"
              r="16.8"
              stroke="#34F59B"
              strokeOpacity="0.4"
              strokeWidth="1"
              fill="none"
            />
            <SvgText
              x="18"
              y="22.5"
              fill="#34F59B"
              fontSize="11.5"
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
    borderRadius: 999,
  },
});
