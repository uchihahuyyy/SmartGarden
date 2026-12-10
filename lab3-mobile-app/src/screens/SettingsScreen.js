/**
 * SettingsScreen.js - Màn hình cài đặt "Ngưỡng" (Tab 2).
 *
 * Chức năng chính:
 *   - Cho phép nhập hoặc tăng/giảm (±5% / mức gợi ý nhanh) ngưỡng độ ẩm đất bật bơm (0–100%).
 *   - Hiển thị trực quan 3 vùng hoạt động của máy bơm: Bật bơm (< ngưỡng), Duy trì (ngưỡng..+15%), Ngừng tưới.
 *   - Kiểm tra hợp lệ tức thời qua ThresholdPolicy (chặn rỗng, chữ, số âm, số thập phân, >100)
 *     trước khi gửi lệnh QoS 1 tới topic `smartgarden/threshold/soil`.
 */
import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { GARDEN_LIMITS, PUBLISH_TOPICS } from '../constants/mqttConfig';
import { COLORS, LAYOUT, RADIUS, SHADOWS, SPACING } from '../constants/theme';
import { mqttClientService } from '../services/MqttClientService';
import { backendApiService } from '../services/BackendApiService';
import ConnectionBanner from '../components/ConnectionBanner';
import AlertChannelsCard from '../components/AlertChannelsCard';
import AgronomyAdvisorCard from '../components/AgronomyAdvisorCard';

const PRESET_VALUES = [20, 30, 45, 60];

