import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../constants/theme';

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

  return (
    <View style={[styles.card, fullWidth && styles.cardFull]}>
      <View style={styles.topRow}>
        <View style={[styles.iconBox, { backgroundColor: `${iconColor}1A` }]}>
          <Ionicons name={iconName} size={18} color={iconColor} />
        </View>
        {badgeText ? (
          <View style={[styles.badge, { backgroundColor: badgeColors.bg }]}>
            <Text style={[styles.badgeText, { color: badgeColors.text }]}>
              {badgeText}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={fullWidth ? styles.fullRow : null}>
        <View>
          <Text style={styles.label}>{label}</Text>
          <View style={styles.valueRow}>
            <Text style={styles.value}>{displayValue}</Text>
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
                    { left: `${Math.max(0, Math.min(98, markerPercent))}%` },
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
    width: '48.6%',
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
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  fullRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  label: {
    fontSize: 12,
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
    fontSize: 25,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: -0.5,
  },
  unit: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  barWrap: {
    marginTop: SPACING.sm,
  },
  barWrapFull: {
    flex: 1,
    marginTop: 0,
  },
  barTrack: {
    height: 7,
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
    top: -2,
    width: 2.5,
    height: 11,
    borderRadius: 2,
    backgroundColor: COLORS.textPrimary,
  },
});
