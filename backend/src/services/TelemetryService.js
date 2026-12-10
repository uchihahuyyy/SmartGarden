const RANGE_CONFIG = {
  '1h': { windowMs: 60 * 60 * 1000, bucketMs: 2 * 60 * 1000 },
  '24h': { windowMs: 24 * 60 * 60 * 1000, bucketMs: 30 * 60 * 1000 },
  '7d': { windowMs: 7 * 24 * 60 * 60 * 1000, bucketMs: 3 * 60 * 60 * 1000 },
};

const METRIC_FIELDS = [
  { col: 'temperature', key: 'temperature', decimals: 1 },
  { col: 'humidity', key: 'humidity', decimals: 1 },
  { col: 'soil', key: 'soil', decimals: 0 },
  { col: 'water_level', key: 'waterLevel', decimals: 0 },
  { col: 'light', key: 'light', decimals: 0 },
];

function computeMetricStats(rows, col, decimals) {
  const vals = rows
    .map((r) => r[col])
    .filter((v) => v !== null && v !== undefined && !Number.isNaN(Number(v)))
    .map(Number);

  if (vals.length === 0) {
    return { min: null, max: null, avg: null };
  }

  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const sum = vals.reduce((acc, v) => acc + v, 0);
  const factor = 10 ** decimals;

  return {
    min: Math.round(min * factor) / factor,
    max: Math.round(max * factor) / factor,
    avg: Math.round((sum / vals.length) * factor) / factor,
  };
}

export class TelemetryService {
  constructor({ db, mqttWorker }) {
    this.db = db;
    this.mqttWorker = mqttWorker;
  }

  async getLatest() {
    const latestRow = await this.db.get(
      'SELECT * FROM telemetry_logs ORDER BY recorded_at DESC LIMIT 1'
    );
    const live = this.mqttWorker?.getSnapshot?.() ?? null;
    return {
      live,
      persisted: latestRow
        ? {
            temperature: latestRow.temperature,
            humidity: latestRow.humidity,
            soil: latestRow.soil,
            waterLevel: latestRow.water_level,
            light: latestRow.light,
            recordedAt: latestRow.recorded_at,
          }
        : null,
    };
  }

  async getHistory(range = '1h') {
    const cfg = RANGE_CONFIG[range];
    const sinceIso = new Date(Date.now() - cfg.windowMs).toISOString();

    const rows = await this.db.all(
      'SELECT * FROM telemetry_logs WHERE recorded_at >= ? ORDER BY recorded_at ASC',
      [sinceIso]
    );

    const buckets = new Map();
    for (const row of rows) {
      const ts = Date.parse(row.recorded_at);
      if (Number.isNaN(ts)) continue;
      const bucketStart = Math.floor(ts / cfg.bucketMs) * cfg.bucketMs;
      if (!buckets.has(bucketStart)) {
        buckets.set(bucketStart, []);
      }
      buckets.get(bucketStart).push(row);
    }

    const points = Array.from(buckets.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([bucketMs, group]) => {
        const point = {
          timestamp: new Date(bucketMs).toISOString(),
          sampleCount: group.length,
        };
        for (const field of METRIC_FIELDS) {
          point[field.key] = computeMetricStats(group, field.col, field.decimals).avg;
        }
        return point;
      });

    const stats = {};
    for (const field of METRIC_FIELDS) {
      stats[field.key] = computeMetricStats(rows, field.col, field.decimals);
    }

    return {
      range,
      sampleCount: rows.length,
      points,
      stats,
    };
  }

  async getSummary(range = '24h') {
    const cfg = RANGE_CONFIG[range];
    const sinceIso = new Date(Date.now() - cfg.windowMs).toISOString();

    const rows = await this.db.all(
      'SELECT * FROM telemetry_logs WHERE recorded_at >= ?',
      [sinceIso]
    );

    const metrics = {};
    for (const field of METRIC_FIELDS) {
      metrics[field.key] = computeMetricStats(rows, field.col, field.decimals);
    }

    const eventRows = await this.db.all(
      `SELECT event_type, COUNT(*) AS cnt
       FROM device_events
       WHERE created_at >= ?
       GROUP BY event_type`,
      [sinceIso]
    );

    const eventCounts = {};
    for (const row of eventRows) {
      eventCounts[row.event_type] = Number(row.cnt ?? 0);
    }

    return {
      range,
      sampleCount: rows.length,
      metrics,
      events: {
        pumpActivations: eventCounts.PUMP_ON ?? 0,
        waterLockCount: eventCounts.WATER_LOCK ?? 0,
        roofCloseCount: eventCounts.ROOF_CLOSED ?? 0,
        offlineCount: eventCounts.ESP32_OFFLINE ?? 0,
      },
    };
  }
}
