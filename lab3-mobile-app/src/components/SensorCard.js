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
  badgeType = 'normal', // 'normal' | 'warning' | 'danger' | 'info'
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

  return (
    <View style={[styles.card, fullWidth && styles.cardFull]}>
      <View style={styles.topRow}>
        <View style={[styles.iconBox, { backgroundColor: `${iconColor}18` }]}>
          <Ionicons name={iconName} size={20} color={iconColor} />
        </View>
        {badgeText ? (
          <View style={[styles.badge, { backgroundColor: badgeColors.bg }]}>
            <Text style={[styles.badgeText, { color: badgeColors.text }]}>
              {badgeText}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={fullWidth ? styles.fullBottomRow : null}>
        <Text style={styles.label}>{label}</Text>
        <View style={styles.valueRow}>
          <Text style={styles.value}>{displayValue}</Text>
          <Text style={styles.unit}>{unit}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '48.5%',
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
  fullBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.md,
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
  label: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 4,
    gap: 3,
  },
  value: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  unit: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
});
