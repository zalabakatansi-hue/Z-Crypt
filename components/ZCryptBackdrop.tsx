// File: components/ZCryptBackdrop.tsx
import React, { useMemo } from 'react';
import { View, StyleSheet, useWindowDimensions } from 'react-native';
import { AppTheme } from '../constants/theme';

interface ZCryptBackdropProps {
  theme: AppTheme;
  showCandles?: boolean;
}

const GRID_STEP = 76;

export function ZCryptBackdrop({
  theme,
  showCandles = true,
}: ZCryptBackdropProps) {
  const { width, height } = useWindowDimensions();

  const cols = useMemo(() => Math.ceil(width / GRID_STEP) + 1, [width]);
  const rows = useMemo(() => Math.ceil(height / GRID_STEP) + 1, [height]);

  const candles = useMemo(() => {
    const count = Math.max(8, Math.floor(width / 105));
    const usableW = Math.max(1, width - 112);
    return Array.from({ length: count }).map((_, i) => {
      const cx = 56 + i * (usableW / Math.max(1, count - 1));
      const baseY = height * 0.48 + Math.sin(i * 0.85) * (height * 0.16);
      const bodyH = 26 + ((i * 19) % 48);
      const wickH = bodyH + 24 + ((i * 11) % 26);
      const isCyan = i % 3 === 1;
      return {
        key: i,
        cx,
        baseY,
        bodyH,
        wickH,
        color: isCyan ? theme.candleCyan : theme.candleBull,
      };
    });
  }, [width, height, theme.candleBull, theme.candleCyan]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
      {/* Base page background */}
      <View style={[StyleSheet.absoluteFillObject, { backgroundColor: theme.bg }]} />

      {/* Ambient studio spotlights */}
      <View
        style={[
          styles.spotlightEmerald,
          { backgroundColor: theme.spotlightEmerald },
        ]}
      />
      <View
        style={[
          styles.spotlightCyan,
          { backgroundColor: theme.spotlightCyan },
        ]}
      />

      {/* 76px trading grid + candlesticks */}
      <View
        style={[
          StyleSheet.absoluteFillObject,
          { opacity: theme.backdropOpacity },
        ]}
      >
        {Array.from({ length: cols }).map((_, i) => (
          <View
            key={`v-${i}`}
            style={[
              styles.vLine,
              { left: i * GRID_STEP, backgroundColor: theme.gridLine },
            ]}
          />
        ))}
        {Array.from({ length: rows }).map((_, i) => (
          <View
            key={`h-${i}`}
            style={[
              styles.hLine,
              { top: i * GRID_STEP, backgroundColor: theme.gridLine },
            ]}
          />
        ))}

        {showCandles &&
          candles.map((c) => (
            <View
              key={c.key}
              style={[
                styles.candleWrap,
                {
                  left: c.cx - 6,
                  top: c.baseY - c.wickH * 0.5,
                  height: c.wickH,
                },
              ]}
            >
              <View
                style={[
                  styles.wick,
                  { height: c.wickH, backgroundColor: c.color },
                ]}
              />
              <View
                style={[
                  styles.body,
                  { height: c.bodyH, backgroundColor: c.color },
                ]}
              />
            </View>
          ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  spotlightEmerald: {
    position: 'absolute',
    top: -120,
    left: -90,
    width: 360,
    height: 360,
    borderRadius: 999,
    transform: [{ scaleX: 1.25 }],
  },
  spotlightCyan: {
    position: 'absolute',
    top: 90,
    right: -110,
    width: 320,
    height: 320,
    borderRadius: 999,
  },
  vLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
  },
  hLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
  },
  candleWrap: {
    position: 'absolute',
    width: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wick: {
    width: 1.5,
  },
  body: {
    position: 'absolute',
    width: 12,
  },
});
