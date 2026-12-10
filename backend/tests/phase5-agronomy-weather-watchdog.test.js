import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './helpers/testServer.js';
import { calculateVpdKpa } from '../src/services/AgronomyService.js';
import { AnomalyWatchdog } from '../src/mqtt/AnomalyWatchdog.js';

async function getAdminToken(ctx) {
  const reg = await ctx.request('/api/v1/auth/register', {
    method: 'POST',
    body: {
      email: 'admin@smartgarden.vn',
      password: 'AdminPassword123',
      fullName: 'Admin',
    },
  });
  return reg.body.accessToken;
}

test('calculateVpdKpa computes scientifically accurate Vapor Pressure Deficit in kPa', () => {
  // At T = 28.0°C, SVP = 0.61078 * exp(17.27 * 28 / (28 + 237.3)) = 3.7799 kPa
  // At RH = 65%, VPD = 3.7799 * 0.35 = 1.32 kPa (optimal)
  const vpdOptimal = calculateVpdKpa(28.0, 65.0);
  assert.equal(vpdOptimal.vpdKpa, 1.32);
  assert.equal(vpdOptimal.zone, 'optimal');

  // At T = 25.0°C, RH = 94% -> SVP = 3.1678, VPD = 0.19 kPa (low -> fungal risk)
  const vpdLow = calculateVpdKpa(25.0, 94.0);
  assert.equal(vpdLow.vpdKpa, 0.19);
  assert.equal(vpdLow.zone, 'low');

  // At T = 35.0°C, RH = 40% -> SVP = 5.6236, VPD = 3.37 kPa (high -> heat/transpiration stress)
  const vpdHigh = calculateVpdKpa(35.0, 40.0);
  assert.equal(vpdHigh.vpdKpa, 3.37);
  assert.equal(vpdHigh.zone, 'high');
});

test('crop profiles API lists 5 seeded Vietnamese crops, applies selected crop threshold to EMQX, and returns health diagnostics', async () => {
  const ctx = await createTestContext();
  try {
    const token = await getAdminToken(ctx);

    const listRes = await ctx.request('/api/v1/crops', { token });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.crops.length, 5);

    const strawberry = listRes.body.crops.find((c) => c.slug === 'strawberry');
    assert.ok(strawberry);

    // Apply Strawberry profile (recommended_soil_threshold = 38%)
    const applyRes = await ctx.request(`/api/v1/crops/${strawberry.id}/apply`, {
      method: 'POST',
      token,
    });
    assert.equal(applyRes.status, 200);
    assert.equal(applyRes.body.settings.soilThreshold, 38);
    assert.equal(applyRes.body.settings.activeCropId, strawberry.id);
    assert.deepEqual(ctx.publishedMqtt[0], {
      topic: 'smartgarden/threshold/soil',
      payload: '38',
    });

    // Diagnostics returns VPD, healthScore 0..100, activeCrop, and recommendations
    const diag = await ctx.request('/api/v1/analytics/diagnostics', { token });
    assert.equal(diag.status, 200);
    assert.equal(diag.body.activeCrop.slug, 'strawberry');
    assert.equal(typeof diag.body.healthScore, 'number');
    assert.ok(diag.body.healthScore >= 0 && diag.body.healthScore <= 100);
    assert.ok(diag.body.vpd.vpdKpa > 0);
    assert.ok(Array.isArray(diag.body.recommendations));
  } finally {
    await ctx.close();
  }
});

