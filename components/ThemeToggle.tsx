import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '../app/_layout';

export function ThemeToggle() {
  const { colorScheme, theme, setThemeChoice } = useAppTheme();

  return (
    <View style={styles.row}>
      <Text style={[styles.label, { color: theme.textSecondary }]}>Theme</Text>
      <View
        style={[
          styles.pills,
          { backgroundColor: theme.bgCardElevated, borderColor: theme.border },
        ]}
      >
        <Pressable
          onPress={() => setThemeChoice('light')}
          style={[
            styles.pill,
            colorScheme === 'light' && { backgroundColor: theme.emerald },
          ]}
        >
          <Text
            style={[
              styles.pillText,
              { color: colorScheme === 'light' ? theme.onAccent : theme.textSecondary },
            ]}
          >
            Light
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setThemeChoice('dark')}
          style={[
            styles.pill,
            colorScheme === 'dark' && { backgroundColor: theme.emerald },
          ]}
        >
          <Text
            style={[
              styles.pillText,
              { color: colorScheme === 'dark' ? theme.onAccent : theme.textSecondary },
            ]}
          >
            Dark
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  pills: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 999,
    padding: 2,
    gap: 4,
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
