import React from 'react';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Wallet, TrendingUp, ArrowLeftRight, User } from 'lucide-react-native';
import { Theme } from '../../constants/theme';
import { useAuth } from '../../services/authContext';

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const { isAuthenticated } = useAuth();
  const bottomPad = Math.max(insets.bottom, 6);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Theme.neonGreen,
        tabBarInactiveTintColor: Theme.textSecondary,
        tabBarStyle: isAuthenticated
          ? {
              backgroundColor: Theme.card,
              borderTopColor: Theme.border,
              borderTopWidth: 1,
              height: 54 + bottomPad,
              paddingBottom: bottomPad,
              paddingTop: 5,
            }
          : { display: 'none' },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Wallet',
          tabBarIcon: ({ color, size }) => <Wallet size={size ?? 20} color={color} />,
        }}
      />
      <Tabs.Screen
        name="markets"
        options={{
          title: 'Markets',
          tabBarIcon: ({ color, size }) => <TrendingUp size={size ?? 20} color={color} />,
        }}
      />
      <Tabs.Screen
        name="two"
        options={{
          title: 'Swap',
          tabBarIcon: ({ color, size }) => <ArrowLeftRight size={size ?? 20} color={color} />,
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: 'Account',
          tabBarIcon: ({ color, size }) => <User size={size ?? 20} color={color} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          href: null,
          title: 'Profile',
        }}
      />
    </Tabs>
  );
}
