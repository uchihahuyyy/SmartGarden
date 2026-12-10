import cron from 'node-cron';
import { COMMAND_TOPICS, GARDEN_LIMITS } from '../constants/mqttTopics.js';
import { AppError } from '../middlewares/errorHandler.js';

function parseDaysCsv(csv) {
  return String(csv || '')
    .split(',')
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7);
}

function serializeDays(days) {
  const unique = Array.from(new Set(days)).sort((a, b) => a - b);
  return unique.join(',');
}

function toPublicSchedule(row) {
  return {
    id: row.id,
    createdBy: row.created_by,
    label: row.label,
    targetDevice: row.target_device,
    startTime: row.start_time,
    durationMinutes: Number(row.duration_minutes),
    daysOfWeek: parseDaysCsv(row.days_of_week),
    skipIfSoilAbove:
      row.skip_if_soil_above !== null && row.skip_if_soil_above !== undefined
        ? Number(row.skip_if_soil_above)
        : null,
    weatherGuardEnabled: Boolean(row.weather_guard_enabled),
    enabled: Boolean(row.enabled),
    lastRunAt: row.last_run_at,
    createdAt: row.created_at,
  };
}

function formatMinuteBucket(date) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return {
    hhmm: `${hh}:${min}`,
    minuteKey: `${yyyy}-${mm}-${dd}T${hh}:${min}`,
    isoDay: date.getDay() === 0 ? 7 : date.getDay(),
  };
}

export class ScheduleService {
  constructor({
    db,
    mqttWorker,
    eventService,
    auditService = null,
    weatherService = null,
    sseHub = null,
  }) {
    this.db = db;
    this.mqttWorker = mqttWorker;
    this.eventService = eventService;
    this.auditService = auditService;
    this.weatherService = weatherService;
    this.sseHub = sseHub;
    this.cronTask = null;
    this.executedMinuteKeys = new Map();
    this.activeJobs = new Map(); // key: runKey (scheduleId or `run_${runDbId}`)
  }

  async listSchedules() {
    const rows = await this.db.all(
      'SELECT * FROM schedules ORDER BY start_time ASC, id ASC'
    );
    return rows.map(toPublicSchedule);
  }

  async getActiveRuns(nowMs = Date.now()) {
    const rows = await this.db.all(
      "SELECT * FROM active_schedule_runs WHERE status = 'running' ORDER BY id ASC"
    );
    return rows.map((r) => {
      const endMs = Date.parse(r.expected_end_at);
      const remainingSeconds = Math.max(0, Math.round((endMs - nowMs) / 1000));
      return {
        runId: r.id,
        scheduleId: r.schedule_id,
        label: r.label,
        targetDevice: r.target_device,
        previousMode: r.previous_mode,
        startedAt: r.started_at,
        expectedEndAt: r.expected_end_at,
        remainingSeconds,
      };
    });
  }

  async createSchedule(actor, input, ipAddress = '') {
    const userId = typeof actor === 'object' ? actor.id : actor;
    const createdAt = new Date().toISOString();
    const res = await this.db.run(
      `INSERT INTO schedules (
        created_by, label, target_device, start_time,
        duration_minutes, days_of_week, skip_if_soil_above,
        weather_guard_enabled, enabled, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      RETURNING *`,
      [
        userId,
        input.label.trim(),
        input.targetDevice,
        input.startTime,
        input.durationMinutes,
        serializeDays(input.daysOfWeek),
        input.skipIfSoilAbove ?? null,
        input.weatherGuardEnabled ? 1 : 0,
        input.enabled === false ? 0 : 1,
        createdAt,
      ]
    );
    const schedule = toPublicSchedule(res.row);

    if (typeof actor === 'object' && actor) {
      await this.auditService?.record({
        userId: actor.id,
        actorEmail: actor.email,
        action: 'SCHEDULE_CREATED',
        targetType: 'SCHEDULE',
        targetId: schedule.id,
        metadata: { label: schedule.label, startTime: schedule.startTime },
        ipAddress,
      });
    }
    this.sseHub?.broadcast('schedules.updated', { action: 'created', schedule });
    return schedule;
  }

