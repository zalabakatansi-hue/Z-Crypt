// File: app/(tabs)/_layout.tsx
import React, { useMemo } from 'react';
import { Tabs } from 'expo-router';
import { Wallet, TrendingUp, ArrowLeftRight, User } from 'lucide-react-native';
import { useAppTheme } from '../_layout';
import { useAuth } from '../../services/authContext';
import { FloatingPillNav } from '../../components/FloatingPillNav';

export default function TabLayout() {
  const { isAuthenticated } = useAuth();
  const { theme } = useAppTheme();

  const sceneContainerStyle = useMemo(
    () => ({ backgroundColor: theme.bg }),
    [theme.bg]
  );

  return (
    <Tabs
      tabBar={(props) => (
        <FloatingPillNav theme={theme} visible={isAuthenticated} {...props} />
      )}
      screenOptions={{
        headerShown: false,
        sceneContainerStyle,
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: theme.neonGreen,
        tabBarInactiveTintColor: theme.textSecondary,
        tabBarStyle: isAuthenticated
          ? {
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: 84,
              backgroundColor: 'transparent',
              borderTopWidth: 0,
              elevation: 0,
              zIndex: 50,
            }
          : { display: 'none' as const },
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
