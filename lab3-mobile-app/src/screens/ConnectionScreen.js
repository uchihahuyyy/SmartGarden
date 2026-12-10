/**
 * ConnectionScreen.js - Màn hình "Hệ thống" (Tab 3: Kết nối & Nhật ký MQTT).
 *
 * Chức năng chính:
 *   - Hiển thị thông số kết nối EMQX Cloud Serverless (Host, WSS :8084/mqtt, User ACL, Client ID),
 *     trạng thái ESP32 ONLINE/OFFLINE (từ LWT `smartgarden/status`) và số lần thử kết nối lại.
 *   - Cho phép bật/tắt tự động kết nối lại, bấm Kết nối lại hoặc Ngắt kết nối chủ động để kiểm thử.
 *   - Cung cấp khung Nhật ký bản tin MQTT thời gian thực gồm 5 bộ lọc (Tất cả, Lệnh gửi,
 *     Trạng thái, Cảm biến, Hệ thống) cùng nút Tạm dừng/Tiếp tục giúp dễ quan sát khi bảo vệ đồ án.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { MQTT_BROKER_CONFIG } from '../constants/mqttConfig';
import { COLORS, LAYOUT, RADIUS, SHADOWS, SPACING } from '../constants/theme';
import { mqttClientService } from '../services/MqttClientService';
import ConnectionBanner from '../components/ConnectionBanner';
import BackendAccountCard from '../components/BackendAccountCard';

const DIR_BADGE = {
  SUB: { bg: 'rgba(56, 189, 248, 0.16)', text: '#38BDF8' },
  PUB: { bg: 'rgba(110, 231, 183, 0.16)', text: '#6EE7B7' },
  DEMO: { bg: 'rgba(251, 191, 36, 0.18)', text: '#FBBF24' },
  SYS: { bg: 'rgba(148, 163, 184, 0.16)', text: '#CBD5E1' },
  ERR: { bg: 'rgba(248, 113, 113, 0.2)', text: '#F87171' },
};

const LOG_FILTERS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'PUB', label: 'Lệnh gửi' },
  { key: 'STATE', label: 'Trạng thái' },
  { key: 'SENSOR', label: 'Cảm biến' },
  { key: 'SYS', label: 'Hệ thống' },
];

// Hàm lọc một dòng nhật ký MQTT theo 5 nhóm hiển thị (ALL, PUB, STATE, SENSOR, SYS)
function matchesFilter(item, filterKey) {
  if (filterKey === 'ALL') return true;
  if (filterKey === 'PUB') return item.direction === 'PUB';
  if (filterKey === 'STATE') {
    return (
      item.direction === 'SUB' &&
      (item.meta === 'RETAIN' ||
        item.topic.endsWith('/state') ||
        item.topic.endsWith('/status'))
    );
  }
  if (filterKey === 'SENSOR') {
    return (
      item.direction === 'SUB' &&
      !item.topic.endsWith('/state') &&
      !item.topic.endsWith('/status')
    );
  }
  if (filterKey === 'SYS') {
    return (
      item.direction === 'SYS' ||
      item.direction === 'ERR' ||
      item.direction === 'DEMO'
    );
  }
  return true;
}

export default function ConnectionScreen() {
  const [garden, setGarden] = useState(() => mqttClientService.getState());
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [pausedSnapshot, setPausedSnapshot] = useState(null);

  useEffect(() => {
    return mqttClientService.subscribe((nextState) => {
      setGarden(nextState);
    });
  }, []);

  const isPaused = pausedSnapshot !== null;
  const sourceLogs = isPaused ? pausedSnapshot : garden.logs;

  const filterCounts = useMemo(() => {
    const counts = {};
    LOG_FILTERS.forEach((f) => {
      counts[f.key] = sourceLogs.filter((item) =>
        matchesFilter(item, f.key)
      ).length;
    });
    return counts;
  }, [sourceLogs]);

  const visibleLogs = useMemo(
    () => sourceLogs.filter((item) => matchesFilter(item, activeFilter)),
    [sourceLogs, activeFilter]
  );

  // Đóng băng danh sách log đang xem (lưu bản chụp tạm thời) trong khi dữ liệu vẫn nhận ngầm
  const handleTogglePause = () => {
    if (isPaused) {
      setPausedSnapshot(null);
    } else {
      setPausedSnapshot(garden.logs);
    }
  };

  const handleClearLogs = () => {
    setPausedSnapshot(null);
    mqttClientService.clearLogs();
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.container}>
          {/* Canopy Header */}
          <View style={[styles.heroHeader, SHADOWS.hero]}>
            <View style={styles.heroDecorCircle} />
            <View style={styles.brandRow}>
              <View style={styles.brandIconWrap}>
                <Ionicons name="pulse" size={13} color={COLORS.mintBright} />
              </View>
              <Text style={styles.heroEyebrow}>SMART GARDEN · MQTT</Text>
            </View>
            <Text style={styles.heroTitle}>Kết nối &amp; Nhật ký MQTT</Text>
            <Text style={styles.heroSub}>
              Theo dõi kết nối EMQX Cloud WSS và bản tin truyền nhận theo thời gian thực
            </Text>
          </View>

          <ConnectionBanner
            status={garden.connectionStatus}
            reconnectAttempts={garden.reconnectAttempts}
            onReconnectPress={() => mqttClientService.reconnectNow()}
          />

          <View style={[styles.card, SHADOWS.card]}>
            <View style={styles.cardHeader}>
              <View style={styles.cardIconWrap}>
                <Ionicons
                  name="server-outline"
                  size={18}
                  color={COLORS.primary}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Thông tin kết nối Broker</Text>
                <Text style={styles.cardSub}>
                  EMQX Cloud Serverless · Bảo mật WSS
                </Text>
              </View>
            </View>

            <InfoRow
              icon="globe-outline"
              label="Máy chủ (Host)"
              value={MQTT_BROKER_CONFIG.host}
            />
            <InfoRow
              icon="lock-closed-outline"
              label="Giao thức / Cổng"
              value={`WSS :${MQTT_BROKER_CONFIG.port}${MQTT_BROKER_CONFIG.path}`}
            />
            <InfoRow
              icon="person-outline"
              label="Tài khoản (ACL)"
              value={MQTT_BROKER_CONFIG.username}
            />
            <InfoRow
              icon="finger-print-outline"
              label="Mã kết nối (Client ID)"
              value={garden.clientId}
            />
            <InfoRow
              icon="hardware-chip-outline"
              label="Trạng thái ESP32"
              value={
                garden.deviceStatus === 'ONLINE'
                  ? 'Trực tuyến (ONLINE)'
                  : garden.deviceStatus === 'OFFLINE'
                  ? 'Ngoại tuyến (OFFLINE)'
                  : 'Đang chờ tín hiệu...'
              }
              valueColor={
                garden.deviceStatus === 'ONLINE'
                  ? COLORS.success
                  : garden.deviceStatus === 'OFFLINE'
                  ? COLORS.warning
                  : COLORS.textSecondary
              }
            />
            <InfoRow
              icon="repeat-outline"
              label="Số lần kết nối lại"
              value={String(garden.reconnectAttempts)}
              isLast={!garden.lastError}
            />
            {garden.lastError ? (
              <InfoRow
                icon="alert-circle-outline"
                label="Lỗi gần nhất"
                value={garden.lastError}
                valueColor={COLORS.danger}
                isLast
              />
            ) : null}

            <View style={styles.switchRow}>
              <View style={{ flex: 1, paddingRight: SPACING.sm }}>
                <Text style={styles.switchTitle}>Tự động kết nối lại</Text>
                <Text style={styles.switchSub}>
                  Thử kết nối lại mỗi {MQTT_BROKER_CONFIG.reconnectDelayMs / 1000}s khi mất mạng
                </Text>
              </View>
              <Switch
                value={garden.autoReconnect}
                onValueChange={(val) => mqttClientService.setAutoReconnect(val)}
                trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
                thumbColor={garden.autoReconnect ? COLORS.primary : '#F8FAFC'}
              />
            </View>

            <View style={styles.btnRow}>
              <TouchableOpacity
                style={[styles.btn, styles.btnPrimary]}
                onPress={() => mqttClientService.reconnectNow()}
                activeOpacity={0.85}
              >
                <Ionicons name="refresh" size={16} color="#FFFFFF" />
                <Text style={styles.btnPrimaryText}>Kết nối lại</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.btn,
                  styles.btnOutline,
                  !garden.isConnected && styles.btnDisabled,
                ]}
                disabled={!garden.isConnected}
                onPress={() => mqttClientService.disconnect()}
                activeOpacity={0.85}
              >
                <Ionicons
                  name="power-outline"
                  size={16}
                  color={COLORS.danger}
                />
                <Text style={styles.btnOutlineText}>Ngắt kết nối</Text>
              </TouchableOpacity>
            </View>
          </View>

          <BackendAccountCard />

          {/* Terminal Dark Log Card */}
          <View style={[styles.terminalCard, SHADOWS.hero]}>
            <View style={styles.logHeader}>
              <View style={styles.logTitleRow}>
                <View
                  style={[
                    styles.liveDot,
                    {
                      backgroundColor: isPaused
                        ? '#FBBF24'
                        : garden.isConnected
                        ? COLORS.mintBright
                        : '#F87171',
                    },
                  ]}
                />
                <Ionicons
                  name="terminal-outline"
                  size={16}
                  color={COLORS.mintBright}
                />
                <Text style={styles.terminalTitle}>
                  Nhật ký bản tin MQTT ({visibleLogs.length})
                </Text>
              </View>

              <View style={styles.logActions}>
                <TouchableOpacity
                  onPress={handleTogglePause}
                  style={[
                    styles.actionChip,
                    isPaused && styles.actionChipActive,
                  ]}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={isPaused ? 'play' : 'pause'}
                    size={12}
                    color={isPaused ? COLORS.canopy : COLORS.mintSoft}
                  />
                  <Text
                    style={[
                      styles.actionChipText,
                      isPaused && styles.actionChipTextActive,
                    ]}
                  >
                    {isPaused ? 'Tiếp tục' : 'Tạm dừng'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleClearLogs}
                  style={styles.clearBtn}
                  activeOpacity={0.8}
                >
                  <Text style={styles.clearBtnText}>Xóa</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Filter Pills */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {LOG_FILTERS.map((f) => {
                const selected = activeFilter === f.key;
                return (
                  <TouchableOpacity
                    key={f.key}
                    style={[
                      styles.filterPill,
                      selected && styles.filterPillActive,
                    ]}
                    onPress={() => setActiveFilter(f.key)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        selected && styles.filterTextActive,
                      ]}
                    >
                      {f.label} ({filterCounts[f.key] ?? 0})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {isPaused ? (
              <View style={styles.pauseNotice}>
                <Ionicons name="pause-circle" size={14} color="#FCD34D" />
                <Text style={styles.pauseNoticeText}>
                  Đang tạm dừng cuộn nhật ký để quan sát (dữ liệu vẫn nhận ngầm).
                </Text>
              </View>
            ) : null}

            {visibleLogs.length === 0 ? (
              <Text style={styles.emptyText}>
                Chưa có bản tin nào trong mục &quot;
                {LOG_FILTERS.find((f) => f.key === activeFilter)?.label}&quot;.
              </Text>
            ) : (
              visibleLogs.map((item) => {
                const badge = DIR_BADGE[item.direction] || DIR_BADGE.SYS;
                return (
                  <View key={item.id} style={styles.logItem}>
                    <View style={styles.logTop}>
                      <View style={styles.logLeft}>
                        <View
                          style={[styles.dirBadge, { backgroundColor: badge.bg }]}
                        >
                          <Text style={[styles.dirText, { color: badge.text }]}>
                            {item.direction}
                          </Text>
                        </View>
                        {item.meta ? (
                          <View style={styles.metaBadge}>
                            <Text style={styles.metaText}>{item.meta}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.logTime}>{item.time}</Text>
                    </View>

                    <Text style={styles.logTopic}>{item.topic}</Text>
                    <Text style={styles.logPayload}>{item.payload}</Text>
                  </View>
                );
              })
            )}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function InfoRow({ icon, label, value, valueColor, isLast = false }) {
  return (
    <View style={[styles.infoRow, isLast && { borderBottomWidth: 0 }]}>
      <View style={styles.infoLabelWrap}>
        <Ionicons name={icon} size={14} color={COLORS.textMuted} />
        <Text style={styles.infoLabel}>{label}</Text>
      </View>
      <Text
        style={[
          styles.infoValue,
          valueColor ? { color: valueColor } : null,
        ]}
        numberOfLines={2}
      >
        {value}
      </Text>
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
    marginBottom: SPACING.sm,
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
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: SPACING.sm,
  },
  infoLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  infoLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  infoValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 12,
    color: COLORS.textPrimary,
    fontWeight: '700',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.sm,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  switchTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  switchSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  btnRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
  btn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
  },
  btnPrimary: {
    backgroundColor: COLORS.canopy,
  },
  btnPrimaryText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  btnOutline: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  btnOutlineText: {
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: '800',
  },
  btnDisabled: {
    opacity: 0.45,
  },
  terminalCard: {
    backgroundColor: COLORS.terminalBg,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.terminalBorder,
  },
  logHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: SPACING.sm,
  },
  logTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  terminalTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  logActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.terminalSurface,
    borderWidth: 1,
    borderColor: COLORS.terminalBorder,
  },
  actionChipActive: {
    backgroundColor: '#FBBF24',
    borderColor: '#FBBF24',
  },
  actionChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.mintSoft,
  },
  actionChipTextActive: {
    color: COLORS.canopy,
  },
  clearBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: COLORS.terminalSurface,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.terminalBorder,
  },
  clearBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textOnDarkMuted,
  },
  filterRow: {
    gap: 6,
    paddingBottom: SPACING.sm,
  },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.terminalSurface,
    borderWidth: 1,
    borderColor: COLORS.terminalBorder,
  },
  filterPillActive: {
    backgroundColor: 'rgba(110, 231, 183, 0.18)',
    borderColor: COLORS.mintBright,
  },
  filterText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textOnDarkMuted,
  },
  filterTextActive: {
    color: COLORS.mintBright,
  },
  pauseNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.3)',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: SPACING.xs,
  },
  pauseNoticeText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    color: '#FDE68A',
  },
  emptyText: {
    fontSize: 12.5,
    color: COLORS.textOnDarkMuted,
    textAlign: 'center',
    paddingVertical: SPACING.md,
  },
  logItem: {
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.terminalBorder,
  },
  logTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  logLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dirBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  dirText: {
    fontSize: 10,
    fontWeight: '800',
  },
  metaBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
    backgroundColor: 'rgba(251, 191, 36, 0.16)',
  },
  metaText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FBBF24',
  },
  logTime: {
    fontSize: 11,
    color: COLORS.textOnDarkMuted,
    fontVariant: ['tabular-nums'],
  },
  logTopic: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.mintSoft,
  },
  logPayload: {
    fontSize: 12,
    color: '#E2E8F0',
    marginTop: 2,
  },
});