  async updateSchedule(id, patch, actor = null, ipAddress = '') {
    const existing = await this.db.get('SELECT * FROM schedules WHERE id = ?', [
      id,
    ]);
    if (!existing) {
      throw new AppError(404, 'Không tìm thấy lịch hẹn.', 'SCHEDULE_NOT_FOUND');
    }

    const next = {
      label: patch.label !== undefined ? patch.label.trim() : existing.label,
      targetDevice: patch.targetDevice ?? existing.target_device,
      startTime: patch.startTime ?? existing.start_time,
      durationMinutes:
        patch.durationMinutes ?? Number(existing.duration_minutes),
      daysOfWeek:
        patch.daysOfWeek !== undefined
          ? serializeDays(patch.daysOfWeek)
          : existing.days_of_week,
      skipIfSoilAbove:
        patch.skipIfSoilAbove !== undefined
          ? patch.skipIfSoilAbove
          : existing.skip_if_soil_above,
      weatherGuardEnabled:
        patch.weatherGuardEnabled !== undefined
          ? patch.weatherGuardEnabled
            ? 1
            : 0
          : Number(existing.weather_guard_enabled ?? 0),
      enabled:
        patch.enabled !== undefined
          ? patch.enabled
            ? 1
            : 0
          : Number(existing.enabled),
    };

    const res = await this.db.run(
      `UPDATE schedules
       SET label = ?, target_device = ?, start_time = ?,
           duration_minutes = ?, days_of_week = ?,
           skip_if_soil_above = ?, weather_guard_enabled = ?, enabled = ?
       WHERE id = ?
       RETURNING *`,
      [
        next.label,
        next.targetDevice,
        next.startTime,
        next.durationMinutes,
        next.daysOfWeek,
        next.skipIfSoilAbove,
        next.weatherGuardEnabled,
        next.enabled,
        id,
      ]
    );

    if (!next.enabled && this.activeJobs.has(Number(id))) {
      await this.completeActiveJob(Number(id));
    }

    const schedule = toPublicSchedule(res.row);
    if (actor) {
      await this.auditService?.record({
        userId: actor.id,
        actorEmail: actor.email,
        action: 'SCHEDULE_UPDATED',
        targetType: 'SCHEDULE',
        targetId: id,
        metadata: patch,
        ipAddress,
      });
    }
    this.sseHub?.broadcast('schedules.updated', { action: 'updated', schedule });
    return schedule;
  }

  async deleteSchedule(id, actor = null, ipAddress = '') {
    const existing = await this.db.get('SELECT * FROM schedules WHERE id = ?', [
      id,
    ]);
    if (!existing) {
      throw new AppError(404, 'Không tìm thấy lịch hẹn.', 'SCHEDULE_NOT_FOUND');
    }
    if (this.activeJobs.has(Number(id))) {
      await this.completeActiveJob(Number(id));
    }
    await this.db.run('DELETE FROM schedules WHERE id = ?', [id]);
    if (actor) {
      await this.auditService?.record({
        userId: actor.id,
        actorEmail: actor.email,
        action: 'SCHEDULE_DELETED',
        targetType: 'SCHEDULE',
        targetId: id,
        metadata: { label: existing.label },
        ipAddress,
      });
    }
    this.sseHub?.broadcast('schedules.updated', { action: 'deleted', id });
    return { deleted: true };
  }

