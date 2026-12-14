import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestContext } from './helpers/testServer.js';

async function setupTelegramAdmin(ctx) {
  const reg = await ctx.request('/api/v1/auth/register', {
    method: 'POST',
    body: {
      email: 'admin@smartgarden.vn',
      password: 'AdminPassword123',
      fullName: 'Admin',
    },
  });
  await ctx.request('/api/v1/settings', {
    method: 'PUT',
    token: reg.body.accessToken,
    body: {
      telegramEnabled: true,
      telegramChatId: '777888',
    },
  });
  return reg.body.accessToken;
}

test('TelegramBotService routes natural Vietnamese text to Muse Spark, sends Inline Keyboard buttons, and executes on callback_query', async () => {
  const tgApiCalls = [];
  const fakeFetch = async (url, opts) => {
    if (url.includes('api.telegram.org')) {
      tgApiCalls.push({ url, body: opts?.body ? JSON.parse(opts.body) : null });
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    }
    if (url.includes('/chat/completions')) {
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
                  reply: 'Đất đang khô nhẹ, mình đề xuất bật tưới nhanh 2 phút nhé!',
                  actions: [
                    {
                      tool: 'quick_run_device',
                      args: {
                        targetDevice: 'PUMP',
                        durationMinutes: 2,
                        label: 'Telegram AI tưới 2p',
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
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };

  const ctx = await createTestContext({
    fetchImpl: fakeFetch,
    config: {
      telegramBotToken: '888:TG_AI_TEST',
      aiEnabled: true,
      aiBaseUrl: 'http://127.0.0.1:18610/v1',
      aiModel: 'muse-spark',
    },
  });

  try {
    await setupTelegramAdmin(ctx);
    const { telegramBotService } = ctx.services;

    // 1. Unauthorized stranger sending plain text MUST NOT call AI or execute anything
    await telegramBotService.handleIncomingMessage({
      chat: { id: 999000 },
      text: 'Tưới vườn giúp tôi 2 phút',
    });
    assert.equal(ctx.publishedMqtt.length, 0);

    // 2. Authorized owner sends natural Vietnamese message -> receives Inline Keyboard with ai_exec:<token>
    tgApiCalls.length = 0;
    await telegramBotService.handleIncomingMessage({
      chat: { id: 777888 },
      text: 'Chiều nay nắng quá, tưới giúp mình 2 phút nhé',
    });

    const msgCall = tgApiCalls.find((c) => c.url.endsWith('/sendMessage'));
    assert.ok(msgCall);
    const buttons = msgCall.body.reply_markup?.inline_keyboard?.[0];
    assert.ok(Array.isArray(buttons) && buttons.length === 2);
    assert.ok(buttons[0].callback_data.startsWith('ai_exec:'));
    assert.ok(buttons[1].callback_data.startsWith('ai_cancel:'));
    // Must NOT execute before user taps the inline confirm button!
    assert.equal(ctx.publishedMqtt.length, 0);

    // 3. Owner taps "✅ Thực thi ngay" inline button on Telegram
    await telegramBotService.handleCallbackQuery({
      id: 'cbq_123',
      message: { chat: { id: 777888 } },
      data: buttons[0].callback_data,
    });

    assert.deepEqual(ctx.publishedMqtt, [
      { topic: 'smartgarden/mode/set', payload: 'MANUAL' },
      { topic: 'smartgarden/pump/set', payload: 'ON' },
    ]);
  } finally {
    await ctx.close();
  }
});

test('TelegramBotService downloads leaf photo via getFile and sends multimodal base64 image_url to Muse Spark Vision', async () => {
  const aiRequests = [];
  const tgReplies = [];

  const fakeFetch = async (url, opts) => {
    if (url.includes('/getFile?file_id=PHOTO_HI_RES')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          result: { file_path: 'photos/leaf_1.jpg', file_size: 16 },
        }),
      };
    }
    if (url.includes('/file/bot888:TG_VISION/photos/leaf_1.jpg')) {
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]).buffer,
      };
    }
    if (url.includes('/chat/completions')) {
      aiRequests.push(JSON.parse(opts.body));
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
                  reply: 'Ảnh lá có dấu hiệu thiếu nước nhẹ, nên tăng ngưỡng độ ẩm đất lên 42%.',
                  actions: [
                    {
                      tool: 'update_soil_threshold',
                      args: { soilThreshold: 42 },
                    },
                  ],
                }),
              },
            },
          ],
        }),
      };
    }
    if (url.includes('/sendMessage')) {
      tgReplies.push(JSON.parse(opts.body));
    }
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };

  const ctx = await createTestContext({
    fetchImpl: fakeFetch,
    config: {
      telegramBotToken: '888:TG_VISION',
      aiEnabled: true,
      aiBaseUrl: 'http://127.0.0.1:18610/v1',
      aiModel: 'muse-spark',
    },
  });

  try {
    await setupTelegramAdmin(ctx);
    const { telegramBotService } = ctx.services;

    await telegramBotService.handleIncomingMessage({
      chat: { id: 777888 },
      caption: 'Lá cây bị vàng thế này là sao vậy?',
      photo: [
        { file_id: 'PHOTO_THUMB', file_size: 4 },
        { file_id: 'PHOTO_HI_RES', file_size: 16 },
      ],
    });

    assert.equal(aiRequests.length, 1);
    const lastMsg = aiRequests[0].messages[aiRequests[0].messages.length - 1];
    assert.ok(Array.isArray(lastMsg.content));
    assert.equal(lastMsg.content[1].type, 'image_url');
    assert.ok(
      lastMsg.content[1].image_url.url.startsWith('data:image/jpeg;base64,')
    );

    assert.equal(tgReplies.length, 1);
    assert.ok(tgReplies[0].text.includes('42%'));
    assert.ok(tgReplies[0].reply_markup?.inline_keyboard);
  } finally {
    await ctx.close();
  }
});
