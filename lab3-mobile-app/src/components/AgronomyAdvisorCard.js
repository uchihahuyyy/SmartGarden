/**
 * AgronomyAdvisorCard.js - Thẻ Trí tuệ Nông học (Backend v2.0):
 *   - Chấm điểm sức khỏe khu vườn (0–100), tính chỉ số VPD (kPa) & Dự báo mưa 3h tới (Open-Meteo).
 *   - Chọn nhanh 1 chạm Hồ sơ cây trồng (Rau cải, Cà chua bi, Dâu tây, Hoa lan, Sen đá)
 *     để tự động đồng bộ ngưỡng độ ẩm đất tối ưu xuống ESP32 & SQL Database.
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
import { COLORS, RADIUS, SHADOWS, SPACING } from '../constants/theme';
import { backendApiService } from '../services/BackendApiService';
import { mqttClientService } from '../services/MqttClientService';

export default function AgronomyAdvisorCard({ onThresholdApplied }) {
  const [apiState, setApiState] = useState(() => backendApiService.getState());
  const [crops, setCrops] = useState([]);
  const [diagnostics, setDiagnostics] = useState(null);
  const [forecast, setForecast] = useState(null);
  const [loading, setLoading] = useState(false);
  const [applyingId, setApplyingId] = useState(null);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    return backendApiService.subscribe((next) => {
      setApiState(next);
    });
  }, []);

  const loadAgronomy = useCallback(async () => {
    if (!backendApiService.getState().isAuthenticated) return;
    setLoading(true);
    const [cropsRes, diagRes, weatherRes] = await Promise.all([
      backendApiService.fetchCrops(),
      backendApiService.fetchDiagnostics(),
      backendApiService.fetchWeatherForecast(),
    ]);
    setLoading(false);

    if (cropsRes.ok) setCrops(cropsRes.crops || []);
    if (diagRes.ok) setDiagnostics(diagRes);
    if (weatherRes.ok) setForecast(weatherRes);
  }, []);

  useEffect(() => {
    if (apiState.isAuthenticated) {
      loadAgronomy();
    }
  }, [apiState.isAuthenticated, loadAgronomy]);

  const handleApplyCrop = async (crop) => {
    setFeedback(null);
    setApplyingId(crop.id);
    const res = await backendApiService.applyCrop(crop.id);
    setApplyingId(null);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }

    // Đồng bộ luôn trên MqttClientService nếu App đang kết nối trực tiếp
    if (mqttClientService.getState().canControlDevice) {
      mqttClientService.setSoilThreshold(crop.recommendedSoilThreshold);
    }
    onThresholdApplied?.(crop.recommendedSoilThreshold);

    setCrops((prev) =>
      prev.map((c) => ({ ...c, isActive: c.id === crop.id }))
    );
    loadAgronomy();
    setFeedback({
      type: 'success',
      text: `Đã áp dụng hồ sơ "${crop.name}" (Ngưỡng tưới: ${crop.recommendedSoilThreshold}%).`,
    });
  };

  if (!apiState.isAuthenticated) {
    return null;
  }

  const score = diagnostics?.healthScore ?? '--';
  const vpdVal = diagnostics?.vpd?.vpdKpa ?? '--';
  const rainProb = forecast?.next3hMaxRainProbability ?? '--';

  const scoreColor =
    typeof score === 'number'
      ? score >= 80
        ? COLORS.success
        : score >= 55
        ? COLORS.warning
        : COLORS.danger
      : COLORS.primary;

  return (
    <View style={[styles.card, SHADOWS.card]}>
      <View style={styles.headerRow}>
        <View style={styles.iconWrap}>
          <Ionicons name="sparkles-outline" size={18} color={COLORS.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>Tư vấn chăm sóc &amp; Hồ sơ cây</Text>
          <Text style={styles.cardSub}>
            Đánh giá sức khỏe vườn, độ hanh khô không khí (VPD) &amp; gợi ý ngưỡng tưới chuẩn
          </Text>
        </View>
        <TouchableOpacity
          style={styles.reloadBtn}
          onPress={loadAgronomy}
          disabled={loading}
          accessibilityLabel="Làm mới chẩn đoán nông học"
        >
          {loading ? (
            <ActivityIndicator size="small" color={COLORS.primary} />
          ) : (
            <Ionicons name="refresh" size={16} color={COLORS.primary} />
          )}
        </TouchableOpacity>
      </View>

      {/* 3 Metrics Row: Health Score | VPD | Rain Forecast */}
      <View style={styles.metricsRow}>
        <View style={styles.metricBox}>
          <Text style={styles.metricLabel}>Sức khỏe vườn</Text>
          <Text style={[styles.metricValue, { color: scoreColor }]}>
            {score}/100
          </Text>
          <Text style={styles.metricHint}>{diagnostics?.grade || 'Ổn định'}</Text>
        </View>

        <View style={styles.metricBox}>
          <Text style={styles.metricLabel}>Độ hanh khô (VPD)</Text>
          <Text style={[styles.metricValue, { color: COLORS.info }]}>
            {vpdVal} kPa
          </Text>
          <Text style={styles.metricHint}>
            {diagnostics?.vpd?.zone === 'optimal'
              ? 'Quang hợp tốt'
              : diagnostics?.vpd?.zone === 'low'
              ? 'Ẩm cao / Nấm'
              : diagnostics?.vpd?.zone === 'high'
              ? 'Hanh khô'
              : 'Đang đo'}
          </Text>
        </View>

        <View style={styles.metricBox}>
          <Text style={styles.metricLabel}>Mưa 3h tới</Text>
          <Text
            style={[
              styles.metricValue,
              {
                color:
                  typeof rainProb === 'number' && rainProb >= 70
                    ? COLORS.water
                    : COLORS.textPrimary,
              },
            ]}
          >
            {rainProb}%
          </Text>
          <Text style={styles.metricHint}>Dự báo thời tiết</Text>
        </View>
      </View>

      {diagnostics?.recommendations?.[0] ? (
        <View style={styles.adviceBanner}>
          <Ionicons name="bulb-outline" size={16} color={COLORS.primaryDark} />
          <Text style={styles.adviceText}>
            {diagnostics.recommendations[0]}
          </Text>
        </View>
      ) : null}

      <Text style={styles.cropSectionLabel}>
        Chọn hồ sơ cây trồng (1 chạm áp dụng ngưỡng tối ưu)
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.cropsRow}
      >
        {crops.map((crop) => {
          const busy = applyingId === crop.id;
          return (
            <TouchableOpacity
              key={crop.id}
              style={[
                styles.cropChip,
                crop.isActive && styles.cropChipActive,
              ]}
              disabled={!apiState.isAdmin || busy}
              onPress={() => handleApplyCrop(crop)}
              activeOpacity={0.8}
            >
              <View style={styles.cropTopRow}>
                <Ionicons
                  name={crop.isActive ? 'checkmark-circle' : 'leaf-outline'}
                  size={15}
                  color={crop.isActive ? COLORS.primary : COLORS.textSecondary}
                />
                <Text
                  style={[
                    styles.cropName,
                    crop.isActive && styles.cropNameActive,
                  ]}
                >
                  {crop.name}
                </Text>
              </View>
              <Text style={styles.cropMeta}>
                Tưới &lt; {crop.recommendedSoilThreshold}% · {crop.tempRange[0]}–
                {crop.tempRange[1]}°C
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {feedback ? (
        <View
          style={[
            styles.feedbackBox,
            feedback.type === 'error'
              ? styles.feedbackError
              : styles.feedbackSuccess,
          ]}
        >
          <Ionicons
            name={
              feedback.type === 'error' ? 'alert-circle' : 'checkmark-circle'
            }
            size={15}
            color={feedback.type === 'error' ? COLORS.danger : COLORS.success}
          />
          <Text
            style={[
              styles.feedbackText,
              {
                color:
                  feedback.type === 'error' ? COLORS.danger : COLORS.success,
              },
            ]}
          >
            {feedback.text}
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
    marginBottom: SPACING.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  cardSub: {
    fontSize: 11.5,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  reloadBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: SPACING.sm,
  },
  metricBox: {
    flex: 1,
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 9,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  metricLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  metricValue: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  metricHint: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  adviceBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: RADIUS.sm,
    padding: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  adviceText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primaryDark,
    lineHeight: 17,
  },
  cropSectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 7,
  },
  cropsRow: {
    gap: 8,
    paddingBottom: 2,
  },
  cropChip: {
    width: 152,
    padding: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSoft,
  },
  cropChipActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  cropTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
  },
  cropName: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
    flex: 1,
  },
  cropNameActive: {
    color: COLORS.primaryDark,
  },
  cropMeta: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  feedbackBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: SPACING.sm,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
  },
  feedbackError: {
    backgroundColor: COLORS.dangerBg,
  },
  feedbackSuccess: {
    backgroundColor: COLORS.successBg,
  },
  feedbackText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
});
