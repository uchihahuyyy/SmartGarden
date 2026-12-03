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

  const previewBand = validation.valid
    ? policy.describeBand(validation.value)
    : policy.describeBand(garden.soilThreshold);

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
      `Đã gửi ngưỡng ${check.value}% (${policy.describeBand(
        check.value
      )}) tới "${PUBLISH_TOPICS.THRESHOLD_SOIL}" (QoS 1).`
    );
  };

  const getButtonLabel = () => {
    if (!garden.isConnected) return 'Chưa kết nối Broker';
    return 'Lưu & Gửi xuống ESP32';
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
          <Text style={styles.headerTitle}>Cài đặt Ngưỡng & Hysteresis</Text>
          <Text style={styles.headerSub}>
            Validation chặt chẽ qua lớp ThresholdPolicy trước khi publish
          </Text>

          <ConnectionBanner
            status={garden.connectionStatus}
            reconnectAttempts={garden.reconnectAttempts}
            onReconnectPress={() => mqttClientService.reconnectNow()}
          />

          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Ionicons name="options-outline" size={22} color={COLORS.primary} />
              <Text style={styles.cardTitle}>Ngưỡng độ ẩm đất tự tưới</Text>
            </View>

            <Text style={styles.desc}>
              Ở chế độ <Text style={styles.bold}>AUTO</Text>, máy bơm áp dụng
              dải trễ <Text style={styles.bold}>Hysteresis (+15%)</Text> để tránh
              bật/tắt liên tục quanh điểm ngưỡng.
            </Text>

            <View style={styles.currentBox}>
              <View>
                <Text style={styles.currentLabel}>Đang áp dụng:</Text>
                <Text style={styles.hysteresisSub}>
                  {policy.describeBand(garden.soilThreshold)}
                </Text>
              </View>
              <Text style={styles.currentValue}>{garden.soilThreshold}%</Text>
            </View>

            <Text style={styles.inputLabel}>
              Nhập ngưỡng bật bơm ({policy.min}–{policy.max}%)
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

            <View style={styles.previewRow}>
              <Ionicons
                name="git-compare-outline"
                size={15}
                color={COLORS.info}
              />
              <Text style={styles.previewText}>
                Dải Hysteresis dự kiến: {previewBand}
              </Text>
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
              <Text style={styles.saveBtnText}>{getButtonLabel()}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Ionicons
                name="shield-checkmark-outline"
                size={22}
                color={COLORS.info}
              />
              <Text style={styles.cardTitle}>Quy tắc tự động & An toàn v2.0</Text>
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
              <Text style={styles.ruleKey}>Topic nhận ngưỡng</Text>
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
    paddingBottom: SPACING.xl,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  headerSub: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
    marginBottom: SPACING.md,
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
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  desc: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 19,
    marginBottom: SPACING.md,
  },
  bold: {
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  currentBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.primaryLight,
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  currentLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  hysteresisSub: {
    fontSize: 11.5,
    color: COLORS.primary,
    fontWeight: '600',
    marginTop: 2,
  },
  currentValue: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.primary,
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
    fontWeight: '700',
    color: COLORS.textPrimary,
    paddingVertical: 10,
  },
  percentSuffix: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: SPACING.xs,
    paddingHorizontal: 2,
  },
  previewText: {
    fontSize: 12,
    color: COLORS.info,
    fontWeight: '600',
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
    backgroundColor: COLORS.primary,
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
