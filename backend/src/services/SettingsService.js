import { COMMAND_TOPICS } from '../constants/mqttTopics.js';

function parsePushTokens(jsonText) {
  try {
    const parsed = JSON.parse(jsonText || '[]');
    return Array.isArray(parsed) ? parsed.filter((t) => typeof t === 'string') : [];
  } catch {
    return [];
  }
}

export class SettingsService {
  constructor({
    db,
    config,
    mqttWorker,
    telemetryCollector = null,
    auditService = null,
    sseHub = null,
  }) {
    this.db = db;
    this.config = config;
    this.mqttWorker = mqttWorker;
    this.telemetryCollector = telemetryCollector;
    this.auditService = auditService;
    this.sseHub = sseHub;
  }

  async getRawSettings() {
    const row = await this.db.get('SELECT * FROM garden_settings WHERE id = 1');
    return {
      soilThreshold: Number(row.soil_threshold),
      sampleIntervalSec: Number(row.sample_interval_sec),
      alertCooldownMin: Number(row.alert_cooldown_min),
      telegramEnabled: Boolean(row.telegram_enabled),
      telegramChatId:
        row.telegram_chat_id || this.config.defaultTelegramChatId || '',
      expoPushTokens: parsePushTokens(row.expo_push_tokens_json),
      emailEnabled: Boolean(row.email_enabled),
      notifyEmail: row.notify_email || '',
      activeCropId:
        row.active_crop_id !== null && row.active_crop_id !== undefined
          ? Number(row.active_crop_id)
          : null,
      latitude: Number(row.latitude ?? 16.0544),
      longitude: Number(row.longitude ?? 108.2022),
      weatherGuardEnabled: Boolean(row.weather_guard_enabled),
      rainSkipProbability: Number(row.rain_skip_probability ?? 70),
      maxPumpRuntimeMin: Number(row.max_pump_runtime_min ?? 15),
      updatedAt: row.updated_at,
    };
  }

  async getPublicSettings() {
    const raw = await this.getRawSettings();
    return {
      ...raw,
      hasTelegramBotToken: Boolean(this.config.telegramBotToken),
      hasSmtpConfig: Boolean(this.config.smtpHost && this.config.smtpUser),
    };
  }

  async updateSettings(patch, actor = null, ipAddress = '') {
    const current = await this.getRawSettings();

    const next = {
      soilThreshold: patch.soilThreshold ?? current.soilThreshold,
      sampleIntervalSec: patch.sampleIntervalSec ?? current.sampleIntervalSec,
      alertCooldownMin: patch.alertCooldownMin ?? current.alertCooldownMin,
      telegramEnabled:
        patch.telegramEnabled !== undefined
          ? Boolean(patch.telegramEnabled)
          : current.telegramEnabled,
      telegramChatId:
        patch.telegramChatId !== undefined
          ? patch.telegramChatId.trim()
          : current.telegramChatId,
      expoPushTokens:
        patch.expoPushTokens !== undefined
          ? patch.expoPushTokens
          : current.expoPushTokens,
      emailEnabled:
        patch.emailEnabled !== undefined
          ? Boolean(patch.emailEnabled)
          : current.emailEnabled,
      notifyEmail:
        patch.notifyEmail !== undefined
          ? patch.notifyEmail.trim()
          : current.notifyEmail,
      activeCropId:
        patch.activeCropId !== undefined
          ? patch.activeCropId
          : current.activeCropId,
      latitude: patch.latitude ?? current.latitude,
      longitude: patch.longitude ?? current.longitude,
      weatherGuardEnabled:
        patch.weatherGuardEnabled !== undefined
          ? Boolean(patch.weatherGuardEnabled)
          : current.weatherGuardEnabled,
      rainSkipProbability:
        patch.rainSkipProbability ?? current.rainSkipProbability,
      maxPumpRuntimeMin: patch.maxPumpRuntimeMin ?? current.maxPumpRuntimeMin,
    };

    const updatedAt = new Date().toISOString();

    await this.db.run(
      `UPDATE garden_settings
       SET soil_threshold = ?,
           sample_interval_sec = ?,
           alert_cooldown_min = ?,
           telegram_enabled = ?,
           telegram_chat_id = ?,
           expo_push_tokens_json = ?,
           email_enabled = ?,
           notify_email = ?,
           active_crop_id = ?,
           latitude = ?,
           longitude = ?,
           weather_guard_enabled = ?,
           rain_skip_probability = ?,
           max_pump_runtime_min = ?,
           updated_at = ?
       WHERE id = 1`,
      [
        next.soilThreshold,
        next.sampleIntervalSec,
        next.alertCooldownMin,
        next.telegramEnabled ? 1 : 0,
        next.telegramChatId,
        JSON.stringify(next.expoPushTokens),
        next.emailEnabled ? 1 : 0,
        next.notifyEmail,
        next.activeCropId,
        next.latitude,
        next.longitude,
        next.weatherGuardEnabled ? 1 : 0,
        next.rainSkipProbability,
        next.maxPumpRuntimeMin,
        updatedAt,
      ]
    );

    if (this.telemetryCollector) {
      this.telemetryCollector.setSampleIntervalSec(next.sampleIntervalSec);
    }

    let syncedToMqtt = false;
    if (
      patch.soilThreshold !== undefined &&
      this.mqttWorker?.isConnected?.()
    ) {
      await this.mqttWorker.publishCommand(
        COMMAND_TOPICS.THRESHOLD_SOIL,
        String(next.soilThreshold)
      );
      syncedToMqtt = true;
    }

    if (actor) {
      await this.auditService?.record({
        userId: actor.id,
        actorEmail: actor.email,
        action: 'SETTINGS_UPDATED',
        targetType: 'GARDEN_SETTINGS',
        targetId: 1,
        metadata: {
          soilThreshold: next.soilThreshold,
          weatherGuardEnabled: next.weatherGuardEnabled,
        },
        ipAddress,
      });
    }

    const publicSettings = await this.getPublicSettings();
    this.sseHub?.broadcast('settings.updated', { settings: publicSettings });

    return {
      settings: publicSettings,
      syncedToMqtt,
    };
  }
}
