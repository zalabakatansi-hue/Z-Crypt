import { Stack } from 'expo-router';
import { Theme } from '../constants/theme';

export default function RootLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: Theme.bg },
      }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="offramp" />
      <Stack.Screen name="receive" />
      <Stack.Screen name="kyc" />
    </Stack>
  );
}
