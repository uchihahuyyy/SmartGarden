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
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { mqttClientService } from '../services/MqttClientService';
import ConnectionBanner from '../components/ConnectionBanner';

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

  const handleChangeText = (text) => {
    setInputValue(text);
    setSuccessMsg(null);
    const check = policy.validate(text);
    setErrorMsg(check.valid ? null : check.error);
  };

  const handleSelectPreset = (val) => {
    setInputValue(String(val));
    setErrorMsg(null);
    setSuccessMsg(null);
  };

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

    setErrorMsg(null);
    setSuccessMsg(
      garden.demoMode
        ? `Đã cập nhật ngưỡng Demo ${check.value}% (${policy.describeBand(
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
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Canopy Header */}
          <View style={styles.heroHeader}>
            <Text style={styles.heroEyebrow}>HYSTERESIS & VALIDATION</Text>
            <Text style={styles.heroTitle}>Cài đặt Ngưỡng Tự động</Text>
            <Text style={styles.heroSub}>
              Kiểm tra hợp lệ qua lớp ThresholdPolicy (0–100%)
            </Text>
          </View>

          {!garden.demoMode ? (
            <ConnectionBanner
              status={garden.connectionStatus}
              reconnectAttempts={garden.reconnectAttempts}
              onReconnectPress={() => mqttClientService.reconnectNow()}
            />
          ) : null}

          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Ionicons name="options-outline" size={20} color={COLORS.primary} />
              <Text style={styles.cardTitle}>Ngưỡng độ ẩm đất tưới cây</Text>
            </View>

            {/* Visual Hysteresis Bar */}
            <View style={styles.rangeBox}>
              <View style={styles.rangeHeader}>
                <Text style={styles.rangeTitle}>Biểu đồ vùng trễ Hysteresis</Text>
                <Text style={styles.rangeActiveVal}>{activePreviewVal}%</Text>
              </View>

              <View style={styles.rangeTrack}>
                <View
                  style={[
                    styles.zoneOn,
                    { width: `${activePreviewVal}%` },
                  ]}
                />
                <View
                  style={[
                    styles.zoneHysteresis,
                    { width: `${Math.max(0, offPreviewVal - activePreviewVal)}%` },
                  ]}
                />
                <View
                  style={[
                    styles.zoneOff,
                    { width: `${Math.max(0, 100 - offPreviewVal)}%` },
                  ]}
                />
              </View>

              <View style={styles.legendRow}>
                <Text style={[styles.legendItem, { color: COLORS.temp }]}>
                  ● Bật &lt; {activePreviewVal}%
                </Text>
                <Text style={[styles.legendItem, { color: COLORS.warning }]}>
                  ● Giữ ({activePreviewVal}–{offPreviewVal}%)
                </Text>
                <Text style={[styles.legendItem, { color: COLORS.success }]}>
                  ● Tắt ≥ {offPreviewVal}%
                </Text>
              </View>
            </View>

            <Text style={styles.inputLabel}>
              Nhập ngưỡng bật bơm mới ({policy.min}–{policy.max}%)
            </Text>
            <View
              style={[
                styles.inputWrap,
                errorMsg ? styles.inputWrapError : null,
              ]}
            >
              <TextInput
                style={styles.input}
                value={inputValue}
                onChangeText={handleChangeText}
                placeholder="Ví dụ: 30"
                placeholderTextColor={COLORS.textMuted}
                keyboardType="number-pad"
                maxLength={6}
              />
              <Text style={styles.percentSuffix}>%</Text>
            </View>

            {errorMsg ? (
              <View style={styles.feedbackError}>
                <Ionicons name="close-circle" size={16} color={COLORS.danger} />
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

            <Text style={styles.presetLabel}>Chọn nhanh:</Text>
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
              <Ionicons name="cloud-upload-outline" size={18} color="#FFFFFF" />
              <Text style={styles.saveBtnText}>
                {garden.canControlDevice
                  ? garden.demoMode
                    ? 'Áp dụng vào Demo Simulator'
                    : 'Lưu & Gửi xuống ESP32'
                  : 'Chưa kết nối Broker'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Ionicons
                name="shield-checkmark-outline"
                size={20}
                color={COLORS.info}
              />
              <Text style={styles.cardTitle}>Quy tắc An toàn & Tự động v2.0</Text>
            </View>

            <View style={styles.ruleRow}>
              <Text style={styles.ruleKey}>Khóa bảo vệ máy bơm</Text>
              <Text style={styles.ruleVal}>
                Mực nước ≤ {GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT}%
              </Text>
            </View>
            <View style={styles.ruleRow}>
              <Text style={styles.ruleKey}>Hysteresis Mái che</Text>
              <Text style={styles.ruleVal}>
                Đóng ≥ {GARDEN_LIMITS.ROOF_CLOSE_TEMP_C}°C · Mở ≤{' '}
                {GARDEN_LIMITS.ROOF_OPEN_TEMP_C}°C
              </Text>
            </View>
            <View style={styles.ruleRow}>
              <Text style={styles.ruleKey}>Hysteresis Đèn (AUTO)</Text>
              <Text style={styles.ruleVal}>
                Bật &lt; {GARDEN_LIMITS.LIGHT_ON_THRESHOLD}% · Tắt ≥{' '}
                {GARDEN_LIMITS.LIGHT_OFF_THRESHOLD}%
              </Text>
            </View>
            <View style={[styles.ruleRow, { borderBottomWidth: 0 }]}>
              <Text style={styles.ruleKey}>Topic MQTT</Text>
              <Text style={styles.ruleValMono}>
                {PUBLISH_TOPICS.THRESHOLD_SOIL}
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.md,
    paddingBottom: 105,
  },
  heroHeader: {
    backgroundColor: COLORS.canopy,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
  },
  heroEyebrow: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.1,
    color: COLORS.mint,
    marginBottom: 4,
  },
  heroTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  heroSub: {
    fontSize: 12.5,
    color: COLORS.textOnDarkMuted,
    marginTop: 4,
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
    gap: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  rangeBox: {
    backgroundColor: COLORS.background,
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
    marginBottom: 8,
  },
  rangeTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  rangeActiveVal: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.primary,
  },
  rangeTrack: {
    flexDirection: 'row',
    height: 10,
    borderRadius: RADIUS.pill,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMuted,
  },
  zoneOn: {
    backgroundColor: COLORS.temp,
    height: '100%',
  },
  zoneHysteresis: {
    backgroundColor: '#F59E0B',
    height: '100%',
  },
  zoneOff: {
    backgroundColor: COLORS.primary,
    height: '100%',
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
    flexWrap: 'wrap',
    gap: 4,
  },
  legendItem: {
    fontSize: 11,
    fontWeight: '700',
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    backgroundColor: COLORS.background,
  },
  inputWrapError: {
    borderColor: COLORS.danger,
    backgroundColor: '#FEF2F2',
  },
  input: {
    flex: 1,
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    paddingVertical: 10,
  },
  percentSuffix: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  feedbackError: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: SPACING.xs,
    backgroundColor: COLORS.dangerBg,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
  },
  feedbackErrorText: {
    flex: 1,
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  feedbackSuccess: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: SPACING.xs,
    backgroundColor: COLORS.successBg,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
  },
  feedbackSuccessText: {
    flex: 1,
    color: COLORS.success,
    fontSize: 12,
    fontWeight: '600',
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
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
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
    paddingVertical: 13,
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
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: SPACING.sm,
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
    fontSize: 12,
    color: COLORS.primary,
    fontWeight: '700',
  },
});
