function parseMeta(jsonText) {
  try {
    return JSON.parse(jsonText || '{}');
  } catch {
    return {};
  }
}

function toPublicAudit(row) {
  return {
    id: row.id,
    userId: row.user_id,
    actorEmail: row.actor_email,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    metadata: parseMeta(row.metadata_json),
    ipAddress: row.ip_address,
    createdAt: row.created_at,
  };
}

export class AuditService {
  constructor({ db }) {
    this.db = db;
  }

  async record({
    userId = null,
    actorEmail = 'system',
    action,
    targetType,
    targetId = null,
    metadata = {},
    ipAddress = '',
  }) {
    const createdAt = new Date().toISOString();
    const res = await this.db.run(
      `INSERT INTO audit_logs (
        user_id, actor_email, action, target_type, target_id,
        metadata_json, ip_address, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      RETURNING *`,
      [
        userId,
        actorEmail,
        action,
        targetType,
        targetId !== null && targetId !== undefined ? String(targetId) : null,
        JSON.stringify(metadata || {}),
        String(ipAddress || ''),
        createdAt,
      ]
    );
    return toPublicAudit(res.row);
  }

  async list({ action = '', page = 1, limit = 50 } = {}) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
    const offset = (safePage - 1) * safeLimit;

    const where = action ? 'WHERE action = ?' : '';
    const params = action ? [action] : [];

    const countRow = await this.db.get(
      `SELECT COUNT(*) AS total FROM audit_logs ${where}`,
      params
    );
    const rows = await this.db.all(
      `SELECT * FROM audit_logs ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
      [...params, safeLimit, offset]
    );

    return {
      logs: rows.map(toPublicAudit),
      page: safePage,
      limit: safeLimit,
      total: Number(countRow?.total ?? 0),
    };
  }
}
