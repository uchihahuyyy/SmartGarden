import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

const { Pool } = pg;

function toPgPlaceholders(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function normalizeRow(row) {
  if (!row) return null;
  return { ...row };
}

export async function createDatabase({
  sqlitePath = './data/smartgarden.sqlite',
  databaseUrl = '',
  pgSslRejectUnauthorized = false,
} = {}) {
  const isPostgres = Boolean(
    databaseUrl &&
      (databaseUrl.startsWith('postgres://') ||
        databaseUrl.startsWith('postgresql://'))
  );

  if (isPostgres) {
    const isLocalPg =
      databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1');
    const pool = new Pool({
      connectionString: databaseUrl,
      ssl: isLocalPg ? false : { rejectUnauthorized: pgSslRejectUnauthorized },
    });

    return {
      dialect: 'postgres',
      async exec(sql) {
        await pool.query(sql);
      },
      async run(sql, params = []) {
        const res = await pool.query(toPgPlaceholders(sql), params);
        return {
          changes: res.rowCount ?? 0,
          lastID: res.rows?.[0]?.id ?? null,
          row: normalizeRow(res.rows?.[0]),
        };
      },
      async get(sql, params = []) {
        const res = await pool.query(toPgPlaceholders(sql), params);
        return normalizeRow(res.rows?.[0]);
      },
      async all(sql, params = []) {
        const res = await pool.query(toPgPlaceholders(sql), params);
        return res.rows.map(normalizeRow);
      },
      async ping() {
        await pool.query('SELECT 1');
        return true;
      },
      async migrate() {
        await runMigrations(this);
      },
      async close() {
        await pool.end();
      },
    };
  }

  if (sqlitePath !== ':memory:') {
    const absPath = path.resolve(sqlitePath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
  }

  const sqlite = new DatabaseSync(sqlitePath);
  sqlite.exec('PRAGMA foreign_keys = ON;');
  if (sqlitePath !== ':memory:') {
    sqlite.exec('PRAGMA journal_mode = WAL;');
  }

  return {
    dialect: 'sqlite',
    async exec(sql) {
      sqlite.exec(sql);
    },
    async run(sql, params = []) {
      const stmt = sqlite.prepare(sql);
      if (/\bRETURNING\b/i.test(sql)) {
        const row = normalizeRow(stmt.get(...params));
        return {
          changes: row ? 1 : 0,
          lastID: row?.id ?? null,
          row,
        };
      }
      const res = stmt.run(...params);
      return {
        changes: Number(res.changes ?? 0),
        lastID:
          res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : null,
        row: null,
      };
    },
    async get(sql, params = []) {
      const stmt = sqlite.prepare(sql);
      return normalizeRow(stmt.get(...params));
    },
    async all(sql, params = []) {
      const stmt = sqlite.prepare(sql);
      return stmt.all(...params).map(normalizeRow);
    },
    async ping() {
      sqlite.prepare('SELECT 1').get();
      return true;
    },
    async migrate() {
      await runMigrations(this);
    },
    async close() {
      sqlite.close();
    },
  };
}

async function tryAddColumn(db, table, columnDef) {
  try {
    await db.exec(`ALTER TABLE ${table} ADD COLUMN ${columnDef};`);
  } catch {
    // Column already exists
  }
}

const DEFAULT_CROPS = [
  {
    slug: 'leafy-greens',
    name: 'Rau cải & Xà lách',
    description: 'Ưa ẩm mát, cần tưới đều để lá mềm ngọt và không bị đắng.',
    recommended_soil_threshold: 40,
    soil_min: 40,
    soil_max: 75,
    temp_min: 18,
    temp_max: 29,
    humidity_min: 55,
    humidity_max: 80,
    light_min: 40,
    light_max: 85,
  },
  {
    slug: 'cherry-tomato',
    name: 'Cà chua bi',
    description: 'Cây ăn quả ưa nắng mạnh, cần đất thoát nước tốt tránh thối rễ.',
    recommended_soil_threshold: 32,
    soil_min: 32,
    soil_max: 65,
    temp_min: 20,
    temp_max: 31,
    humidity_min: 50,
    humidity_max: 75,
    light_min: 55,
    light_max: 95,
  },
  {
    slug: 'strawberry',
    name: 'Dâu tây',
    description: 'Nhạy cảm với nhiệt độ cao và nấm lá khi độ ẩm không khí quá lớn.',
    recommended_soil_threshold: 38,
    soil_min: 38,
    soil_max: 70,
    temp_min: 16,
    temp_max: 27,
    humidity_min: 55,
    humidity_max: 75,
    light_min: 45,
    light_max: 85,
  },
  {
    slug: 'orchid',
    name: 'Hoa lan Hồ Điệp',
    description: 'Ưa bóng râm vừa phải, giá thể thoáng khí, tránh nắng gắt trực tiếp.',
    recommended_soil_threshold: 28,
    soil_min: 28,
    soil_max: 58,
    temp_min: 19,
    temp_max: 30,
    humidity_min: 60,
    humidity_max: 82,
    light_min: 25,
    light_max: 60,
  },
  {
    slug: 'succulent',
    name: 'Sen đá & Xương rồng',
    description: 'Chịu hạn cao, chỉ tưới khi đất đã khô hẳn để chống úng thân.',
    recommended_soil_threshold: 18,
    soil_min: 18,
    soil_max: 45,
    temp_min: 18,
    temp_max: 34,
    humidity_min: 35,
    humidity_max: 65,
    light_min: 50,
    light_max: 95,
  },
];

async function runMigrations(db) {
  const autoId =
    db.dialect === 'postgres'
      ? 'SERIAL PRIMARY KEY'
      : 'INTEGER PRIMARY KEY AUTOINCREMENT';

  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id ${autoId},
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'viewer',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id ${autoId},
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      family_id TEXT NOT NULL DEFAULT '',
      expires_at TEXT NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS telemetry_logs (
      id ${autoId},
      temperature REAL,
      humidity REAL,
      soil INTEGER,
      water_level INTEGER,
      light INTEGER,
      recorded_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_telemetry_recorded_at
      ON telemetry_logs(recorded_at);

    CREATE TABLE IF NOT EXISTS device_events (
      id ${autoId},
      event_type TEXT NOT NULL,
      severity TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      source TEXT NOT NULL,
      notified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_events_created_at
      ON device_events(created_at, event_type);

    CREATE TABLE IF NOT EXISTS schedules (
      id ${autoId},
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      label TEXT NOT NULL,
      target_device TEXT NOT NULL,
      start_time TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      days_of_week TEXT NOT NULL,
      skip_if_soil_above INTEGER,
      weather_guard_enabled INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1,
      last_run_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS active_schedule_runs (
      id ${autoId},
      schedule_id INTEGER,
      label TEXT NOT NULL,
      target_device TEXT NOT NULL,
      target_topic TEXT NOT NULL,
      previous_mode TEXT NOT NULL,
      started_at TEXT NOT NULL,
      expected_end_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'running'
    );

    CREATE TABLE IF NOT EXISTS crop_profiles (
      id ${autoId},
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      recommended_soil_threshold INTEGER NOT NULL,
      soil_min INTEGER NOT NULL,
      soil_max INTEGER NOT NULL,
      temp_min REAL NOT NULL,
      temp_max REAL NOT NULL,
      humidity_min REAL NOT NULL,
      humidity_max REAL NOT NULL,
      light_min INTEGER NOT NULL,
      light_max INTEGER NOT NULL,
      is_builtin INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id ${autoId},
      user_id INTEGER,
      actor_email TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_created_at
      ON audit_logs(created_at);

    CREATE TABLE IF NOT EXISTS ai_chat_messages (
      id ${autoId},
      user_id INTEGER,
      channel TEXT NOT NULL DEFAULT 'app',
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      actions_json TEXT NOT NULL DEFAULT '[]',
      model_used TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ai_messages_user_channel
      ON ai_chat_messages(user_id, channel, id);

    CREATE TABLE IF NOT EXISTS ai_pending_actions (
      id ${autoId},
      token TEXT NOT NULL UNIQUE,
      user_id INTEGER,
      channel TEXT NOT NULL DEFAULT 'app',
      tool_calls_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'pending',
      result_json TEXT NOT NULL DEFAULT '[]',
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ai_pending_token
      ON ai_pending_actions(token);

    CREATE TABLE IF NOT EXISTS garden_settings (
      id INTEGER PRIMARY KEY,
      soil_threshold INTEGER NOT NULL DEFAULT 30,
      sample_interval_sec INTEGER NOT NULL DEFAULT 30,
      alert_cooldown_min INTEGER NOT NULL DEFAULT 10,
      telegram_enabled INTEGER NOT NULL DEFAULT 0,
      telegram_chat_id TEXT NOT NULL DEFAULT '',
      expo_push_tokens_json TEXT NOT NULL DEFAULT '[]',
      email_enabled INTEGER NOT NULL DEFAULT 0,
      notify_email TEXT NOT NULL DEFAULT '',
      active_crop_id INTEGER,
      latitude REAL NOT NULL DEFAULT 16.0544,
      longitude REAL NOT NULL DEFAULT 108.2022,
      weather_guard_enabled INTEGER NOT NULL DEFAULT 0,
      rain_skip_probability INTEGER NOT NULL DEFAULT 70,
      max_pump_runtime_min INTEGER NOT NULL DEFAULT 15,
      updated_at TEXT NOT NULL
    );
  `);

  // Backward-compatible column upgrades for pre-existing v1.0 SQLite/Postgres files
  await tryAddColumn(db, 'users', 'is_active INTEGER NOT NULL DEFAULT 1');
  await tryAddColumn(db, 'refresh_tokens', "family_id TEXT NOT NULL DEFAULT ''");
  await tryAddColumn(db, 'schedules', 'skip_if_soil_above INTEGER');
  await tryAddColumn(db, 'schedules', 'weather_guard_enabled INTEGER NOT NULL DEFAULT 0');
  await tryAddColumn(db, 'garden_settings', 'active_crop_id INTEGER');
  await tryAddColumn(db, 'garden_settings', 'latitude REAL NOT NULL DEFAULT 16.0544');
  await tryAddColumn(db, 'garden_settings', 'longitude REAL NOT NULL DEFAULT 108.2022');
  await tryAddColumn(db, 'garden_settings', 'weather_guard_enabled INTEGER NOT NULL DEFAULT 0');
  await tryAddColumn(db, 'garden_settings', 'rain_skip_probability INTEGER NOT NULL DEFAULT 70');
  await tryAddColumn(db, 'garden_settings', 'max_pump_runtime_min INTEGER NOT NULL DEFAULT 15');

  const existingSettings = await db.get(
    'SELECT id FROM garden_settings WHERE id = 1'
  );
  if (!existingSettings) {
    await db.run(
      `INSERT INTO garden_settings (
        id, soil_threshold, sample_interval_sec, alert_cooldown_min,
        telegram_enabled, telegram_chat_id, expo_push_tokens_json,
        email_enabled, notify_email, active_crop_id,
        latitude, longitude, weather_guard_enabled,
        rain_skip_probability, max_pump_runtime_min, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        1,
        30,
        30,
        10,
        0,
        '',
        '[]',
        0,
        '',
        null,
        16.0544,
        108.2022,
        0,
        70,
        15,
        new Date().toISOString(),
      ]
    );
  }

  const cropCount = await db.get('SELECT COUNT(*) AS cnt FROM crop_profiles');
  if (Number(cropCount?.cnt ?? 0) === 0) {
    const nowIso = new Date().toISOString();
    for (const c of DEFAULT_CROPS) {
      await db.run(
        `INSERT INTO crop_profiles (
          slug, name, description, recommended_soil_threshold,
          soil_min, soil_max, temp_min, temp_max,
          humidity_min, humidity_max, light_min, light_max,
          is_builtin, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        [
          c.slug,
          c.name,
          c.description,
          c.recommended_soil_threshold,
          c.soil_min,
          c.soil_max,
          c.temp_min,
          c.temp_max,
          c.humidity_min,
          c.humidity_max,
          c.light_min,
          c.light_max,
          nowIso,
        ]
      );
    }
  }
}
