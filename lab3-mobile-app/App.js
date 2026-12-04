import React, { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS, RADIUS } from './src/constants/theme';
import { mqttClientService } from './src/services/MqttClientService';
import EventPopupModal from './src/components/EventPopupModal';
import HomeScreen from './src/screens/HomeScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import ConnectionScreen from './src/screens/ConnectionScreen';

const Tab = createBottomTabNavigator();

const TAB_ICONS = {
  Home: ['leaf', 'leaf-outline'],
  Settings: ['sliders', 'options-outline'],
  Connection: ['pulse', 'pulse-outline'],
};

export default function App() {
  const [activeEvent, setActiveEvent] = useState(null);

  useEffect(() => {
    mqttClientService.connect();
    const unsub = mqttClientService.subscribe((nextState) => {
      setActiveEvent(nextState.activeEvent);
    });
    return () => {
      unsub();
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
            tabBarActiveTintColor: COLORS.mint,
            tabBarInactiveTintColor: COLORS.textOnDarkMuted,
            tabBarStyle: {
              position: 'absolute',
              left: 14,
              right: 14,
              bottom: 12,
              height: 64,
              borderRadius: RADIUS.xl,
              backgroundColor: COLORS.canopy,
              borderTopWidth: 0,
              paddingBottom: 8,
              paddingTop: 8,
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 8 },
              shadowOpacity: 0.22,
              shadowRadius: 16,
              elevation: 10,
            },
            tabBarLabelStyle: {
              fontSize: 11.5,
              fontWeight: '700',
            },
            tabBarIcon: ({ focused, color, size }) => {
              const pair = TAB_ICONS[route.name] || ['ellipse', 'ellipse-outline'];
              const iconName =
                route.name === 'Settings'
                  ? focused
                    ? 'options'
                    : 'options-outline'
                  : focused
                  ? pair[0]
                  : pair[1];
              return <Ionicons name={iconName} size={size} color={color} />;
            },
          })}
        >
          <Tab.Screen
            name="Home"
            component={HomeScreen}
            options={{ title: 'Vườn cây' }}
          />
          <Tab.Screen
            name="Settings"
            component={SettingsScreen}
            options={{ title: 'Ngưỡng' }}
          />
          <Tab.Screen
            name="Connection"
            component={ConnectionScreen}
            options={{ title: 'Hệ thống' }}
          />
        </Tab.Navigator>

        <EventPopupModal
          event={activeEvent}
          onClose={() => mqttClientService.dismissEvent()}
        />
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
