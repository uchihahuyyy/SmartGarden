import { GARDEN_LIMITS, TELEMETRY_TOPICS } from '../constants/mqttTopics.js';

function hasDiff(curr, prev, threshold) {
  if (curr === null || prev === null) return false;
  return Math.abs(curr - prev) >= threshold;
}

export class TelemetryCollector {
  constructor({ db, sampleIntervalSec = 30, nowFn = () => Date.now() }) {
    this.db = db;
    this.sampleIntervalSec = sampleIntervalSec;
    this.nowFn = nowFn;
    this.firstSeenMs = null;
    this.lastSavedMs = 0;
    this.lastSaved = null;
    this.buffer = {
      temperature: null,
      humidity: null,
      soil: null,
      waterLevel: null,
      light: null,
    };
  }

  setSampleIntervalSec(sec) {
    if (Number.isFinite(sec) && sec >= 5) {
      this.sampleIntervalSec = sec;
    }
  }

  async ingest(topic, rawPayload) {
    const text = String(rawPayload ?? '').trim();
    if (!text) return false;

    let updated = false;
    switch (topic) {
      case TELEMETRY_TOPICS.TEMPERATURE: {
        const val = Number.parseFloat(text);
        if (!Number.isNaN(val)) {
          this.buffer.temperature = val;
          updated = true;
        }
        break;
      }
      case TELEMETRY_TOPICS.HUMIDITY: {
        const val = Number.parseFloat(text);
        if (!Number.isNaN(val)) {
          this.buffer.humidity = val;
          updated = true;
        }
        break;
      }
      case TELEMETRY_TOPICS.SOIL: {
        const val = Number.parseInt(text, 10);
        if (!Number.isNaN(val)) {
          this.buffer.soil = val;
          updated = true;
        }
        break;
      }
      case TELEMETRY_TOPICS.WATER_LEVEL: {
        const val = Number.parseInt(text, 10);
        if (!Number.isNaN(val)) {
          this.buffer.waterLevel = val;
          updated = true;
        }
        break;
      }
      case TELEMETRY_TOPICS.LIGHT: {
        const val = Number.parseInt(text, 10);
        if (!Number.isNaN(val)) {
          this.buffer.light = val;
          updated = true;
        }
        break;
      }
      default:
        return false;
    }

    if (!updated) return false;

    const now = this.nowFn();
    if (this.firstSeenMs === null) {
      this.firstSeenMs = now;
    }

    if (!this._shouldFlush(now)) {
      return false;
    }

    await this._flush(now);
    return true;
  }

  _shouldFlush(now) {
    const intervalMs = this.sampleIntervalSec * 1000;

    if (this.lastSaved === null) {
      const hasAllFive = Object.values(this.buffer).every((v) => v !== null);
      if (hasAllFive) return true;
      return this.firstSeenMs !== null && now - this.firstSeenMs >= intervalMs;
    }

    if (now - this.lastSavedMs >= intervalMs) {
      return true;
    }

    const prevWater = this.lastSaved.waterLevel;
    const currWater = this.buffer.waterLevel;
    const lockLimit = GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT;
    if (
      prevWater !== null &&
      currWater !== null &&
      ((prevWater > lockLimit && currWater <= lockLimit) ||
        (prevWater <= lockLimit && currWater > lockLimit))
    ) {
      return true;
    }

    return (
      hasDiff(this.buffer.temperature, this.lastSaved.temperature, 0.8) ||
      hasDiff(this.buffer.soil, this.lastSaved.soil, 5) ||
      hasDiff(this.buffer.waterLevel, this.lastSaved.waterLevel, 10) ||
      hasDiff(this.buffer.light, this.lastSaved.light, 10)
    );
  }

  async _flush(now) {
    const recordedAt = new Date(now).toISOString();
    await this.db.run(
      `INSERT INTO telemetry_logs (temperature, humidity, soil, water_level, light, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        this.buffer.temperature,
        this.buffer.humidity,
        this.buffer.soil,
        this.buffer.waterLevel,
        this.buffer.light,
        recordedAt,
      ]
    );
    this.lastSaved = { ...this.buffer };
    this.lastSavedMs = now;
  }

  async pruneOlderThanDays(days) {
    const cutoff = new Date(this.nowFn() - days * 24 * 60 * 60 * 1000).toISOString();
    const res = await this.db.run('DELETE FROM telemetry_logs WHERE recorded_at < ?', [
      cutoff,
    ]);
    return res.changes;
  }
}
