/**
 * WaterAlertBanner.js - Dải cảnh báo đỏ hiển thị nổi bật trên màn hình chính
 * ngay khi mực nước bồn <= 15% (kích hoạt khóa an toàn ngắt máy bơm).
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GARDEN_LIMITS } from '../constants/mqttConfig';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../constants/theme';

export default function WaterAlertBanner({ waterLevel, visible }) {
  if (!visible) {
    return null;
  }

  return (
    <View style={[styles.banner, SHADOWS.card]}>
      <View style={styles.iconBox}>
        <Ionicons name="warning" size={20} color="#FFFFFF" />
      </View>
      <View style={styles.textWrap}>
        <Text style={styles.title}>
          Khóa an toàn máy bơm ({waterLevel}% ≤ {GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT}%)
        </Text>
        <Text style={styles.desc}>
          Bồn nước sắp cạn. Hệ thống đã tự động ngắt bơm và khóa thao tác bật ở cả chế độ Tự động &amp; Thủ công để bảo vệ thiết bị.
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
    borderWidth: 1.5,
    borderColor: '#FCA5A5',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: COLORS.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: {
    flex: 1,
  },
  title: {
    color: '#991B1B',
    fontSize: 13.5,
    fontWeight: '800',
    marginBottom: 3,
  },
  desc: {
    color: '#7F1D1D',
    fontSize: 12,
    lineHeight: 17,
  },
});
