import React, { useEffect, useState } from 'react';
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
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { mqttClientService } from '../services/MqttClientService';
import ConnectionBanner from '../components/ConnectionBanner';

const DIR_BADGE = {
  SUB: { bg: COLORS.infoBg, text: COLORS.info },
  PUB: { bg: COLORS.successBg, text: COLORS.success },
  SYS: { bg: COLORS.surfaceMuted, text: COLORS.textSecondary },
  ERR: { bg: COLORS.dangerBg, text: COLORS.danger },
};

export default function ConnectionScreen() {
  const [garden, setGarden] = useState(() => mqttClientService.getState());

  useEffect(() => {
    return mqttClientService.subscribe((nextState) => {
      setGarden(nextState);
    });
  }, []);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.headerTitle}>Kết nối & Nhật ký MQTT</Text>
        <Text style={styles.headerSub}>
          Theo dõi kết nối EMQX Cloud WSS và Live Log thời gian thực
        </Text>

        <ConnectionBanner
          status={garden.connectionStatus}
          reconnectAttempts={garden.reconnectAttempts}
          onReconnectPress={() => mqttClientService.reconnectNow()}
        />

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Thông số kết nối Broker</Text>

          <InfoRow label="Host" value={MQTT_BROKER_CONFIG.host} />
          <InfoRow
            label="Giao thức / Cổng"
            value={`WSS :${MQTT_BROKER_CONFIG.port}${MQTT_BROKER_CONFIG.path}`}
          />
          <InfoRow label="Tài khoản (ACL)" value={MQTT_BROKER_CONFIG.username} />
          <InfoRow label="Client ID" value={garden.clientId} />
          <InfoRow
            label="Số lần thử reconnect"
            value={String(garden.reconnectAttempts)}
            isLast={!garden.lastError}
          />
          {garden.lastError ? (
            <InfoRow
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
                Thử kết nối lại mỗi {MQTT_BROKER_CONFIG.reconnectDelayMs / 1000}s khi rớt mạng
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
              <Ionicons name="power-outline" size={16} color={COLORS.danger} />
              <Text style={styles.btnOutlineText}>Ngắt kết nối</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.logHeader}>
            <Text style={styles.cardTitle}>
              Nhật ký gói tin ({garden.logs.length})
            </Text>
            <TouchableOpacity
              onPress={() => mqttClientService.clearLogs()}
              style={styles.clearBtn}
            >
              <Text style={styles.clearBtnText}>Xóa log</Text>
            </TouchableOpacity>
          </View>

          {garden.logs.length === 0 ? (
            <Text style={styles.emptyText}>Chưa có sự kiện MQTT nào.</Text>
          ) : (
            garden.logs.map((item) => {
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
      </ScrollView>
    </SafeAreaView>
  );
}

function InfoRow({ label, value, valueColor, isLast = false }) {
  return (
    <View style={[styles.infoRow, isLast && { borderBottomWidth: 0 }]}>
      <Text style={styles.infoLabel}>{label}</Text>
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
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: SPACING.sm,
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
    marginTop: SPACING.md,
    paddingTop: SPACING.sm,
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
    paddingVertical: 11,
    borderRadius: RADIUS.md,
  },
  btnPrimary: {
    backgroundColor: COLORS.primary,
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
  logHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  clearBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADIUS.sm,
  },
  clearBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
    paddingVertical: SPACING.md,
  },
  logItem: {
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  logTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 3,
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
    backgroundColor: COLORS.warningBg,
  },
  metaText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.warning,
  },
  logTime: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  logTopic: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  logPayload: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
});
