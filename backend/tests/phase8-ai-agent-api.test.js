import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './helpers/testServer.js';

async function registerAdminAndViewer(ctx) {
  const admin = await ctx.request('/api/v1/auth/register', {
    method: 'POST',
    body: {
      email: 'admin@smartgarden.vn',
      password: 'AdminPassword123',
      fullName: 'Chu Vuon',
    },
  });
  const viewer = await ctx.request('/api/v1/auth/register', {
    method: 'POST',
    body: {
      email: 'viewer@smartgarden.vn',
      password: 'ViewerPassword123',
      fullName: 'Nguoi Xem',
    },
  });
  return {
    adminToken: admin.body.accessToken,
    viewerToken: viewer.body.accessToken,
  };
}

test('POST /api/v1/ai/chat proposes multi-step Action Card via Muse Spark and executes both quick_run_device + create_schedule upon confirmation', async () => {
  const capturedBodies = [];
  const fakeFetch = async (url, opts) => {
    if (url.includes('/chat/completions')) {
      capturedBodies.push(JSON.parse(opts.body));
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
                  reply:
                    'Mình đã chuẩn bị lệnh tưới mát 3 phút và tạo lịch tưới sáng lúc 06:00 mỗi ngày cho bạn!',
                  actions: [
                    {
                      tool: 'quick_run_device',
                      args: {
                        targetDevice: 'PUMP',
                        durationMinutes: 3,
                        label: 'AI tưới mát 3p',
                      },
                    },
                    {
                      tool: 'create_schedule',
                      args: {
                        label: 'Tưới sáng 6h (AI)',
                        targetDevice: 'PUMP',
                        startTime: '06:00',
                        durationMinutes: 5,
                        daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
                        weatherGuardEnabled: true,
                      },
                    },
                  ],
                }),
              },
            },
          ],
        }),
      };
    }
    return { ok: true, status: 200, json: async () => ({ data: [{ id: 'muse-spark' }] }) };
  };

  const ctx = await createTestContext({
    fetchImpl: fakeFetch,
    config: {
      aiEnabled: true,
      aiBaseUrl: 'http://127.0.0.1:18610/v1',
      aiModel: 'muse-spark',
    },
  });

  try {
    const { adminToken } = await registerAdminAndViewer(ctx);

    // 1. Ask Copilot in default Confirm-before-Execute mode -> MUST NOT publish MQTT yet!
    const chatRes = await ctx.request('/api/v1/ai/chat', {
      method: 'POST',
      token: adminToken,
      body: {
        message: 'Chiều nay nắng gắt quá, tưới mát 3 phút rồi đặt lịch 6h sáng mai nhé',
        autoExecute: false,
      },
    });
    assert.equal(chatRes.status, 200);
    assert.equal(chatRes.body.modelUsed, 'muse-spark');
    assert.equal(ctx.publishedMqtt.length, 0);
    assert.equal(chatRes.body.pendingAction.status, 'pending');
    assert.equal(chatRes.body.pendingAction.actions.length, 2);

    // Verify live garden telemetry context was grounded into system prompt
    assert.ok(capturedBodies[0].messages[0].content.includes('28.5'));

    // 2. Admin clicks "Thực thi" on Action Card
    const execRes = await ctx.request(
      `/api/v1/ai/actions/${chatRes.body.pendingAction.token}/execute`,
      { method: 'POST', token: adminToken }
    );
    assert.equal(execRes.status, 200);
    assert.equal(execRes.body.status, 'executed');
    assert.equal(execRes.body.results.length, 2);
    assert.equal(execRes.body.results[0].ok, true);
    assert.equal(execRes.body.results[1].ok, true);

    // Verify real side effects: MQTT switched MANUAL + PUMP ON, and schedule saved in DB!
    assert.deepEqual(ctx.publishedMqtt, [
      { topic: 'smartgarden/mode/set', payload: 'MANUAL' },
      { topic: 'smartgarden/pump/set', payload: 'ON' },
    ]);
    const schedules = await ctx.request('/api/v1/schedules', { token: adminToken });
    assert.equal(schedules.body.schedules.length, 1);
    assert.equal(schedules.body.schedules[0].startTime, '06:00');

    // Re-executing the same action token MUST be rejected (409) to prevent duplicate execution
    const replay = await ctx.request(
      `/api/v1/ai/actions/${chatRes.body.pendingAction.token}/execute`,
      { method: 'POST', token: adminToken }
    );
    assert.equal(replay.status, 409);

    // Chat history persisted cleanly
    const hist = await ctx.request('/api/v1/ai/history', { token: adminToken });
    assert.equal(hist.status, 200);
    assert.equal(hist.body.messages.length, 2);
  } finally {
    await ctx.close();
  }
});

