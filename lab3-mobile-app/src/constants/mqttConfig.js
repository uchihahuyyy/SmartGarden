// Tap trung cau hinh ket noi EMQX Cloud Serverless (WSS) & 14 Topic smartgarden/# (v2.0)

export const MQTT_BROKER_CONFIG = {
  host: 't11da10f.ala.asia-southeast1.emqxsl.com',
  port: 8084,
  path: '/mqtt',
  useSSL: true,
  username: 'mobile_app',
  password: 'mobile_app',
  keepAliveInterval: 0, // Tat timer ping phia JS de App khong tu ngat khi man hinh nghi/lag nhe
  connectTimeoutSec: 10,
  reconnectDelayMs: 5000,
};

// 5 Topic cam bien (QoS 0)
export const TELEMETRY_TOPICS = {
  TEMPERATURE: 'smartgarden/temperature',
  HUMIDITY: 'smartgarden/humidity',
  SOIL: 'smartgarden/soil',
  WATER_LEVEL: 'smartgarden/water_level',
  LIGHT: 'smartgarden/light',
};

// 4 Topic trang thai Retain + 1 Topic LWT/Presence (Subscribe QoS 1)
export const STATE_TOPICS = {
  PUMP_STATE: 'smartgarden/pump/state',
  GROWLIGHT_STATE: 'smartgarden/growlight/state',
  ROOF_STATE: 'smartgarden/roof/state',
  MODE_STATE: 'smartgarden/mode/state',
  DEVICE_STATUS: 'smartgarden/status',
};

// 4 Topic dieu khien/cai dat (Publish QoS 1)
export const PUBLISH_TOPICS = {
  PUMP_SET: 'smartgarden/pump/set',
  GROWLIGHT_SET: 'smartgarden/growlight/set',
  MODE_SET: 'smartgarden/mode/set',
  THRESHOLD_SOIL: 'smartgarden/threshold/soil',
};

export const GARDEN_LIMITS = {
  DEFAULT_SOIL_THRESHOLD: 30,
  MIN_SOIL_THRESHOLD: 0,
  MAX_SOIL_THRESHOLD: 100,
  SOIL_HYSTERESIS_BAND: 15,
  WATER_SAFETY_LOCK_PERCENT: 15,
  ROOF_CLOSE_TEMP_C: 32,
  ROOF_OPEN_TEMP_C: 30,
  LIGHT_ON_THRESHOLD: 30,
  LIGHT_OFF_THRESHOLD: 45,
};
