import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './helpers/testServer.js';
import {
  AiGatewayService,
  parseAgentResponse,
} from '../src/services/AiGatewayService.js';

test('database migration creates ai_chat_messages and ai_pending_actions tables idempotently', async () => {
  const ctx = await createTestContext();
  try {
    await ctx.db.migrate();
    const msgs = await ctx.db.all('SELECT * FROM ai_chat_messages');
    const pending = await ctx.db.all('SELECT * FROM ai_pending_actions');
    assert.deepEqual(msgs, []);
    assert.deepEqual(pending, []);
  } finally {
    await ctx.close();
  }
});

test('parseAgentResponse extracts actions from fenced JSON envelope, raw JSON, native OpenAI tool_calls, and plain text', () => {
  // 1. Fenced JSON block returned by CDP reverse-proxy like muse2api
  const fromFence = parseAgentResponse({
    content:
      'Đây là đề xuất:\n```json\n{"reply":"Đã chuẩn bị tưới 3 phút!","actions":[{"tool":"quick_run_device","args":{"targetDevice":"PUMP","durationMinutes":3}}]}\n```',
  });
  assert.equal(fromFence.reply, 'Đã chuẩn bị tưới 3 phút!');
  assert.equal(fromFence.actions.length, 1);
  assert.equal(fromFence.actions[0].tool, 'quick_run_device');
  assert.equal(fromFence.actions[0].args.durationMinutes, 3);

  // 2. Native OpenAI tool_calls response
  const fromNative = parseAgentResponse({
    content: 'Đang chuyển sang hồ sơ dâu tây.',
    tool_calls: [
      {
        id: 'call_1',
        type: 'function',
        function: {
          name: 'apply_crop_profile',
          arguments: JSON.stringify({ cropSlugOrId: 'strawberry' }),
        },
      },
    ],
  });
  assert.equal(fromNative.reply, 'Đang chuyển sang hồ sơ dâu tây.');
  assert.equal(fromNative.actions.length, 1);
  assert.equal(fromNative.actions[0].tool, 'apply_crop_profile');
  assert.equal(fromNative.actions[0].args.cropSlugOrId, 'strawberry');

  // 3. Plain Vietnamese text without actions
  const fromPlain = parseAgentResponse({
    content: 'Khu vườn hôm nay ổn định, nhiệt độ 28.5°C.',
  });
  assert.equal(fromPlain.reply, 'Khu vườn hôm nay ổn định, nhiệt độ 28.5°C.');
  assert.deepEqual(fromPlain.actions, []);
});

test('AiGatewayService calls muse2api /v1/chat/completions and automatically fails over to fallback provider on primary error', async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, method: opts?.method || 'GET', auth: opts?.headers?.Authorization });

    if (url.startsWith('http://127.0.0.1:18610/v1/models')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: [{ id: 'muse-spark' }, { id: 'gpt-4o' }] }),
      };
    }

    if (url.startsWith('http://127.0.0.1:18610/v1/chat/completions')) {
      return { ok: false, status: 503, text: async () => 'muse.ai session busy' };
    }

    if (url.startsWith('https://backup.example.com/v1/chat/completions')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          model: 'backup-model',
          choices: [
            {
              message: {
                role: 'assistant',
                content: '{"reply":"Phản hồi từ model dự phòng!","actions":[]}',
              },
            },
          ],
        }),
      };
    }

    throw new Error(`Unexpected URL ${url}`);
  };

  const gw = new AiGatewayService({
    config: {
      aiEnabled: true,
      aiBaseUrl: 'http://127.0.0.1:18610/v1',
      aiApiKey: 'muse-key',
      aiModel: 'muse-spark',
      aiTimeoutMs: 3000,
      aiFallbackBaseUrl: 'https://backup.example.com/v1',
      aiFallbackApiKey: 'backup-key',
      aiFallbackModel: 'backup-model',
    },
    fetchImpl: fakeFetch,
  });

  const status = await gw.checkStatus();
  assert.equal(status.ok, true);
  assert.ok(status.availableModels.includes('muse-spark'));

  const res = await gw.completeChat({
    messages: [{ role: 'user', content: 'Xin chào' }],
  });
  assert.equal(res.ok, true);
  assert.equal(res.usedFallback, true);
  assert.equal(res.modelUsed, 'backup-model');
  assert.equal(res.parsed.reply, 'Phản hồi từ model dự phòng!');
  assert.equal(calls.length, 3);
});
