/**
 * SensorCard.js - Thẻ hiển thị 1 thông số cảm biến tái sử dụng (Nhiệt độ, Độ ẩm đất, Mực nước,
 * Độ ẩm không khí, Ánh sáng) gồm biểu tượng, giá trị số, nhãn trạng thái và thanh đo kèm vạch ngưỡng.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../constants/theme';

export default function SensorCard({
  iconName,
  iconColor,
  label,
  value,
  unit,
  badgeText,
  badgeType = 'normal',
  progressPercent = null, // 0..100 cho thanh do truc quan
  markerPercent = null,   // vach nguong tham chieu tren thanh do
  fullWidth = false,
}) {
  const displayValue =
    value === null || value === undefined ? '--' : String(value);

  const badgeColors = {
    normal: { bg: COLORS.successBg, text: COLORS.success },
    warning: { bg: COLORS.warningBg, text: COLORS.warning },
    danger: { bg: COLORS.dangerBg, text: COLORS.danger },
    info: { bg: COLORS.infoBg, text: COLORS.info },
  }[badgeType] || { bg: COLORS.surfaceMuted, text: COLORS.textSecondary };

  const clampedProgress =
    progressPercent === null || progressPercent === undefined
      ? 0
      : Math.max(0, Math.min(100, progressPercent));

  const isAlert = badgeType === 'danger';

  return (
    <View
      style={[
        styles.card,
        SHADOWS.card,
        fullWidth && styles.cardFull,
        isAlert && styles.cardDanger,
      ]}
    >
      <View style={styles.topRow}>
        <View
          style={[
            styles.iconBox,
            { backgroundColor: `${iconColor}18`, borderColor: `${iconColor}30` },
          ]}
        >
          <Ionicons name={iconName} size={19} color={iconColor} />
        </View>
        {badgeText ? (
          <View style={[styles.badge, { backgroundColor: badgeColors.bg }]}>
            <Text
              style={[styles.badgeText, { color: badgeColors.text }]}
              numberOfLines={1}
            >
              {badgeText}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={fullWidth ? styles.fullRow : null}>
        <View style={fullWidth ? styles.fullLeft : null}>
          <Text style={styles.label}>{label}</Text>
          <View style={styles.valueRow}>
            <Text
              style={[
                styles.value,
                isAlert && { color: COLORS.danger },
              ]}
            >
              {displayValue}
            </Text>
            <Text style={styles.unit}>{unit}</Text>
          </View>
        </View>

        {progressPercent !== null ? (
          <View style={[styles.barWrap, fullWidth && styles.barWrapFull]}>
            <View style={styles.barTrack}>
              <View
                style={[
                  styles.barFill,
                  { width: `${clampedProgress}%`, backgroundColor: iconColor },
                ]}
              />
              {markerPercent !== null ? (
                <View
                  style={[
                    styles.markerTick,
                    { left: `${Math.max(1, Math.min(97, markerPercent))}%` },
                  ]}
                />
              ) : null}
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '48.4%',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.sm,
  },
  cardFull: {
    width: '100%',
  },
  cardDanger: {
    borderColor: '#FCA5A5',
    backgroundColor: '#FFFDFD',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: SPACING.sm,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    maxWidth: '68%',
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  fullRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  fullLeft: {
    minWidth: 112,
  },
  label: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 3,
    gap: 3,
  },
  value: {
    fontSize: 27,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
  },
  unit: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  barWrap: {
    marginTop: SPACING.sm,
  },
  barWrapFull: {
    flex: 1,
    marginTop: 0,
  },
  barTrack: {
    height: 8,
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADIUS.pill,
    overflow: 'visible',
    position: 'relative',
  },
  barFill: {
    height: '100%',
    borderRadius: RADIUS.pill,
  },
  markerTick: {
    position: 'absolute',
    top: -3,
    width: 4,
    height: 14,
    borderRadius: 2,
    backgroundColor: COLORS.canopy,
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
});
