import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './helpers/testServer.js';

async function registerUsers(ctx) {
  const adminRes = await ctx.request('/api/v1/auth/register', {
    method: 'POST',
    body: {
      email: 'admin@smartgarden.vn',
      password: 'AdminPassword123',
      fullName: 'Admin Vuon',
    },
  });
  const viewerRes = await ctx.request('/api/v1/auth/register', {
    method: 'POST',
    body: {
      email: 'viewer@smartgarden.vn',
      password: 'ViewerPassword123',
      fullName: 'Viewer Vuon',
    },
  });
  return {
    adminToken: adminRes.body.accessToken,
    viewerToken: viewerRes.body.accessToken,
  };
}

test('EventDetector logs transitions, dispatches Telegram + Expo Push alerts, and enforces cooldown against alert storms', async () => {
  const httpCalls = [];
  const fakeFetch = async (url, opts) => {
    httpCalls.push({ url, body: JSON.parse(opts.body) });
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    };
  };

  const ctx = await createTestContext({
    fetchImpl: fakeFetch,
    config: {
      telegramBotToken: '123456:TEST_BOT_TOKEN_DO_NOT_LEAK',
    },
  });

  try {
    const { adminToken } = await registerUsers(ctx);

    // Configure Telegram + Expo Push channels via PUT /api/v1/settings
    const saveSettings = await ctx.request('/api/v1/settings', {
      method: 'PUT',
      token: adminToken,
      body: {
        soilThreshold: 35,
        alertCooldownMin: 10,
        telegramEnabled: true,
        telegramChatId: '987654321',
        expoPushTokens: ['ExponentPushToken[abc123xyz]'],
      },
    });
    assert.equal(saveSettings.status, 200);
    // Secret bot token MUST NOT be exposed in settings response, only boolean capability flag
    assert.equal(saveSettings.body.settings.hasTelegramBotToken, true);
    assert.equal(saveSettings.body.settings.telegramBotToken, undefined);
    // Soil threshold change must publish QoS 1 command to EMQX
    assert.deepEqual(ctx.publishedMqtt[0], {
      topic: 'smartgarden/threshold/soil',
      payload: '35',
    });

    const { eventDetector } = ctx.services;

    // Normal water reading -> then drops to 10% (<= 15% safety lock)
    await eventDetector.processMessage('smartgarden/water_level', '60', { retained: false });
    await eventDetector.processMessage('smartgarden/water_level', '10', { retained: false });

    assert.equal(httpCalls.length, 2); // 1 Telegram + 1 Expo Push
    assert.ok(httpCalls[0].url.includes('api.telegram.org'));
    assert.equal(httpCalls[0].body.chat_id, '987654321');
    assert.ok(httpCalls[1].url.includes('exp.host/--/api/v2/push/send'));

    // Oscillating 16% -> 12% within 10-minute cooldown logs event in DB, but MUST NOT spam external alerts again
    await eventDetector.processMessage('smartgarden/water_level', '16', { retained: false });
    const countAfterRecovery = httpCalls.length;
    await eventDetector.processMessage('smartgarden/water_level', '12', { retained: false });
    assert.equal(
      httpCalls.length,
      countAfterRecovery,
      'Repeated WATER_LOCK inside cooldown window must not re-send external notifications'
    );

    // Query events API with severity filter
    const dangerEvents = await ctx.request('/api/v1/events?severity=danger&limit=10', {
      token: adminToken,
    });
    assert.equal(dangerEvents.status, 200);
    assert.equal(dangerEvents.body.events.length, 2);
    assert.equal(dangerEvents.body.events[0].eventType, 'WATER_LOCK');
  } finally {
    await ctx.close();
  }
});

