/**
 * EventPopupModal.js - Hộp thoại thông báo nổi (Popup) toàn cục.
 * Tự động xuất hiện khi có cảnh báo cạn nước (<= 15%), đổi trạng thái Bơm/Đèn/Mái che
 * hoặc cảnh báo độ ẩm không khí bất thường; tự đóng sau 4,5 giây hoặc khi bấm "Đã hiểu".
 */
import React, { useEffect } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../constants/theme';

const TYPE_STYLE = {
  danger: { accent: COLORS.danger, bg: COLORS.dangerBg },
  warning: { accent: COLORS.warning, bg: COLORS.warningBg },
  info: { accent: COLORS.water, bg: '#DBEAFE' },
  success: { accent: COLORS.primary, bg: COLORS.primaryLight },
};

export default function EventPopupModal({ event, onClose }) {
  useEffect(() => {
    if (!event) return undefined;
    const timer = setTimeout(() => {
      onClose();
    }, 4500);
    return () => clearTimeout(timer);
  }, [event, onClose]);

  if (!event) return null;

  const palette = TYPE_STYLE[event.type] || TYPE_STYLE.info;

  return (
    <Modal
      visible={Boolean(event)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={[styles.card, SHADOWS.hero]}>
          <View style={[styles.topStrip, { backgroundColor: palette.accent }]} />

          <View style={styles.body}>
            <View style={styles.topRow}>
              <View style={[styles.iconCircle, { backgroundColor: palette.bg }]}>
                <Ionicons
                  name={event.icon || 'notifications'}
                  size={26}
                  color={palette.accent}
                />
              </View>

              <View style={styles.metaCol}>
                <View style={styles.sourcePill}>
                  <Text style={styles.sourceText}>{event.source}</Text>
                </View>
                <Text style={styles.timeText}>{event.time}</Text>
              </View>
            </View>

            <Text style={styles.title}>{event.title}</Text>
            <Text style={styles.message}>{event.message}</Text>

            <TouchableOpacity
              style={[styles.closeBtn, { backgroundColor: palette.accent }]}
              onPress={onClose}
              activeOpacity={0.85}
            >
              <Text style={styles.closeBtnText}>Đã hiểu</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(11, 43, 32, 0.52)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  topStrip: {
    height: 6,
    width: '100%',
  },
  body: {
    padding: SPACING.lg,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  iconCircle: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaCol: {
    alignItems: 'flex-end',
  },
  sourcePill: {
    backgroundColor: COLORS.surfaceMuted,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  sourceText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  timeText: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 4,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  message: {
    fontSize: 13.5,
    color: COLORS.textSecondary,
    lineHeight: 20,
    marginBottom: SPACING.lg,
  },
  closeBtn: {
    paddingVertical: 13,
    borderRadius: RADIUS.md,
    alignItems: 'center',
  },
  closeBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});