test('ScheduleService skips irrigation when Open-Meteo forecasts high rain probability or soil is already above skipIfSoilAbove', async () => {
  const fakeWeatherFetch = async (url) => {
    assert.ok(url.includes('api.open-meteo.com'));
    return {
      ok: true,
      status: 200,
      json: async () => ({
        hourly: {
          precipitation_probability: [85, 80, 75, 40],
          precipitation: [4.2, 3.1, 1.0, 0],
          temperature_2m: [26.5, 26.0, 25.8, 27.0],
        },
      }),
    };
  };

  const ctx = await createTestContext({ fetchImpl: fakeWeatherFetch });
  try {
    const token = await getAdminToken(ctx);

    // 1. Schedule with skipIfSoilAbove = 35% (live fakeMqttWorker soil is 40%) -> skipped_soil_wet
    await ctx.request('/api/v1/schedules', {
      method: 'POST',
      token,
      body: {
        label: 'Tuoi kiem tra dat am',
        targetDevice: 'PUMP',
        startTime: '07:00',
        durationMinutes: 4,
        daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
        skipIfSoilAbove: 35,
      },
    });

    const soilSkipRes = await ctx.services.scheduleService.executeDueSchedules(
      new Date(2026, 11, 9, 7, 0, 5)
    );
    assert.equal(soilSkipRes.skippedSoilWet, 1);
    assert.equal(ctx.publishedMqtt.length, 0);

    // 2. Schedule with weatherGuardEnabled = true at 09:00 -> Open-Meteo returns 85% >= 70% -> skipped_weather
    await ctx.request('/api/v1/schedules', {
      method: 'POST',
      token,
      body: {
        label: 'Tuoi ngoai troi',
        targetDevice: 'PUMP',
        startTime: '09:00',
        durationMinutes: 5,
        daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
        weatherGuardEnabled: true,
      },
    });

    const weatherSkipRes = await ctx.services.scheduleService.executeDueSchedules(
      new Date(2026, 11, 9, 9, 0, 5)
    );
    assert.equal(weatherSkipRes.skippedWeather, 1);
    assert.equal(ctx.publishedMqtt.length, 0);

    // Verify GET /api/v1/weather/forecast endpoint exposes cached forecast
    const forecastRes = await ctx.request('/api/v1/weather/forecast', { token });
    assert.equal(forecastRes.status, 200);
    assert.equal(forecastRes.body.next3hMaxRainProbability, 85);
    assert.equal(forecastRes.body.willSkipIrrigation, true);
  } finally {
    await ctx.close();
  }
});

test('AnomalyWatchdog forces emergency pump cutoff when pump runs without increasing soil moisture or exceeds max runtime', async () => {
  let snapSoil = 25;
  let snapPump = 'OFF';
  let snapMode = 'AUTO';
  const commands = [];

  const mockMqtt = {
    isConnected: () => true,
    getSnapshot: () => ({
      connected: true,
      deviceStatus: 'ONLINE',
      telemetry: { temperature: 29, humidity: 62, soil: snapSoil, waterLevel: 70, light: 55 },
      devices: { pump: snapPump, growLight: 'OFF', roof: 'OPEN', mode: snapMode },
    }),
    publishCommand: async (topic, payload) => {
      commands.push({ topic, payload });
      if (topic === 'smartgarden/mode/set') snapMode = payload;
      if (topic === 'smartgarden/pump/set') snapPump = payload;
      return { ok: true };
    },
  };

  const ctx = await createTestContext({ mqttWorker: mockMqtt });
  try {
    let nowMs = 1_000_000;
    const watchdog = new AnomalyWatchdog({
      mqttWorker: mockMqtt,
      settingsService: ctx.services.settingsService,
      eventService: ctx.services.eventService,
      nowFn: () => nowMs,
    });

    // Pump turns ON when soil = 25%
    snapPump = 'ON';
    watchdog.observeMessage('smartgarden/pump/state', 'ON', { retained: false });

    // 6 minutes later, soil is STILL 25% (< +2% rise) -> broken pipe / dry run fault!
    nowMs += 6 * 60 * 1000;
    const checkRes = await watchdog.evaluate();
    assert.equal(checkRes.anomaly, 'HARDWARE_PIPE_OR_PUMP_FAULT');
    assert.deepEqual(commands, [
      { topic: 'smartgarden/mode/set', payload: 'MANUAL' },
      { topic: 'smartgarden/pump/set', payload: 'OFF' },
    ]);
  } finally {
    await ctx.close();
  }
});
