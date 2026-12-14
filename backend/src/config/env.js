import 'dotenv/config';
import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGINS: z.string().default('http://localhost:8081,http://localhost:19006'),
  SQLITE_PATH: z.string().default('./data/smartgarden.sqlite'),
  DATABASE_URL: z.string().optional().default(''),
  JWT_ACCESS_SECRET: z.string().default('dev_only_smart_garden_access_secret_change_in_prod_32c'),
  JWT_REFRESH_SECRET: z.string().default('dev_only_smart_garden_refresh_secret_change_in_prod_32c'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  MQTT_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false' && v !== '0'),
  MQTT_HOST: z.string().default('w1e6b610.ala.asia-southeast1.emqxsl.com'),
  MQTT_PORT: z.coerce.number().int().default(8883),
  MQTT_USERNAME: z.string().default('mobile_app'),
  MQTT_PASSWORD: z.string().default('mobile_app'),
  TELEMETRY_SAMPLE_INTERVAL_SEC: z.coerce.number().int().min(5).max(3600).default(30),
  TELEMETRY_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  ALERT_COOLDOWN_MIN: z.coerce.number().int().min(1).max(1440).default(10),
  TELEGRAM_BOT_TOKEN: z.string().optional().default(''),
  DEFAULT_TELEGRAM_CHAT_ID: z.string().optional().default(''),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().default('Smart Garden Alert <no-reply@smartgarden.local>'),
  AI_ENABLED: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false' && v !== '0'),
  AI_BASE_URL: z.string().default('http://127.0.0.1:18610/v1'),
  AI_API_KEY: z.string().optional().default(''),
  AI_MODEL: z.string().default('muse-spark'),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(25000),
  AI_FALLBACK_BASE_URL: z.string().optional().default(''),
  AI_FALLBACK_API_KEY: z.string().optional().default(''),
  AI_FALLBACK_MODEL: z.string().optional().default(''),
});

export function loadEnv(raw = process.env) {
  const parsed = EnvSchema.parse(raw);

  if (parsed.NODE_ENV === 'production') {
    if (
      parsed.JWT_ACCESS_SECRET.startsWith('dev_only_') ||
      parsed.JWT_ACCESS_SECRET.length < 32 ||
      parsed.JWT_REFRESH_SECRET.startsWith('dev_only_') ||
      parsed.JWT_REFRESH_SECRET.length < 32
    ) {
      throw new Error(
        'Production requires strong JWT_ACCESS_SECRET and JWT_REFRESH_SECRET (>= 32 characters).'
      );
    }
  }

  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    corsOrigins: parsed.CORS_ORIGINS.split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    sqlitePath: parsed.SQLITE_PATH,
    databaseUrl: parsed.DATABASE_URL.trim(),
    jwtAccessSecret: parsed.JWT_ACCESS_SECRET,
    jwtRefreshSecret: parsed.JWT_REFRESH_SECRET,
    jwtAccessExpiresIn: parsed.JWT_ACCESS_EXPIRES_IN,
    jwtRefreshDays: parsed.JWT_REFRESH_DAYS,
    mqttEnabled: parsed.MQTT_ENABLED,
    mqttHost: parsed.MQTT_HOST,
    mqttPort: parsed.MQTT_PORT,
    mqttUsername: parsed.MQTT_USERNAME,
    mqttPassword: parsed.MQTT_PASSWORD,
    telemetrySampleIntervalSec: parsed.TELEMETRY_SAMPLE_INTERVAL_SEC,
    telemetryRetentionDays: parsed.TELEMETRY_RETENTION_DAYS,
    alertCooldownMin: parsed.ALERT_COOLDOWN_MIN,
    telegramBotToken: parsed.TELEGRAM_BOT_TOKEN.trim(),
    defaultTelegramChatId: parsed.DEFAULT_TELEGRAM_CHAT_ID.trim(),
    smtpHost: parsed.SMTP_HOST.trim(),
    smtpPort: parsed.SMTP_PORT,
    smtpUser: parsed.SMTP_USER.trim(),
    smtpPass: parsed.SMTP_PASS,
    smtpFrom: parsed.SMTP_FROM,
    aiEnabled: parsed.AI_ENABLED,
    aiBaseUrl: parsed.AI_BASE_URL.trim().replace(/\/+$/, ''),
    aiApiKey: parsed.AI_API_KEY.trim(),
    aiModel: parsed.AI_MODEL.trim(),
    aiTimeoutMs: parsed.AI_TIMEOUT_MS,
    aiFallbackBaseUrl: parsed.AI_FALLBACK_BASE_URL.trim().replace(/\/+$/, ''),
    aiFallbackApiKey: parsed.AI_FALLBACK_API_KEY.trim(),
    aiFallbackModel: parsed.AI_FALLBACK_MODEL.trim(),
  };
}
