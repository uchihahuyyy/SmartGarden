/**
 * AlertChannelsCard.js - Thẻ cấu hình kênh nhận cảnh báo ngoài ứng dụng
 * (Telegram Bot, Email SMTP & Thời gian nghỉ chống spam Cooldown) trên Cloud Backend.
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../constants/theme';
import { backendApiService } from '../services/BackendApiService';

const COOLDOWN_PRESETS = [5, 10, 30];

export default function AlertChannelsCard() {
  const [apiState, setApiState] = useState(() => backendApiService.getState());
  const [telegramEnabled, setTelegramEnabled] = useState(false);
  const [telegramChatId, setTelegramChatId] = useState('');
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [notifyEmail, setNotifyEmail] = useState('');
  const [cooldownMin, setCooldownMin] = useState(10);
  const [hasBotToken, setHasBotToken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    return backendApiService.subscribe((next) => {
      setApiState(next);
    });
  }, []);

  useEffect(() => {
    if (!apiState.isAuthenticated) return;
    let active = true;
    backendApiService.fetchSettings().then((res) => {
      if (!active || !res.ok) return;
      const s = res.settings;
      setTelegramEnabled(Boolean(s.telegramEnabled));
      setTelegramChatId(s.telegramChatId || '');
      setEmailEnabled(Boolean(s.emailEnabled));
      setNotifyEmail(s.notifyEmail || '');
      setCooldownMin(s.alertCooldownMin || 10);
      setHasBotToken(Boolean(s.hasTelegramBotToken));
    });
    return () => {
      active = false;
    };
  }, [apiState.isAuthenticated]);

  const handleSaveAlerts = async () => {
    setFeedback(null);
    setBusy(true);
    const res = await backendApiService.updateSettings({
      telegramEnabled,
      telegramChatId: telegramChatId.trim(),
      emailEnabled,
      notifyEmail: notifyEmail.trim(),
      alertCooldownMin: cooldownMin,
    });
    setBusy(false);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    setFeedback({
      type: 'success',
      text: 'Đã lưu cài đặt cảnh báo thành công.',
    });
  };

  const handleTestNotify = async () => {
    setFeedback(null);
    setBusy(true);
    const res = await backendApiService.sendTestNotification();
    setBusy(false);

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    if (res.sent) {
      setFeedback({
        type: 'success',
        text: `Đã gửi tin kiểm thử qua: ${res.channels.join(', ')}.`,
      });
    } else {
      setFeedback({
        type: 'error',
        text: 'Chưa có kênh nào gửi được (hãy bật kênh và kiểm tra lại Mã nhận tin Telegram / Email).',
      });
    }
  };

  return (
    <View style={[styles.card, SHADOWS.card]}>
      <View style={styles.cardHeader}>
        <View style={styles.cardIconWrap}>
          <Ionicons
            name="notifications-outline"
            size={18}
            color={COLORS.warning}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>Nhận cảnh báo Telegram &amp; Email</Text>
          <Text style={styles.cardSub}>
            Tự báo tin nhắn khi bồn cạn nước ≤ 15% hoặc thiết bị mất kết nối
          </Text>
        </View>
      </View>

      {!apiState.isAuthenticated ? (
        <View style={styles.noticeBox}>
          <Ionicons
            name="information-circle-outline"
            size={17}
            color={COLORS.info}
          />
          <Text style={styles.noticeText}>
            Đăng nhập tài khoản quản trị ở tab &quot;Hệ thống&quot; để bật nhận cảnh
            báo tự động qua Telegram / Email.
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.channelBox}>
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.channelTitle}>Cảnh báo qua Telegram</Text>
                <Text style={styles.channelHint}>
                  {hasBotToken
                    ? 'Bot Telegram đã kết nối sẵn trên máy chủ'
                    : 'Chưa cấu hình Bot Telegram trên máy chủ'}
                </Text>
              </View>
              <Switch
                value={telegramEnabled}
                disabled={!apiState.isAdmin}
                onValueChange={setTelegramEnabled}
                trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
                thumbColor={telegramEnabled ? COLORS.primary : '#F8FAFC'}
              />
            </View>
            <TextInput
              style={styles.input}
              value={telegramChatId}
              editable={apiState.isAdmin}
              onChangeText={setTelegramChatId}
              placeholder="Nhập Telegram Chat ID (VD: 987654321)"
              placeholderTextColor={COLORS.textMuted}
              accessibilityLabel="Telegram Chat ID"
            />
          </View>

          <View style={styles.channelBox}>
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.channelTitle}>Cảnh báo qua Email</Text>
                <Text style={styles.channelHint}>
                  Gửi email cảnh báo khẩn cấp tới hộp thư của bạn
                </Text>
              </View>
              <Switch
                value={emailEnabled}
                disabled={!apiState.isAdmin}
                onValueChange={setEmailEnabled}
                trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
                thumbColor={emailEnabled ? COLORS.primary : '#F8FAFC'}
              />
            </View>
            <TextInput
              style={styles.input}
              value={notifyEmail}
              editable={apiState.isAdmin}
              onChangeText={setNotifyEmail}
              placeholder="alert@example.com"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              accessibilityLabel="Email nhận cảnh báo"
            />
          </View>

          <Text style={styles.cooldownLabel}>
            Khoảng nghỉ giữa 2 lần báo (tránh gửi lặp liên tục)
          </Text>
          <View style={styles.cooldownRow}>
            {COOLDOWN_PRESETS.map((min) => {
              const active = cooldownMin === min;
              return (
                <TouchableOpacity
                  key={min}
                  style={[
                    styles.cooldownChip,
                    active && styles.cooldownChipActive,
                  ]}
                  disabled={!apiState.isAdmin}
                  onPress={() => setCooldownMin(min)}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.cooldownChipText,
                      active && styles.cooldownChipTextActive,
                    ]}
                  >
                    {min} phút
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {apiState.isAdmin ? (
            <View style={styles.actionRow}>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleSaveAlerts}
                disabled={busy}
                activeOpacity={0.85}
              >
                {busy ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="save-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.saveBtnText}>Lưu cấu hình</Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.testBtn}
                onPress={handleTestNotify}
                disabled={busy}
                activeOpacity={0.85}
              >
                <Ionicons
                  name="paper-plane-outline"
                  size={16}
                  color={COLORS.primary}
                />
                <Text style={styles.testBtnText}>Gửi thử</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <Text style={styles.viewerHint}>
              Tài khoản người xem chỉ xem được, không có quyền thay đổi mục này.
            </Text>
          )}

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
                  feedback.type === 'error'
                    ? 'alert-circle'
                    : 'checkmark-circle'
                }
                size={15}
                color={
                  feedback.type === 'error' ? COLORS.danger : COLORS.success
                }
              />
              <Text
                style={[
                  styles.feedbackText,
                  {
                    color:
                      feedback.type === 'error'
                        ? COLORS.danger
                        : COLORS.success,
                  },
                ]}
              >
                {feedback.text}
              </Text>
            </View>
          ) : null}
        </>
      )}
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
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  cardIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.warningBg,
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
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: COLORS.infoBg,
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
  },
  noticeText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.info,
    fontWeight: '600',
    lineHeight: 17,
  },
  channelBox: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  channelTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  channelHint: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    fontSize: 13,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.surface,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  },
  cooldownLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  cooldownRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: SPACING.md,
  },
  cooldownChip: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSoft,
  },
  cooldownChipActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  cooldownChipText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  cooldownChipTextActive: {
    color: COLORS.primary,
    fontWeight: '800',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  saveBtn: {
    flex: 2,
    minHeight: 46,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.canopy,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
  testBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  testBtnText: {
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: '800',
  },
  viewerHint: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontStyle: 'italic',
    textAlign: 'center',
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
