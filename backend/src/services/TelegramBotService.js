export class TelegramBotService {
  constructor({
    config,
    settingsService,
    agronomyService,
    scheduleService,
    mqttWorker,
    auditService = null,
    fetchImpl = globalThis.fetch,
  }) {
    this.config = config;
    this.settingsService = settingsService;
    this.agronomyService = agronomyService;
    this.scheduleService = scheduleService;
    this.mqttWorker = mqttWorker;
    this.auditService = auditService;
    this.fetchImpl = fetchImpl;
    this.pollTimer = null;
    this.lastUpdateId = 0;
  }

  async sendMessage(chatId, text) {
    if (!this.config.telegramBotToken || !chatId) return false;
    try {
      const url = `https://api.telegram.org/bot${this.config.telegramBotToken}/sendMessage`;
      const res = await this.fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: String(chatId),
          text,
        }),
      });
      return Boolean(res?.ok);
    } catch {
      return false;
    }
  }

  async handleIncomingMessage(message) {
    const chatId = String(message?.chat?.id ?? '').trim();
    const text = String(message?.text ?? '').trim();
    if (!chatId || !text.startsWith('/')) return { handled: false };

    const [rawCmd, arg1] = text.split(/\s+/);
    const cmd = rawCmd.split('@')[0].toLowerCase();

    if (cmd === '/id') {
      await this.sendMessage(
        chatId,
        `Mã Telegram Chat ID của bạn là: ${chatId}\nHãy dán mã này vào mục Cảnh báo trên ứng dụng Smart Garden.`
      );
      return { handled: true, command: cmd };
    }

    const settings = await this.settingsService.getRawSettings();
    const authorizedChatId = String(settings.telegramChatId || '').trim();

    if (!authorizedChatId || chatId !== authorizedChatId) {
      await this.auditService?.record({
        userId: null,
        actorEmail: `telegram:${chatId}`,
        action: 'TELEGRAM_UNAUTHORIZED_ATTEMPT',
        targetType: 'TELEGRAM_BOT',
        targetId: chatId,
        metadata: { command: cmd },
      });
      await this.sendMessage(
        chatId,
        `⛔ Chat ID (${chatId}) chưa được cấp quyền điều khiển khu vườn. Vui lòng đăng nhập Admin trên ứng dụng để cấp quyền.`
      );
      return { handled: false, reason: 'unauthorized' };
    }

    if (cmd === '/help' || cmd === '/start') {
      await this.sendMessage(
        chatId,
        [
          '🌱 Smart Garden ChatOps Bot:',
          '/status — Xem 5 cảm biến, thiết bị, VPD & Điểm sức khỏe',
          '/water [phút] — Tưới nhanh 1–30 phút (mặc định 3p)',
          '/stop — Dừng tưới khẩn cấp & hoàn trả chế độ AUTO',
          '/id — Hiển thị Chat ID hiện tại',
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
      'Lệnh không hợp lệ. Gõ /help để xem danh sách lệnh hỗ trợ.'
    );
    return { handled: true, command: 'unknown' };
  }

  startPolling(intervalMs = 6000) {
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