  async runScheduleNow(actor, scheduleId, ipAddress = '') {
    const row = await this.db.get('SELECT * FROM schedules WHERE id = ?', [
      scheduleId,
    ]);
    if (!row) {
      throw new AppError(404, 'Không tìm thấy lịch hẹn.', 'SCHEDULE_NOT_FOUND');
    }
    const schedule = toPublicSchedule(row);
    const outcome = await this._runSchedule(schedule, new Date(), {
      bypassWeatherAndSoilGuards: true,
    });
    if (outcome === 'skipped_low_water') {
      throw new AppError(
        409,
        'Không thể bật bơm: Mực nước hiện tại đang ≤ 15% (khóa an toàn).',
        'LOW_WATER_LOCK'
      );
    }
    if (outcome === 'skipped_offline') {
      throw new AppError(
        503,
        'Backend chưa kết nối tới EMQX Broker.',
        'MQTT_DISCONNECTED'
      );
    }

    if (actor) {
      await this.auditService?.record({
        userId: actor.id,
        actorEmail: actor.email,
        action: 'SCHEDULE_RUN_NOW',
        targetType: 'SCHEDULE',
        targetId: scheduleId,
        metadata: { label: schedule.label },
        ipAddress,
      });
    }
    return { started: true, outcome };
  }

  async quickRun(
    actor,
    { targetDevice, durationMinutes, label = 'Chạy nhanh tức thì' },
    ipAddress = ''
  ) {
    const pseudoId = -Date.now();
    const outcome = await this._runSchedule(
      {
        id: pseudoId,
        isQuickRun: true,
        label,
        targetDevice,
        durationMinutes,
        skipIfSoilAbove: null,
        weatherGuardEnabled: false,
      },
      new Date(),
      { bypassWeatherAndSoilGuards: true }
    );

    if (outcome === 'skipped_low_water') {
      throw new AppError(
        409,
        'Không thể bật bơm: Mực nước hiện tại đang ≤ 15% (khóa an toàn).',
        'LOW_WATER_LOCK'
      );
    }
    if (outcome === 'skipped_offline') {
      throw new AppError(
        503,
        'Backend chưa kết nối tới EMQX Broker.',
        'MQTT_DISCONNECTED'
      );
    }

    if (actor) {
      await this.auditService?.record({
        userId: actor.id,
        actorEmail: actor.email,
        action: 'QUICK_RUN_STARTED',
        targetType: targetDevice,
        targetId: null,
        metadata: { label, durationMinutes },
        ipAddress,
      });
    }

    const activeRuns = await this.getActiveRuns();
    return { started: true, activeRuns };
  }

  async stopAllActiveRuns(actor = null, ipAddress = '') {
    const keys = Array.from(this.activeJobs.keys());
    let stopped = 0;
    for (const key of keys) {
      const done = await this.completeActiveJob(key, 'stopped');
      if (done) stopped += 1;
    }

    // Also close any DB rows left without in-memory timers
    const lingering = await this.db.all(
      "SELECT * FROM active_schedule_runs WHERE status = 'running'"
    );
    for (const row of lingering) {
      if (this.mqttWorker?.isConnected?.()) {
        await this._sendCommandVerified(row.target_topic, 'OFF', (s) =>
          row.target_device === 'PUMP'
            ? s.devices.pump === 'OFF'
            : s.devices.growLight === 'OFF'
        );
        if (row.previous_mode === 'AUTO') {
          await this._sendCommandVerified(
            COMMAND_TOPICS.MODE_SET,
            'AUTO',
            (s) => s.devices.mode === 'AUTO'
          );
        }
      }
      await this.db.run(
        "UPDATE active_schedule_runs SET status = 'stopped' WHERE id = ?",
        [row.id]
      );
      stopped += 1;
    }

    if (actor) {
      await this.auditService?.record({
        userId: actor.id,
        actorEmail: actor.email,
        action: 'EMERGENCY_STOP',
        targetType: 'SCHEDULE_RUNS',
        metadata: { stopped },
        ipAddress,
      });
    }

    this.sseHub?.broadcast('schedule.stopped', { stopped });
    return { stopped };
  }

