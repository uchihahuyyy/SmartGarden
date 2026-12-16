/**
 * BackendAccountCard.js - Thẻ quản lý kết nối Sidecar Backend & Tài khoản JWT.
 * Cho phép cấu hình URL máy chủ Backend, kiểm tra trạng thái SQL/MQTT Worker,
 * và Đăng ký / Đăng nhập / Đăng xuất tài khoản quản trị khu vườn.
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../constants/theme';
import { backendApiService } from '../services/BackendApiService';

export default function BackendAccountCard() {
  const [apiState, setApiState] = useState(() => backendApiService.getState());
  const [urlInput, setUrlInput] = useState(
    () => backendApiService.getState().baseUrl
  );
  const [authTab, setAuthTab] = useState('login'); // 'login' | 'register'
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: 'error' | 'success', text }

  useEffect(() => {
    return backendApiService.subscribe((next) => {
      setApiState(next);
    });
  }, []);

  const isOnline = apiState.backendStatus === 'online';

  const handleSaveAndPing = async () => {
    setFeedback(null);
    setBusy(true);
    backendApiService.setBaseUrl(urlInput);
    const res = await backendApiService.checkHealth();
    setBusy(false);
    if (res.ok) {
      setFeedback({
        type: 'success',
        text: `Kết nối máy chủ thành công (Cơ sở dữ liệu & MQTT đều sẵn sàng).`,
      });
    } else {
      setFeedback({
        type: 'error',
        text: res.error || 'Không thể kết nối Backend.',
      });
    }
  };

  const handleAuthSubmit = async () => {
    setFeedback(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setFeedback({
        type: 'error',
        text: 'Vui lòng nhập đầy đủ Email và Mật khẩu.',
      });
      return;
    }
    if (authTab === 'register' && fullName.trim().length < 2) {
      setFeedback({
        type: 'error',
        text: 'Họ tên phải có ít nhất 2 ký tự.',
      });
      return;
    }

    setBusy(true);
    backendApiService.setBaseUrl(urlInput);
    const res =
      authTab === 'register'
        ? await backendApiService.register({
            email: trimmedEmail,
            password,
            fullName: fullName.trim(),
          })
        : await backendApiService.login({
            email: trimmedEmail,
            password,
          });
    setBusy(false);

    if (!res.ok) {
      setFeedback({
        type: 'error',
        text: res.error || 'Xác thực thất bại.',
      });
      return;
    }

    setPassword('');
    setFeedback({
      type: 'success',
      text:
        authTab === 'register'
          ? `Đăng ký thành công quyền ${res.user.role.toUpperCase()}!`
          : `Xin chào ${res.user.fullName}!`,
    });
  };

  const handleLogout = async () => {
    await backendApiService.logout();
    setFeedback({
      type: 'success',
      text: 'Đã đăng xuất tài khoản thành công.',
    });
  };

  return (
    <View style={[styles.card, SHADOWS.card]}>
      <View style={styles.cardHeader}>
        <View style={styles.cardIconWrap}>
          <Ionicons name="cloud-done-outline" size={18} color={COLORS.info} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>Máy chủ &amp; Tài khoản</Text>
          <Text style={styles.cardSub}>
            Đăng nhập để dùng Trợ lý AI, hẹn giờ tự động &amp; cảnh báo Telegram
          </Text>
        </View>
        <View
          style={[
            styles.statusPill,
            isOnline ? styles.statusOnline : styles.statusOffline,
          ]}
        >
          <View
            style={[
              styles.statusDot,
              { backgroundColor: isOnline ? COLORS.success : COLORS.warning },
            ]}
          />
          <Text
            style={[
              styles.statusPillText,
              { color: isOnline ? COLORS.success : COLORS.warning },
            ]}
          >
            {isOnline ? 'ĐÃ KẾT NỐI' : 'CHƯA KẾT NỐI'}
          </Text>
        </View>
      </View>

      {/* URL Backend */}
      <Text style={styles.label}>Địa chỉ máy chủ (Backend)</Text>
      <View style={styles.urlRow}>
        <TextInput
          style={styles.urlInput}
          value={urlInput}
          onChangeText={setUrlInput}
          placeholder="http://localhost:4000"
          placeholderTextColor={COLORS.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="Địa chỉ máy chủ Backend API"
        />
        <TouchableOpacity
          style={styles.pingBtn}
          onPress={handleSaveAndPing}
          disabled={busy}
          activeOpacity={0.85}
        >
          {busy ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <Ionicons name="pulse-outline" size={15} color="#FFFFFF" />
              <Text style={styles.pingBtnText}>Kiểm tra</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {apiState.isAuthenticated && apiState.user ? (
        <View style={styles.profileBox}>
          <View style={styles.profileTop}>
            <View style={styles.avatarCircle}>
              <Ionicons name="person" size={18} color={COLORS.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.profileName}>{apiState.user.fullName}</Text>
              <Text style={styles.profileEmail}>{apiState.user.email}</Text>
            </View>
            <View
              style={[
                styles.roleBadge,
                apiState.isAdmin ? styles.roleAdmin : styles.roleViewer,
              ]}
            >
              <Text
                style={[
                  styles.roleText,
                  {
                    color: apiState.isAdmin
                      ? COLORS.primaryDark
                      : COLORS.info,
                  },
                ]}
              >
                {apiState.isAdmin ? 'QUẢN TRỊ (ADMIN)' : 'CHỈ XEM (VIEWER)'}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.docsBtn}
            onPress={() => Linking.openURL(backendApiService.getDocsUrl())}
            activeOpacity={0.85}
          >
            <Ionicons name="document-text-outline" size={16} color={COLORS.info} />
            <Text style={styles.docsBtnText}>Xem tài liệu API (/api/docs)</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.logoutBtn}
            onPress={handleLogout}
            activeOpacity={0.85}
          >
            <Ionicons name="log-out-outline" size={16} color={COLORS.danger} />
            <Text style={styles.logoutBtnText}>Đăng xuất tài khoản</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.authBox}>
          <View style={styles.segmentRow}>
            <TouchableOpacity
              style={[
                styles.segmentBtn,
                authTab === 'login' && styles.segmentBtnActive,
              ]}
              onPress={() => {
                setAuthTab('login');
                setFeedback(null);
              }}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.segmentText,
                  authTab === 'login' && styles.segmentTextActive,
                ]}
              >
                Đăng nhập
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.segmentBtn,
                authTab === 'register' && styles.segmentBtnActive,
              ]}
              onPress={() => {
                setAuthTab('register');
                setFeedback(null);
              }}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.segmentText,
                  authTab === 'register' && styles.segmentTextActive,
                ]}
              >
                Đăng ký mới
              </Text>
            </TouchableOpacity>
          </View>

          {authTab === 'register' ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Họ và tên</Text>
              <TextInput
                style={styles.textInput}
                value={fullName}
                onChangeText={setFullName}
                placeholder="Nguyễn Văn A"
                placeholderTextColor={COLORS.textMuted}
                accessibilityLabel="Họ và tên"
              />
            </View>
          ) : null}

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Email tài khoản</Text>
            <TextInput
              style={styles.textInput}
              value={email}
              onChangeText={setEmail}
              placeholder="admin@smartgarden.vn"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Email tài khoản"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Mật khẩu (tối thiểu 8 ký tự)</Text>
            <TextInput
              style={styles.textInput}
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              placeholderTextColor={COLORS.textMuted}
              secureTextEntry
              accessibilityLabel="Mật khẩu"
            />
          </View>

          <TouchableOpacity
            style={styles.submitBtn}
            onPress={handleAuthSubmit}
            disabled={busy}
            activeOpacity={0.85}
          >
            <Ionicons
              name={
                authTab === 'register'
                  ? 'person-add-outline'
                  : 'log-in-outline'
              }
              size={17}
              color="#FFFFFF"
            />
            <Text style={styles.submitBtnText}>
              {authTab === 'register'
                ? 'Tạo tài khoản (Tài khoản đầu là Admin)'
                : 'Đăng nhập Cloud Backend'}
            </Text>
          </TouchableOpacity>
        </View>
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
    backgroundColor: COLORS.infoBg,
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
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  statusOnline: {
    backgroundColor: COLORS.successBg,
  },
  statusOffline: {
    backgroundColor: COLORS.warningBg,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusPillText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  urlRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: SPACING.sm,
  },
  urlInput: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    fontSize: 13,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.surfaceSoft,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  },
  pingBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  pingBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  authBox: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADIUS.sm,
    padding: 3,
    marginBottom: SPACING.sm,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  segmentBtnActive: {
    backgroundColor: COLORS.surface,
  },
  segmentText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  segmentTextActive: {
    color: COLORS.canopy,
    fontWeight: '800',
  },
  fieldGroup: {
    marginBottom: 10,
  },
  fieldLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  textInput: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    fontSize: 13.5,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.surface,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  },
  submitBtn: {
    minHeight: 46,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.canopy,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  profileBox: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  profileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: SPACING.sm,
  },
  avatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileName: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  profileEmail: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  roleBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  roleAdmin: {
    backgroundColor: COLORS.primaryLight,
  },
  roleViewer: {
    backgroundColor: COLORS.infoBg,
  },
  roleText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  logoutBtn: {
    minHeight: 42,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    backgroundColor: COLORS.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  docsBtn: {
    minHeight: 42,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    backgroundColor: COLORS.infoBg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: 8,
  },
  docsBtnText: {
    color: COLORS.info,
    fontSize: 12.5,
    fontWeight: '800',
  },
  logoutBtnText: {
    color: COLORS.danger,
    fontSize: 12.5,
    fontWeight: '800',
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