export default function SettingsScreen() {
  const policy = mqttClientService.getThresholdPolicy();
  const [garden, setGarden] = useState(() => mqttClientService.getState());
  const [inputValue, setInputValue] = useState(
    String(mqttClientService.getState().soilThreshold)
  );
  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  useEffect(() => {
    return mqttClientService.subscribe((nextState) => {
      setGarden(nextState);
    });
  }, []);

  const validation = policy.validate(inputValue);
  const canSubmit = garden.canControlDevice && validation.valid;
  const activePreviewVal = validation.valid
    ? validation.value
    : garden.soilThreshold;
  const offPreviewVal = policy.getOffThreshold(activePreviewVal);

  // Kiểm tra hợp lệ ngay khi người dùng gõ vào ô nhập liệu để báo lỗi tức thì
  const handleChangeText = (text) => {
    setInputValue(text);
    setSuccessMsg(null);
    const check = policy.validate(text);
    setErrorMsg(check.valid ? null : check.error);
  };

  // Chọn nhanh một mức gợi ý (20%, 30%, 45%, 60%)
  const handleSelectPreset = (val) => {
    setInputValue(String(val));
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  // Tăng/giảm nhanh ngưỡng theo bước ±5% trong phạm vi an toàn 0..100%
  const handleStep = (delta) => {
    const base = validation.valid ? validation.value : garden.soilThreshold;
    const next = Math.max(policy.min, Math.min(policy.max, base + delta));
    handleSelectPreset(next);
  };

  // Xác thực lần cuối rồi gửi ngưỡng mới xuống ESP32 qua MqttClientService (QoS 1)
  const handleSaveThreshold = () => {
    setSuccessMsg(null);
    const check = policy.validate(inputValue);
    if (!check.valid) {
      setErrorMsg(check.error);
      return;
    }

    const res = mqttClientService.setSoilThreshold(inputValue);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }

    if (!garden.demoMode && backendApiService.getState().isAdmin) {
      backendApiService
        .updateSettings({ soilThreshold: check.value })
        .catch(() => {});
    }

    setErrorMsg(null);
    setSuccessMsg(
      garden.demoMode
        ? `Đã áp dụng ngưỡng mô phỏng ${check.value}% (${policy.describeBand(
            check.value
          )}).`
        : `Đã gửi ngưỡng ${check.value}% (${policy.describeBand(
            check.value
          )}) tới "${PUBLISH_TOPICS.THRESHOLD_SOIL}" (QoS 1).`
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.container}>
            {/* Canopy Header */}
            <View style={[styles.heroHeader, SHADOWS.hero]}>
              <View style={styles.heroDecorCircle} />
              <View style={styles.brandRow}>
                <View style={styles.brandIconWrap}>
                  <Ionicons name="options" size={13} color={COLORS.mintBright} />
                </View>
                <Text style={styles.heroEyebrow}>SMART GARDEN · TỰ ĐỘNG</Text>
              </View>
              <Text style={styles.heroTitle}>Ngưỡng tưới tự động</Text>
              <Text style={styles.heroSub}>
                Cài đặt độ ẩm đất kích hoạt máy bơm và vùng đệm duy trì ổn định (0–100%)
              </Text>
            </View>

            {!garden.demoMode ? (
              <ConnectionBanner
                status={garden.connectionStatus}
                reconnectAttempts={garden.reconnectAttempts}
                onReconnectPress={() => mqttClientService.reconnectNow()}
              />
            ) : null}

            <AgronomyAdvisorCard
              onThresholdApplied={(val) => {
                setInputValue(String(val));
                setErrorMsg(null);
              }}
            />

            <View style={[styles.card, SHADOWS.card]}>
              <View style={styles.cardHeader}>
                <View style={styles.cardIconWrap}>
                  <Ionicons
                    name="water-outline"
                    size={18}
                    color={COLORS.primary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>Ngưỡng độ ẩm đất tưới cây</Text>
                  <Text style={styles.cardSub}>
                    Chống bật tắt liên tục bằng khoảng đệm +15%
                  </Text>
                </View>
              </View>

              {/* Visual 3-Zone Automatic Watering Chart */}
              <View style={styles.rangeBox}>
                <View style={styles.rangeHeader}>
                  <Text style={styles.rangeTitle}>
                    Dải hoạt động tự động của máy bơm
                  </Text>
                  <View style={styles.activeBadge}>
                    <Text style={styles.rangeActiveVal}>
                      {activePreviewVal}%
                    </Text>
                  </View>
                </View>

                <View style={styles.rangeTrack}>
                  <View
                    style={[styles.zoneOn, { width: `${activePreviewVal}%` }]}
                  />
                  <View
                    style={[
                      styles.zoneHold,
                      {
                        width: `${Math.max(
                          0,
                          offPreviewVal - activePreviewVal
                        )}%`,
                      },
                    ]}
                  />
                  <View
                    style={[
                      styles.zoneOff,
                      { width: `${Math.max(0, 100 - offPreviewVal)}%` },
                    ]}
                  />
                </View>

                <View style={styles.zoneSummaryRow}>
                  <View style={styles.zoneCard}>
                    <View
                      style={[styles.zoneDot, { backgroundColor: COLORS.temp }]}
                    />
                    <Text style={styles.zoneCardLabel}>Bật bơm</Text>
                    <Text style={[styles.zoneCardVal, { color: COLORS.temp }]}>
                      &lt; {activePreviewVal}%
                    </Text>
                  </View>

                  <View style={styles.zoneCard}>
                    <View
                      style={[styles.zoneDot, { backgroundColor: '#F59E0B' }]}
                    />
                    <Text style={styles.zoneCardLabel}>Duy trì</Text>
                    <Text
                      style={[styles.zoneCardVal, { color: COLORS.warning }]}
                    >
                      {activePreviewVal}–{offPreviewVal}%
                    </Text>
                  </View>

                  <View style={styles.zoneCard}>
                    <View
                      style={[
                        styles.zoneDot,
                        { backgroundColor: COLORS.primary },
                      ]}
                    />
                    <Text style={styles.zoneCardLabel}>Ngừng tưới</Text>
                    <Text
                      style={[styles.zoneCardVal, { color: COLORS.primary }]}
                    >
                      ≥ {offPreviewVal}%
                    </Text>
                  </View>
                </View>
              </View>

              <Text style={styles.inputLabel}>
                Nhập ngưỡng bật bơm mới ({policy.min}–{policy.max}%)
              </Text>

              <View style={styles.inputControlRow}>
                <TouchableOpacity
                  style={styles.stepCircleBtn}
                  onPress={() => handleStep(-5)}
                  activeOpacity={0.75}
                >
                  <Ionicons name="remove" size={20} color={COLORS.canopy} />
                </TouchableOpacity>

                <View
                  style={[
                    styles.inputWrap,
                    errorMsg ? styles.inputWrapError : null,
                  ]}
                >
                  <TextInput
                    nativeID="soil-threshold-input"
                    style={styles.input}
                    value={inputValue}
                    onChangeText={handleChangeText}
                    placeholder="30"
                    placeholderTextColor={COLORS.textMuted}
                    keyboardType="number-pad"
                    maxLength={6}
                  />
                  <Text style={styles.percentSuffix}>%</Text>
                </View>

                <TouchableOpacity
                  style={[styles.stepCircleBtn, styles.stepCircleBtnPlus]}
                  onPress={() => handleStep(5)}
                  activeOpacity={0.75}
                >
                  <Ionicons name="add" size={20} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              {errorMsg ? (
                <View style={styles.feedbackError}>
                  <Ionicons
                    name="close-circle"
                    size={16}
                    color={COLORS.danger}
                  />
                  <Text style={styles.feedbackErrorText}>{errorMsg}</Text>
                </View>
              ) : null}

              {successMsg ? (
                <View style={styles.feedbackSuccess}>
                  <Ionicons
                    name="checkmark-circle"
                    size={16}
                    color={COLORS.success}
                  />
                  <Text style={styles.feedbackSuccessText}>{successMsg}</Text>
                </View>
              ) : null}

              <Text style={styles.presetLabel}>Mức gợi ý nhanh</Text>
              <View style={styles.presetRow}>
                {PRESET_VALUES.map((val) => {
                  const selected = inputValue.trim() === String(val);
                  return (
                    <TouchableOpacity
                      key={val}
                      style={[
                        styles.presetChip,
                        selected && styles.presetChipActive,
                      ]}
                      onPress={() => handleSelectPreset(val)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.presetText,
                          selected && styles.presetTextActive,
                        ]}
                      >
                        {val}%
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TouchableOpacity
                style={[styles.saveBtn, !canSubmit && styles.saveBtnDisabled]}
                disabled={!canSubmit}
                onPress={handleSaveThreshold}
                activeOpacity={0.85}
              >
                <Ionicons
                  name="cloud-upload-outline"
                  size={18}
                  color="#FFFFFF"
                />
                <Text style={styles.saveBtnText}>
                  {garden.canControlDevice
                    ? garden.demoMode
                      ? 'Áp dụng cho chế độ mô phỏng'
                      : 'Lưu & Gửi xuống ESP32'
                    : 'Chưa kết nối MQTT Broker'}
                </Text>
              </TouchableOpacity>
            </View>

            <AlertChannelsCard />

            <View style={[styles.card, SHADOWS.card]}>
              <View style={styles.cardHeader}>
                <View
                  style={[
                    styles.cardIconWrap,
                    { backgroundColor: COLORS.infoBg },
                  ]}
                >
                  <Ionicons
                    name="shield-checkmark-outline"
                    size={18}
                    color={COLORS.info}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>
                    Quy tắc vận hành thông minh
                  </Text>
                  <Text style={styles.cardSub}>
                    Bảo vệ cây trồng và thiết bị hoàn toàn tự động
                  </Text>
                </View>
              </View>

              <RuleRow
                icon="shield-outline"
                iconColor={COLORS.danger}
                label="Khóa an toàn máy bơm"
                value={`Mực nước ≤ ${GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT}%`}
              />
              <RuleRow
                icon="umbrella-outline"
                iconColor={COLORS.temp}
                label="Mái che nắng tự động"
                value={`Đóng ≥ ${GARDEN_LIMITS.ROOF_CLOSE_TEMP_C}°C · Mở ≤ ${GARDEN_LIMITS.ROOF_OPEN_TEMP_C}°C`}
              />
              <RuleRow
                icon="bulb-outline"
                iconColor={COLORS.light}
                label="Đèn quang hợp tự động"
                value={`Bật < ${GARDEN_LIMITS.LIGHT_ON_THRESHOLD}% · Tắt ≥ ${GARDEN_LIMITS.LIGHT_OFF_THRESHOLD}%`}
              />
              <RuleRow
                icon="paper-plane-outline"
                iconColor={COLORS.primary}
                label="Topic MQTT"
                value={PUBLISH_TOPICS.THRESHOLD_SOIL}
                mono
                isLast
              />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function RuleRow({ icon, iconColor, label, value, mono = false, isLast = false }) {
  return (
    <View style={[styles.ruleRow, isLast && { borderBottomWidth: 0 }]}>
      <View style={styles.ruleLeft}>
        <View
          style={[styles.ruleIconBox, { backgroundColor: `${iconColor}14` }]}
        >
          <Ionicons name={icon} size={14} color={iconColor} />
        </View>
        <Text style={styles.ruleKey}>{label}</Text>
      </View>
      <Text style={mono ? styles.ruleValMono : styles.ruleVal}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: 108,
  },
  container: {
    width: '100%',
    maxWidth: LAYOUT.maxWidth,
    alignSelf: 'center',
  },
  heroHeader: {
    backgroundColor: COLORS.canopy,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: COLORS.canopyBorder,
  },
  heroDecorCircle: {
    position: 'absolute',
    right: -35,
    top: -35,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(110, 231, 183, 0.09)',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  brandIconWrap: {
    width: 22,
    height: 22,
    borderRadius: 7,
    backgroundColor: 'rgba(110, 231, 183, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: COLORS.mintBright,
  },
  heroTitle: {
    fontSize: 23,
    fontWeight: '800',
    color: COLORS.textOnDark,
    letterSpacing: -0.3,
  },
  heroSub: {
    fontSize: 12.5,
    color: COLORS.textOnDarkMuted,
    marginTop: 5,
    lineHeight: 18,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.md,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  cardIconWrap: {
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
  rangeBox: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.md,
  },
  rangeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  rangeTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  activeBadge: {
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  rangeActiveVal: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.primary,
    fontVariant: ['tabular-nums'],
  },
  rangeTrack: {
    flexDirection: 'row',
    height: 13,
    borderRadius: RADIUS.pill,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMuted,
  },
  zoneOn: {
    backgroundColor: COLORS.temp,
    height: '100%',
  },
  zoneHold: {
    backgroundColor: '#F59E0B',
    height: '100%',
  },
  zoneOff: {
    backgroundColor: COLORS.primary,
    height: '100%',
  },
  zoneSummaryRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 10,
  },
  zoneCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 7,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  zoneDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    marginBottom: 3,
  },
  zoneCardLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  zoneCardVal: {
    fontSize: 11.5,
    fontWeight: '800',
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  inputControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepCircleBtn: {
    width: 46,
    height: 46,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCircleBtnPlus: {
    backgroundColor: COLORS.canopy,
    borderColor: COLORS.canopy,
  },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    backgroundColor: COLORS.surfaceSoft,
  },
  inputWrapError: {
    borderColor: COLORS.danger,
    backgroundColor: '#FEF2F2',
  },
  input: {
    flex: 1,
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'center',
    paddingVertical: 9,
    fontVariant: ['tabular-nums'],
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  },
  percentSuffix: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  feedbackError: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: SPACING.sm,
    backgroundColor: COLORS.dangerBg,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
  },
  feedbackErrorText: {
    flex: 1,
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  feedbackSuccess: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: SPACING.sm,
    backgroundColor: COLORS.successBg,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
  },
  feedbackSuccessText: {
    flex: 1,
    color: COLORS.success,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  presetLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
  },
  presetRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
    marginBottom: SPACING.md,
  },
  presetChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSoft,
  },
  presetChipActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  presetText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  presetTextActive: {
    color: COLORS.primary,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.canopy,
    paddingVertical: 14,
    borderRadius: RADIUS.md,
  },
  saveBtnDisabled: {
    backgroundColor: '#94A3B8',
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  ruleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: SPACING.sm,
  },
  ruleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ruleIconBox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ruleKey: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  ruleVal: {
    fontSize: 12.5,
    color: COLORS.textPrimary,
    fontWeight: '700',
    textAlign: 'right',
    flex: 1,
  },
  ruleValMono: {
    fontSize: 11.5,
    color: COLORS.primary,
    fontWeight: '700',
    textAlign: 'right',
    flex: 1,
  },
});
