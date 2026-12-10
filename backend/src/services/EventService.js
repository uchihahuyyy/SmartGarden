function toPublicEvent(row) {
  return {
    id: row.id,
    eventType: row.event_type,
    severity: row.severity,
    title: row.title,
    message: row.message,
    source: row.source,
    notified: Boolean(row.notified),
    createdAt: row.created_at,
  };
}

export class EventService {
  constructor({ db, notificationService, sseHub = null }) {
    this.db = db;
    this.notificationService = notificationService;
    this.sseHub = sseHub;
  }

  async recordEvent({
    eventType,
    severity = 'info',
    title,
    message,
    source = 'ESP32',
    notify = false,
  }) {
    const createdAt = new Date().toISOString();
    const inserted = await this.db.run(
      `INSERT INTO device_events (event_type, severity, title, message, source, notified, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)
       RETURNING *`,
      [eventType, severity, title, message, source, createdAt]
    );

    let eventRow = inserted.row;

    if (notify && this.notificationService) {
      const dispatchRes = await this.notificationService.dispatchAlert({
        eventType,
        severity,
        title,
        message,
        source,
      });
      if (dispatchRes.sent && eventRow?.id) {
        await this.db.run(
          'UPDATE device_events SET notified = 1 WHERE id = ?',
          [eventRow.id]
        );
        eventRow = { ...eventRow, notified: 1 };
      }
    }

    const publicEvent = toPublicEvent(eventRow);
    this.sseHub?.broadcast('event.created', publicEvent);
    return publicEvent;
  }

  async listEvents({ severity = '', page = 1, limit = 50 } = {}) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
    const offset = (safePage - 1) * safeLimit;

    const whereClause = severity ? 'WHERE severity = ?' : '';
    const whereParams = severity ? [severity] : [];

    const countRow = await this.db.get(
      `SELECT COUNT(*) AS total FROM device_events ${whereClause}`,
      whereParams
    );
    const rows = await this.db.all(
      `SELECT * FROM device_events ${whereClause}
       ORDER BY id DESC
       LIMIT ? OFFSET ?`,
      [...whereParams, safeLimit, offset]
    );

    return {
      events: rows.map(toPublicEvent),
      page: safePage,
      limit: safeLimit,
      total: Number(countRow?.total ?? 0),
    };
  }
}
