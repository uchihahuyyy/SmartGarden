import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from './src/constants/theme';
import { mqttClientService } from './src/services/MqttClientService';
import HomeScreen from './src/screens/HomeScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import ConnectionScreen from './src/screens/ConnectionScreen';

const Tab = createBottomTabNavigator();

const TAB_ICONS = {
  Home: ['leaf', 'leaf-outline'],
  Settings: ['options', 'options-outline'],
  Connection: ['pulse', 'pulse-outline'],
};

export default function App() {
  useEffect(() => {
    mqttClientService.connect();
    return () => {
      mqttClientService.disconnect();
    };
  }, []);

  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <StatusBar style="dark" />
        <Tab.Navigator
          screenOptions={({ route }) => ({
            headerShown: false,
            tabBarActiveTintColor: COLORS.primary,
            tabBarInactiveTintColor: COLORS.textMuted,
            tabBarStyle: {
              backgroundColor: COLORS.surface,
              borderTopColor: COLORS.border,
              height: 62,
              paddingBottom: 8,
              paddingTop: 6,
            },
            tabBarLabelStyle: {
              fontSize: 12,
              fontWeight: '700',
            },
            tabBarIcon: ({ focused, color, size }) => {
              const pair = TAB_ICONS[route.name] || ['ellipse', 'ellipse-outline'];
              return (
                <Ionicons
                  name={focused ? pair[0] : pair[1]}
                  size={size}
                  color={color}
                />
              );
            },
          })}
        >
          <Tab.Screen
            name="Home"
            component={HomeScreen}
            options={{ title: 'Trang chủ' }}
          />
          <Tab.Screen
            name="Settings"
            component={SettingsScreen}
            options={{ title: 'Cài đặt' }}
          />
          <Tab.Screen
            name="Connection"
            component={ConnectionScreen}
            options={{ title: 'Kết nối' }}
          />
        </Tab.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
