import { Tabs } from 'expo-router';
import { Wallet, Repeat } from 'lucide-react-native';
import { Theme } from '../../constants/theme';

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: Theme.card,
          borderTopColor: Theme.border,
          height: 62,
          paddingBottom: 8,
        },
        tabBarActiveTintColor: Theme.neonGreen,
        tabBarInactiveTintColor: Theme.textSecondary,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Wallet',
          tabBarIcon: ({ color, size }) => <Wallet color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="two"
        options={{
          title: 'Swap',
          tabBarIcon: ({ color, size }) => <Repeat color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}
