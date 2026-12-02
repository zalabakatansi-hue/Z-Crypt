import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Theme } from '../constants/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: Theme.bg }}>
      <SafeAreaProvider>
        <StatusBar style="light" backgroundColor={Theme.bg} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: Theme.bg },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="buy" />
          <Stack.Screen name="offramp" />
          <Stack.Screen name="receive" />
          <Stack.Screen name="send" />
          <Stack.Screen name="kyc" />
          <Stack.Screen name="transactions" />
          <Stack.Screen name="legal" />
        </Stack>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
