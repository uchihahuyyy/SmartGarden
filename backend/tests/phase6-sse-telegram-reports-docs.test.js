import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './helpers/testServer.js';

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

test('GET /api/v1/stream pushes initial connected frame and realtime device events over SSE', async () => {
  const ctx = await createTestContext();
  try {
    const token = await getAdminToken(ctx);
    const controller = new AbortController();

    const res = await fetch(
      `${ctx.baseUrl}/api/v1/stream?token=${encodeURIComponent(token)}`,
      { signal: controller.signal }
    );
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-type').includes('text/event-stream'));

    const reader = res.body.getReader();
    const decoder = new TextDecoder();

    const firstChunk = await reader.read();
    const firstText = decoder.decode(firstChunk.value);
    assert.ok(firstText.includes('event: connected'));

    // Trigger a live event in EventService and confirm it streams immediately to connected client
    await ctx.services.eventService.recordEvent({
      eventType: 'PUMP_ON',
      severity: 'info',
      title: 'Máy bơm bật SSE',
      message: 'Kiểm tra đẩy luồng thời gian thực',
      source: 'ESP32',
    });

    const secondChunk = await reader.read();
    const secondText = decoder.decode(secondChunk.value);
    assert.ok(secondText.includes('event: event.created'));
    assert.ok(secondText.includes('PUMP_ON'));

    controller.abort();
  } finally {
    await ctx.close();
  }
});

test('TelegramBotService blocks unauthorized chat_id and executes /status, /water, and /stop for authorized admin chat', async () => {
  const replies = [];
  const fakeFetch = async (url, opts) => {
    if (url.includes('api.telegram.org')) {
      replies.push(JSON.parse(opts.body));
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, result: [] }) };
  };

  const ctx = await createTestContext({
    fetchImpl: fakeFetch,
    config: { telegramBotToken: '999:TEST_BOT_SECRET' },
  });

  try {
    const token = await getAdminToken(ctx);
    await ctx.request('/api/v1/settings', {
      method: 'PUT',
      token,
      body: {
        telegramEnabled: true,
        telegramChatId: '555666',
      },
    });

    const { telegramBotService } = ctx.services;

    // 1. Stranger chat_id tries `/water 5` -> MUST be blocked without publishing any MQTT command!
    await telegramBotService.handleIncomingMessage({
      chat: { id: 111222 },
      text: '/water 5',
    });
    assert.equal(ctx.publishedMqtt.length, 0);
    assert.ok(replies[0].text.includes('chưa được cấp quyền'));

    // 2. Authorized chat_id runs `/status` -> returns sensor values + VPD + Health Score
    await telegramBotService.handleIncomingMessage({
      chat: { id: 555666 },
      text: '/status',
    });
    assert.ok(replies[1].text.includes('VPD'));
    assert.ok(replies[1].text.includes('28.5'));

    // 3. Authorized chat_id runs `/water 2` -> switches MANUAL + PUMP ON
    await telegramBotService.handleIncomingMessage({
      chat: { id: 555666 },
      text: '/water 2',
    });
    assert.deepEqual(ctx.publishedMqtt, [
      { topic: 'smartgarden/mode/set', payload: 'MANUAL' },
      { topic: 'smartgarden/pump/set', payload: 'ON' },
    ]);

    // 4. Authorized chat_id runs `/stop` -> turns PUMP OFF + restores AUTO
    ctx.publishedMqtt.length = 0;
    await telegramBotService.handleIncomingMessage({
      chat: { id: 555666 },
      text: '/stop',
    });
    assert.deepEqual(ctx.publishedMqtt, [
      { topic: 'smartgarden/pump/set', payload: 'OFF' },
      { topic: 'smartgarden/mode/set', payload: 'AUTO' },
    ]);
  } finally {
    await ctx.close();
  }
});

test('CSV reports include UTF-8 BOM, computed VPD, and neutralize formula injection payloads', async () => {
  const ctx = await createTestContext();
  try {
    const token = await getAdminToken(ctx);
    const nowIso = new Date().toISOString();

    await ctx.db.run(
      `INSERT INTO telemetry_logs (temperature, humidity, soil, water_level, light, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [28.0, 65.0, 42, 78, 60, nowIso]
    );

    // Malicious title starting with `=CMD()` to test CSV formula injection neutralization
    await ctx.services.eventService.recordEvent({
      eventType: 'CUSTOM_TEST',
      severity: 'info',
      title: '=HYPERLINK("http://evil.local")',
      message: 'Normal message',
      source: 'USER_API',
    });

    const telCsvRes = await fetch(
      `${ctx.baseUrl}/api/v1/reports/telemetry.csv?range=24h`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    assert.equal(telCsvRes.status, 200);
    assert.ok(telCsvRes.headers.get('content-type').includes('text/csv'));
    const telBuf = Buffer.from(await telCsvRes.arrayBuffer());
    // Verify UTF-8 BOM bytes EF BB BF for Microsoft Excel Vietnamese compatibility
    assert.equal(telBuf[0], 0xef);
    assert.equal(telBuf[1], 0xbb);
    assert.equal(telBuf[2], 0xbf);
    const telText = telBuf.toString('utf8');
    assert.ok(telText.includes('VPD (kPa)'));
    assert.ok(telText.includes('1.32'));

    const evtCsvRes = await fetch(
      `${ctx.baseUrl}/api/v1/reports/events.csv?range=7d`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    assert.equal(evtCsvRes.status, 200);
    const evtText = await evtCsvRes.text();
    // Leading `=` MUST be neutralized with a leading apostrophe `'`
    assert.ok(evtText.includes("'=HYPERLINK"));
  } finally {
    await ctx.close();
  }
});

test('OpenAPI spec (/api/openapi.json), interactive docs (/api/docs), and admin /api/v1/metrics respond cleanly', async () => {
  const ctx = await createTestContext();
  try {
    const token = await getAdminToken(ctx);

    const specRes = await ctx.request('/api/openapi.json');
    assert.equal(specRes.status, 200);
    assert.equal(specRes.body.openapi, '3.1.0');
    assert.ok(specRes.body.paths['/api/v1/analytics/diagnostics']);

    const docsHtml = await fetch(`${ctx.baseUrl}/api/docs`);
    assert.equal(docsHtml.status, 200);
    assert.ok(docsHtml.headers.get('content-type').includes('text/html'));

    const metrics = await ctx.request('/api/v1/metrics', { token });
    assert.equal(metrics.status, 200);
    assert.ok(metrics.headers.get('x-request-id'));
    assert.equal(metrics.body.db.dialect, 'sqlite');
    assert.equal(typeof metrics.body.db.counts.cropProfiles, 'number');
  } finally {
    await ctx.close();
  }
});
