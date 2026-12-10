export const TELEMETRY_TOPICS = {
  TEMPERATURE: 'smartgarden/temperature',
  HUMIDITY: 'smartgarden/humidity',
  SOIL: 'smartgarden/soil',
  WATER_LEVEL: 'smartgarden/water_level',
  LIGHT: 'smartgarden/light',
};

export const STATE_TOPICS = {
  PUMP_STATE: 'smartgarden/pump/state',
  GROWLIGHT_STATE: 'smartgarden/growlight/state',
  ROOF_STATE: 'smartgarden/roof/state',
  MODE_STATE: 'smartgarden/mode/state',
  DEVICE_STATUS: 'smartgarden/status',
};

export const COMMAND_TOPICS = {
  PUMP_SET: 'smartgarden/pump/set',
  GROWLIGHT_SET: 'smartgarden/growlight/set',
  MODE_SET: 'smartgarden/mode/set',
  THRESHOLD_SOIL: 'smartgarden/threshold/soil',
};

export const GARDEN_LIMITS = {
  WATER_SAFETY_LOCK_PERCENT: 15,
  DEFAULT_SOIL_THRESHOLD: 30,
  SOIL_HYSTERESIS_BAND: 15,
  ROOF_CLOSE_TEMP_C: 32.0,
  ROOF_OPEN_TEMP_C: 30.0,
  LIGHT_ON_THRESHOLD: 30,
  LIGHT_OFF_THRESHOLD: 45,
};
