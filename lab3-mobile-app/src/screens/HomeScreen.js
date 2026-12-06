/**
 * HomeScreen.js - Màn hình chính "Vườn cây" (Tab 1).
 *
 * Chức năng chính:
 *   - Hiển thị thẻ Hero tóm tắt tình trạng khu vườn, trạng thái kết nối Broker/ESP32
 *     và nút chuyển nhanh chế độ Tự động (AUTO) / Thủ công (MANUAL) hoặc bật Mô phỏng.
 *   - Hiển thị 5 thẻ cảm biến thời gian thực (Nhiệt độ, Độ ẩm đất, Mực nước, Độ ẩm KK, Ánh sáng)
 *     kèm vạch ngưỡng trực quan và biểu đồ theo dõi 16 mẫu gần nhất (LiveTrendCard).
 *   - Điều khiển 3 thiết bị (Máy bơm, Đèn quang hợp, Mái che nắng tự động) tuân thủ khóa an toàn
 *     mực nước <= 15% và tự động khóa nút khi mất kết nối MQTT Broker.
 */
import React, { useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { GARDEN_LIMITS } from '../constants/mqttConfig';
import { COLORS, LAYOUT, RADIUS, SHADOWS, SPACING } from '../constants/theme';
import { mqttClientService } from '../services/MqttClientService';
import DemoControlPanel from '../components/DemoControlPanel';
import WaterAlertBanner from '../components/WaterAlertBanner';
import SensorCard from '../components/SensorCard';
import DeviceControlCard from '../components/DeviceControlCard';
import LiveTrendCard from '../components/LiveTrendCard';

const SUMMARY_TONE_STYLE = {
  healthy: {
    bg: 'rgba(110, 231, 183, 0.14)',
    border: 'rgba(110, 231, 183, 0.28)',
    icon: '#6EE7B7',
    text: '#DCFCE7',
  },
  info: {
    bg: 'rgba(56, 189, 248, 0.16)',
    border: 'rgba(56, 189, 248, 0.30)',
    icon: '#7DD3FC',
    text: '#E0F2FE',
  },
  warning: {
    bg: 'rgba(251, 191, 36, 0.18)',
    border: 'rgba(251, 191, 36, 0.34)',
    icon: '#FCD34D',
    text: '#FEF3C7',
  },
  danger: {
    bg: 'rgba(248, 113, 113, 0.22)',
    border: 'rgba(248, 113, 113, 0.42)',
    icon: '#FCA5A5',
    text: '#FEE2E2',
  },
  neutral: {
    bg: 'rgba(255, 255, 255, 0.08)',
    border: 'rgba(255, 255, 255, 0.14)',
    icon: '#9FB9AE',
    text: '#CBD5E1',
  },
};

export default function HomeScreen() {
  const [garden, setGarden] = useState(() => mqttClientService.getState());
  const [actionError, setActionError] = useState(null);

  // Đăng ký lắng nghe (Observer) trạng thái từ MqttClientService; tự động cập nhật khi có gói MQTT mới
  useEffect(() => {
    return mqttClientService.subscribe((nextState) => {
      setGarden(nextState);
    });
  }, []);

  const policy = mqttClientService.getThresholdPolicy();
  const { telemetry, devices, soilThreshold } = garden;
  const pumpOffThreshold = policy.getOffThreshold(soilThreshold);

  // Chuyển chế độ Tự động / Thủ công -> gọi MqttClientService publish tới `smartgarden/mode/set`
  const handleModeChange = (targetMode) => {
    setActionError(null);
    const res = mqttClientService.setMode(targetMode);
    if (!res.ok) setActionError(res.error);
  };

  // Bật/tắt máy bơm (chỉ khả dụng ở chế độ Thủ công khi mực nước bồn > 15%)
  const handlePumpToggle = (nextValue) => {
    setActionError(null);
    const res = mqttClientService.setPump(nextValue);
    if (!res.ok) setActionError(res.error);
  };

  // Bật/tắt đèn quang hợp (chỉ khả dụng ở chế độ Thủ công)
  const handleGrowLightToggle = (nextValue) => {
    setActionError(null);
    const res = mqttClientService.setGrowLight(nextValue);
    if (!res.ok) setActionError(res.error);
  };

  const getBrokerStatusChip = () => {
    if (garden.demoMode) {
      return {
        bg: '#FEF3C7',
        dot: COLORS.warning,
        text: '#92400E',
        label: 'Chế độ mô phỏng',
      };
    }
    if (garden.isConnected) {
      return {
        bg: 'rgba(110, 231, 183, 0.16)',
        dot: COLORS.mintBright,
        text: COLORS.mintSoft,
        label: 'Đã kết nối',
      };
    }
    if (
      garden.connectionStatus === 'reconnecting' ||
      garden.connectionStatus === 'connecting'
    ) {
      return {
        bg: 'rgba(251, 191, 36, 0.18)',
        dot: '#FBBF24',
        text: '#FDE68A',
        label: 'Đang kết nối...',
      };
    }
    return {
      bg: 'rgba(248, 113, 113, 0.2)',
      dot: '#F87171',
      text: '#FECACA',
      label: 'Mất kết nối',
    };
  };

  const getEspStatusChip = () => {
    if (garden.deviceStatus === 'ONLINE') {
      return {
        bg: 'rgba(110, 231, 183, 0.14)',
        dot: COLORS.mintBright,
        text: COLORS.mintSoft,
        label: 'ESP32 Trực tuyến',
      };
    }
    if (garden.deviceStatus === 'OFFLINE') {
      return {
        bg: 'rgba(251, 191, 36, 0.16)',
        dot: '#FBBF24',
        text: '#FDE68A',
        label: 'ESP32 Ngoại tuyến',
      };
    }
    return {
      bg: 'rgba(148, 163, 184, 0.16)',
      dot: '#94A3B8',
      text: '#CBD5E1',
      label: 'ESP32 Chờ',
    };
  };

  const getTempBadge = () => {
    if (telemetry.temperature === null) return { text: null, type: 'normal' };
    if (telemetry.temperature >= GARDEN_LIMITS.ROOF_CLOSE_TEMP_C) {
      return {
        text: `Nóng ≥ ${GARDEN_LIMITS.ROOF_CLOSE_TEMP_C}°C`,
        type: 'warning',
      };
    }
    if (telemetry.temperature <= GARDEN_LIMITS.ROOF_OPEN_TEMP_C) {
      return {
        text: `Mát ≤ ${GARDEN_LIMITS.ROOF_OPEN_TEMP_C}°C`,
        type: 'normal',
      };
    }
    return { text: 'Ổn định', type: 'info' };
  };

  const getSoilBadge = () => {
    if (telemetry.soil === null) return { text: null, type: 'normal' };
    if (telemetry.soil < soilThreshold) {
      return { text: `Khô (<${soilThreshold}%)`, type: 'warning' };
    }
    if (telemetry.soil >= pumpOffThreshold) {
      return { text: 'Đủ ẩm', type: 'normal' };
    }
    return { text: 'Đang duy trì', type: 'info' };
  };

  const getLightBadge = () => {
    if (telemetry.light === null) return { text: null, type: 'normal' };
    if (telemetry.light < GARDEN_LIMITS.LIGHT_ON_THRESHOLD) {
      return {
        text: `Trời tối (<${GARDEN_LIMITS.LIGHT_ON_THRESHOLD}%)`,
        type: 'warning',
      };
    }
    if (telemetry.light >= GARDEN_LIMITS.LIGHT_OFF_THRESHOLD) {
      return { text: 'Đủ sáng', type: 'normal' };
    }
    return { text: 'Ánh sáng vừa', type: 'info' };
  };

  const getHumidityBadge = () => {
    if (telemetry.humidity === null) return { text: null, type: 'info' };
    if (telemetry.humidity < 40) {
      return { text: 'Khô (<40%)', type: 'warning' };
    }
    if (telemetry.humidity > 85) {
      return { text: 'Ẩm cao (>85%)', type: 'warning' };
    }
    return { text: 'Ổn định', type: 'normal' };
  };

  const brokerChip = getBrokerStatusChip();
  const espChip = getEspStatusChip();
  const tempBadge = getTempBadge();
  const soilBadge = getSoilBadge();
  const lightBadge = getLightBadge();
  const humidityBadge = getHumidityBadge();
  const summary = garden.getGardenSummary();
  const summaryStyle =
    SUMMARY_TONE_STYLE[summary.tone] || SUMMARY_TONE_STYLE.neutral;

  const tempProgress =
    telemetry.temperature !== null
      ? ((telemetry.temperature - 10) / 40) * 100
      : null;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.container}>
          {/* Hero Canopy Card */}
          <View style={[styles.heroCard, SHADOWS.hero]}>
            <View style={styles.heroDecorTop} />
            <View style={styles.heroDecorBottom} />

            <View style={styles.heroTopRow}>
              <View style={styles.statusGroup}>
                <View
                  style={[styles.statusPill, { backgroundColor: brokerChip.bg }]}
                >
                  <View
                    style={[
                      styles.statusDot,
                      { backgroundColor: brokerChip.dot },
                    ]}
                  />
                  <Text
                    style={[styles.statusText, { color: brokerChip.text }]}
                  >
                    {brokerChip.label}
                  </Text>
                </View>

                {!garden.demoMode ? (
                  <View
                    style={[styles.statusPill, { backgroundColor: espChip.bg }]}
                  >
                    <View
                      style={[
                        styles.statusDot,
                        { backgroundColor: espChip.dot },
                      ]}
                    />
                    <Text style={[styles.statusText, { color: espChip.text }]}>
                      {espChip.label}
                    </Text>
                  </View>
                ) : null}
              </View>

              <TouchableOpacity
                style={[
                  styles.demoToggleBtn,
                  garden.demoMode && styles.demoToggleBtnActive,
                ]}
                onPress={() => mqttClientService.setDemoMode(!garden.demoMode)}
                activeOpacity={0.82}
              >
                <Ionicons
                  name={garden.demoMode ? 'flask' : 'flask-outline'}
                  size={14}
                  color={garden.demoMode ? COLORS.canopy : COLORS.mintBright}
                />
                <Text
                  style={[
                    styles.demoToggleText,
                    garden.demoMode && styles.demoToggleTextActive,
                  ]}
                >
                  {garden.demoMode ? 'Đang mô phỏng' : 'Mô phỏng'}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.brandRow}>
              <View style={styles.brandIconWrap}>
                <Ionicons name="leaf" size={13} color={COLORS.mintBright} />
              </View>
              <Text style={styles.heroEyebrow}>SMART GARDEN</Text>
            </View>

            <Text style={styles.heroTitle}>Vườn cây thông minh</Text>

            {/* Smart Garden Health Summary Pill */}
            <View
              style={[
                styles.summaryBanner,
                {
                  backgroundColor: summaryStyle.bg,
                  borderColor: summaryStyle.border,
                },
              ]}
            >
              <Ionicons
                name={summary.icon}
                size={15}
                color={summaryStyle.icon}
              />
              <Text
                style={[styles.summaryText, { color: summaryStyle.text }]}
                numberOfLines={2}
              >
                {summary.text}
              </Text>
            </View>

            <View style={styles.heroMetaRow}>
              <View style={styles.metaItem}>
                <Ionicons
                  name="time-outline"
                  size={13}
                  color={COLORS.textOnDarkMuted}
                />
                <Text style={styles.heroMeta}>
                  {garden.lastUpdatedAt
                    ? `Cập nhật ${garden.lastUpdatedAt}`
                    : 'Đang chờ tín hiệu...'}
                </Text>
              </View>
              <View style={styles.metaItem}>
                <Ionicons
                  name="water-outline"
                  size={13}
                  color={COLORS.mintBright}
                />
                <Text style={styles.heroMetaHighlight}>
                  Ngưỡng tưới {soilThreshold}%
                </Text>
              </View>
            </View>

            {/* Quick Garden Vitals Strip */}
            <View style={styles.vitalsStrip}>
              <View style={styles.vitalTile}>
                <Text style={styles.vitalLabel}>Độ ẩm đất</Text>
                <Text style={styles.vitalVal}>
                  {telemetry.soil !== null ? `${telemetry.soil}%` : '--'}
                </Text>
              </View>

              <View style={styles.vitalDivider} />

              <View style={styles.vitalTile}>
                <Text style={styles.vitalLabel}>Mực nước</Text>
                <Text
                  style={[
                    styles.vitalVal,
                    garden.isWaterCritical && { color: '#FCA5A5' },
                  ]}
                >
                  {telemetry.waterLevel !== null
                    ? `${telemetry.waterLevel}%`
                    : '--'}
                </Text>
              </View>

              <View style={styles.vitalDivider} />

              <View style={styles.vitalTile}>
                <Text style={styles.vitalLabel}>Nhiệt độ</Text>
                <Text style={styles.vitalVal}>
                  {telemetry.temperature !== null
                    ? `${telemetry.temperature.toFixed(1)}°C`
                    : '--'}
                </Text>
              </View>
            </View>

            {/* Segmented Mode Switcher */}
            <View style={styles.segmentedWrap}>
              {[
                { key: 'AUTO', label: 'Tự động', icon: 'sparkles' },
                { key: 'MANUAL', label: 'Thủ công', icon: 'hand-left-outline' },
              ].map((item) => {
                const active = devices.mode === item.key;
                return (
                  <TouchableOpacity
                    key={item.key}
                    style={[
                      styles.segmentBtn,
                      active && styles.segmentBtnActive,
                      !garden.canControlDevice && styles.segmentDisabled,
                    ]}
                    disabled={!garden.canControlDevice}
                    onPress={() => handleModeChange(item.key)}
                    activeOpacity={0.85}
                  >
                    <Ionicons
                      name={item.icon}
                      size={15}
                      color={active ? COLORS.canopy : COLORS.textOnDarkMuted}
                    />
                    <Text
                      style={[
                        styles.segmentText,
                        active && styles.segmentTextActive,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Bang Mo phong nhanh */}
          {garden.demoMode ? (
            <DemoControlPanel
              telemetry={telemetry}
              mode={devices.mode}
              soilThreshold={soilThreshold}
              offThreshold={pumpOffThreshold}
              onAdjust={(patch) => mqttClientService.applyDemoTelemetry(patch)}
              onSelectScenario={(id) => mqttClientService.applyDemoScenario(id)}
              onSwitchAuto={() => handleModeChange('AUTO')}
              onCloseDemo={() => mqttClientService.setDemoMode(false)}
            />
          ) : null}

          {/* Canh bao khi mat mang */}
          {!garden.isConnected && !garden.demoMode ? (
            <View style={[styles.offlineBanner, SHADOWS.card]}>
              <Ionicons
                name="cloud-offline-outline"
                size={19}
                color={COLORS.danger}
              />
              <Text style={styles.offlineBannerText}>
                Đang mất kết nối MQTT Broker — Đã khóa điều khiển. Bấm &quot;Mô phỏng&quot; ở trên để trải nghiệm ngay hoặc thử kết nối lại.
              </Text>
              <TouchableOpacity
                style={styles.retryChip}
                onPress={() => mqttClientService.reconnectNow()}
              >
                <Text style={styles.retryChipText}>Thử lại</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <WaterAlertBanner
            waterLevel={telemetry.waterLevel}
            visible={garden.isWaterCritical}
          />

          {actionError ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={18} color={COLORS.danger} />
              <Text style={styles.errorText}>{actionError}</Text>
            </View>
          ) : null}

          {/* Luoi cam bien */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Môi trường khu vườn</Text>
            <View style={styles.sectionBadge}>
              <Text style={styles.sectionHint}>
                {garden.demoMode ? 'Dữ liệu mô phỏng' : 'Trực tiếp từ ESP32'}
              </Text>
            </View>
          </View>

          <View style={styles.sensorGrid}>
            <SensorCard
              iconName="thermometer-outline"
              iconColor={COLORS.temp}
              label="Nhiệt độ"
              value={
                telemetry.temperature !== null
                  ? telemetry.temperature.toFixed(1)
                  : null
              }
              unit="°C"
              badgeText={tempBadge.text}
              badgeType={tempBadge.type}
              progressPercent={tempProgress}
              markerPercent={((GARDEN_LIMITS.ROOF_CLOSE_TEMP_C - 10) / 40) * 100}
            />

            <SensorCard
              iconName="leaf-outline"
              iconColor={COLORS.soil}
              label="Độ ẩm đất"
              value={telemetry.soil}
              unit="%"
              badgeText={soilBadge.text}
              badgeType={soilBadge.type}
              progressPercent={telemetry.soil}
              markerPercent={soilThreshold}
            />

            <SensorCard
              iconName="beaker-outline"
              iconColor={garden.isWaterCritical ? COLORS.danger : COLORS.water}
              label="Mực nước bồn"
              value={telemetry.waterLevel}
              unit="%"
              badgeText={
                telemetry.waterLevel !== null
                  ? garden.isWaterCritical
                    ? 'Cạn nước!'
                    : 'An toàn'
                  : null
              }
              badgeType={garden.isWaterCritical ? 'danger' : 'info'}
              progressPercent={telemetry.waterLevel}
              markerPercent={GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT}
            />

            <SensorCard
              iconName="water-outline"
              iconColor={COLORS.humidity}
              label="Độ ẩm không khí"
              value={
                telemetry.humidity !== null
                  ? telemetry.humidity.toFixed(1)
                  : null
              }
              unit="%"
              badgeText={humidityBadge.text}
              badgeType={humidityBadge.type}
              progressPercent={telemetry.humidity}
            />

            <SensorCard
              iconName="sunny-outline"
              iconColor={COLORS.light}
              label="Ánh sáng"
              value={telemetry.light}
              unit="%"
              badgeText={lightBadge.text}
              badgeType={lightBadge.type}
              progressPercent={telemetry.light}
              markerPercent={GARDEN_LIMITS.LIGHT_ON_THRESHOLD}
              fullWidth
            />
          </View>

          {/* Bieu do theo doi truc tiep */}
          <LiveTrendCard
            history={garden.history}
            soilThreshold={soilThreshold}
          />

          {/* Dieu khien thiet bi */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Điều khiển thiết bị</Text>
            <View style={styles.sectionBadge}>
              <Text style={styles.sectionHint}>Đồng bộ thời gian thực</Text>
            </View>
          </View>

          <DeviceControlCard
            iconName="water"
            accentColor={COLORS.water}
            title="Máy bơm tưới cây"
            subtitle="Tưới tự động theo độ ẩm đất hoặc bật thủ công"
            stateLabel={devices.pump === 'ON' ? 'ĐANG BẬT' : 'ĐANG TẮT'}
            isActive={devices.pump === 'ON'}
            isInteractive
            disabled={!garden.canTogglePump}
            disabledReason={garden.getPumpDisabledReason()}
            onToggle={handlePumpToggle}
          />

          <DeviceControlCard
            iconName="bulb-outline"
            accentColor={COLORS.light}
            title="Đèn quang hợp"
            subtitle="Tự động bật khi trời tối dưới 30% ánh sáng"
            stateLabel={devices.growLight === 'ON' ? 'ĐANG BẬT' : 'ĐANG TẮT'}
            isActive={devices.growLight === 'ON'}
            isInteractive
            disabled={!garden.canToggleGrowlight}
            disabledReason={garden.getGrowlightDisabledReason()}
            onToggle={handleGrowLightToggle}
          />

          <DeviceControlCard
            iconName="umbrella-outline"
            accentColor={COLORS.info}
            title="Mái che nắng tự động"
            subtitle={`Tự đóng khi nắng nóng ≥ ${GARDEN_LIMITS.ROOF_CLOSE_TEMP_C}°C, mở lại khi ≤ ${GARDEN_LIMITS.ROOF_OPEN_TEMP_C}°C`}
            stateLabel={devices.roof === 'CLOSED' ? 'ĐANG ĐÓNG' : 'ĐANG MỞ'}
            isActive={devices.roof === 'CLOSED'}
            isInteractive={false}
          />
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
  heroCard: {
    backgroundColor: COLORS.canopy,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: COLORS.canopyBorder,
  },
  heroDecorTop: {
    position: 'absolute',
    right: -40,
    top: -45,
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: 'rgba(110, 231, 183, 0.09)',
  },
  heroDecorBottom: {
    position: 'absolute',
    left: -50,
    bottom: -60,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(94, 234, 212, 0.05)',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: SPACING.md,
  },
  statusGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  demoToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: 'rgba(110, 231, 183, 0.42)',
    backgroundColor: 'rgba(110, 231, 183, 0.08)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  demoToggleBtnActive: {
    backgroundColor: COLORS.mintBright,
    borderColor: COLORS.mintBright,
  },
  demoToggleText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.mintBright,
  },
  demoToggleTextActive: {
    color: COLORS.canopy,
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
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: COLORS.mintBright,
  },
  heroTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.textOnDark,
    letterSpacing: -0.3,
  },
  summaryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  summaryText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
  },
  heroMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    marginBottom: SPACING.md,
    flexWrap: 'wrap',
    gap: 6,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  heroMeta: {
    fontSize: 12,
    color: COLORS.textOnDarkMuted,
  },
  heroMetaHighlight: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.mintSoft,
  },
  vitalsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.11)',
    paddingVertical: 10,
    paddingHorizontal: 8,
    marginBottom: SPACING.md,
  },
  vitalTile: {
    flex: 1,
    alignItems: 'center',
  },
  vitalLabel: {
    fontSize: 10.5,
    color: COLORS.textOnDarkMuted,
    fontWeight: '600',
    marginBottom: 2,
  },
  vitalVal: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textOnDark,
    fontVariant: ['tabular-nums'],
  },
  vitalDivider: {
    width: 1,
    height: 26,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  segmentedWrap: {
    flexDirection: 'row',
    backgroundColor: COLORS.canopyElevated,
    borderRadius: RADIUS.md,
    padding: 4,
    borderWidth: 1,
    borderColor: COLORS.canopyBorder,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: RADIUS.sm,
  },
  segmentBtnActive: {
    backgroundColor: COLORS.mintBright,
  },
  segmentDisabled: {
    opacity: 0.45,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textOnDarkMuted,
  },
  segmentTextActive: {
    color: COLORS.canopy,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.dangerBg,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  offlineBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#991B1B',
    lineHeight: 17,
  },
  retryChip: {
    backgroundColor: COLORS.danger,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  retryChipText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.dangerBg,
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  sectionTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  sectionBadge: {
    backgroundColor: COLORS.surfaceMuted,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  sectionHint: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: '700',
  },
  sensorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: SPACING.xs,
  },
});
