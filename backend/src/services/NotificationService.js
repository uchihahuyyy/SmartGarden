import nodemailer from 'nodemailer';

export class NotificationService {
  constructor({
    config,
    settingsService,
    fetchImpl = globalThis.fetch,
    emailTransport = null,
    nowFn = () => Date.now(),
  }) {
    this.config = config;
    this.settingsService = settingsService;
    this.fetchImpl = fetchImpl;
    this.emailTransport = emailTransport;
    this.nowFn = nowFn;
    this.cooldownMap = new Map();
  }

  _getEmailTransport() {
    if (this.emailTransport) return this.emailTransport;
    if (!this.config.smtpHost || !this.config.smtpUser) return null;
    this.emailTransport = nodemailer.createTransport({
      host: this.config.smtpHost,
      port: this.config.smtpPort,
      secure: this.config.smtpPort === 465,
      auth: {
        user: this.config.smtpUser,
        pass: this.config.smtpPass,
      },
    });
    return this.emailTransport;
  }

  async dispatchAlert(event, { bypassCooldown = false } = {}) {
    const settings = await this.settingsService.getRawSettings();
    const now = this.nowFn();
    const cooldownMs = (settings.alertCooldownMin || 10) * 60 * 1000;

    if (!bypassCooldown) {
      const lastSentAt = this.cooldownMap.get(event.eventType);
      if (lastSentAt && now - lastSentAt < cooldownMs) {
        return { sent: false, reason: 'cooldown', channels: [] };
      }
    }

    const channels = [];

    // 1. Telegram Bot API
    if (
      settings.telegramEnabled &&
      this.config.telegramBotToken &&
      settings.telegramChatId
    ) {
      try {
        const url = `https://api.telegram.org/bot${this.config.telegramBotToken}/sendMessage`;
        const text = `[Smart Garden] ${event.title}\n${event.message}`;
        const res = await this.fetchImpl(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: settings.telegramChatId,
            text,
          }),
        });
        if (res.ok) {
          channels.push('telegram');
        }
      } catch {
        // Channel failure does not block remaining channels
      }
    }

    // 2. Expo Push Notification API
    if (settings.expoPushTokens.length > 0) {
      try {
        const messages = settings.expoPushTokens.map((to) => ({
          to,
          sound: 'default',
          title: event.title,
          body: event.message,
          data: { eventType: event.eventType, severity: event.severity },
        }));
        const res = await this.fetchImpl('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(messages),
        });
        if (res.ok) {
          channels.push('expo_push');
        }
      } catch {
        // Ignore transient network errors
      }
    }

    // 3. SMTP Email
    const transport = this._getEmailTransport();
    if (settings.emailEnabled && settings.notifyEmail && transport) {
      try {
        await transport.sendMail({
          from: this.config.smtpFrom,
          to: settings.notifyEmail,
          subject: `[Smart Garden] ${event.title}`,
          text: `${event.title}\n\n${event.message}\n\nNguồn: ${event.source || 'Smart Garden'}`,
        });
        channels.push('email');
      } catch {
        // Ignore SMTP failure
      }
    }

    if (channels.length > 0 && !bypassCooldown) {
      this.cooldownMap.set(event.eventType, now);
    }

    return {
      sent: channels.length > 0,
      channels,
    };
  }
}
