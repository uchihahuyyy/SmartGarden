import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../constants/theme';

const BROKER_STATUS_MAP = {
  connected: {
    label: 'Đã kết nối EMQX Cloud (WSS)',
    bg: COLORS.successBg,
    color: COLORS.success,
    icon: 'cloud-done-outline',
  },
  connecting: {
    label: 'Đang kết nối MQTT Broker...',
    bg: COLORS.warningBg,
    color: COLORS.warning,
    icon: 'sync-outline',
  },
  reconnecting: {
    label: 'Đang tự động kết nối lại...',
    bg: COLORS.warningBg,
    color: COLORS.warning,
    icon: 'refresh-circle-outline',
  },
  disconnected: {
    label: 'Mất kết nối Broker — Đã khóa điều khiển',
    bg: COLORS.dangerBg,
    color: COLORS.danger,
    icon: 'cloud-offline-outline',
  },
};

export default function ConnectionBanner({
  status,
  reconnectAttempts = 0,
  onReconnectPress,
}) {
  const cfg = BROKER_STATUS_MAP[status] || BROKER_STATUS_MAP.disconnected;

  return (
    <View style={[styles.container, { backgroundColor: cfg.bg }]}>
      <View style={styles.leftRow}>
        <Ionicons name={cfg.icon} size={19} color={cfg.color} />
        <View style={styles.textWrap}>
          <Text style={[styles.title, { color: cfg.color }]}>{cfg.label}</Text>
          {status === 'reconnecting' && reconnectAttempts > 0 ? (
            <Text style={[styles.subText, { color: cfg.color }]}>
              Lần thử kết nối lại: #{reconnectAttempts}
            </Text>
          ) : null}
        </View>
      </View>

      {status === 'disconnected' && onReconnectPress ? (
        <TouchableOpacity
          onPress={onReconnectPress}
          style={[styles.retryBtn, { backgroundColor: cfg.color }]}
          activeOpacity={0.8}
        >
          <Text style={styles.retryText}>Thử lại</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
    gap: SPACING.xs,
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: SPACING.sm,
  },
  textWrap: {
    flex: 1,
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
  },
  subText: {
    fontSize: 11,
    marginTop: 2,
  },
  retryBtn: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
