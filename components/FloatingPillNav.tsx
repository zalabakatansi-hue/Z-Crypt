// File: components/FloatingPillNav.tsx
import React from 'react';
import { View, TouchableOpacity, Text, StyleSheet } from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppTheme } from '../constants/theme';

interface FloatingPillNavProps extends BottomTabBarProps {
  theme: AppTheme;
}

export function FloatingPillNav({
  state,
  descriptors,
  navigation,
  theme,
}: FloatingPillNavProps) {
  const insets = useSafeAreaInsets();

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.outer,
        { paddingBottom: Math.max(insets.bottom, 12) },
      ]}
    >
      <View
        style={[
          styles.pillShell,
          {
            backgroundColor: theme.headerBg,
            borderColor: theme.borderStrong,
          },
        ]}
      >
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const { options } = descriptors[route.key];
          const label =
            typeof options.tabBarLabel === 'string'
              ? options.tabBarLabel
              : options.title ?? route.name;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };

          const color = isFocused ? theme.emerald : theme.textMuted;

          return (
            <TouchableOpacity
              key={route.key}
              onPress={onPress}
              activeOpacity={0.85}
              style={[
                styles.item,
                isFocused && {
                  backgroundColor: theme.spotlightEmerald,
                  borderColor: theme.emerald,
                  borderWidth: 1,
                },
              ]}
            >
              {options.tabBarIcon?.({
                focused: isFocused,
                color,
                size: 18,
              })}
              <Text
                numberOfLines={1}
                style={[
                  styles.label,
                  { color, fontWeight: isFocused ? '800' : '600' },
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
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  pillShell: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 6,
    borderRadius: 999,
    borderWidth: 1,
    elevation: 12,
  },
  item: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 999,
  },
  label: {
    fontSize: 11,
    letterSpacing: 0.1,
  },
});
