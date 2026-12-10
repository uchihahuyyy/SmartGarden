/**
 * LiveTrendCard.js - Biểu đồ cột theo dõi cảm biến trực tiếp (16 mẫu RAM) & Lịch sử SQL (1h / 24h / 7d).
 * Hỗ trợ chuyển nhanh giữa 5 thông số (Độ ẩm đất, Nhiệt độ, Mực nước, Ánh sáng, Độ ẩm KK)
 * kèm đường đứt nét đánh dấu ngưỡng tự động/an toàn tương ứng.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GARDEN_LIMITS } from '../constants/mqttConfig';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../constants/theme';
import { backendApiService } from '../services/BackendApiService';

const TOTAL_SLOTS = 16;

const RANGE_OPTIONS = [
  { key: 'live', label: 'Trực tiếp' },
  { key: '1h', label: '1 Giờ' },
  { key: '24h', label: '24 Giờ' },
  { key: '7d', label: '7 Ngày' },
];

export default function LiveTrendCard({ history, soilThreshold }) {
  const [selectedKey, setSelectedKey] = useState('soil');
  const [rangeMode, setRangeMode] = useState('live');
  const [apiState, setApiState] = useState(() => backendApiService.getState());
  const [cloudData, setCloudData] = useState(null);
  const [loadingCloud, setLoadingCloud] = useState(false);

  useEffect(() => {
    return backendApiService.subscribe((next) => {
      setApiState(next);
    });
  }, []);

  const fetchCloudRange = useCallback(async (targetRange) => {
    if (targetRange === 'live') return;
    if (!backendApiService.getState().isAuthenticated) {
      setCloudData(null);
      return;
    }
    setLoadingCloud(true);
    const res = await backendApiService.fetchTelemetryHistory(targetRange);
    setLoadingCloud(false);
    if (res.ok) {
      setCloudData(res);
    } else {
      setCloudData(null);
    }
  }, []);

  useEffect(() => {
    if (rangeMode !== 'live') {
      fetchCloudRange(rangeMode);
    }
  }, [rangeMode, apiState.isAuthenticated, fetchCloudRange]);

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

  const isLive = rangeMode === 'live';
  const livePoints = history?.[active.key] || [];
  const cloudPoints = (cloudData?.points || [])
    .map((p) => p[active.key])
    .filter((v) => v !== null && v !== undefined);
  const points = isLive ? livePoints : cloudPoints;

  const fmt = (val) => {
    if (val === null || val === undefined) return '--';
    return `${Number(val).toFixed(active.decimals)}${active.unit}`;
  };

  const cloudStat = cloudData?.stats?.[active.key] || null;
  const centerVal = isLive
    ? points.length > 0
      ? points[points.length - 1]
      : null
    : cloudStat?.avg ?? null;
  const minVal = isLive
    ? points.length > 0
      ? Math.min(...points)
      : null
    : cloudStat?.min ?? null;
  const maxVal = isLive
    ? points.length > 0
      ? Math.max(...points)
      : null
    : cloudStat?.max ?? null;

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
            <Text style={styles.title}>
              {isLive ? 'Biểu đồ theo dõi trực tiếp' : 'Biểu đồ lịch sử Cloud SQL'}
            </Text>
            <Text style={styles.subtitle}>
              {isLive
                ? `Lưu ${points.length}/${TOTAL_SLOTS} mẫu đo gần nhất theo thời gian thực`
                : `Tổng hợp ${cloudData?.sampleCount ?? 0} mẫu lưu trữ trong khung ${rangeMode}`}
            </Text>
          </View>
        </View>

        {!isLive && apiState.isAuthenticated ? (
          <TouchableOpacity
            style={styles.reloadMiniBtn}
            onPress={() => fetchCloudRange(rangeMode)}
            disabled={loadingCloud}
            accessibilityLabel="Tải lại biểu đồ lịch sử"
          >
            {loadingCloud ? (
              <ActivityIndicator size="small" color={COLORS.primary} />
            ) : (
              <Ionicons name="refresh" size={15} color={COLORS.primary} />
            )}
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Thanh chọn khung thời gian: Trực tiếp | 1 Giờ | 24 Giờ | 7 Ngày */}
      <View style={styles.rangeSwitchRow}>
        {RANGE_OPTIONS.map((opt) => {
          const selected = rangeMode === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              style={[
                styles.rangePill,
                selected && styles.rangePillActive,
              ]}
              onPress={() => setRangeMode(opt.key)}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.rangePillText,
                  selected && styles.rangePillTextActive,
                ]}
              >
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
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

      {/* Min / Current or Avg / Max Strip */}
      <View style={styles.statsRow}>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>Thấp nhất</Text>
          <Text style={styles.statVal}>{fmt(minVal)}</Text>
        </View>
        <View style={[styles.statBox, styles.statBoxHighlight]}>
          <Text style={styles.statLabel}>
            {isLive ? 'Hiện tại' : 'Trung bình'}
          </Text>
          <Text style={[styles.statVal, { color: active.color }]}>
            {fmt(centerVal)}
          </Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>Cao nhất</Text>
          <Text style={styles.statVal}>{fmt(maxVal)}</Text>
        </View>
      </View>

      {/* Visual Column Chart */}
      <View style={styles.chartWrap}>
        {!isLive && !apiState.isAuthenticated ? (
          <View style={styles.emptyWrap}>
            <Ionicons
              name="cloud-offline-outline"
              size={22}
              color={COLORS.textMuted}
            />
            <Text style={styles.emptyText}>
              Đăng nhập tài khoản Backend ở tab &quot;Hệ thống&quot; để xem dữ liệu
              lịch sử {rangeMode}.
            </Text>
          </View>
        ) : points.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Ionicons name="pulse-outline" size={22} color={COLORS.textMuted} />
            <Text style={styles.emptyText}>
              {loadingCloud
                ? 'Đang tải chuỗi thời gian từ Database...'
                : 'Đang thu thập dữ liệu đo để vẽ biểu đồ...'}
            </Text>
          </View>
        ) : (
          <View style={styles.plotArea}>
            <View style={[styles.gridLine, { bottom: '25%' }]} />
            <View style={[styles.gridLine, { bottom: '50%' }]} />
            <View style={[styles.gridLine, { bottom: '75%' }]} />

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
          <Text style={styles.axisText}>
            {isLive ? 'Cũ hơn' : `Khung ${rangeMode} trước`}
          </Text>
          <Text style={styles.axisText}>
            {isLive ? `Mới nhất (${fmt(centerVal)})` : `TB (${fmt(centerVal)})`}
          </Text>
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
    marginBottom: SPACING.xs,
  },
  titleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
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
  reloadMiniBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rangeSwitchRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADIUS.sm,
    padding: 3,
    marginBottom: SPACING.xs,
  },
  rangePill: {
    flex: 1,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 7,
  },
  rangePillActive: {
    backgroundColor: COLORS.surface,
  },
  rangePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  rangePillTextActive: {
    color: COLORS.canopy,
    fontWeight: '800',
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
    paddingHorizontal: 12,
  },
  emptyText: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 17,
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