  async recoverActiveRuns(nowDate = new Date()) {
    const rows = await this.db.all(
      "SELECT * FROM active_schedule_runs WHERE status = 'running' ORDER BY id ASC"
    );
    let expiredStopped = 0;
    let resumed = 0;

    for (const row of rows) {
      const jobKey = row.schedule_id ?? -row.id;
      const remainingMs = Date.parse(row.expected_end_at) - nowDate.getTime();

      if (remainingMs <= 0) {
        if (this.mqttWorker?.isConnected?.()) {
          await this._sendCommandVerified(row.target_topic, 'OFF', (s) =>
            row.target_device === 'PUMP'
              ? s.devices.pump === 'OFF'
              : s.devices.growLight === 'OFF'
          );
          if (row.previous_mode === 'AUTO') {
            await this._sendCommandVerified(
              COMMAND_TOPICS.MODE_SET,
              'AUTO',
              (s) => s.devices.mode === 'AUTO'
            );
          }
        }
        await this.db.run(
          "UPDATE active_schedule_runs SET status = 'recovered_expired' WHERE id = ?",
          [row.id]
        );
        await this.eventService.recordEvent({
          eventType: 'SCHEDULE_RECOVERED_AFTER_CRASH',
          severity: 'warning',
          title: `Phục hồi an toàn sau khởi động lại: ${row.label}`,
          message: `Phiên chạy đã quá hạn khi máy chủ tắt — đã cưỡng chế TẮT thiết bị và hoàn trả chế độ ${row.previous_mode}.`,
          source: 'RECOVERY',
          notify: true,
        });
        expiredStopped += 1;
      } else if (!this.activeJobs.has(jobKey)) {
        const timer = setTimeout(() => {
          this.completeActiveJob(jobKey).catch(() => {});
        }, remainingMs);
        timer.unref?.();

        this.activeJobs.set(jobKey, {
          runDbId: row.id,
          scheduleId: jobKey,
          label: row.label,
          targetDevice: row.target_device,
          targetTopic: row.target_topic,
          previousMode: row.previous_mode,
          timer,
        });
        resumed += 1;
      }
    }

    return { expiredStopped, resumed };
  }

  async executeDueSchedules(nowDate = new Date()) {
    const { hhmm, minuteKey, isoDay } = formatMinuteBucket(nowDate);
    const rows = await this.db.all(
      'SELECT * FROM schedules WHERE enabled = 1 AND start_time = ?',
      [hhmm]
    );

    let executed = 0;
    let skippedLowWater = 0;
    let skippedSoilWet = 0;
    let skippedWeather = 0;

    for (const row of rows) {
      const schedule = toPublicSchedule(row);
      if (!schedule.daysOfWeek.includes(isoDay)) {
        continue;
      }
      if (this.executedMinuteKeys.get(schedule.id) === minuteKey) {
        continue;
      }
      this.executedMinuteKeys.set(schedule.id, minuteKey);

      const res = await this._runSchedule(schedule, nowDate);
      if (res === 'executed') executed += 1;
      if (res === 'skipped_low_water') skippedLowWater += 1;
      if (res === 'skipped_soil_wet') skippedSoilWet += 1;
      if (res === 'skipped_weather') skippedWeather += 1;
    }

    return { executed, skippedLowWater, skippedSoilWet, skippedWeather };
  }

  async _sendCommandVerified(topic, payload, predicate) {
    if (typeof this.mqttWorker.publishAndVerifyState === 'function') {
      return this.mqttWorker.publishAndVerifyState(topic, payload, predicate, {
        timeoutMs: 400,
        maxAttempts: 2,
      });
    }
    return this.mqttWorker.publishCommand(topic, payload);
  }

