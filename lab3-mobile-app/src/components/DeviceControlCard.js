import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../constants/theme';

export default function DeviceControlCard({
  iconName,
  title,
  subtitle,
  stateLabel,
  isActive,
  isInteractive = true,
  disabled = false,
  disabledReason,
  onToggle,
}) {
  return (
    <View style={[styles.card, disabled && styles.cardDisabled]}>
      <View style={styles.leftRow}>
        <View
          style={[
            styles.iconWrap,
            { backgroundColor: isActive ? COLORS.primaryLight : COLORS.surfaceMuted },
          ]}
        >
          <Ionicons
            name={iconName}
            size={22}
            color={isActive ? COLORS.primary : COLORS.textMuted}
          />
        </View>

        <View style={styles.infoWrap}>
          <View style={styles.titleRow}>
            <Text style={styles.title}>{title}</Text>
            <View
              style={[
                styles.statePill,
                { backgroundColor: isActive ? COLORS.successBg : COLORS.surfaceMuted },
              ]}
            >
              <Text
                style={[
                  styles.stateText,
                  { color: isActive ? COLORS.success : COLORS.textSecondary },
                ]}
              >
                {stateLabel}
              </Text>
            </View>
          </View>

          <Text style={styles.subtitle}>{subtitle}</Text>
          {disabledReason ? (
            <Text style={styles.reasonText}>{disabledReason}</Text>
          ) : null}
        </View>
      </View>

      {isInteractive ? (
        <Switch
          value={isActive}
          onValueChange={onToggle}
          disabled={disabled}
          trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
          thumbColor={isActive ? COLORS.primary : '#F8FAFC'}
        />
      ) : (
        <View style={styles.autoTag}>
          <Text style={styles.autoTagText}>TỰ ĐỘNG</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.sm,
  },
  cardDisabled: {
    opacity: 0.72,
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: SPACING.md,
    paddingRight: SPACING.sm,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoWrap: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    flexWrap: 'wrap',
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  statePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  stateText: {
    fontSize: 11,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 3,
  },
  reasonText: {
    fontSize: 11,
    color: COLORS.danger,
    fontWeight: '600',
    marginTop: 4,
  },
  autoTag: {
    backgroundColor: COLORS.infoBg,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  autoTagText: {
    color: COLORS.info,
    fontSize: 11,
    fontWeight: '800',
  },
});
