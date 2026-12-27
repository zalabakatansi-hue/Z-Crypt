// File: components/ZCryptSurface.tsx
import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ViewStyle } from 'react-native';
import { AppTheme } from '../constants/theme';
import { ZCRYPT_TYPE } from '../constants/typography';

interface GlassCardProps {
  theme: AppTheme;
  children: React.ReactNode;
  style?: ViewStyle;
}

export function GlassCard({ theme, children, style }: GlassCardProps) {
  const styles = useMemo(() => createStyles(theme), [theme]);
  return <View style={[styles.glassCard, style]}>{children}</View>;
}

interface PillBadgeProps {
  theme: AppTheme;
  label: string;
  tone?: 'emerald' | 'cyan';
}

export function PillBadge({ theme, label, tone = 'emerald' }: PillBadgeProps) {
  const isCyan = tone === 'cyan';
  return (
    <View
      style={[
        stylesBase.pill,
        {
          backgroundColor: isCyan ? 'rgba(34, 211, 238, 0.12)' : theme.badgeBg,
          borderColor: isCyan ? 'rgba(34, 211, 238, 0.35)' : theme.badgeBorder,
        },
      ]}
    >
      <View
        style={[
          stylesBase.dot,
          { backgroundColor: isCyan ? theme.neonCyan : theme.neonBright },
        ]}
      />
      <Text
        style={[
          ZCRYPT_TYPE.microLabel,
          { color: isCyan ? theme.neonCyan : theme.neonGreen },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

interface QuickAction {
  key: string;
  label: string;
  primary?: boolean;
  onPress: () => void;
}

export function QuickActionGrid({
  theme,
  actions,
}: {
  theme: AppTheme;
  actions: readonly QuickAction[];
}) {
  return (
    <View style={stylesBase.actionGrid}>
      {actions.map((action) => (
        <TouchableOpacity
          key={action.key}
          onPress={action.onPress}
          activeOpacity={0.85}
          style={[
            stylesBase.actionBtn,
            action.primary
              ? { backgroundColor: theme.neonGreen, borderColor: theme.neonBright }
              : { backgroundColor: theme.cardElevated, borderColor: theme.borderStrong },
          ]}
        >
          <Text
            style={[
              ZCRYPT_TYPE.caption,
              {
                color: action.primary ? theme.darkTextOnNeon : theme.textPrimary,
                fontWeight: '800',
              },
            ]}
          >
            {action.label}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function createStyles(t: AppTheme) {
  return StyleSheet.create({
    glassCard: {
      backgroundColor: t.card,
      borderColor: t.border,
      borderWidth: 1,
      borderRadius: 24,
      padding: 16,
    },
  });
}

const stylesBase = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 999,
  },
  actionGrid: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  actionBtn: {
    flex: 1,
    paddingVertical: 11,
    paddingHorizontal: 6,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