  async _runSchedule(
    schedule,
    nowDate,
    { bypassWeatherAndSoilGuards = false } = {}
  ) {
    const nowIso = nowDate.toISOString();
    if (!schedule.isQuickRun && schedule.id > 0) {
      await this.db.run('UPDATE schedules SET last_run_at = ? WHERE id = ?', [
        nowIso,
        schedule.id,
      ]);
    }

    if (!this.mqttWorker?.isConnected?.()) {
      await this.eventService.recordEvent({
        eventType: 'SCHEDULE_SKIPPED_OFFLINE',
        severity: 'warning',
        title: `Bỏ qua lịch hẹn "${schedule.label}"`,
        message: 'Backend chưa kết nối tới EMQX Broker tại thời điểm kích hoạt.',
        source: 'SCHEDULE',
        notify: false,
      });
      return 'skipped_offline';
    }

    const snap = this.mqttWorker.getSnapshot();
    const waterLevel = snap?.telemetry?.waterLevel ?? null;
    const currentSoil = snap?.telemetry?.soil ?? null;

    // 1. Hardware safety lock (always enforced)
    if (
      schedule.targetDevice === 'PUMP' &&
      waterLevel !== null &&
      waterLevel <= GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT
    ) {
      await this.eventService.recordEvent({
        eventType: 'SCHEDULE_SKIPPED_LOW_WATER',
        severity: 'danger',
        title: `Hủy lịch tưới "${schedule.label}" do cạn nước!`,
        message: `Mực nước hiện tại ${waterLevel}% (≤ ${GARDEN_LIMITS.WATER_SAFETY_LOCK_PERCENT}%). Hệ thống chặn bật bơm để bảo vệ phần cứng.`,
        source: 'SCHEDULE',
        notify: true,
      });
      return 'skipped_low_water';
    }

    // 2. Smart skip if soil is already wet enough
    if (
      !bypassWeatherAndSoilGuards &&
      schedule.targetDevice === 'PUMP' &&
      schedule.skipIfSoilAbove !== null &&
      schedule.skipIfSoilAbove !== undefined &&
      currentSoil !== null &&
      currentSoil >= schedule.skipIfSoilAbove
    ) {
      await this.eventService.recordEvent({
        eventType: 'SCHEDULE_SKIPPED_SOIL_WET',
        severity: 'info',
        title: `Hoãn lịch tưới "${schedule.label}" vì đất đã đủ ẩm`,
        message: `Độ ẩm đất hiện tại ${currentSoil}% (≥ mức bỏ qua ${schedule.skipIfSoilAbove}%).`,
        source: 'SCHEDULE',
        notify: false,
      });
      return 'skipped_soil_wet';
    }

    // 3. Open-Meteo rain forecast guard
    if (
      !bypassWeatherAndSoilGuards &&
      schedule.targetDevice === 'PUMP' &&
      this.weatherService
    ) {
      const shouldSkip = await this.weatherService.shouldSkipIrrigationForRain(
        Boolean(schedule.weatherGuardEnabled)
      );
      if (shouldSkip.skip) {
        await this.eventService.recordEvent({
          eventType: 'SCHEDULE_SKIPPED_WEATHER',
          severity: 'info',
          title: `Hoãn lịch tưới "${schedule.label}" do dự báo sắp mưa`,
          message: `Xác suất mưa 3 giờ tới đạt ${shouldSkip.maxRainProbability}% (≥ ngưỡng ${shouldSkip.threshold}%).`,
          source: 'WEATHER_GUARD',
          notify: false,
        });
        return 'skipped_weather';
      }
    }

    const previousMode = snap?.devices?.mode || 'AUTO';
    const targetTopic =
      schedule.targetDevice === 'PUMP'
        ? COMMAND_TOPICS.PUMP_SET
        : COMMAND_TOPICS.GROWLIGHT_SET;

    if (previousMode === 'AUTO') {
      await this._sendCommandVerified(
        COMMAND_TOPICS.MODE_SET,
        'MANUAL',
        (s) => s.devices.mode === 'MANUAL'
      );
    }
    await this._sendCommandVerified(targetTopic, 'ON', (s) =>
      schedule.targetDevice === 'PUMP'
        ? s.devices.pump === 'ON'
        : s.devices.growLight === 'ON'
    );

    const expectedEndAt = new Date(
      nowDate.getTime() + schedule.durationMinutes * 60 * 1000
    ).toISOString();

    const runInsert = await this.db.run(
      `INSERT INTO active_schedule_runs (
        schedule_id, label, target_device, target_topic,
        previous_mode, started_at, expected_end_at, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'running')
      RETURNING id`,
      [
        schedule.isQuickRun ? null : schedule.id,
        schedule.label,
        schedule.targetDevice,
        targetTopic,
        previousMode,
        nowIso,
        expectedEndAt,
      ]
    );
    const runDbId = runInsert.row.id;

    await this.eventService.recordEvent({
      eventType: 'SCHEDULE_STARTED',
      severity: 'info',
      title: `Bắt đầu lịch hẹn: ${schedule.label}`,
      message: `Đã bật ${schedule.targetDevice === 'PUMP' ? 'Máy bơm' : 'Đèn quang hợp'} trong ${schedule.durationMinutes} phút.`,
      source: 'SCHEDULE',
      notify: false,
    });

    if (this.activeJobs.has(schedule.id)) {
      clearTimeout(this.activeJobs.get(schedule.id).timer);
    }

    const timer = setTimeout(() => {
      this.completeActiveJob(schedule.id).catch(() => {});
    }, schedule.durationMinutes * 60 * 1000);
    timer.unref?.();

    this.activeJobs.set(schedule.id, {
      runDbId,
      scheduleId: schedule.id,
      label: schedule.label,
      targetDevice: schedule.targetDevice,
      targetTopic,
      previousMode,
      expectedEndAt,
      timer,
    });

    this.sseHub?.broadcast('schedule.started', {
      runId: runDbId,
      label: schedule.label,
      targetDevice: schedule.targetDevice,
      expectedEndAt,
    });

    return 'executed';
  }

