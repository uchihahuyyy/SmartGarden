import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from '../../backend/node_modules/jsonwebtoken/index.js';
import { createTestContext } from '../../backend/tests/helpers/testServer.js';
import { ThresholdPolicy } from '../src/models/ThresholdPolicy.js';
import { DemoSimulator } from '../src/models/DemoSimulator.js';
import { GardenState } from '../src/models/GardenState.js';
import { BackendApiService } from '../src/services/BackendApiService.js';

test('ThresholdPolicy validates 0..100 integer soil thresholds and computes +15% hysteresis band', () => {
  const policy = new ThresholdPolicy();
  assert.equal(policy.validate('').valid, false);
  assert.equal(policy.validate('-5').valid, false);
  assert.equal(policy.validate('30.5').valid, false);
  assert.equal(policy.validate('101').valid, false);
  assert.deepEqual(policy.validate('30'), { valid: true, value: 30 });
  assert.equal(policy.getOffThreshold(30), 45);
  assert.equal(policy.getOffThreshold(92), 100);
});

test('GardenState and DemoSimulator enforce waterLevel <= 15% pump safety lock in both AUTO and MANUAL', () => {
  const sim = new DemoSimulator();
  const lockedDevices = sim.evaluate({
    telemetry: { temperature: 33.5, humidity: 60, soil: 18, waterLevel: 12, light: 20 },
    devices: { pump: 'ON', growLight: 'OFF', roof: 'OPEN', mode: 'AUTO' },
    soilThreshold: 30,
  });
  assert.equal(lockedDevices.pump, 'OFF');
  assert.equal(lockedDevices.roof, 'CLOSED');
  assert.equal(lockedDevices.growLight, 'ON');

  const state = new GardenState({
    isConnected: true,
    telemetry: { temperature: 29, humidity: 60, soil: 20, waterLevel: 15, light: 50 },
    devices: { pump: 'OFF', growLight: 'OFF', roof: 'OPEN', mode: 'MANUAL' },
  });
  assert.equal(state.isWaterCritical, true);
  assert.equal(state.canTogglePump, false);
});

test('BackendApiService degrades gracefully when Backend is unreachable without throwing', async () => {
  const api = new BackendApiService({
    baseUrl: 'http://127.0.0.1:1',
    storage: null,
  });
  const health = await api.checkHealth();
  assert.equal(health.ok, false);
  assert.equal(api.getState().backendStatus, 'offline');
});

test('BackendApiService authenticates against real Backend, transparently refreshes expired accessToken on 401, and manages schedules', async () => {
  const ctx = await createTestContext();
  try {
    const api = new BackendApiService({
      baseUrl: ctx.baseUrl,
      storage: null,
    });

    const health = await api.checkHealth();
    assert.equal(health.ok, true);
    assert.equal(api.getState().backendStatus, 'online');

    const reg = await api.register({
      email: 'mobile@smartgarden.vn',
      password: 'MobilePassword123',
      fullName: 'Mobile Admin',
    });
    assert.equal(reg.ok, true);
    assert.equal(api.getState().isAuthenticated, true);
    assert.equal(api.getState().isAdmin, true);

    api.accessToken = jwt.sign(
      { sub: reg.user.id, email: reg.user.email, role: 'admin', tokenType: 'access' },
      'test_access_secret_at_least_32_characters_long!',
      { algorithm: 'HS256', expiresIn: '-5s' }
    );

    const created = await api.createSchedule({
      label: 'Tuoi tu App',
      targetDevice: 'PUMP',
      startTime: '06:00',
      durationMinutes: 4,
      daysOfWeek: [1, 3, 5],
    });
    assert.equal(created.ok, true);
    assert.equal(created.schedule.label, 'Tuoi tu App');

    const list = await api.fetchSchedules();
    assert.equal(list.ok, true);
    assert.equal(list.schedules.length, 1);

    await api.logout();
    assert.equal(api.getState().isAuthenticated, false);
  } finally {
    await ctx.close();
  }
});

