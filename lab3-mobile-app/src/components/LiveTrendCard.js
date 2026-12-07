/**
 * LiveTrendCard.js - Biểu đồ cột theo dõi trực tiếp 16 mẫu cảm biến gần nhất (lưu trên RAM).
 * Hỗ trợ chuyển nhanh giữa 5 thông số (Độ ẩm đất, Nhiệt độ, Mực nước, Ánh sáng, Độ ẩm KK)
 * kèm đường đứt nét đánh dấu ngưỡng tự động/an toàn tương ứng.
 */
import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GARDEN_LIMITS } from '../constants/mqttConfig';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../constants/theme';

const TOTAL_SLOTS = 16;

export default function LiveTrendCard({ history, soilThreshold }) {
  const [selectedKey, setSelectedKey] = useState('soil');

  const metrics = [
    {
      key: 'soil',
      label: 'Độ ẩm đất',
      icon: 'leaf-outline',
      unit: '%',
      color: COLORS.soil,
      min: 0,
      max: 100,
      threshold: soilThreshold,
      thresholdLabel: `Ngưỡng ${soilThreshold}%`,
      decimals: 0,
    },
    {
      key: 'temperature',
      label: 'Nhiệt độ',
      icon: 'thermometer-outline',
      unit: '°C',
      color: COLORS.temp,
      min: 10,
      max: 50,
      threshold: GARDEN_LIMITS.ROOF_CLOSE_TEMP_C,
      thresholdLabel: `Đóng mái ${GARDEN_LIMITS.ROOF_CLOSE_TEMP_C}°C`,
      decimals: 1,
    },
    {
      key: 'waterLevel',
      label: 'Mực nước',
      icon: 'beaker-outline',
      unit: '%',
      color: COLORS.water,
      min: 0,
      max: 100,
      threshold: GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT,
      thresholdLabel: `Khóa bơm ${GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT}%`,
      decimals: 0,
    },
    {
      key: 'light',
      label: 'Ánh sáng',
      icon: 'sunny-outline',
      unit: '%',
      color: COLORS.light,
      min: 0,
      max: 100,
      threshold: GARDEN_LIMITS.LIGHT_ON_THRESHOLD,
      thresholdLabel: `Bật đèn ${GARDEN_LIMITS.LIGHT_ON_THRESHOLD}%`,
      decimals: 0,
    },
    {
      key: 'humidity',
      label: 'Độ ẩm KK',
      icon: 'water-outline',
      unit: '%',
      color: COLORS.humidity,
      min: 0,
      max: 100,
      threshold: null,
      thresholdLabel: null,
      decimals: 0,
    },
  ];

  const active = metrics.find((m) => m.key === selectedKey) || metrics[0];
  const points = history?.[active.key] || [];

  const fmt = (val) => {
    if (val === null || val === undefined) return '--';
    return `${Number(val).toFixed(active.decimals)}${active.unit}`;
  };

  const currentVal = points.length > 0 ? points[points.length - 1] : null;
  const minVal = points.length > 0 ? Math.min(...points) : null;
  const maxVal = points.length > 0 ? Math.max(...points) : null;

  const toHeightPercent = (val) => {
    const ratio = (val - active.min) / (active.max - active.min);
    return Math.max(8, Math.min(100, Math.round(ratio * 100)));
  };

  const thresholdBottomPercent =
    active.threshold !== null
      ? Math.max(
          4,
          Math.min(
            94,
            ((active.threshold - active.min) / (active.max - active.min)) * 100
          )
        )
      : null;

  const paddedSlots = [
    ...Array(Math.max(0, TOTAL_SLOTS - points.length)).fill(null),
    ...points.slice(-TOTAL_SLOTS),
  ];

  return (
    <View style={[styles.card, SHADOWS.card]}>
      <View style={styles.headerRow}>
        <View style={styles.titleLeft}>
          <View
            style={[
              styles.iconBadge,
              { backgroundColor: `${active.color}18` },
            ]}
          >
            <Ionicons name="stats-chart" size={16} color={active.color} />
          </View>
          <View>
            <Text style={styles.title}>Biểu đồ theo dõi trực tiếp</Text>
            <Text style={styles.subtitle}>
              Lưu {points.length}/{TOTAL_SLOTS} mẫu đo gần nhất theo thời gian thực
            </Text>
          </View>
        </View>
      </View>

      {/* Các nút chọn nhanh 5 chỉ số trên 1 hàng ngang gọn gàng */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabsRow}
      >
        {metrics.map((item) => {
          const isSelected = item.key === active.key;
          return (
            <TouchableOpacity
              key={item.key}
              style={[
                styles.metricChip,
                isSelected && {
                  backgroundColor: `${item.color}16`,
                  borderColor: item.color,
                },
              ]}
              onPress={() => setSelectedKey(item.key)}
              activeOpacity={0.8}
            >
              <Ionicons
                name={item.icon}
                size={12}
                color={isSelected ? item.color : COLORS.textSecondary}
              />
              <Text
                style={[
                  styles.metricChipText,
                  isSelected && { color: item.color },
                ]}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Min / Current / Max Strip */}
      <View style={styles.statsRow}>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>Thấp nhất</Text>
          <Text style={styles.statVal}>{fmt(minVal)}</Text>
        </View>
        <View style={[styles.statBox, styles.statBoxHighlight]}>
          <Text style={styles.statLabel}>Hiện tại</Text>
          <Text style={[styles.statVal, { color: active.color }]}>
            {fmt(currentVal)}
          </Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>Cao nhất</Text>
          <Text style={styles.statVal}>{fmt(maxVal)}</Text>
        </View>
      </View>

      {/* Visual Column Chart */}
      <View style={styles.chartWrap}>
        {points.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Ionicons name="pulse-outline" size={22} color={COLORS.textMuted} />
            <Text style={styles.emptyText}>
              Đang thu thập dữ liệu đo để vẽ biểu đồ...
            </Text>
          </View>
        ) : (
          <View style={styles.plotArea}>
            {/* Subtle horizontal grid lines */}
            <View style={[styles.gridLine, { bottom: '25%' }]} />
            <View style={[styles.gridLine, { bottom: '50%' }]} />
            <View style={[styles.gridLine, { bottom: '75%' }]} />

            {/* Threshold Reference Line */}
            {thresholdBottomPercent !== null ? (
              <View
                style={[
                  styles.thresholdLineWrap,
                  { bottom: `${thresholdBottomPercent}%` },
                ]}
                pointerEvents="none"
              >
                <View style={styles.thresholdLine} />
                <View style={styles.thresholdTag}>
                  <Text style={styles.thresholdTagText}>
                    {active.thresholdLabel}
                  </Text>
                </View>
              </View>
            ) : null}

            {/* 16 Proportional Bars */}
            <View style={styles.barsRow}>
              {paddedSlots.map((val, idx) => {
                const isLatest =
                  val !== null && idx === paddedSlots.length - 1;
                if (val === null) {
                  return (
                    <View key={idx} style={styles.barSlot}>
                      <View style={styles.barGhost} />
                    </View>
                  );
                }

                const heightPct = toHeightPercent(val);
                return (
                  <View key={idx} style={styles.barSlot}>
                    <View
                      style={[
                        styles.barColumn,
                        {
                          height: `${heightPct}%`,
                          backgroundColor: isLatest
                            ? active.color
                            : `${active.color}55`,
                        },
                        isLatest && styles.barColumnLatest,
                      ]}
                    />
                  </View>
                );
              })}
            </View>
          </View>
        )}

        <View style={styles.axisRow}>
          <Text style={styles.axisText}>Cũ hơn</Text>
          <Text style={styles.axisText}>Mới nhất ({fmt(currentVal)})</Text>
        </View>
      </View>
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
    marginBottom: SPACING.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  titleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  subtitle: {
    fontSize: 11.5,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  tabsRow: {
    gap: 5,
    paddingBottom: SPACING.sm,
  },
  metricChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSoft,
  },
  metricChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: SPACING.sm,
  },
  statBox: {
    flex: 1,
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 7,
    alignItems: 'center',
  },
  statBoxHighlight: {
    backgroundColor: '#FFFFFF',
    borderColor: COLORS.borderStrong,
  },
  statLabel: {
    fontSize: 10.5,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  statVal: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  chartWrap: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingTop: 12,
    paddingBottom: 8,
  },
  emptyWrap: {
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  emptyText: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  plotArea: {
    height: 116,
    position: 'relative',
    justifyContent: 'flex-end',
  },
  gridLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: COLORS.border,
    opacity: 0.7,
  },
  thresholdLineWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 5,
    flexDirection: 'row',
    alignItems: 'center',
  },
  thresholdLine: {
    flex: 1,
    height: 1.5,
    backgroundColor: 'rgba(11, 43, 32, 0.35)',
  },
  thresholdTag: {
    backgroundColor: COLORS.canopy,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginLeft: 4,
  },
  thresholdTagText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: COLORS.mintSoft,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: '100%',
    gap: 4,
    zIndex: 2,
  },
  barSlot: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  barGhost: {
    width: '72%',
    height: 4,
    borderRadius: 3,
    backgroundColor: COLORS.surfaceMuted,
  },
  barColumn: {
    width: '78%',
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
  },
  barColumnLatest: {
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  axisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 7,
  },
  axisText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
});