  async completeActiveJob(scheduleKey, finalStatus = 'completed') {
    const job = this.activeJobs.get(Number(scheduleKey));
    if (!job) return false;

    clearTimeout(job.timer);
    this.activeJobs.delete(Number(scheduleKey));

    if (this.mqttWorker?.isConnected?.()) {
      await this._sendCommandVerified(job.targetTopic, 'OFF', (s) =>
        job.targetDevice === 'PUMP'
          ? s.devices.pump === 'OFF'
          : s.devices.growLight === 'OFF'
      );
      if (job.previousMode === 'AUTO') {
        await this._sendCommandVerified(
          COMMAND_TOPICS.MODE_SET,
          'AUTO',
          (s) => s.devices.mode === 'AUTO'
        );
      }
    }

    if (job.runDbId) {
      await this.db.run(
        'UPDATE active_schedule_runs SET status = ? WHERE id = ?',
        [finalStatus, job.runDbId]
      );
    }

    await this.eventService.recordEvent({
      eventType:
        finalStatus === 'stopped' ? 'SCHEDULE_STOPPED' : 'SCHEDULE_COMPLETED',
      severity: 'success',
      title:
        finalStatus === 'stopped'
          ? `Đã dừng sớm: ${job.label}`
          : `Hoàn tất lịch hẹn: ${job.label}`,
      message: `Đã tắt thiết bị và khôi phục chế độ ${job.previousMode}.`,
      source: 'SCHEDULE',
      notify: false,
    });

    this.sseHub?.broadcast('schedule.completed', {
      runId: job.runDbId,
      label: job.label,
      status: finalStatus,
    });

    return true;
  }

  startCron() {
    if (this.cronTask) return;
    this.cronTask = cron.schedule('*/20 * * * * *', () => {
      this.executeDueSchedules(new Date()).catch(() => {});
    });
  }

  stopCron() {
    if (this.cronTask) {
      this.cronTask.stop();
      this.cronTask = null;
    }
    for (const job of this.activeJobs.values()) {
      clearTimeout(job.timer);
    }
    this.activeJobs.clear();
  }
}
