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
import ConnectionBanner from '../components/ConnectionBanner';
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
      return { text: `Thiếu sáng (<${GARDEN_LIMITS.LIGHT_ON_THRESHOLD}%)`, type: 'warning' };
    }
    if (telemetry.light >= GARDEN_LIMITS.LIGHT_OFF_THRESHOLD) {
      return { text: 'Đủ sáng', type: 'normal' };
    }
    return {
      text: `Vùng trễ (${GARDEN_LIMITS.LIGHT_ON_THRESHOLD}–${GARDEN_LIMITS.LIGHT_OFF_THRESHOLD}%)`,
      type: 'info',
    };
  };

  const tempBadge = getTempBadge();
  const soilBadge = getSoilBadge();
  const lightBadge = getLightBadge();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.headerTitle}>Smart Garden v2.0</Text>
            <Text style={styles.headerSub}>
              Giám sát 5 cảm biến & Điều khiển OOP
            </Text>
          </View>
          <View style={styles.timeBadge}>
            <Ionicons name="time-outline" size={14} color={COLORS.primary} />
            <Text style={styles.timeText}>
              {garden.lastUpdatedAt ? garden.lastUpdatedAt : '--:--:--'}
            </Text>
          </View>
        </View>

        <ConnectionBanner
          status={garden.connectionStatus}
          reconnectAttempts={garden.reconnectAttempts}
          onReconnectPress={() => mqttClientService.reconnectNow()}
        />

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

        {/* Che do van hanh */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Chế độ vận hành</Text>
          <Text style={styles.sectionHint}>Đồng bộ: {devices.mode}</Text>
        </View>
        <View style={styles.modeRow}>
          {['AUTO', 'MANUAL'].map((modeKey) => {
            const active = devices.mode === modeKey;
            return (
              <TouchableOpacity
                key={modeKey}
                style={[
                  styles.modeBtn,
                  active && styles.modeBtnActive,
                  !garden.canControlDevice && styles.modeBtnDisabled,
                ]}
                disabled={!garden.canControlDevice}
                activeOpacity={0.8}
                onPress={() => handleModeChange(modeKey)}
              >
                <Ionicons
                  name={
                    modeKey === 'AUTO' ? 'sparkles-outline' : 'hand-left-outline'
                  }
                  size={18}
                  color={active ? '#FFFFFF' : COLORS.textSecondary}
                />
                <Text
                  style={[
                    styles.modeBtnText,
                    active && styles.modeBtnTextActive,
                  ]}
                >
                  {modeKey === 'AUTO' ? 'TỰ ĐỘNG (AUTO)' : 'THỦ CÔNG (MANUAL)'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* 5 Cam bien moi truong */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Thông số cảm biến (5)</Text>
          <Text style={styles.sectionHint}>
            Bơm: &lt;{soilThreshold}% / ≥{pumpOffThreshold}%
          </Text>
        </View>
        <View style={styles.sensorGrid}>
          <SensorCard
            iconName="thermometer-outline"
            iconColor="#EA580C"
            label="Nhiệt độ"
            value={
              telemetry.temperature !== null
                ? telemetry.temperature.toFixed(1)
                : null
            }
            unit="°C"
            badgeText={tempBadge.text}
            badgeType={tempBadge.type}
          />

          <SensorCard
            iconName="water-outline"
            iconColor="#0284C7"
            label="Độ ẩm không khí"
            value={
              telemetry.humidity !== null ? telemetry.humidity.toFixed(1) : null
            }
            unit="%"
            badgeText={telemetry.humidity !== null ? 'Thời gian thực' : null}
            badgeType="info"
          />

          <SensorCard
            iconName="leaf-outline"
            iconColor="#16A34A"
            label="Độ ẩm đất"
            value={telemetry.soil}
            unit="%"
            badgeText={soilBadge.text}
            badgeType={soilBadge.type}
          />

          <SensorCard
            iconName="beaker-outline"
            iconColor={garden.isWaterCritical ? COLORS.danger : '#0EA5E9'}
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
          />

          <SensorCard
            iconName="sunny-outline"
            iconColor="#D97706"
            label="Cường độ ánh sáng (LDR)"
            value={telemetry.light}
            unit="%"
            badgeText={lightBadge.text}
            badgeType={lightBadge.type}
            fullWidth
          />
        </View>

        {/* Thiet bi chap hanh */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Thiết bị chấp hành</Text>
          <Text style={styles.sectionHint}>Trạng thái Retain từ ESP32</Text>
        </View>

        <DeviceControlCard
          iconName="water"
          title="Máy bơm tưới cây"
          subtitle="Relay GPIO 12 · Chỉ bật/tắt ở chế độ MANUAL"
          stateLabel={devices.pump}
          isActive={devices.pump === 'ON'}
          isInteractive
          disabled={!garden.canTogglePump}
          disabledReason={garden.getPumpDisabledReason()}
          onToggle={handlePumpToggle}
        />

        <DeviceControlCard
          iconName="bulb-outline"
          title="Đèn quang hợp (Grow Light)"
          subtitle="LED GPIO 2 · Tự động ở AUTO, thủ công ở MANUAL"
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
          subtitle={`Servo GPIO 13 · Hysteresis: đóng 90° (≥ ${GARDEN_LIMITS.ROOF_CLOSE_TEMP_C}°C), mở 0° (≤ ${GARDEN_LIMITS.ROOF_OPEN_TEMP_C}°C)`}
          stateLabel={devices.roof === 'CLOSED' ? 'ĐÓNG (90°)' : 'MỞ (0°)'}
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
    paddingBottom: SPACING.xl,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  headerTitle: {
    fontSize: 23,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  headerSub: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  timeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  timeText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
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
    fontSize: 15.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  sectionHint: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  modeRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  modeBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  modeBtnDisabled: {
    opacity: 0.55,
  },
  modeBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textSecondary,
  },
  modeBtnTextActive: {
    color: '#FFFFFF',
  },
  sensorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
});
