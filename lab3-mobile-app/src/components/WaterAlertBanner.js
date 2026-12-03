import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GARDEN_LIMITS } from '../constants/mqttConfig';
import { COLORS, RADIUS, SPACING } from '../constants/theme';

export default function WaterAlertBanner({ waterLevel, visible }) {
  if (!visible) {
    return null;
  }

  return (
    <View style={styles.banner}>
      <Ionicons name="warning" size={22} color={COLORS.danger} />
      <View style={styles.textWrap}>
        <Text style={styles.title}>
          KHÓA AN TOÀN BƠM ({waterLevel}% ≤ {GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT}%)
        </Text>
        <Text style={styles.desc}>
          Bồn nước sắp cạn. ActuatorManager đã tự động ngắt Relay và khóa bật bơm ở cả AUTO & MANUAL.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    backgroundColor: COLORS.dangerBg,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  textWrap: {
    flex: 1,
  },
  title: {
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 2,
  },
  desc: {
    color: '#991B1B',
    fontSize: 12,
    lineHeight: 17,
  },
});
