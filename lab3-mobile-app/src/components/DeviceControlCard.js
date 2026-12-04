import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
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
    <View
      style={[
        styles.card,
        isActive && styles.cardActive,
        disabled && styles.cardDisabled,
      ]}
    >
      <View style={styles.leftRow}>
        <View
          style={[
            styles.iconWrap,
            {
              backgroundColor: isActive ? COLORS.canopy : COLORS.surfaceMuted,
            },
          ]}
        >
          <Ionicons
            name={iconName}
            size={21}
            color={isActive ? COLORS.mint : COLORS.textMuted}
          />
        </View>

        <View style={styles.infoWrap}>
          <View style={styles.titleRow}>
            <Text style={styles.title}>{title}</Text>
            <View
              style={[
                styles.statePill,
                {
                  backgroundColor: isActive
                    ? COLORS.successBg
                    : COLORS.surfaceMuted,
                },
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
        <TouchableOpacity
          onPress={() => onToggle(!isActive)}
          disabled={disabled}
          activeOpacity={0.8}
          style={[
            styles.actionPill,
            isActive ? styles.actionPillOn : styles.actionPillOff,
            disabled && styles.actionPillDisabled,
          ]}
        >
          <Ionicons
            name="power"
            size={15}
            color={isActive ? '#FFFFFF' : COLORS.textPrimary}
          />
          <Text
            style={[
              styles.actionPillText,
              { color: isActive ? '#FFFFFF' : COLORS.textPrimary },
            ]}
          >
            {isActive ? 'TẮT' : 'BẬT'}
          </Text>
        </TouchableOpacity>
      ) : (
        <View style={styles.autoTag}>
          <Ionicons name="sparkles" size={11} color={COLORS.info} />
          <Text style={styles.autoTagText}>AUTO</Text>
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
  cardActive: {
    borderColor: '#A7D7C0',
    backgroundColor: '#F3FAF6',
  },
  cardDisabled: {
    opacity: 0.78,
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
    fontSize: 10.5,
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
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  actionPillOn: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  actionPillOff: {
    backgroundColor: COLORS.surfaceMuted,
    borderColor: COLORS.border,
  },
  actionPillDisabled: {
    opacity: 0.45,
  },
  actionPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  autoTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.infoBg,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  autoTagText: {
    color: COLORS.info,
    fontSize: 11,
    fontWeight: '800',
  },
});
