import http from 'node:http';
import cron from 'node-cron';
import { loadEnv } from './config/env.js';
import { createDatabase } from './db/database.js';
import { TelemetryCollector } from './mqtt/TelemetryCollector.js';
import { BackendMqttWorker } from './mqtt/BackendMqttWorker.js';
import { AnomalyWatchdog } from './mqtt/AnomalyWatchdog.js';
import { createApp } from './app.js';

async function bootstrap() {
  const config = loadEnv();
  const db = await createDatabase({
    sqlitePath: config.sqlitePath,
    databaseUrl: config.databaseUrl,
  });
  await db.migrate();

  const telemetryCollector = new TelemetryCollector({
    db,
    sampleIntervalSec: config.telemetrySampleIntervalSec,
  });

  let eventDetectorRef = null;
  let watchdogRef = null;

  const mqttWorker = new BackendMqttWorker({
    config,
    onMessageHook: async (topic, payload, meta) => {
      await telemetryCollector.ingest(topic, payload);
      watchdogRef?.observeMessage(topic, payload, meta);
      if (eventDetectorRef) {
        await eventDetectorRef.processMessage(topic, payload, meta);
      }
    },
  });

  const { app, services } = createApp({
    db,
    config,
    mqttWorker,
    telemetryCollector,
  });
  eventDetectorRef = services.eventDetector;

  const watchdog = new AnomalyWatchdog({
    mqttWorker,
    settingsService: services.settingsService,
    eventService: services.eventService,
  });
  watchdogRef = watchdog;

  const savedSettings = await services.settingsService.getRawSettings();
  telemetryCollector.setSampleIntervalSec(savedSettings.sampleIntervalSec);

  mqttWorker.start();

  // Recover any active irrigation sessions that were interrupted by a server restart
  setTimeout(() => {
    services.scheduleService.recoverActiveRuns(new Date()).catch(() => {});
  }, 2500).unref?.();

  services.scheduleService.startCron();
  services.telegramBotService.startPolling();

  // Hardware Watchdog check every 30 seconds
  const watchdogTask = cron.schedule('*/30 * * * * *', () => {
    watchdog.evaluate().catch(() => {});
  });

  // Daily telemetry retention cleanup at 03:00 AM
  const retentionTask = cron.schedule('0 3 * * *', () => {
    telemetryCollector
      .pruneOlderThanDays(config.telemetryRetentionDays)
      .catch(() => {});
  });

  const server = http.createServer(app);
  server.listen(config.port, () => {
    console.log(
      `[SmartGarden Backend v2.0] API listening on http://localhost:${config.port} | Docs: http://localhost:${config.port}/api/docs (DB: ${db.dialect})`
    );
  });

  async function shutdown() {
    console.log('[SmartGarden Backend v2.0] Shutting down gracefully...');
    watchdogTask.stop();
    retentionTask.stop();
    services.telegramBotService.stopPolling();
    services.scheduleService.stopCron();
    await mqttWorker.stop();
    await new Promise((resolve) => server.close(resolve));
    await db.close();
    process.exit(0);
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[SmartGarden Backend v2.0] Fatal startup error:', err);
  process.exit(1);
});
