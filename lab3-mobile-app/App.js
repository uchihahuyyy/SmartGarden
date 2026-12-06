import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS, LAYOUT, RADIUS, SHADOWS } from './src/constants/theme';
import { mqttClientService } from './src/services/MqttClientService';
import EventPopupModal from './src/components/EventPopupModal';
import HomeScreen from './src/screens/HomeScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import ConnectionScreen from './src/screens/ConnectionScreen';

const Tab = createBottomTabNavigator();

const VALID_TAB_ICONS = {
  Home: ['leaf', 'leaf-outline'],
  Settings: ['options', 'options-outline'],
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
      <View style={styles.rootShell}>
        <NavigationContainer>
          <StatusBar style="dark" />
          <Tab.Navigator
            screenOptions={({ route }) => ({
              headerShown: false,
              sceneStyle: { backgroundColor: COLORS.background },
              tabBarActiveTintColor: COLORS.mintBright,
              tabBarInactiveTintColor: COLORS.textOnDarkMuted,
              tabBarStyle: [
                styles.tabBar,
                SHADOWS.floatingBar,
              ],
              tabBarItemStyle: {
                justifyContent: 'center',
                paddingVertical: 2,
              },
              tabBarIconStyle: {
                width: 38,
                height: 28,
              },
              tabBarLabelStyle: {
                fontSize: 11.5,
                fontWeight: '700',
                lineHeight: 16,
                marginTop: 2,
              },
              tabBarIcon: ({ focused, color }) => {
                const pair =
                  VALID_TAB_ICONS[route.name] || ['ellipse', 'ellipse-outline'];
                const iconName = focused ? pair[0] : pair[1];
                return (
                  <View
                    style={[
                      styles.iconPill,
                      focused && styles.iconPillActive,
                    ]}
                  >
                    <Ionicons name={iconName} size={20} color={color} />
                  </View>
                );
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
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  rootShell: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  tabBar: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 12,
    height: 70,
    borderRadius: RADIUS.xl,
    backgroundColor: COLORS.canopy,
    borderTopWidth: 0,
    borderWidth: 1,
    borderColor: COLORS.canopyBorder,
    paddingBottom: 4,
    paddingTop: 4,
    ...(Platform.OS === 'web'
      ? {
          maxWidth: LAYOUT.maxWidth - 28,
          marginLeft: 'auto',
          marginRight: 'auto',
        }
      : {}),
  },
  iconPill: {
    width: 38,
    height: 28,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPillActive: {
    backgroundColor: 'rgba(110, 231, 183, 0.16)',
  },
});
