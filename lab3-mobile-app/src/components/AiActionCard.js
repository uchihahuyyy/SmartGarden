/**
 * AiActionCard.js - Thẻ hành động an toàn (Confirm-before-Execute) do AI Copilot đề xuất.
 * Hiển thị rõ danh sách Tool phần cứng/cấu hình sắp thực thi, cho phép Admin bấm
 * "Thực thi ngay" hoặc "Hủy bỏ" và theo dõi kết quả từng bước sau khi gửi lệnh.
 */
import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../constants/theme';

const TOOL_ICON = {
  quick_run_device: 'water-outline',
  stop_active_runs: 'stop-circle-outline',
  create_schedule: 'calendar-outline',
  toggle_schedule: 'alarm-outline',
  delete_schedule: 'trash-outline',
  apply_crop_profile: 'leaf-outline',
  update_soil_threshold: 'options-outline',
};

const STATUS_META = {
  pending: {
    label: 'Chờ xác nhận',
    bg: COLORS.warningBg,
    color: COLORS.warning,
  },
  executed: {
    label: 'Đã thực thi',
    bg: COLORS.successBg,
    color: COLORS.success,
  },
  cancelled: {
    label: 'Đã hủy bỏ',
    bg: COLORS.surfaceMuted,
    color: COLORS.textMuted,
  },
  expired: {
    label: 'Đã quá hạn',
    bg: COLORS.dangerBg,
    color: COLORS.danger,
  },
};

export default function AiActionCard({
  pendingAction,
  isAdmin,
  busyToken,
  onExecute,
  onCancel,
}) {
  if (!pendingAction || !Array.isArray(pendingAction.actions)) {
    return null;
  }

  const meta = STATUS_META[pendingAction.status] || STATUS_META.pending;
  const isBusy = busyToken === pendingAction.token;
  const isPending = pendingAction.status === 'pending';

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Ionicons name="flash-outline" size={14} color={COLORS.primary} />
          <Text style={styles.title}>Hành động AI đề xuất</Text>
        </View>
        <View style={[styles.statusBadge, { backgroundColor: meta.bg }]}>
          <Text style={[styles.statusText, { color: meta.color }]}>
            {meta.label}
          </Text>
        </View>
      </View>

      {pendingAction.actions.map((act, idx) => {
        const iconName = TOOL_ICON[act.tool] || 'construct-outline';
        const stepResult = pendingAction.results?.[idx] || null;
        return (
          <View key={`${pendingAction.token}_${idx}`} style={styles.stepRow}>
            <View style={styles.stepIconBox}>
              <Ionicons name={iconName} size={14} color={COLORS.canopy} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.stepSummary}>{act.summary}</Text>
              {stepResult ? (
                <Text
                  style={[
                    styles.stepResultText,
                    { color: stepResult.ok ? COLORS.success : COLORS.danger },
                  ]}
                >
                  {stepResult.ok
                    ? `✓ ${stepResult.detail || 'Thành công'}`
                    : `⚠ ${stepResult.error || 'Bị chặn bởi quy tắc an toàn'}`}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}

      {isPending && isAdmin ? (
        <View style={styles.btnRow}>
          <TouchableOpacity
            style={styles.execBtn}
            onPress={() => onExecute(pendingAction.token)}
            disabled={isBusy}
            activeOpacity={0.85}
          >
            {isBusy ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="checkmark-circle" size={16} color="#FFFFFF" />
                <Text style={styles.execBtnText}>Thực thi ngay</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.cancelBtn}
            onPress={() => onCancel(pendingAction.token)}
            disabled={isBusy}
            activeOpacity={0.85}
          >
            <Ionicons name="close-circle-outline" size={16} color={COLORS.danger} />
            <Text style={styles.cancelBtnText}>Hủy</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 10,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    padding: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  title: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  statusText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  stepIconBox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepSummary: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
    lineHeight: 17,
  },
  stepResultText: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 3,
    lineHeight: 16,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  execBtn: {
    flex: 2,
    minHeight: 44,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.canopy,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  execBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  cancelBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    backgroundColor: COLORS.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  cancelBtnText: {
    color: COLORS.danger,
    fontSize: 12.5,
    fontWeight: '800',
  },
});
