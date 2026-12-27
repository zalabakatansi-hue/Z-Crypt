// File: components/FloatingPillNav.tsx
import React from 'react';
import { View, TouchableOpacity, Text, StyleSheet, Platform } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppTheme } from '../constants/theme';

interface FloatingPillNavProps extends Partial<BottomTabBarProps> {
  theme: AppTheme;
  visible?: boolean;
}

export function FloatingPillNav({
  state,
  descriptors,
  navigation,
  theme,
  visible = true,
}: FloatingPillNavProps) {
  const insets = useSafeAreaInsets();

  if (__DEV__) {
    console.log('[FloatingPillNav]', {
      visible,
      hasState: Boolean(state),
      routeCount: state?.routes?.length ?? 0,
      hasDescriptors: Boolean(descriptors),
      hasNavigation: Boolean(navigation),
    });
  }

  if (!state || !descriptors || !navigation) {
    return null;
  }

  const normalizedBg = (theme.bg || '').trim().toLowerCase();
  const isLight =
    normalizedBg.startsWith('#f') ||
    normalizedBg.startsWith('#e') ||
    normalizedBg.startsWith('rgb(24') ||
    normalizedBg.startsWith('rgb(25');

  const shellBg = isLight
    ? 'rgba(248, 252, 250, 0.98)'
    : 'rgba(9, 17, 27, 0.97)';

  const scrimBg = isLight
    ? 'rgba(244, 248, 246, 0.78)'
    : 'rgba(5, 9, 14, 0.74)';

  const visibleRoutes = state.routes
    .map((route, index) => ({ route, index }))
    .filter(({ route }) => {
      if (route.name === 'profile') return false;
      const options = descriptors[route.key]?.options as
        | (BottomTabBarProps['descriptors'][string]['options'] & {
            href?: string | null;
          })
        | undefined;
      return options?.href !== null;
    });

  if (visibleRoutes.length === 0) {
    return null;
  }

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.outer,
        {
          backgroundColor: scrimBg,
          paddingBottom: Math.max(insets.bottom, 12),
        },
      ]}
    >
      <View
        style={[
          styles.pillShell,
          {
            backgroundColor: shellBg,
            borderColor: theme.borderStrong,
          },
        ]}
      >
        {visibleRoutes.map(({ route, index }) => {
          const isFocused = state.index === index;
          const options = descriptors[route.key]?.options;
          const label =
            typeof options?.tabBarLabel === 'string'
              ? options.tabBarLabel
              : options?.title ?? route.name;

          const onPress = () => {
            const event =
              typeof navigation.emit === 'function'
                ? navigation.emit({
                    type: 'tabPress',
                    target: route.key,
                    canPreventDefault: true,
                  })
                : { defaultPrevented: false };

            if (!isFocused && !event?.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };

          const color = isFocused ? theme.neonGreen : theme.textSecondary;

          return (
            <TouchableOpacity
              key={route.key}
              onPress={onPress}
              activeOpacity={0.85}
              style={[
                styles.item,
                isFocused && {
                  backgroundColor: isLight
                    ? 'rgba(16, 185, 129, 0.14)'
                    : 'rgba(16, 185, 129, 0.18)',
                  borderColor: theme.neonGreen,
                  borderWidth: 1,
                },
              ]}
            >
              {options?.tabBarIcon?.({
                focused: isFocused,
                color,
                size: 19,
              })}
              <Text
                numberOfLines={1}
                style={[
                  styles.label,
                  { color, fontWeight: isFocused ? '800' : '700' },
                ]}
              >
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 999,
    elevation: 24,
    paddingTop: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  pillShell: {
    width: '100%',
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 6,
    borderRadius: 999,
    borderWidth: 1,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.14,
        shadowRadius: 18,
      },
      android: {
        elevation: 24,
      },
    }),
  },
  item: {
    flex: 1,
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  label: {
    fontSize: 12,
    letterSpacing: 0.1,
  },
});
