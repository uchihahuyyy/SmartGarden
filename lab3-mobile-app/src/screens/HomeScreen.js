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
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { mqttClientService } from '../services/MqttClientService';
import DemoControlPanel from '../components/DemoControlPanel';
import WaterAlertBanner from '../components/WaterAlertBanner';
import SensorCard from '../components/SensorCard';
import DeviceControlCard from '../components/DeviceControlCard';

export default function HomeScreen() {
  const [garden, setGarden] = useState(() => mqttClientService.getState());
  const [actionError, setActionError] = useState(null);

  useEffect(() => {
    return mqttClientService.subscribe((nextState) => {
      setGarden(nextState);
    });
  }, []);

  const policy = mqttClientService.getThresholdPolicy();
  const { telemetry, devices, soilThreshold } = garden;
  const pumpOffThreshold = policy.getOffThreshold(soilThreshold);

  const handleModeChange = (targetMode) => {
    setActionError(null);
    const res = mqttClientService.setMode(targetMode);
    if (!res.ok) setActionError(res.error);
  };

  const handlePumpToggle = (nextValue) => {
    setActionError(null);
    const res = mqttClientService.setPump(nextValue);
    if (!res.ok) setActionError(res.error);
  };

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
        label: 'Demo Studio',
      };
    }
    if (garden.isConnected) {
      return {
        bg: 'rgba(110, 231, 183, 0.16)',
        dot: COLORS.mint,
        text: COLORS.mintSoft,
        label: 'WSS Live',
      };
    }
    if (garden.connectionStatus === 'reconnecting' || garden.connectionStatus === 'connecting') {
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

  const getTempBadge = () => {
    if (telemetry.temperature === null) return { text: null, type: 'normal' };
    if (telemetry.temperature >= GARDEN_LIMITS.ROOF_CLOSE_TEMP_C) {
      return { text: `Nóng ≥ ${GARDEN_LIMITS.ROOF_CLOSE_TEMP_C}°C`, type: 'warning' };
    }
    if (telemetry.temperature <= GARDEN_LIMITS.ROOF_OPEN_TEMP_C) {
      return { text: `Mát ≤ ${GARDEN_LIMITS.ROOF_OPEN_TEMP_C}°C`, type: 'normal' };
    }
    return { text: 'Vùng trễ mái', type: 'info' };
  };

  const getSoilBadge = () => {
    if (telemetry.soil === null) return { text: null, type: 'normal' };
    if (telemetry.soil < soilThreshold) {
      return { text: `Khô (<${soilThreshold}%)`, type: 'warning' };
    }
    if (telemetry.soil >= pumpOffThreshold) {
      return { text: 'Đủ ẩm', type: 'normal' };
    }
    return { text: `Trễ (${soilThreshold}–${pumpOffThreshold}%)`, type: 'info' };
  };

  const getLightBadge = () => {
    if (telemetry.light === null) return { text: null, type: 'normal' };
    if (telemetry.light < GARDEN_LIMITS.LIGHT_ON_THRESHOLD) {
      return { text: `Tối (<${GARDEN_LIMITS.LIGHT_ON_THRESHOLD}%)`, type: 'warning' };
    }
    if (telemetry.light >= GARDEN_LIMITS.LIGHT_OFF_THRESHOLD) {
      return { text: 'Đủ sáng', type: 'normal' };
    }
    return {
      text: `Vùng trễ (${GARDEN_LIMITS.LIGHT_ON_THRESHOLD}–${GARDEN_LIMITS.LIGHT_OFF_THRESHOLD}%)`,
      type: 'info',
    };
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
  const tempBadge = getTempBadge();
  const soilBadge = getSoilBadge();
  const lightBadge = getLightBadge();
  const humidityBadge = getHumidityBadge();

  const tempProgress =
    telemetry.temperature !== null
      ? ((telemetry.temperature - 10) / 40) * 100
      : null;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Canopy Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroDecorCircle} />

          <View style={styles.heroTopRow}>
            <View style={[styles.statusPill, { backgroundColor: brokerChip.bg }]}>
              <View style={[styles.statusDot, { backgroundColor: brokerChip.dot }]} />
              <Text style={[styles.statusText, { color: brokerChip.text }]}>
                {brokerChip.label}
              </Text>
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
                color={garden.demoMode ? COLORS.canopy : COLORS.mint}
              />
              <Text
                style={[
                  styles.demoToggleText,
                  garden.demoMode && styles.demoToggleTextActive,
                ]}
              >
                {garden.demoMode ? 'Đang Demo' : 'Chế độ Demo'}
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.heroEyebrow}>SMART GARDEN · V2.0 OOP</Text>
          <Text style={styles.heroTitle}>
            {garden.isAutoMode
              ? 'Tự động hóa Hysteresis'
              : 'Điều khiển Thủ công'}
          </Text>

          <View style={styles.heroMetaRow}>
            <Text style={styles.heroMeta}>
              Cập nhật: {garden.lastUpdatedAt ? garden.lastUpdatedAt : 'Đang chờ dữ liệu...'}
            </Text>
            <Text style={styles.heroMeta}>Ngưỡng đất: {soilThreshold}%</Text>
          </View>

          {/* Segmented AUTO / MANUAL Switcher */}
          <View style={styles.segmentedWrap}>
            {['AUTO', 'MANUAL'].map((modeKey) => {
              const active = devices.mode === modeKey;
              return (
                <TouchableOpacity
                  key={modeKey}
                  style={[
                    styles.segmentBtn,
                    active && styles.segmentBtnActive,
                    !garden.canControlDevice && styles.segmentDisabled,
                  ]}
                  disabled={!garden.canControlDevice}
                  onPress={() => handleModeChange(modeKey)}
                  activeOpacity={0.85}
                >
                  <Ionicons
                    name={
                      modeKey === 'AUTO'
                        ? 'sparkles'
                        : 'hand-left-outline'
                    }
                    size={15}
                    color={active ? COLORS.canopy : COLORS.textOnDarkMuted}
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      active && styles.segmentTextActive,
                    ]}
                  >
                    {modeKey === 'AUTO' ? 'TỰ ĐỘNG (AUTO)' : 'THỦ CÔNG (MANUAL)'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Bang Demo truc tiep khi bat Che do Demo */}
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

        {/* Canh bao khi mat mang (va khong bat Demo) */}
        {!garden.isConnected && !garden.demoMode ? (
          <View style={styles.offlineBanner}>
            <Ionicons name="cloud-offline-outline" size={18} color={COLORS.danger} />
            <Text style={styles.offlineBannerText}>
              Đang mất kết nối Broker — Đã khóa điều khiển. Bấm "Chế độ Demo" ở trên để thử nghiệm ngay hoặc kết nối lại.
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

        {/* Luoi cam bien Bento */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Chỉ số Môi trường (5)</Text>
          <Text style={styles.sectionHint}>
            {garden.demoMode ? 'Nguồn: Demo App' : 'Nguồn: ESP32 Wokwi'}
          </Text>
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
              telemetry.humidity !== null ? telemetry.humidity.toFixed(1) : null
            }
            unit="%"
            badgeText={humidityBadge.text}
            badgeType={humidityBadge.type}
            progressPercent={telemetry.humidity}
          />

          <SensorCard
            iconName="sunny-outline"
            iconColor={COLORS.light}
            label="Cường độ ánh sáng (LDR)"
            value={telemetry.light}
            unit="%"
            badgeText={lightBadge.text}
            badgeType={lightBadge.type}
            progressPercent={telemetry.light}
            markerPercent={GARDEN_LIMITS.LIGHT_ON_THRESHOLD}
            fullWidth
          />
        </View>

        {/* Dieu khien thiet bi */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Thiết bị chấp hành</Text>
          <Text style={styles.sectionHint}>Đồng bộ 2 chiều Retain</Text>
        </View>

        <DeviceControlCard
          iconName="water"
          title="Máy bơm tưới cây"
          subtitle="Relay GPIO 12 · Bơm tự động hoặc bật ở MANUAL"
          stateLabel={devices.pump}
          isActive={devices.pump === 'ON'}
          isInteractive
          disabled={!garden.canTogglePump}
          disabledReason={garden.getPumpDisabledReason()}
          onToggle={handlePumpToggle}
        />

        <DeviceControlCard
          iconName="bulb-outline"
          title="Đèn quang hợp"
          subtitle="LED GPIO 2 · Tự bật < 30% sáng ở chế độ AUTO"
          stateLabel={devices.growLight}
          isActive={devices.growLight === 'ON'}
          isInteractive
          disabled={!garden.canToggleGrowlight}
          disabledReason={garden.getGrowlightDisabledReason()}
          onToggle={handleGrowLightToggle}
        />

        <DeviceControlCard
          iconName="umbrella-outline"
          title="Mái che nắng tự động"
          subtitle={`Servo GPIO 13 · Đóng 90° (≥ ${GARDEN_LIMITS.ROOF_CLOSE_TEMP_C}°C), mở 0° (≤ ${GARDEN_LIMITS.ROOF_OPEN_TEMP_C}°C)`}
          stateLabel={devices.roof === 'CLOSED' ? 'ĐÓNG 90°' : 'MỞ 0°'}
          isActive={devices.roof === 'CLOSED'}
          isInteractive={false}
        />
      </ScrollView>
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
  heroCard: {
    backgroundColor: COLORS.canopy,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
    overflow: 'hidden',
    position: 'relative',
  },
  heroDecorCircle: {
    position: 'absolute',
    right: -35,
    top: -35,
    width: 145,
    height: 145,
    borderRadius: 72.5,
    backgroundColor: 'rgba(110, 231, 183, 0.08)',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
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
    borderColor: 'rgba(110, 231, 183, 0.4)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  demoToggleBtnActive: {
    backgroundColor: COLORS.mint,
    borderColor: COLORS.mint,
  },
  demoToggleText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.mint,
  },
  demoToggleTextActive: {
    color: COLORS.canopy,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: COLORS.mint,
    marginBottom: 4,
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  heroMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
    marginBottom: SPACING.md,
  },
  heroMeta: {
    fontSize: 12,
    color: COLORS.textOnDarkMuted,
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
    paddingVertical: 10,
    borderRadius: RADIUS.sm,
  },
  segmentBtnActive: {
    backgroundColor: COLORS.mint,
  },
  segmentDisabled: {
    opacity: 0.45,
  },
  segmentText: {
    fontSize: 11.5,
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
  },
  retryChip: {
    backgroundColor: COLORS.danger,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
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
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  sectionHint: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  sensorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: SPACING.xs,
  },
});
