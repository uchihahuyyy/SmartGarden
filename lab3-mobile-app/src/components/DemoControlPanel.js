/**
 * DemoControlPanel.js - Bảng điều khiển Chế độ Mô phỏng trên màn hình chính.
 * Cho phép chọn nhanh 5 kịch bản thời tiết hoặc bấm tăng/giảm từng cảm biến để kiểm chứng
 * ngay quy tắc tự động và khóa an toàn mà không cần thao tác trên phần cứng Wokwi.
 */
import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GARDEN_LIMITS } from '../constants/mqttConfig';
import { DEMO_SCENARIOS } from '../models/DemoSimulator';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../constants/theme';

export default function DemoControlPanel({
  telemetry,
  mode,
  soilThreshold,
  offThreshold,
  onAdjust,
  onSelectScenario,
  onSwitchAuto,
  onCloseDemo,
}) {
  const isManual = mode === 'MANUAL';

  const steppers = [
    {
      key: 'temperature',
      label: 'Nhiệt độ',
      valueText: `${(telemetry.temperature ?? 30).toFixed(1)}°C`,
      step: 1,
      icon: 'thermometer-outline',
      color: COLORS.temp,
      hint: `≥ ${GARDEN_LIMITS.ROOF_CLOSE_TEMP_C}°C đóng mái · ≤ ${GARDEN_LIMITS.ROOF_OPEN_TEMP_C}°C mở`,
    },
    {
      key: 'soil',
      label: 'Độ ẩm đất',
      valueText: `${telemetry.soil ?? 35}%`,
      step: 5,
      icon: 'leaf-outline',
      color: COLORS.soil,
      hint: `Tự động: bật bơm < ${soilThreshold}% · tắt ≥ ${offThreshold}%`,
    },
    {
      key: 'waterLevel',
      label: 'Mực nước bồn',
      valueText: `${telemetry.waterLevel ?? 25}%`,
      step: 5,
      icon: 'beaker-outline',
      color: COLORS.water,
      hint: `≤ ${GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT}% khóa an toàn & bật cảnh báo`,
    },
    {
      key: 'light',
      label: 'Ánh sáng',
      valueText: `${telemetry.light ?? 35}%`,
      step: 5,
      icon: 'sunny-outline',
      color: COLORS.light,
      hint: `Tự động: bật đèn < ${GARDEN_LIMITS.LIGHT_ON_THRESHOLD}% · tắt ≥ ${GARDEN_LIMITS.LIGHT_OFF_THRESHOLD}%`,
    },
    {
      key: 'humidity',
      label: 'Độ ẩm không khí',
      valueText: `${(telemetry.humidity ?? 65).toFixed(0)}%`,
      step: 10,
      icon: 'water-outline',
      color: COLORS.humidity,
      hint: '< 40% khô hanh · > 85% ẩm cao',
    },
  ];

  return (
    <View style={[styles.panel, SHADOWS.card]}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <View style={styles.badgeDot} />
          <Text style={styles.title}>BẢNG MÔ PHỎNG NHANH</Text>
        </View>
        <TouchableOpacity
          onPress={onCloseDemo}
          style={styles.closeChip}
          activeOpacity={0.8}
        >
          <Ionicons name="close-circle-outline" size={14} color="#7C4206" />
          <Text style={styles.closeText}>Về dữ liệu thật</Text>
        </TouchableOpacity>
      </View>

      {isManual ? (
        <TouchableOpacity
          style={styles.manualWarn}
          onPress={onSwitchAuto}
          activeOpacity={0.85}
        >
          <Ionicons name="information-circle" size={16} color="#92400E" />
          <Text style={styles.manualWarnText}>
            Đang ở chế độ Thủ công nên Bơm &amp; Đèn không tự bật.{' '}
            <Text style={styles.manualWarnLink}>Chạm để chuyển về Tự động</Text>
          </Text>
        </TouchableOpacity>
      ) : (
        <Text style={styles.subTitle}>
          Chọn nhanh tình huống hoặc tăng giảm thông số để xem phản hồi tức thì:
        </Text>
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scenarioRow}
      >
        {DEMO_SCENARIOS.map((sc) => (
          <TouchableOpacity
            key={sc.id}
            style={styles.scenarioChip}
            onPress={() => onSelectScenario(sc.id)}
            activeOpacity={0.8}
          >
            <Ionicons name={sc.icon} size={14} color={COLORS.canopy} />
            <Text style={styles.scenarioText}>{sc.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={styles.stepperGrid}>
        {steppers.map((item) => {
          const current = telemetry[item.key] ?? 0;
          return (
            <View key={item.key} style={styles.stepperRow}>
              <View style={styles.stepperInfo}>
                <View style={styles.stepperTitleRow}>
                  <Ionicons name={item.icon} size={15} color={item.color} />
                  <Text style={styles.stepperLabel}>{item.label}</Text>
                </View>
                <Text style={styles.stepperHint}>{item.hint}</Text>
              </View>

              <View style={styles.stepperControls}>
                <TouchableOpacity
                  style={styles.stepBtn}
                  onPress={() => onAdjust({ [item.key]: current - item.step })}
                  activeOpacity={0.75}
                >
                  <Ionicons name="remove" size={16} color={COLORS.textPrimary} />
                </TouchableOpacity>

                <Text style={styles.stepValue}>{item.valueText}</Text>

                <TouchableOpacity
                  style={[styles.stepBtn, styles.stepBtnPlus]}
                  onPress={() => onAdjust({ [item.key]: current + item.step })}
                  activeOpacity={0.75}
                >
                  <Ionicons name="add" size={16} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: '#FFFBEB',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: SPACING.md,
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
    gap: 7,
  },
  badgeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.warning,
  },
  title: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
    color: '#78350F',
  },
  closeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FCD34D',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  closeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#78350F',
  },
  subTitle: {
    fontSize: 12,
    color: '#92400E',
    marginBottom: SPACING.sm,
    lineHeight: 17,
  },
  manualWarn: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: '#FEF08A',
    borderRadius: RADIUS.sm,
    padding: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  manualWarnText: {
    flex: 1,
    fontSize: 11.5,
    color: '#78350F',
    lineHeight: 16,
  },
  manualWarnLink: {
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
  scenarioRow: {
    gap: 8,
    paddingBottom: SPACING.sm,
  },
  scenarioChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F3D08A',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
  },
  scenarioText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.canopy,
  },
  stepperGrid: {
    gap: 8,
    marginTop: 2,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#F3E8C8',
  },
  stepperInfo: {
    flex: 1,
    paddingRight: SPACING.xs,
  },
  stepperTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepperLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  stepperHint: {
    fontSize: 10.5,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  stepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnPlus: {
    backgroundColor: COLORS.canopy,
  },
  stepValue: {
    minWidth: 50,
    textAlign: 'center',
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
});
