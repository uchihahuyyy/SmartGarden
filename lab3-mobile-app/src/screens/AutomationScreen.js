/**
 * AutomationScreen.js - Màn hình "Lịch hẹn" (Sidecar Backend v2.0).
 *
 * Chức năng chính:
 *   - Đếm ngược thời gian thực phiên tưới đang chạy qua SSE Stream + nút Dừng khẩn cấp.
 *   - Thanh Tưới nhanh 1 chạm (2p / 5p / Đèn 10p) & nút Chạy thử ngay trên từng lịch hẹn.
 *   - Tạo lịch hẹn thông minh có tùy chọn Hoãn khi sắp mưa (Open-Meteo) & Bỏ qua khi đất đủ ẩm.
 *   - Xem nhật ký sự kiện SQL 24/7 và Xuất báo cáo CSV chuẩn tiếng Việt Excel.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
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

const WEEKDAYS = [
  { id: 1, label: 'T2' },
  { id: 2, label: 'T3' },
  { id: 3, label: 'T4' },
  { id: 4, label: 'T5' },
  { id: 5, label: 'T6' },
  { id: 6, label: 'T7' },
  { id: 7, label: 'CN' },
];

const TIME_PRESETS = ['06:00', '08:00', '17:00', '20:00'];

const EVENT_FILTERS = [
  { key: '', label: 'Tất cả' },
  { key: 'danger', label: 'Khẩn cấp' },
  { key: 'warning', label: 'Cảnh báo' },
  { key: 'info', label: 'Hoạt động' },
  { key: 'success', label: 'Ổn định' },
];

const SEVERITY_BADGE = {
  danger: { bg: COLORS.dangerBg, text: COLORS.danger, icon: 'warning-outline' },
  warning: {
    bg: COLORS.warningBg,
    text: COLORS.warning,
    icon: 'alert-circle-outline',
  },
  info: {
    bg: COLORS.infoBg,
    text: COLORS.info,
    icon: 'information-circle-outline',
  },
  success: {
    bg: COLORS.successBg,
    text: COLORS.success,
    icon: 'checkmark-circle-outline',
  },
};

function formatDateTime(iso) {
  if (!iso) return '--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  return `${hh}:${mm} · ${dd}/${mo}`;
}

function formatCountdown(sec) {
  const safe = Math.max(0, Number(sec) || 0);
  const m = String(Math.floor(safe / 60)).padStart(2, '0');
  const s = String(safe % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export default function AutomationScreen({ navigation }) {
  const [apiState, setApiState] = useState(() => backendApiService.getState());
  const [activeTab, setActiveTab] = useState('schedules');
  const [summary24h, setSummary24h] = useState(null);
  const [schedules, setSchedules] = useState([]);
  const [activeRuns, setActiveRuns] = useState([]);
  const [events, setEvents] = useState([]);
  const [severityFilter, setSeverityFilter] = useState('');
  const [loading, setLoading] = useState(false);

  // Form tạo lịch hẹn mới
  const [label, setLabel] = useState('Tưới cây buổi sáng');
  const [targetDevice, setTargetDevice] = useState('PUMP');
  const [startTime, setStartTime] = useState('06:30');
  const [durationMinutes, setDurationMinutes] = useState(5);
  const [daysOfWeek, setDaysOfWeek] = useState([1, 2, 3, 4, 5, 6, 7]);
  const [weatherGuardEnabled, setWeatherGuardEnabled] = useState(true);
  const [skipSoilEnabled, setSkipSoilEnabled] = useState(true);
  const [formMsg, setFormMsg] = useState(null);

  useEffect(() => {
    return backendApiService.subscribe((next) => {
      setApiState(next);
    });
  }, []);

  const loadCloudData = useCallback(async () => {
    if (!backendApiService.getState().isAuthenticated) return;
    setLoading(true);
    const [sumRes, schRes, actRes, evtRes] = await Promise.all([
      backendApiService.fetchTelemetrySummary('24h'),
      backendApiService.fetchSchedules(),
      backendApiService.fetchActiveRuns(),
      backendApiService.fetchEvents({ severity: severityFilter, limit: 30 }),
    ]);
    setLoading(false);

    if (sumRes.ok) setSummary24h(sumRes);
    if (schRes.ok) setSchedules(schRes.schedules || []);
    if (actRes.ok) setActiveRuns(actRes.activeRuns || []);
    if (evtRes.ok) setEvents(evtRes.events || []);
  }, [severityFilter]);

  useEffect(() => {
    if (!apiState.isAuthenticated) return undefined;
    loadCloudData();

    // Kết nối SSE Stream để tự động nhận tiến độ tưới & sự kiện mới không cần bấm Refresh
    const unsubSse = backendApiService.subscribeRealtimeStream((evtName, data) => {
      if (evtName === 'connected' && Array.isArray(data.activeRuns)) {
        setActiveRuns(data.activeRuns);
      } else if (evtName === 'event.created' && data?.id) {
        setEvents((prev) => [data, ...prev.slice(0, 29)]);
      } else if (
        evtName === 'schedule.started' ||
        evtName === 'schedule.completed' ||
        evtName === 'schedule.stopped' ||
        evtName === 'schedules.updated'
      ) {
        loadCloudData();
      }
    });

    return () => {
      unsubSse();
    };
  }, [apiState.isAuthenticated, loadCloudData]);

  // Đếm ngược mượt mỗi giây cho phiên tưới đang chạy
  useEffect(() => {
    if (activeRuns.length === 0) return undefined;
    const id = setInterval(() => {
      setActiveRuns((prev) =>
        prev
          .map((r) => ({
            ...r,
            remainingSeconds: Math.max(0, r.remainingSeconds - 1),
          }))
          .filter((r) => r.remainingSeconds > 0)
      );
    }, 1000);
    return () => clearInterval(id);
  }, [activeRuns.length]);

  const toggleDay = (dayId) => {
    setDaysOfWeek((prev) =>
      prev.includes(dayId)
        ? prev.length > 1
          ? prev.filter((d) => d !== dayId)
          : prev
        : [...prev, dayId].sort((a, b) => a - b)
    );
  };

  const handleQuickRun = async (device, mins, title) => {
    setFormMsg(null);
    const res = await backendApiService.quickRun({
      targetDevice: device,
      durationMinutes: mins,
      label: title,
    });
    if (!res.ok) {
      setFormMsg({ type: 'error', text: res.error });
      return;
    }
    setActiveRuns(res.activeRuns || []);
    setFormMsg({
      type: 'success',
      text: `Đã kích hoạt "${title}" (${mins} phút) — tự hoàn trả AUTO khi xong.`,
    });
  };

  const handleStopAll = async () => {
    const res = await backendApiService.stopActiveRuns();
    if (res.ok) {
      setActiveRuns([]);
      loadCloudData();
    }
  };

  const handleRunScheduleNow = async (item) => {
    setFormMsg(null);
    const res = await backendApiService.runScheduleNow(item.id);
    if (!res.ok) {
      setFormMsg({ type: 'error', text: res.error });
      return;
    }
    loadCloudData();
  };

  const handleCreateSchedule = async () => {
    setFormMsg(null);
    if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(startTime.trim())) {
      setFormMsg({
        type: 'error',
        text: 'Giờ chạy phải đúng định dạng 24h HH:mm (VD: 06:30 hoặc 17:00).',
      });
      return;
    }
    if (label.trim().length < 2) {
      setFormMsg({
        type: 'error',
        text: 'Vui lòng đặt tên lịch hẹn tối thiểu 2 ký tự.',
      });
      return;
    }

    const res = await backendApiService.createSchedule({
      label: label.trim(),
      targetDevice,
      startTime: startTime.trim(),
      durationMinutes,
      daysOfWeek,
      weatherGuardEnabled: targetDevice === 'PUMP' ? weatherGuardEnabled : false,
      skipIfSoilAbove:
        targetDevice === 'PUMP' && skipSoilEnabled ? 65 : null,
    });

    if (!res.ok) {
      setFormMsg({ type: 'error', text: res.error });
      return;
    }

    setSchedules((prev) => [...prev, res.schedule]);
    setFormMsg({
      type: 'success',
      text: `Đã tạo lịch "${res.schedule.label}" (${res.schedule.startTime} · ${res.schedule.durationMinutes} phút).`,
    });
  };

  const handleToggleSchedule = async (item, enabled) => {
    const res = await backendApiService.updateSchedule(item.id, { enabled });
    if (res.ok) {
      setSchedules((prev) =>
        prev.map((s) => (s.id === item.id ? res.schedule : s))
      );
    }
  };

  const handleDeleteSchedule = async (item) => {
    const res = await backendApiService.deleteSchedule(item.id);
    if (res.ok) {
      setSchedules((prev) => prev.filter((s) => s.id !== item.id));
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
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
                <Ionicons
                  name="calendar"
                  size={13}
                  color={COLORS.mintBright}
                />
              </View>
              <Text style={styles.heroEyebrow}>SMART GARDEN · TỰ ĐỘNG HÓA</Text>
            </View>
            <Text style={styles.heroTitle}>Hẹn giờ &amp; Lịch sử sự kiện</Text>
            <Text style={styles.heroSub}>
              Tự hoãn tưới khi sắp mưa, theo dõi đếm ngược tức thì &amp; tải báo cáo Excel
            </Text>
          </View>

          {!apiState.isAuthenticated ? (
            <View style={[styles.card, SHADOWS.card]}>
              <View style={styles.emptyAuthWrap}>
                <View style={styles.emptyIconCircle}>
                  <Ionicons
                    name="lock-closed-outline"
                    size={26}
                    color={COLORS.primary}
                  />
                </View>
                <Text style={styles.emptyTitle}>
                  Đăng nhập tài khoản để dùng Lịch hẹn
                </Text>
                <Text style={styles.emptyDesc}>
                  Điều khiển trực tiếp ở tab &quot;Vườn cây&quot; vẫn hoạt động bình
                  thường. Để hẹn giờ tưới tự động, tưới nhanh và tải báo cáo Excel,
                  hãy đăng nhập ở tab &quot;Hệ thống&quot;.
                </Text>
                <TouchableOpacity
                  style={styles.goAuthBtn}
                  onPress={() => navigation.navigate('Connection')}
                  activeOpacity={0.85}
                >
                  <Ionicons name="log-in-outline" size={17} color="#FFFFFF" />
                  <Text style={styles.goAuthBtnText}>
                    Đi tới Đăng nhập / Đăng ký
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <>
              {/* Active Run Live Countdown Banner */}
              {activeRuns.length > 0 ? (
                <View style={[styles.activeRunBanner, SHADOWS.card]}>
                  <View style={styles.activeRunLeft}>
                    <View style={styles.pulseDot} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.activeRunTitle}>
                        Đang chạy: {activeRuns[0].label}
                      </Text>
                      <Text style={styles.activeRunSub}>
                        Còn lại {formatCountdown(activeRuns[0].remainingSeconds)} · Tự về
                        chế độ {activeRuns[0].previousMode === 'AUTO' ? 'Tự động' : 'Thủ công'}
                      </Text>
                    </View>
                  </View>
                  {apiState.isAdmin ? (
                    <TouchableOpacity
                      style={styles.stopUrgentBtn}
                      onPress={handleStopAll}
                      activeOpacity={0.85}
                    >
                      <Ionicons name="stop-circle" size={16} color="#FFFFFF" />
                      <Text style={styles.stopUrgentText}>Dừng ngay</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}

              {/* 24h Summary Strip */}
              <View style={[styles.summaryGrid, SHADOWS.card]}>
                <View style={styles.summaryCell}>
                  <Text style={styles.summaryNum}>
                    {summary24h?.sampleCount ?? 0}
                  </Text>
                  <Text style={styles.summaryLabel}>Mẫu lưu 24h</Text>
                </View>
                <View style={styles.summaryCell}>
                  <Text style={[styles.summaryNum, { color: COLORS.info }]}>
                    {summary24h?.events?.pumpActivations ?? 0}
                  </Text>
                  <Text style={styles.summaryLabel}>Lần bật bơm</Text>
                </View>
                <View style={styles.summaryCell}>
                  <Text style={[styles.summaryNum, { color: COLORS.danger }]}>
                    {summary24h?.events?.waterLockCount ?? 0}
                  </Text>
                  <Text style={styles.summaryLabel}>Khóa cạn nước</Text>
                </View>
                <View style={styles.summaryCell}>
                  <Text style={[styles.summaryNum, { color: COLORS.warning }]}>
                    {summary24h?.events?.roofCloseCount ?? 0}
                  </Text>
                  <Text style={styles.summaryLabel}>Đóng mái che</Text>
                </View>
              </View>

              {/* Quick Run & CSV Export Bar */}
              <View style={[styles.quickCard, SHADOWS.card]}>
                {apiState.isAdmin ? (
                  <>
                    <Text style={styles.quickLabel}>
                      Kích hoạt nhanh có hẹn giờ tự tắt
                    </Text>
                    <View style={styles.quickRow}>
                      <TouchableOpacity
                        style={styles.quickBtn}
                        onPress={() =>
                          handleQuickRun('PUMP', 2, 'Tưới nhanh 2 phút')
                        }
                        activeOpacity={0.8}
                      >
                        <Ionicons
                          name="water-outline"
                          size={15}
                          color={COLORS.water}
                        />
                        <Text style={styles.quickBtnText}>Tưới 2p</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.quickBtn}
                        onPress={() =>
                          handleQuickRun('PUMP', 5, 'Tưới nhanh 5 phút')
                        }
                        activeOpacity={0.8}
                      >
                        <Ionicons
                          name="water"
                          size={15}
                          color={COLORS.primary}
                        />
                        <Text style={styles.quickBtnText}>Tưới 5p</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.quickBtn}
                        onPress={() =>
                          handleQuickRun('GROWLIGHT', 10, 'Chiếu đèn 10 phút')
                        }
                        activeOpacity={0.8}
                      >
                        <Ionicons
                          name="bulb-outline"
                          size={15}
                          color={COLORS.light}
                        />
                        <Text style={styles.quickBtnText}>Đèn 10p</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                ) : null}

                <View style={styles.csvRow}>
                  <TouchableOpacity
                    style={styles.csvBtn}
                    onPress={() =>
                      Linking.openURL(
                        backendApiService.getReportCsvUrl('telemetry', '24h')
                      )
                    }
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name="download-outline"
                      size={15}
                      color={COLORS.primaryDark}
                    />
                    <Text style={styles.csvBtnText}>Tải Excel Cảm biến</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.csvBtn}
                    onPress={() =>
                      Linking.openURL(
                        backendApiService.getReportCsvUrl('events', '7d')
                      )
                    }
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name="document-attach-outline"
                      size={15}
                      color={COLORS.primaryDark}
                    />
                    <Text style={styles.csvBtnText}>Tải Excel Sự kiện</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* View Switcher + Refresh */}
              <View style={styles.topBarRow}>
                <View style={styles.segmentWrap}>
                  <TouchableOpacity
                    style={[
                      styles.segmentTab,
                      activeTab === 'schedules' && styles.segmentTabActive,
                    ]}
                    onPress={() => setActiveTab('schedules')}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name="alarm-outline"
                      size={15}
                      color={
                        activeTab === 'schedules'
                          ? COLORS.canopy
                          : COLORS.textSecondary
                      }
                    />
                    <Text
                      style={[
                        styles.segmentTabText,
                        activeTab === 'schedules' && styles.segmentTabTextActive,
                      ]}
                    >
                      Lịch hẹn ({schedules.length})
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.segmentTab,
                      activeTab === 'events' && styles.segmentTabActive,
                    ]}
                    onPress={() => setActiveTab('events')}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name="notifications-outline"
                      size={15}
                      color={
                        activeTab === 'events'
                          ? COLORS.canopy
                          : COLORS.textSecondary
                      }
                    />
                    <Text
                      style={[
                        styles.segmentTabText,
                        activeTab === 'events' && styles.segmentTabTextActive,
                      ]}
                    >
                      Lịch sử sự kiện ({events.length})
                    </Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={styles.refreshBtn}
                  onPress={loadCloudData}
                  disabled={loading}
                  activeOpacity={0.8}
                  accessibilityLabel="Làm mới dữ liệu Cloud"
                >
                  {loading ? (
                    <ActivityIndicator size="small" color={COLORS.primary} />
                  ) : (
                    <Ionicons
                      name="refresh"
                      size={18}
                      color={COLORS.primary}
                    />
                  )}
                </TouchableOpacity>
              </View>

              {activeTab === 'schedules' ? (
                <>
                  {apiState.isAdmin ? (
                    <View style={[styles.card, SHADOWS.card]}>
                      <Text style={styles.sectionTitle}>
                        Tạo lịch hẹn tự động thông minh
                      </Text>
                      <Text style={styles.sectionSub}>
                        Tự kiểm tra mực nước &gt; 15%, tự hoãn nếu sắp mưa và trả về
                        chế độ Tự động sau khi chạy xong.
                      </Text>

                      <Text style={styles.fieldLabel}>Tên lịch hẹn</Text>
                      <TextInput
                        style={styles.textInput}
                        value={label}
                        onChangeText={setLabel}
                        placeholder="Tưới cây buổi sáng"
                        placeholderTextColor={COLORS.textMuted}
                      />

                      <Text style={styles.fieldLabel}>Thiết bị điều khiển</Text>
                      <View style={styles.deviceRow}>
                        <TouchableOpacity
                          style={[
                            styles.deviceChip,
                            targetDevice === 'PUMP' && styles.deviceChipActive,
                          ]}
                          onPress={() => setTargetDevice('PUMP')}
                          activeOpacity={0.8}
                        >
                          <Ionicons
                            name="water-outline"
                            size={16}
                            color={
                              targetDevice === 'PUMP'
                                ? COLORS.primary
                                : COLORS.textSecondary
                            }
                          />
                          <Text
                            style={[
                              styles.deviceChipText,
                              targetDevice === 'PUMP' &&
                                styles.deviceChipTextActive,
                            ]}
                          >
                            Máy bơm nước
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[
                            styles.deviceChip,
                            targetDevice === 'GROWLIGHT' &&
                              styles.deviceChipActive,
                          ]}
                          onPress={() => setTargetDevice('GROWLIGHT')}
                          activeOpacity={0.8}
                        >
                          <Ionicons
                            name="bulb-outline"
                            size={16}
                            color={
                              targetDevice === 'GROWLIGHT'
                                ? COLORS.primary
                                : COLORS.textSecondary
                            }
                          />
                          <Text
                            style={[
                              styles.deviceChipText,
                              targetDevice === 'GROWLIGHT' &&
                                styles.deviceChipTextActive,
                            ]}
                          >
                            Đèn quang hợp
                          </Text>
                        </TouchableOpacity>
                      </View>

                      <View style={styles.timeDurRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.fieldLabel}>Giờ bật (HH:mm)</Text>
                          <TextInput
                            style={[styles.textInput, styles.timeInput]}
                            value={startTime}
                            onChangeText={setStartTime}
                            placeholder="06:30"
                            placeholderTextColor={COLORS.textMuted}
                            maxLength={5}
                          />
                        </View>

                        <View style={{ flex: 1 }}>
                          <Text style={styles.fieldLabel}>
                            Thời lượng chạy (phút)
                          </Text>
                          <View style={styles.stepperRow}>
                            <TouchableOpacity
                              style={styles.stepBtn}
                              onPress={() =>
                                setDurationMinutes((m) => Math.max(1, m - 1))
                              }
                              activeOpacity={0.75}
                            >
                              <Ionicons
                                name="remove"
                                size={18}
                                color={COLORS.canopy}
                              />
                            </TouchableOpacity>
                            <Text style={styles.durationVal}>
                              {durationMinutes}p
                            </Text>
                            <TouchableOpacity
                              style={[styles.stepBtn, styles.stepBtnPlus]}
                              onPress={() =>
                                setDurationMinutes((m) => Math.min(120, m + 1))
                              }
                              activeOpacity={0.75}
                            >
                              <Ionicons name="add" size={18} color="#FFFFFF" />
                            </TouchableOpacity>
                          </View>
                        </View>
                      </View>

                      <View style={styles.presetRow}>
                        {TIME_PRESETS.map((t) => (
                          <TouchableOpacity
                            key={t}
                            style={[
                              styles.presetPill,
                              startTime === t && styles.presetPillActive,
                            ]}
                            onPress={() => setStartTime(t)}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.presetPillText,
                                startTime === t && styles.presetPillTextActive,
                              ]}
                            >
                              {t}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>

                      <Text style={styles.fieldLabel}>Lặp lại các ngày</Text>
                      <View style={styles.daysRow}>
                        {WEEKDAYS.map((d) => {
                          const selected = daysOfWeek.includes(d.id);
                          return (
                            <TouchableOpacity
                              key={d.id}
                              style={[
                                styles.dayCircle,
                                selected && styles.dayCircleActive,
                              ]}
                              onPress={() => toggleDay(d.id)}
                              activeOpacity={0.8}
                            >
                              <Text
                                style={[
                                  styles.dayText,
                                  selected && styles.dayTextActive,
                                ]}
                              >
                                {d.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>

                      {targetDevice === 'PUMP' ? (
                        <View style={styles.guardsBox}>
                          <View style={styles.guardRow}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.guardTitle}>
                                Hoãn tưới nếu dự báo sắp mưa (≥ 70%)
                              </Text>
                              <Text style={styles.guardHint}>
                                Tự kiểm tra dự báo thời tiết 3 giờ tới
                              </Text>
                            </View>
                            <Switch
                              value={weatherGuardEnabled}
                              onValueChange={setWeatherGuardEnabled}
                              trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
                              thumbColor={
                                weatherGuardEnabled ? COLORS.primary : '#F8FAFC'
                              }
                            />
                          </View>

                          <View style={[styles.guardRow, { marginTop: 8 }]}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.guardTitle}>
                                Bỏ qua nếu độ ẩm đất đã ≥ 65%
                              </Text>
                              <Text style={styles.guardHint}>
                                Tiết kiệm nước và chống úng rễ cây
                              </Text>
                            </View>
                            <Switch
                              value={skipSoilEnabled}
                              onValueChange={setSkipSoilEnabled}
                              trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
                              thumbColor={
                                skipSoilEnabled ? COLORS.primary : '#F8FAFC'
                              }
                            />
                          </View>
                        </View>
                      ) : null}

                      {formMsg ? (
                        <View
                          style={[
                            styles.feedbackBox,
                            formMsg.type === 'error'
                              ? styles.feedbackError
                              : styles.feedbackSuccess,
                          ]}
                        >
                          <Ionicons
                            name={
                              formMsg.type === 'error'
                                ? 'alert-circle'
                                : 'checkmark-circle'
                            }
                            size={15}
                            color={
                              formMsg.type === 'error'
                                ? COLORS.danger
                                : COLORS.success
                            }
                          />
                          <Text
                            style={[
                              styles.feedbackText,
                              {
                                color:
                                  formMsg.type === 'error'
                                    ? COLORS.danger
                                    : COLORS.success,
                              },
                            ]}
                          >
                            {formMsg.text}
                          </Text>
                        </View>
                      ) : null}

                      <TouchableOpacity
                        style={styles.createBtn}
                        onPress={handleCreateSchedule}
                        activeOpacity={0.85}
                      >
                        <Ionicons
                          name="add-circle-outline"
                          size={18}
                          color="#FFFFFF"
                        />
                        <Text style={styles.createBtnText}>
                          Lưu lịch hẹn tự động
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}

                  {/* Danh sách lịch hẹn */}
                  {schedules.length === 0 ? (
                    <View style={[styles.card, SHADOWS.card]}>
                      <Text style={styles.emptyListText}>
                        Chưa có lịch hẹn tự động nào trên máy chủ.
                      </Text>
                    </View>
                  ) : (
                    schedules.map((item) => (
                      <View
                        key={item.id}
                        style={[styles.scheduleCard, SHADOWS.card]}
                      >
                        <View style={styles.scheduleTop}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.scheduleTime}>
                              {item.startTime}
                            </Text>
                            <Text style={styles.scheduleLabel}>
                              {item.label}
                            </Text>
                          </View>
                          <Switch
                            value={item.enabled}
                            disabled={!apiState.isAdmin}
                            onValueChange={(val) =>
                              handleToggleSchedule(item, val)
                            }
                            trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
                            thumbColor={
                              item.enabled ? COLORS.primary : '#F8FAFC'
                            }
                          />
                        </View>

                        <View style={styles.scheduleMetaRow}>
                          <View style={styles.metaTag}>
                            <Ionicons
                              name={
                                item.targetDevice === 'PUMP'
                                  ? 'water-outline'
                                  : 'bulb-outline'
                              }
                              size={13}
                              color={COLORS.primary}
                            />
                            <Text style={styles.metaTagText}>
                              {item.targetDevice === 'PUMP'
                                ? 'Máy bơm'
                                : 'Đèn'}{' '}
                              · {item.durationMinutes}p
                            </Text>
                          </View>

                          {item.weatherGuardEnabled ? (
                            <View style={styles.guardBadge}>
                              <Ionicons
                                name="rainy-outline"
                                size={12}
                                color={COLORS.info}
                              />
                              <Text style={styles.guardBadgeText}>Chống mưa</Text>
                            </View>
                          ) : null}

                          <Text style={styles.daysSummary}>
                            {item.daysOfWeek.length === 7
                              ? 'Mỗi ngày'
                              : item.daysOfWeek
                                  .map(
                                    (id) =>
                                      WEEKDAYS.find((w) => w.id === id)?.label
                                  )
                                  .join(', ')}
                          </Text>

                          {apiState.isAdmin ? (
                            <View style={styles.cardActions}>
                              <TouchableOpacity
                                style={styles.runNowBtn}
                                onPress={() => handleRunScheduleNow(item)}
                                accessibilityLabel={`Chạy ngay ${item.label}`}
                              >
                                <Ionicons
                                  name="play"
                                  size={14}
                                  color={COLORS.primary}
                                />
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.deleteIconBtn}
                                onPress={() => handleDeleteSchedule(item)}
                                accessibilityLabel={`Xóa lịch ${item.label}`}
                              >
                                <Ionicons
                                  name="trash-outline"
                                  size={17}
                                  color={COLORS.danger}
                                />
                              </TouchableOpacity>
                            </View>
                          ) : null}
                        </View>
                      </View>
                    ))
                  )}
                </>
              ) : (
                <>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.filterRow}
                  >
                    {EVENT_FILTERS.map((f) => {
                      const active = severityFilter === f.key;
                      return (
                        <TouchableOpacity
                          key={f.key || 'all'}
                          style={[
                            styles.filterChip,
                            active && styles.filterChipActive,
                          ]}
                          onPress={() => setSeverityFilter(f.key)}
                          activeOpacity={0.8}
                        >
                          <Text
                            style={[
                              styles.filterChipText,
                              active && styles.filterChipTextActive,
                            ]}
                          >
                            {f.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  {events.length === 0 ? (
                    <View style={[styles.card, SHADOWS.card]}>
                      <Text style={styles.emptyListText}>
                        Chưa có sự kiện nào được ghi nhận trong mục này.
                      </Text>
                    </View>
                  ) : (
                    events.map((ev) => {
                      const badge =
                        SEVERITY_BADGE[ev.severity] || SEVERITY_BADGE.info;
                      return (
                        <View
                          key={ev.id}
                          style={[styles.eventCard, SHADOWS.card]}
                        >
                          <View style={styles.eventTop}>
                            <View
                              style={[
                                styles.sevBadge,
                                { backgroundColor: badge.bg },
                              ]}
                            >
                              <Ionicons
                                name={badge.icon}
                                size={13}
                                color={badge.text}
                              />
                              <Text
                                style={[
                                  styles.sevBadgeText,
                                  { color: badge.text },
                                ]}
                              >
                                {ev.eventType}
                              </Text>
                            </View>
                            <Text style={styles.eventTime}>
                              {formatDateTime(ev.createdAt)}
                            </Text>
                          </View>

                          <Text style={styles.eventTitle}>{ev.title}</Text>
                          <Text style={styles.eventMsg}>{ev.message}</Text>

                          <View style={styles.eventFooter}>
                            <Text style={styles.eventSource}>
                              Nguồn: {ev.source}
                            </Text>
                            {ev.notified ? (
                              <Text style={styles.notifiedTag}>
                                Đã đẩy cảnh báo ngoài App
                              </Text>
                            ) : null}
                          </View>
                        </View>
                      );
                    })
                  )}
                </>
              )}
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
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
  activeRunBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#ECFDF5',
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  activeRunLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  pulseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: COLORS.primary,
  },
  activeRunTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  activeRunSub: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  stopUrgentBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.danger,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  stopUrgentText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  quickCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.md,
  },
  quickLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  quickRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  quickBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceSoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  quickBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  csvRow: {
    flexDirection: 'row',
    gap: 8,
  },
  csvBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  csvBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.md,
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
  summaryGrid: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 12,
    marginBottom: SPACING.md,
  },
  summaryCell: {
    flex: 1,
    alignItems: 'center',
  },
  summaryNum: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  summaryLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: COLORS.textMuted,
    marginTop: 2,
  },
  topBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: SPACING.md,
  },
  segmentWrap: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADIUS.md,
    padding: 3,
  },
  segmentTab: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 11,
  },
  segmentTabActive: {
    backgroundColor: COLORS.surface,
  },
  segmentTabText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  segmentTabTextActive: {
    color: COLORS.canopy,
    fontWeight: '800',
  },
  refreshBtn: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  sectionSub: {
    fontSize: 11.5,
    color: COLORS.textMuted,
    marginTop: 2,
    marginBottom: SPACING.sm,
    lineHeight: 16,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 5,
    marginTop: 8,
  },
  textInput: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    fontSize: 13.5,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.surfaceSoft,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
  },
  deviceRow: {
    flexDirection: 'row',
    gap: 8,
  },
  deviceChip: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSoft,
  },
  deviceChipActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  deviceChipText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  deviceChipTextActive: {
    color: COLORS.primary,
    fontWeight: '800',
  },
  timeDurRow: {
    flexDirection: 'row',
    gap: 10,
  },
  timeInput: {
    textAlign: 'center',
    fontWeight: '800',
    fontSize: 16,
    fontVariant: ['tabular-nums'],
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 4,
  },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnPlus: {
    backgroundColor: COLORS.canopy,
  },
  durationVal: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  presetRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 8,
  },
  presetPill: {
    flex: 1,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSoft,
  },
  presetPillActive: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  presetPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  presetPillTextActive: {
    color: COLORS.primary,
    fontWeight: '800',
  },
  daysRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 5,
    marginBottom: SPACING.sm,
  },
  dayCircle: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleActive: {
    backgroundColor: COLORS.canopy,
    borderColor: COLORS.canopy,
  },
  dayText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  dayTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  guardsBox: {
    backgroundColor: COLORS.surfaceSoft,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  guardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  guardTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  guardHint: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  createBtn: {
    minHeight: 46,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.canopy,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
  },
  createBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
  scheduleCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.sm,
  },
  scheduleTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  scheduleTime: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.canopy,
    fontVariant: ['tabular-nums'],
  },
  scheduleLabel: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  scheduleMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: 6,
  },
  metaTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  metaTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
  },
  guardBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.infoBg,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  guardBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.info,
  },
  daysSummary: {
    flex: 1,
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  runNowBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteIconBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: {
    gap: 6,
    paddingBottom: SPACING.sm,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  filterChipActive: {
    backgroundColor: COLORS.canopy,
    borderColor: COLORS.canopy,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  eventCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.sm,
  },
  eventTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  sevBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  sevBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  eventTime: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  eventTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 3,
  },
  eventMsg: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  eventFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  eventSource: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  notifiedTag: {
    fontSize: 11,
    color: COLORS.success,
    fontWeight: '700',
  },
  emptyListText: {
    fontSize: 12.5,
    color: COLORS.textMuted,
    textAlign: 'center',
    paddingVertical: SPACING.md,
    fontWeight: '600',
  },
  feedbackBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginVertical: 6,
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