test('BackendApiService v2.0 supports crop profiles, VPD diagnostics, quick-run/stop, CSV report URLs, and server-side logout revocation', async () => {
  const ctx = await createTestContext();
  try {
    const api = new BackendApiService({
      baseUrl: ctx.baseUrl,
      storage: null,
    });

    const reg = await api.register({
      email: 'v2@smartgarden.vn',
      password: 'MobileV2Password',
      fullName: 'Chu Vuon V2',
    });
    const savedRefresh = api.refreshToken;

    const crops = await api.fetchCrops();
    assert.equal(crops.ok, true);
    assert.equal(crops.crops.length, 5);

    const applied = await api.applyCrop(crops.crops[0].id);
    assert.equal(applied.ok, true);
    assert.equal(applied.settings.activeCropId, crops.crops[0].id);

    const diag = await api.fetchDiagnostics();
    assert.equal(diag.ok, true);
    assert.equal(typeof diag.healthScore, 'number');
    assert.ok(diag.vpd.vpdKpa > 0);

    const quick = await api.quickRun({
      targetDevice: 'PUMP',
      durationMinutes: 3,
      label: 'App Quick Water',
    });
    assert.equal(quick.ok, true);
    assert.equal(quick.activeRuns.length, 1);

    const stopped = await api.stopActiveRuns();
    assert.equal(stopped.ok, true);
    assert.equal(stopped.stopped, 1);

    const csvUrl = api.getReportCsvUrl('telemetry', '24h');
    assert.ok(csvUrl.includes('/api/v1/reports/telemetry.csv?range=24h&token='));

    // Server-side logout MUST revoke savedRefresh in Backend DB
    await api.logout();
    const replayAfterLogout = await ctx.request('/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: savedRefresh },
    });
    assert.equal(replayAfterLogout.status, 401);
  } finally {
    await ctx.close();
  }
});

test('BackendApiService AI Copilot methods send chat, confirm Action Card execution, and clear history against real Backend', async () => {
  const fakeMuseFetch = async (url) => {
    if (url.includes('/models')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: [{ id: 'muse-spark' }] }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        model: 'muse-spark',
        choices: [
          {
            message: {
              role: 'assistant',
              content: JSON.stringify({
                reply: 'Đã chuẩn bị chuyển cấu hình sang Dâu tây.',
                actions: [
                  {
                    tool: 'apply_crop_profile',
                    args: { cropSlugOrId: 'strawberry' },
                  },
                ],
              }),
            },
          },
        ],
      }),
    };
  };

  const ctx = await createTestContext({
    fetchImpl: fakeMuseFetch,
    config: {
      aiEnabled: true,
      aiBaseUrl: 'http://127.0.0.1:18610/v1',
      aiModel: 'muse-spark',
    },
  });

  try {
    const api = new BackendApiService({
      baseUrl: ctx.baseUrl,
      storage: null,
    });
    await api.register({
      email: 'ai@smartgarden.vn',
      password: 'AiPassword123',
      fullName: 'AI Owner',
    });

    const status = await api.fetchAiStatus();
    assert.equal(status.ok, true);
    assert.equal(status.mode, 'muse2api');

    const chatRes = await api.sendAiChat({
      message: 'Đổi sang chăm cây dâu tây',
      autoExecute: false,
    });
    assert.equal(chatRes.ok, true);
    assert.equal(chatRes.pendingAction.status, 'pending');

    const execRes = await api.executeAiAction(chatRes.pendingAction.token);
    assert.equal(execRes.ok, true);
    assert.equal(execRes.status, 'executed');
    assert.deepEqual(ctx.publishedMqtt[0], {
      topic: 'smartgarden/threshold/soil',
      payload: '38',
    });

    const histBefore = await api.fetchAiHistory();
    assert.equal(histBefore.messages.length, 2);

    const cleared = await api.clearAiHistory();
    assert.equal(cleared.ok, true);
    const histAfter = await api.fetchAiHistory();
    assert.equal(histAfter.messages.length, 0);
  } finally {
    await ctx.close();
  }
});