test('viewer role is blocked (403 BFLA) from modifying settings or schedules while admin succeeds', async () => {
  const ctx = await createTestContext();
  try {
    const { adminToken, viewerToken } = await registerUsers(ctx);

    const viewerPutSettings = await ctx.request('/api/v1/settings', {
      method: 'PUT',
      token: viewerToken,
      body: { soilThreshold: 50 },
    });
    assert.equal(viewerPutSettings.status, 403);

    const viewerPostSchedule = await ctx.request('/api/v1/schedules', {
      method: 'POST',
      token: viewerToken,
      body: {
        label: 'Tuoi sang',
        targetDevice: 'PUMP',
        startTime: '06:30',
        durationMinutes: 5,
        daysOfWeek: [1, 2, 3, 4, 5],
      },
    });
    assert.equal(viewerPostSchedule.status, 403);

    const adminPostSchedule = await ctx.request('/api/v1/schedules', {
      method: 'POST',
      token: adminToken,
      body: {
        label: 'Tuoi sang',
        targetDevice: 'PUMP',
        startTime: '06:30',
        durationMinutes: 5,
        daysOfWeek: [1, 2, 3, 4, 5],
      },
    });
    assert.equal(adminPostSchedule.status, 201);
    assert.equal(adminPostSchedule.body.schedule.label, 'Tuoi sang');

    // Viewer CAN read schedules
    const viewerList = await ctx.request('/api/v1/schedules', {
      token: viewerToken,
    });
    assert.equal(viewerList.status, 200);
    assert.equal(viewerList.body.schedules.length, 1);
  } finally {
    await ctx.close();
  }
});

test('ScheduleService switches AUTO -> MANUAL before turning PUMP ON, then turns OFF and restores AUTO on completion', async () => {
  const ctx = await createTestContext();
  try {
    const { adminToken } = await registerUsers(ctx);

    const created = await ctx.request('/api/v1/schedules', {
      method: 'POST',
      token: adminToken,
      body: {
        label: 'Tuoi chieu',
        targetDevice: 'PUMP',
        startTime: '17:00',
        durationMinutes: 5,
        daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
      },
    });
    const scheduleId = created.body.schedule.id;

    // Trigger due check at Wednesday 17:00 local time
    const wed1700 = new Date(2026, 11, 9, 17, 0, 10);
    const ran = await ctx.services.scheduleService.executeDueSchedules(wed1700);
    assert.equal(ran.executed, 1);

    // Must switch mode to MANUAL first, then PUMP ON
    assert.deepEqual(ctx.publishedMqtt, [
      { topic: 'smartgarden/mode/set', payload: 'MANUAL' },
      { topic: 'smartgarden/pump/set', payload: 'ON' },
    ]);

    // Running again in the same minute must NOT double-trigger
    const duplicateSameMin = await ctx.services.scheduleService.executeDueSchedules(
      new Date(2026, 11, 9, 17, 0, 45)
    );
    assert.equal(duplicateSameMin.executed, 0);

    // Finish active job -> must turn PUMP OFF and restore previous AUTO mode
    await ctx.services.scheduleService.completeActiveJob(scheduleId);
    assert.deepEqual(ctx.publishedMqtt.slice(2), [
      { topic: 'smartgarden/pump/set', payload: 'OFF' },
      { topic: 'smartgarden/mode/set', payload: 'AUTO' },
    ]);
  } finally {
    await ctx.close();
  }
});

test('ScheduleService refuses to start PUMP schedule when live waterLevel <= 15% and logs danger event', async () => {
  const lowWaterMqtt = {
    isConnected: () => true,
    getSnapshot: () => ({
      connected: true,
      deviceStatus: 'ONLINE',
      telemetry: {
        temperature: 29.0,
        humidity: 60.0,
        soil: 25,
        waterLevel: 11, // Critical! <= 15%
        light: 70,
      },
      devices: {
        pump: 'OFF',
        growLight: 'OFF',
        roof: 'OPEN',
        mode: 'AUTO',
      },
    }),
    publishCommand: async () => {
      throw new Error('Must NOT publish command when water is critical!');
    },
  };

  const ctx = await createTestContext({ mqttWorker: lowWaterMqtt });
  try {
    const { adminToken } = await registerUsers(ctx);
    await ctx.request('/api/v1/schedules', {
      method: 'POST',
      token: adminToken,
      body: {
        label: 'Tuoi can nuoc',
        targetDevice: 'PUMP',
        startTime: '08:15',
        durationMinutes: 3,
        daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
      },
    });

    const res = await ctx.services.scheduleService.executeDueSchedules(
      new Date(2026, 11, 9, 8, 15, 0)
    );
    assert.equal(res.skippedLowWater, 1);

    const events = await ctx.request('/api/v1/events?severity=danger', {
      token: adminToken,
    });
    assert.equal(events.body.events.length, 1);
    assert.equal(events.body.events[0].eventType, 'SCHEDULE_SKIPPED_LOW_WATER');
  } finally {
    await ctx.close();
  }
});
