/**
 * AiCopilotScreen.js - Màn hình "Trợ lý AI" (Tab thứ 5 tích hợp Muse Spark / muse2api).
 *
 * Chức năng chính:
 *   - Chat tiếng Việt tự nhiên điều phối khu vườn dựa trên dữ liệu 5 cảm biến, VPD & lịch sử 7 ngày thật.
 *   - 3 nút Gợi ý mẫu 1 chạm cho demo trực tiếp (tưới nhanh + đặt lịch, đổi cây dâu tây, kiểm tra sự cố tuần qua).
 *   - Hỗ trợ chế độ Xác nhận An toàn (AiActionCard) hoặc Tự động thực thi (Admin) luôn bảo vệ khóa nước <= 15%.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, LAYOUT, RADIUS, SHADOWS, SPACING } from '../constants/theme';
import { backendApiService } from '../services/BackendApiService';
import AiActionCard from '../components/AiActionCard';

const QUICK_PROMPTS = [
  {
    id: 'water_and_schedule',
    icon: 'water-outline',
    short: 'Tưới mát 3p + Đặt lịch 6h',
    prompt:
      'Chiều nay nắng gắt quá, tưới mát cho vườn 3 phút rồi đặt lịch 6h sáng mai tưới tiếp nhé',
  },
  {
    id: 'apply_strawberry',
    icon: 'leaf-outline',
    short: 'Chuyển chăm cây Dâu tây',
    prompt: 'Chuyển cấu hình vườn sang chăm cây dâu tây giúp mình',
  },
  {
    id: 'weekly_check',
    icon: 'shield-checkmark-outline',
    short: 'Kiểm tra sự cố tuần qua',
    prompt: 'Kiểm tra giúp tuần qua vườn có sự cố gì bất thường không?',
  },
];

export default function AiCopilotScreen({ navigation }) {
  const [apiState, setApiState] = useState(() => backendApiService.getState());
  const [aiStatus, setAiStatus] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [autoExecute, setAutoExecute] = useState(false);
  const [sending, setSending] = useState(false);
  const [busyToken, setBusyToken] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const scrollRef = useRef(null);

  useEffect(() => {
    return backendApiService.subscribe((next) => {
      setApiState(next);
    });
  }, []);

  const loadAiData = useCallback(async () => {
    if (!backendApiService.getState().isAuthenticated) return;
    const [statusRes, histRes] = await Promise.all([
      backendApiService.fetchAiStatus(),
      backendApiService.fetchAiHistory(30),
    ]);
    if (statusRes.ok || statusRes.mode) {
      setAiStatus(statusRes);
    }
    if (histRes.ok) {
      setMessages(histRes.messages || []);
    }
  }, []);

  useEffect(() => {
    if (apiState.isAuthenticated) {
      loadAiData();
    }
  }, [apiState.isAuthenticated, loadAiData]);

  const scrollToEnd = () => {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 80);
  };

  const handleSend = async (customText = null) => {
    const content = (customText ?? inputText).trim();
    if (!content || sending) return;

    setErrorMsg(null);
    if (customText === null) setInputText('');

    const tempUserMsg = {
      id: `local_u_${Date.now()}`,
      role: 'user',
      content,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    scrollToEnd();

    setSending(true);
    const res = await backendApiService.sendAiChat({
      message: content,
      autoExecute: apiState.isAdmin ? autoExecute : false,
    });
    setSending(false);

    if (!res.ok) {
      setErrorMsg(res.error || 'Không thể gửi tin nhắn tới Trợ lý AI.');
      return;
    }

    const assistantMsg = {
      id: `local_a_${Date.now()}`,
      role: 'assistant',
      content: res.reply,
      modelUsed: res.modelUsed,
      pendingAction: res.pendingAction || null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, assistantMsg]);
    scrollToEnd();
  };

  const handleExecuteAction = async (token) => {
    setErrorMsg(null);
    setBusyToken(token);
    const res = await backendApiService.executeAiAction(token);
    setBusyToken(null);

    if (!res.ok) {
      setErrorMsg(res.error || 'Thực thi hành động thất bại.');
      return;
    }

    setMessages((prev) =>
      prev.map((m) =>
        m.pendingAction?.token === token
          ? {
              ...m,
              pendingAction: {
                ...m.pendingAction,
                status: res.status,
                results: res.results || [],
              },
            }
          : m
      )
    );
  };

  const handleCancelAction = async (token) => {
    setErrorMsg(null);
    setBusyToken(token);
    const res = await backendApiService.cancelAiAction(token);
    setBusyToken(null);

    if (!res.ok) {
      setErrorMsg(res.error || 'Hủy hành động thất bại.');
      return;
    }

    setMessages((prev) =>
      prev.map((m) =>
        m.pendingAction?.token === token
          ? {
              ...m,
              pendingAction: {
                ...m.pendingAction,
                status: 'cancelled',
              },
            }
          : m
      )
    );
  };

  const handleClearChat = async () => {
    const res = await backendApiService.clearAiHistory();
    if (res.ok) {
      setMessages([]);
      setErrorMsg(null);
    }
  };

  const handleKeyPress = (e) => {
    if (
      Platform.OS === 'web' &&
      e?.nativeEvent?.key === 'Enter' &&
      !e?.nativeEvent?.shiftKey
    ) {
      e.preventDefault?.();
      handleSend(null);
    }
  };

  const isMuseOnline = aiStatus?.mode === 'muse2api';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.pageWrap}>
          {/* Compact Canopy Header */}
          <View style={[styles.heroHeader, SHADOWS.hero]}>
            <View style={styles.heroDecorCircle} />
            <View style={styles.heroTopRow}>
              <View style={styles.brandRow}>
                <View style={styles.brandIconWrap}>
                  <Ionicons
                    name="sparkles"
                    size={15}
                    color={COLORS.mintBright}
                  />
                </View>
                <View>
                  <Text style={styles.heroTitle}>Trợ lý AI</Text>
                  <Text style={styles.heroSub}>
                    Điều khiển &amp; tư vấn chăm sóc vườn
                  </Text>
                </View>
              </View>

              {apiState.isAuthenticated ? (
                <View style={styles.headerActions}>
                  <View
                    style={[
                      styles.gatewayBadge,
                      isMuseOnline
                        ? styles.gatewayOnline
                        : styles.gatewayFallback,
                    ]}
                  >
                    <View
                      style={[
                        styles.gatewayDot,
                        {
                          backgroundColor: isMuseOnline
                            ? COLORS.mintBright
                            : '#FCD34D',
                        },
                      ]}
                    />
                    <Text style={styles.gatewayBadgeText}>
                      {isMuseOnline ? 'AI Sẵn sàng' : 'Dự phòng'}
                    </Text>
                  </View>

                  {messages.length > 0 ? (
                    <TouchableOpacity
                      style={styles.clearIconBtn}
                      onPress={handleClearChat}
                      accessibilityLabel="Xóa lịch sử trò chuyện AI"
                    >
                      <Ionicons
                        name="trash-outline"
                        size={15}
                        color={COLORS.mintSoft}
                      />
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}
            </View>
          </View>

          {!apiState.isAuthenticated ? (
            <View style={[styles.card, SHADOWS.card]}>
              <View style={styles.emptyAuthWrap}>
                <View style={styles.emptyIconCircle}>
                  <Ionicons
                    name="sparkles-outline"
                    size={26}
                    color={COLORS.primary}
                  />
                </View>
                <Text style={styles.emptyTitle}>
                  Đăng nhập để dùng Trợ lý AI
                </Text>
                <Text style={styles.emptyDesc}>
                  Hãy đăng nhập tài khoản ở tab &quot;Hệ thống&quot; để trò chuyện với
                  Trợ lý AI và ra lệnh điều khiển vườn an toàn (luôn khóa bơm khi
                  mực nước ≤ 15%).
                </Text>
                <TouchableOpacity
                  style={styles.goAuthBtn}
                  onPress={() => navigation.navigate('Connection')}
                  activeOpacity={0.85}
                >
                  <Ionicons name="log-in-outline" size={17} color="#FFFFFF" />
                  <Text style={styles.goAuthBtnText}>
                    Đi tới Đăng nhập
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <>
              {/* Admin Execution Safety Switch */}
              {apiState.isAdmin ? (
                <View style={[styles.modeBar, SHADOWS.card]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modeTitle}>
                      {autoExecute
                        ? 'Tự động thực hiện lệnh ngay'
                        : 'Hỏi xác nhận trước khi thực hiện (An toàn)'}
                    </Text>
                    <Text style={styles.modeSub}>
                      {autoExecute
                        ? 'AI chạy thẳng lệnh hợp lệ (vẫn khóa bơm khi nước ≤ 15%)'
                        : 'AI hiện nút để bạn xem và bấm đồng ý trước khi bật thiết bị'}
                    </Text>
                  </View>
                  <Switch
                    value={autoExecute}
                    onValueChange={setAutoExecute}
                    trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
                    thumbColor={autoExecute ? COLORS.primary : '#F8FAFC'}
                  />
                </View>
              ) : null}

              {/* Quick Demo Prompt Chips */}
              <View style={styles.chipsWrap}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipsRow}
                >
                  {QUICK_PROMPTS.map((q) => (
                    <TouchableOpacity
                      key={q.id}
                      style={styles.quickChip}
                      disabled={sending}
                      onPress={() => handleSend(q.prompt)}
                      activeOpacity={0.8}
                    >
                      <Ionicons
                        name={q.icon}
                        size={14}
                        color={COLORS.primary}
                      />
                      <Text style={styles.quickChipText}>{q.short}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>

              {/* Chat Thread */}
              <ScrollView
                ref={scrollRef}
                style={styles.chatScroll}
                contentContainerStyle={styles.chatContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {messages.length === 0 ? (
                  <View style={styles.welcomeBox}>
                    <Ionicons
                      name="chatbubbles-outline"
                      size={28}
                      color={COLORS.primary}
                    />
                    <Text style={styles.welcomeTitle}>
                      Xin chào! Mình là Trợ lý AI Smart Garden
                    </Text>
                    <Text style={styles.welcomeSub}>
                      Bạn có thể chạm nhanh một trong 3 gợi ý phía trên hoặc nhập
                      câu lệnh tiếng Việt bất kỳ (ví dụ: &quot;Đặt lịch 6h sáng
                      tưới 5 phút&quot;, &quot;Độ ẩm và thời tiết hôm nay thế nào?&quot;).
                    </Text>
                  </View>
                ) : (
                  messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    return (
                      <View
                        key={msg.id}
                        style={[
                          styles.bubbleWrap,
                          isUser ? styles.bubbleWrapUser : styles.bubbleWrapAi,
                        ]}
                      >
                        <View
                          style={[
                            styles.bubble,
                            isUser ? styles.bubbleUser : styles.bubbleAi,
                          ]}
                        >
                          {!isUser && msg.modelUsed ? (
                            <Text style={styles.modelTag}>
                              {msg.modelUsed === 'local-agronomy-fallback'
                                ? 'Trợ lý dự phòng'
                                : 'Trợ lý AI (Muse Spark)'}
                            </Text>
                          ) : null}
                          <Text
                            style={[
                              styles.bubbleText,
                              isUser && styles.bubbleTextUser,
                            ]}
                          >
                            {msg.content}
                          </Text>

                          {!isUser && msg.pendingAction ? (
                            <AiActionCard
                              pendingAction={msg.pendingAction}
                              isAdmin={apiState.isAdmin}
                              busyToken={busyToken}
                              onExecute={handleExecuteAction}
                              onCancel={handleCancelAction}
                            />
                          ) : null}
                        </View>
                      </View>
                    );
                  })
                )}

                {sending ? (
                  <View style={[styles.bubbleWrap, styles.bubbleWrapAi]}>
                    <View style={[styles.bubble, styles.bubbleAi, styles.typingRow]}>
                      <ActivityIndicator size="small" color={COLORS.primary} />
                      <Text style={styles.typingText}>
                        Trợ lý AI đang phân tích cảm biến...
                      </Text>
                    </View>
                  </View>
                ) : null}
              </ScrollView>

              {errorMsg ? (
                <View style={styles.errBanner}>
                  <Ionicons
                    name="alert-circle"
                    size={15}
                    color={COLORS.danger}
                  />
                  <Text style={styles.errText}>{errorMsg}</Text>
                </View>
              ) : null}

              {/* Composer */}
              <View style={[styles.composerBar, SHADOWS.card]}>
                <TextInput
                  style={styles.composerInput}
                  value={inputText}
                  onChangeText={setInputText}
                  onKeyPress={handleKeyPress}
                  placeholder="Nhắn lệnh tiếng Việt (Enter để gửi)..."
                  placeholderTextColor={COLORS.textMuted}
                  multiline
                  maxLength={500}
                  editable={!sending}
                  accessibilityLabel="Nhập câu lệnh cho Trợ lý AI"
                />
                <TouchableOpacity
                  style={[
                    styles.sendBtn,
                    (!inputText.trim() || sending) && styles.sendBtnDisabled,
                  ]}
                  onPress={() => handleSend(null)}
                  disabled={!inputText.trim() || sending}
                  activeOpacity={0.85}
                  accessibilityLabel="Gửi lệnh cho Trợ lý AI"
                >
                  <Ionicons name="send" size={18} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  pageWrap: {
    flex: 1,
    width: '100%',
    maxWidth: LAYOUT.maxWidth,
    alignSelf: 'center',
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: 92,
  },
  heroHeader: {
    backgroundColor: COLORS.canopy,
    borderRadius: RADIUS.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: 11,
    marginBottom: SPACING.xs + 2,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: COLORS.canopyBorder,
  },
  heroDecorCircle: {
    position: 'absolute',
    right: -35,
    top: -35,
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: 'rgba(110, 231, 183, 0.09)',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
  },
  brandIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(110, 231, 183, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroEyebrow: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.1,
    color: COLORS.mintBright,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  gatewayBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  gatewayOnline: {
    backgroundColor: 'rgba(110, 231, 183, 0.18)',
  },
  gatewayFallback: {
    backgroundColor: 'rgba(251, 191, 36, 0.18)',
  },
  gatewayDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  gatewayBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  clearIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  heroSub: {
    fontSize: 11.5,
    color: COLORS.textOnDarkMuted,
    marginTop: 1,
    lineHeight: 15,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyAuthWrap: {
    alignItems: 'center',
    paddingVertical: SPACING.md,
  },
  emptyIconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 6,
    textAlign: 'center',
  },
  emptyDesc: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: SPACING.md,
  },
  goAuthBtn: {
    minHeight: 46,
    paddingHorizontal: 20,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.canopy,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  goAuthBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
  modeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: SPACING.xs,
  },
  modeTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  modeSub: {
    fontSize: 10.5,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  chipsWrap: {
    marginBottom: SPACING.xs,
  },
  chipsRow: {
    gap: 6,
    paddingVertical: 2,
  },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  quickChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  chatScroll: {
    flex: 1,
  },
  chatContent: {
    paddingVertical: SPACING.xs,
    gap: 10,
  },
  welcomeBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    alignItems: 'center',
    marginTop: SPACING.sm,
  },
  welcomeTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 8,
    textAlign: 'center',
  },
  welcomeSub: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 6,
  },
  bubbleWrap: {
    flexDirection: 'row',
    width: '100%',
  },
  bubbleWrapUser: {
    justifyContent: 'flex-end',
  },
  bubbleWrapAi: {
    justifyContent: 'flex-start',
  },
  bubble: {
    maxWidth: '90%',
    borderRadius: RADIUS.lg,
    padding: 12,
  },
  bubbleUser: {
    backgroundColor: COLORS.canopy,
    borderBottomRightRadius: 4,
  },
  bubbleAi: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderBottomLeftRadius: 4,
  },
  modelTag: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.primary,
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  bubbleText: {
    fontSize: 13.5,
    lineHeight: 20,
    color: COLORS.textPrimary,
  },
  bubbleTextUser: {
    color: COLORS.textOnDark,
  },
  typingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  typingText: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  errBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.dangerBg,
    borderRadius: RADIUS.sm,
    padding: 8,
    marginBottom: 6,
  },
  errText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.danger,
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    padding: 6,
    marginTop: 4,
  },
  composerInput: {
    flex: 1,
    minHeight: 42,
    maxHeight: 96,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13.5,
    color: COLORS.textPrimary,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: COLORS.canopy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: '#94A3B8',
  },
});
