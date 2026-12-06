/**
 * DeviceControlCard.js - Thẻ điều khiển/giám sát thiết bị tái sử dụng (Máy bơm, Đèn quang hợp, Mái che).
 * Hỗ trợ nút gạt Bật/Tắt cho thiết bị tương tác hoặc nhãn "Tự động hoàn toàn" cho Mái che,
 * đồng thời hiển thị dòng giải thích rõ lý do khi nút bị khóa (mất mạng, đang AUTO, hoặc cạn nước <= 15%).
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../constants/theme';

export default function DeviceControlCard({
  iconName,
  accentColor = COLORS.primary,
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
        SHADOWS.card,
        isActive && styles.cardActive,
        disabled && !isActive && styles.cardMuted,
      ]}
    >
      <View style={styles.topSection}>
        <View style={styles.leftRow}>
          <View
            style={[
              styles.iconWrap,
              isActive
                ? { backgroundColor: COLORS.canopy, borderColor: COLORS.canopyBorder }
                : {
                    backgroundColor: `${accentColor}14`,
                    borderColor: `${accentColor}28`,
                  },
            ]}
          >
            <Ionicons
              name={iconName}
              size={22}
              color={isActive ? COLORS.mintBright : accentColor}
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
                <View
                  style={[
                    styles.stateDot,
                    {
                      backgroundColor: isActive
                        ? COLORS.success
                        : COLORS.textMuted,
                    },
                  ]}
                />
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
          </View>
        </View>

        {isInteractive ? (
          <TouchableOpacity
            onPress={() => onToggle(!isActive)}
            disabled={disabled}
            activeOpacity={0.82}
            style={[
              styles.actionPill,
              isActive ? styles.actionPillOn : styles.actionPillOff,
              disabled && styles.actionPillDisabled,
            ]}
          >
            <Ionicons
              name={disabled ? 'lock-closed-outline' : 'power'}
              size={15}
              color={
                disabled
                  ? COLORS.textMuted
                  : isActive
                  ? '#FFFFFF'
                  : COLORS.canopy
              }
            />
            <Text
              style={[
                styles.actionPillText,
                {
                  color: disabled
                    ? COLORS.textMuted
                    : isActive
                    ? '#FFFFFF'
                    : COLORS.canopy,
                },
              ]}
            >
              {isActive ? 'TẮT' : 'BẬT'}
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.autoTag}>
            <Ionicons name="sparkles" size={12} color={COLORS.info} />
            <Text style={styles.autoTagText}>TỰ ĐỘNG</Text>
          </View>
        )}
      </View>

      {disabledReason ? (
        <View
          style={[
            styles.reasonPill,
            disabledReason.includes('an toàn') || disabledReason.includes('mất kết nối')
              ? styles.reasonPillDanger
              : styles.reasonPillInfo,
          ]}
        >
          <Ionicons
            name={
              disabledReason.includes('an toàn') || disabledReason.includes('mất kết nối')
                ? 'shield-outline'
                : 'information-circle-outline'
            }
            size={14}
            color={
              disabledReason.includes('an toàn') || disabledReason.includes('mất kết nối')
                ? COLORS.danger
                : COLORS.textSecondary
            }
          />
          <Text
            style={[
              styles.reasonText,
              disabledReason.includes('an toàn') || disabledReason.includes('mất kết nối')
                ? { color: COLORS.danger }
                : { color: COLORS.textSecondary },
            ]}
          >
            {disabledReason}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.sm,
  },
  cardActive: {
    borderColor: COLORS.primaryBorder,
    backgroundColor: '#F3FBF6',
  },
  cardMuted: {
    backgroundColor: '#FAFBF9',
  },
  topSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: SPACING.md,
  },
  iconWrap: {
    width: 46,
    height: 46,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoWrap: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexWrap: 'wrap',
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  statePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  stateDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  stateText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 3,
    lineHeight: 17,
  },
  reasonPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: SPACING.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
  },
  reasonPillInfo: {
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  reasonPillDanger: {
    backgroundColor: COLORS.dangerBg,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  reasonText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 16,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  actionPillOn: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  actionPillOff: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primaryBorder,
  },
  actionPillDisabled: {
    backgroundColor: COLORS.surfaceMuted,
    borderColor: COLORS.border,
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
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  autoTagText: {
    color: COLORS.info,
    fontSize: 10.5,
    fontWeight: '800',
  },
});