test('AI Agent enforces viewer RBAC, rejects out-of-bounds hallucinated tool args, and blocks pumping when water <= 15%', async () => {
  const lowWaterMqtt = {
    isConnected: () => true,
    getSnapshot: () => ({
      connected: true,
      deviceStatus: 'ONLINE',
      telemetry: { temperature: 31, humidity: 60, soil: 20, waterLevel: 10, light: 70 },
      devices: { pump: 'OFF', growLight: 'OFF', roof: 'OPEN', mode: 'AUTO' },
    }),
    publishCommand: async () => {
      throw new Error('Must NOT publish pump ON when waterLevel <= 15%!');
    },
  };

  const fakeFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      model: 'muse-spark',
      choices: [
        {
          message: {
            role: 'assistant',
            content: JSON.stringify({
              reply: 'Thử bật bơm 3 phút và đặt ngưỡng sai 999.',
              actions: [
                {
                  tool: 'quick_run_device',
                  args: { targetDevice: 'PUMP', durationMinutes: 3, label: 'AI bom' },
                },
                {
                  tool: 'update_soil_threshold',
                  args: { soilThreshold: 999 }, // Invalid > 100 hallucination!
                },
              ],
            }),
          },
        },
      ],
    }),
  });

  const ctx = await createTestContext({
    mqttWorker: lowWaterMqtt,
    fetchImpl: fakeFetch,
  });

  try {
    const { adminToken, viewerToken } = await registerAdminAndViewer(ctx);

    // 1. Viewer cannot receive executable mutating actions or auto-execute
    const viewerChat = await ctx.request('/api/v1/ai/chat', {
      method: 'POST',
      token: viewerToken,
      body: { message: 'Bật bơm 3 phút', autoExecute: true },
    });
    assert.equal(viewerChat.status, 200);
    assert.equal(viewerChat.body.pendingAction, null);

    // 2. Admin autoExecute drops hallucinated `soilThreshold: 999` and blocks `PUMP` because waterLevel is 10%
    const adminChat = await ctx.request('/api/v1/ai/chat', {
      method: 'POST',
      token: adminToken,
      body: { message: 'Bật bơm 3 phút', autoExecute: true },
    });
    assert.equal(adminChat.status, 200);
    assert.equal(adminChat.body.rejectedTools.length, 1);
    assert.equal(adminChat.body.pendingAction.results[0].ok, false);
    assert.ok(adminChat.body.pendingAction.results[0].error.includes('15%'));
  } finally {
    await ctx.close();
  }
});

test('AI Agent gracefully falls back to deterministic Vietnamese local intent handler when muse2api is unreachable', async () => {
  const deadFetch = async () => {
    throw new Error('ECONNREFUSED 127.0.0.1:18610');
  };

  const ctx = await createTestContext({
    fetchImpl: deadFetch,
    config: {
      aiEnabled: true,
      aiBaseUrl: 'http://127.0.0.1:18610/v1',
      aiModel: 'muse-spark',
    },
  });

  try {
    const { adminToken } = await registerAdminAndViewer(ctx);

    const chatRes = await ctx.request('/api/v1/ai/chat', {
      method: 'POST',
      token: adminToken,
      body: {
        message: 'Chuyển cấu hình vườn sang chăm cây dâu tây giúp mình',
        autoExecute: true,
      },
    });
    assert.equal(chatRes.status, 200);
    assert.equal(chatRes.body.modelUsed, 'local-agronomy-fallback');
    assert.equal(chatRes.body.pendingAction.status, 'executed');
    assert.deepEqual(ctx.publishedMqtt, [
      { topic: 'smartgarden/threshold/soil', payload: '38' },
    ]);
  } finally {
    await ctx.close();
  }
});
