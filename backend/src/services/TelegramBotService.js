const MAX_TELEGRAM_PHOTO_BYTES = 4 * 1024 * 1024;

export class TelegramBotService {
  constructor({
    config,
    settingsService,
    agronomyService,
    scheduleService,
    mqttWorker,
    auditService = null,
    aiAgentService = null,
    fetchImpl = globalThis.fetch,
  }) {
    this.config = config;
    this.settingsService = settingsService;
    this.agronomyService = agronomyService;
    this.scheduleService = scheduleService;
    this.mqttWorker = mqttWorker;
    this.auditService = auditService;
    this.aiAgentService = aiAgentService;
    this.fetchImpl = fetchImpl;
    this.pollTimer = null;
    this.lastUpdateId = 0;
  }

  async sendMessage(chatId, text, extra = {}) {
    if (!this.config.telegramBotToken || !chatId) return false;
    try {
      const url = `https://api.telegram.org/bot${this.config.telegramBotToken}/sendMessage`;
      const res = await this.fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: String(chatId),
          text,
          ...extra,
        }),
      });
      return Boolean(res?.ok);
    } catch {
      return false;
    }
  }

  async _sendTyping(chatId) {
    if (!this.config.telegramBotToken || !chatId) return;
    try {
      const url = `https://api.telegram.org/bot${this.config.telegramBotToken}/sendChatAction`;
      await this.fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: String(chatId), action: 'typing' }),
      });
    } catch {
      // Non-critical UX hint
    }
  }

  async _answerCallback(callbackQueryId, text = '') {
    if (!this.config.telegramBotToken || !callbackQueryId) return;
    try {
      const url = `https://api.telegram.org/bot${this.config.telegramBotToken}/answerCallbackQuery`;
      await this.fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callback_query_id: String(callbackQueryId),
          text,
        }),
      });
    } catch {
      // Non-critical
    }
  }

  async _downloadPhotoAsDataUrl(photoSizes) {
    if (
      !this.config.telegramBotToken ||
      !Array.isArray(photoSizes) ||
      photoSizes.length === 0
    ) {
      return null;
    }
    const largest = photoSizes[photoSizes.length - 1];
    if (!largest?.file_id) return null;
    if (largest.file_size && largest.file_size > MAX_TELEGRAM_PHOTO_BYTES) {
      return null;
    }

    try {
      const metaUrl = `https://api.telegram.org/bot${this.config.telegramBotToken}/getFile?file_id=${encodeURIComponent(largest.file_id)}`;
      const metaRes = await this.fetchImpl(metaUrl);
      if (!metaRes.ok) return null;
      const metaJson = await metaRes.json();
      const filePath = metaJson?.result?.file_path;
      const fileSize = metaJson?.result?.file_size ?? 0;
      if (!filePath || fileSize > MAX_TELEGRAM_PHOTO_BYTES) return null;

      const fileUrl = `https://api.telegram.org/file/bot${this.config.telegramBotToken}/${filePath}`;
      const binRes = await this.fetchImpl(fileUrl);
      if (!binRes.ok) return null;
      const buf = Buffer.from(await binRes.arrayBuffer());
      if (buf.length > MAX_TELEGRAM_PHOTO_BYTES) return null;

      const mime = filePath.toLowerCase().endsWith('.png')
        ? 'image/png'
        : 'image/jpeg';
      return `data:${mime};base64,${buf.toString('base64')}`;
    } catch {
      return null;
    }
  }

  async _isAuthorizedChat(chatId) {
    const settings = await this.settingsService.getRawSettings();
    const authorizedChatId = String(settings.telegramChatId || '').trim();
    return Boolean(authorizedChatId && chatId === authorizedChatId);
  }

  async handleIncomingMessage(message) {
    const chatId = String(message?.chat?.id ?? '').trim();
    const text = String(message?.text ?? '').trim();
    const caption = String(message?.caption ?? '').trim();
    const hasPhoto = Array.isArray(message?.photo) && message.photo.length > 0;

    if (!chatId || (!text && !hasPhoto)) return { handled: false };

    const isSlashCommand = text.startsWith('/');
    if (isSlashCommand) {
      const [rawCmd, arg1] = text.split(/\s+/);
      const cmd = rawCmd.split('@')[0].toLowerCase();

      if (cmd === '/id') {
        await this.sendMessage(
          chatId,
          `Mã Telegram Chat ID của bạn là: ${chatId}\nHãy dán mã này vào mục Cảnh báo trên ứng dụng Smart Garden.`
        );
        return { handled: true, command: cmd };
      }

      if (!(await this._isAuthorizedChat(chatId))) {
        await this._logAndRejectUnauthorized(chatId, cmd);
        return { handled: false, reason: 'unauthorized' };
      }

      return this._handleSlashCommand(chatId, cmd, arg1);
    }

    // Natural language Vietnamese message OR leaf photo -> route to AI Copilot (Muse Spark)
    if (!(await this._isAuthorizedChat(chatId))) {
      await this._logAndRejectUnauthorized(chatId, hasPhoto ? 'photo' : 'text');
      return { handled: false, reason: 'unauthorized' };
    }

    if (!this.aiAgentService) {
      await this.sendMessage(
        chatId,
        'Trợ lý AI chưa được kích hoạt. Gõ /help để xem danh sách lệnh điều khiển nhanh.'
      );
      return { handled: false };
    }

    await this._sendTyping(chatId);

    let imageBase64 = null;
    if (hasPhoto) {
      imageBase64 = await this._downloadPhotoAsDataUrl(message.photo);
    }

    const promptText =
      text ||
      caption ||
      'Hãy phân tích ảnh chụp lá cây này đối chiếu với các chỉ số cảm biến hiện tại của vườn và tư vấn cách xử lý.';

    const aiRes = await this.aiAgentService.chat({
      actor: { id: null, email: `telegram:${chatId}`, role: 'admin' },
      message: promptText,
      channel: 'telegram',
      autoExecute: false,
      imageBase64,
    });

    if (aiRes.pendingAction && aiRes.pendingAction.actions.length > 0) {
      const actionLines = aiRes.pendingAction.actions.map(
        (a, idx) => `${idx + 1}. ${a.summary}`
      );
      const fullText = [
        `🤖 [${aiRes.modelUsed}]`,
        aiRes.reply,
        '',
        '⚡ Hành động đề xuất:',
        ...actionLines,
      ].join('\n');

      await this.sendMessage(chatId, fullText, {
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: '✅ Thực thi ngay',
                callback_data: `ai_exec:${aiRes.pendingAction.token}`,
              },
              {
                text: '❌ Hủy bỏ',
                callback_data: `ai_cancel:${aiRes.pendingAction.token}`,
              },
            ],
          ],
        },
      });
      return { handled: true, mode: 'ai_pending', token: aiRes.pendingAction.token };
    }

    await this.sendMessage(chatId, `🤖 [${aiRes.modelUsed}]\n${aiRes.reply}`);
    return { handled: true, mode: 'ai_reply' };
  }

  async handleCallbackQuery(callbackQuery) {
    const callbackId = String(callbackQuery?.id ?? '');
    const chatId = String(callbackQuery?.message?.chat?.id ?? '').trim();
    const data = String(callbackQuery?.data ?? '').trim();

    if (!chatId || !data || !this.aiAgentService) return { handled: false };

    if (!(await this._isAuthorizedChat(chatId))) {
      await this._answerCallback(callbackId, 'Không có quyền thực thi.');
      await this._logAndRejectUnauthorized(chatId, 'callback_query');
      return { handled: false, reason: 'unauthorized' };
    }

    if (data.startsWith('ai_exec:')) {
      const token = data.slice('ai_exec:'.length);
      try {
        const res = await this.aiAgentService.executePendingAction(
          { id: null, email: `telegram:${chatId}`, role: 'admin' },
          token
        );
        await this._answerCallback(callbackId, 'Đã thực thi thành công!');
        const summaryLines = res.results.map((r) =>
          r.ok ? `✅ ${r.detail || r.summary}` : `⚠️ ${r.summary}: ${r.error}`
        );
        await this.sendMessage(
          chatId,
          ['⚡ Kết quả thực thi AI:', ...summaryLines].join('\n')
        );
        return { handled: true, status: 'executed' };
      } catch (err) {
        await this._answerCallback(callbackId, err.message);
        await this.sendMessage(chatId, `⚠️ Không thể thực thi: ${err.message}`);
        return { handled: false, error: err.message };
      }
    }

    if (data.startsWith('ai_cancel:')) {
      const token = data.slice('ai_cancel:'.length);
      try {
        await this.aiAgentService.cancelPendingAction(
          { id: null, email: `telegram:${chatId}`, role: 'admin' },
          token
        );
        await this._answerCallback(callbackId, 'Đã hủy thao tác.');
        await this.sendMessage(chatId, '❌ Đã hủy thao tác AI đề xuất.');
        return { handled: true, status: 'cancelled' };
      } catch (err) {
        await this._answerCallback(callbackId, err.message);
        return { handled: false, error: err.message };
      }
    }

    return { handled: false };
  }

  async _logAndRejectUnauthorized(chatId, command) {
    await this.auditService?.record({
      userId: null,
      actorEmail: `telegram:${chatId}`,
      action: 'TELEGRAM_UNAUTHORIZED_ATTEMPT',
      targetType: 'TELEGRAM_BOT',
      targetId: chatId,
      metadata: { command },
    });
    await this.sendMessage(
      chatId,
      `⛔ Chat ID (${chatId}) chưa được cấp quyền điều khiển khu vườn. Vui lòng đăng nhập Admin trên ứng dụng để cấp quyền.`
    );
  }

  async _handleSlashCommand(chatId, cmd, arg1) {
    if (cmd === '/help' || cmd === '/start') {
      await this.sendMessage(
        chatId,
        [
          '🌱 Smart Garden AI ChatOps Bot (Muse Spark):',
          '• Nhắn tiếng Việt tự nhiên để hỏi thăm hoặc ra lệnh điều khiển vườn.',
          '• Gửi trực tiếp Ảnh chụp lá cây để AI chẩn đoán kết hợp 5 cảm biến!',
          '• Lệnh nhanh:',
          '  /status — Xem 5 cảm biến, thiết bị, VPD & Điểm sức khỏe',
          '  /water [phút] — Tưới nhanh 1–30 phút (mặc định 3p)',
          '  /stop — Dừng tưới khẩn cấp & hoàn trả chế độ AUTO',
          '  /id — Hiển thị Chat ID hiện tại',
        ].join('\n')
      );
      return { handled: true, command: cmd };
    }

    if (cmd === '/status') {
      const diag = await this.agronomyService.getDiagnostics();
      const snap = this.mqttWorker?.getSnapshot?.() || {};
      const tel = diag.telemetry;
      const dev = snap.devices || {};
      const lines = [
        `🌿 Sức khỏe vườn: ${diag.healthScore}/100 (${diag.grade})`,
        diag.activeCrop ? `🪴 Cây trồng: ${diag.activeCrop.name}` : null,
        `🌡 Nhiệt độ: ${tel.temperature ?? '--'}°C | 💧 Ẩm KK: ${tel.humidity ?? '--'}%`,
        `🌱 Ẩm đất: ${tel.soil ?? '--'}% | 🪣 Mực nước: ${tel.waterLevel ?? '--'}%`,
        `☀️ Ánh sáng: ${tel.light ?? '--'}% | 🔬 VPD: ${diag.vpd.vpdKpa ?? '--'} kPa`,
        `⚙️ Chế độ: ${dev.mode || '--'} | Bơm: ${dev.pump || '--'} | Đèn: ${dev.growLight || '--'} | Mái: ${dev.roof || '--'}`,
        `💡 Gợi ý: ${diag.recommendations[0] || ''}`,
      ].filter(Boolean);

      await this.sendMessage(chatId, lines.join('\n'));
      return { handled: true, command: cmd };
    }

    if (cmd === '/water') {
      const parsedMin = arg1 ? Number.parseInt(arg1, 10) : 3;
      const mins = Number.isInteger(parsedMin)
        ? Math.max(1, Math.min(30, parsedMin))
        : 3;

      try {
        await this.scheduleService.quickRun(
          { id: null, email: `telegram:${chatId}` },
          {
            targetDevice: 'PUMP',
            durationMinutes: mins,
            label: `Telegram /water ${mins}p`,
          }
        );
        await this.sendMessage(
          chatId,
          `✅ Đã bật máy bơm tưới nhanh trong ${mins} phút (tự động tắt & hoàn trả chế độ AUTO sau khi xong).`
        );
        return { handled: true, command: cmd, durationMinutes: mins };
      } catch (err) {
        await this.sendMessage(
          chatId,
          `⚠️ Không thể bật máy bơm: ${err.message}`
        );
        return { handled: false, error: err.message };
      }
    }

    if (cmd === '/stop') {
      const res = await this.scheduleService.stopAllActiveRuns({
        id: null,
        email: `telegram:${chatId}`,
      });
      await this.sendMessage(
        chatId,
        `🛑 Đã dừng khẩn cấp (${res.stopped} phiên đang chạy), tắt thiết bị và khôi phục chế độ AUTO.`
      );
      return { handled: true, command: cmd };
    }

    await this.sendMessage(
      chatId,
      'Lệnh không hợp lệ. Gõ /help để xem danh sách lệnh hỗ trợ hoặc nhắn tiếng Việt tự nhiên cho AI.'
    );
    return { handled: true, command: 'unknown' };
  }

  startPolling(intervalMs = 5000) {
    if (!this.config.telegramBotToken || this.pollTimer) return;
    this.pollTimer = setInterval(async () => {
      try {
        const url = `https://api.telegram.org/bot${this.config.telegramBotToken}/getUpdates?offset=${this.lastUpdateId + 1}&timeout=0`;
        const res = await this.fetchImpl(url);
        if (!res.ok) return;
        const json = await res.json();
        for (const upd of json.result || []) {
          this.lastUpdateId = Math.max(this.lastUpdateId, upd.update_id);
          if (upd.message) {
            await this.handleIncomingMessage(upd.message);
          } else if (upd.callback_query) {
            await this.handleCallbackQuery(upd.callback_query);
          }
        }
      } catch {
        // Ignore transient polling failures
      }
    }, intervalMs);
    this.pollTimer.unref?.();
  }

  stopPolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}
