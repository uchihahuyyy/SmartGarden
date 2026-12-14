import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { SseHub } from './services/SseHub.js';
import { AuditService } from './services/AuditService.js';
import { AuthService } from './services/AuthService.js';
import { TelemetryService } from './services/TelemetryService.js';
import { SettingsService } from './services/SettingsService.js';
import { NotificationService } from './services/NotificationService.js';
import { EventService } from './services/EventService.js';
import { ScheduleService } from './services/ScheduleService.js';
import { AgronomyService } from './services/AgronomyService.js';
import { WeatherService } from './services/WeatherService.js';
import { TelegramBotService } from './services/TelegramBotService.js';
import { ReportService } from './services/ReportService.js';
import { AiGatewayService } from './services/AiGatewayService.js';
import { AiAgentService } from './services/AiAgentService.js';
import { EventDetector } from './mqtt/EventDetector.js';
import { createAuthMiddlewares } from './middlewares/authMiddleware.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createUsersRouter } from './routes/users.routes.js';
import { createAuditRouter } from './routes/audit.routes.js';
import { createTelemetryRouter } from './routes/telemetry.routes.js';
import { createEventsRouter } from './routes/events.routes.js';
import { createSchedulesRouter } from './routes/schedules.routes.js';
import { createSettingsRouter } from './routes/settings.routes.js';
import {
  createCropsRouter,
  createAnalyticsRouter,
} from './routes/crops.routes.js';
import { createReportsRouter } from './routes/reports.routes.js';
import { createDocsRouter } from './routes/docs.routes.js';
import { createAiRouter } from './routes/ai.routes.js';
import { AppError, errorHandler } from './middlewares/errorHandler.js';

export function createApp({
  db,
  config,
  mqttWorker,
  telemetryCollector = null,
  fetchImpl,
  emailTransport,
}) {
  const app = express();
  app.set('trust proxy', 1);
  const startedAtMs = Date.now();
  let httpRequestsTotal = 0;

  app.use((req, res, next) => {
    httpRequestsTotal += 1;
    const reqId = req.headers['x-request-id'] || crypto.randomUUID();
    req.requestId = reqId;
    res.setHeader('X-Request-Id', reqId);
    next();
  });

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (
          config.corsOrigins.includes('*') ||
          config.corsOrigins.includes(origin)
        ) {
          return callback(null, true);
        }
        return callback(
          new AppError(
            403,
            'Origin không nằm trong danh sách cho phép.',
            'CORS_DENIED'
          )
        );
      },
      credentials: true,
    })
  );
  const defaultJsonParser = express.json({ limit: '64kb' });
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/v1/ai/')) return next();
    return defaultJsonParser(req, res, next);
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.authRateLimitMax ?? 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      ok: false,
      code: 'RATE_LIMITED',
      error: 'Quá nhiều yêu cầu xác thực, vui lòng thử lại sau.',
    },
  });

  const sseHub = new SseHub();
  const auditService = new AuditService({ db });
  const authService = new AuthService({ db, config, auditService });
  const telemetryService = new TelemetryService({ db, mqttWorker });
  const settingsService = new SettingsService({
    db,
    config,
    mqttWorker,
    telemetryCollector,
    auditService,
    sseHub,
  });
  const notificationService = new NotificationService({
    config,
    settingsService,
    fetchImpl,
    emailTransport,
  });
  const eventService = new EventService({ db, notificationService, sseHub });
  const eventDetector = new EventDetector({ eventService });
  const weatherService = new WeatherService({
    settingsService,
    fetchImpl,
  });
  const agronomyService = new AgronomyService({
    db,
    settingsService,
    telemetryService,
    mqttWorker,
    auditService,
  });
  const scheduleService = new ScheduleService({
    db,
    mqttWorker,
    eventService,
    auditService,
    weatherService,
    sseHub,
  });
  const aiGatewayService = new AiGatewayService({
    config,
    fetchImpl,
  });
  const aiAgentService = new AiAgentService({
    db,
    aiGatewayService,
    agronomyService,
    weatherService,
    scheduleService,
    settingsService,
    telemetryService,
    eventService,
    auditService,
    sseHub,
  });
  const telegramBotService = new TelegramBotService({
    config,
    settingsService,
    agronomyService,
    scheduleService,
    mqttWorker,
    auditService,
    aiAgentService,
    fetchImpl,
  });
  const reportService = new ReportService({ db });

  const { requireAuth, requireAdmin } = createAuthMiddlewares(authService);

  // Mount AI routes before global 64kb body parser so multimodal chat images (<= 8mb) pass cleanly
  app.use(
    '/api/v1/ai',
    createAiRouter({ aiAgentService, requireAuth, requireAdmin })
  );

  // OpenAPI 3.1 Spec & Interactive Documentation (/api/openapi.json, /api/docs)
  app.use('/api', createDocsRouter());

  app.get('/api/v1/health', async (_req, res) => {
    let dbOk = false;
    try {
      dbOk = await db.ping();
    } catch {
      dbOk = false;
    }
    const mqttConnected = Boolean(mqttWorker?.isConnected?.());
    res.status(dbOk ? 200 : 503).json({
      ok: dbOk,
      version: '2.0.0',
      db: dbOk ? 'connected' : 'error',
      mqtt: mqttConnected ? 'connected' : 'disconnected',
      uptimeSec: Math.round((Date.now() - startedAtMs) / 1000),
      httpRequestsTotal,
      sseClients: sseHub.getClientCount(),
      snapshot: mqttWorker?.getSnapshot?.() ?? null,
      timestamp: new Date().toISOString(),
    });
  });

  // Realtime Server-Sent Events Stream (supports Bearer header or ?token= query param)
  app.get('/api/v1/stream', async (req, res, next) => {
    try {
      const header = req.headers.authorization || '';
      const rawToken = header.startsWith('Bearer ')
        ? header.slice('Bearer '.length).trim()
        : String(req.query.token || '').trim();
      const claims = authService.verifyAccessToken(rawToken);
      await authService.getActiveUserById(claims.id);
      const activeRuns = await scheduleService.getActiveRuns();
      sseHub.addClient(req, res, { activeRuns });
    } catch (err) {
      next(err);
    }
  });

  // Detailed Operational Metrics for Admin
  app.get('/api/v1/metrics', requireAuth, requireAdmin, async (_req, res, next) => {
    try {
      const t0 = performance.now();
      const [uRow, tRow, eRow, sRow, aRow, cRow, audRow] = await Promise.all([
        db.get('SELECT COUNT(*) AS cnt FROM users'),
        db.get('SELECT COUNT(*) AS cnt FROM telemetry_logs'),
        db.get('SELECT COUNT(*) AS cnt FROM device_events'),
        db.get('SELECT COUNT(*) AS cnt FROM schedules'),
        db.get("SELECT COUNT(*) AS cnt FROM active_schedule_runs WHERE status = 'running'"),
        db.get('SELECT COUNT(*) AS cnt FROM crop_profiles'),
        db.get('SELECT COUNT(*) AS cnt FROM audit_logs'),
      ]);
      const dbLatencyMs = Math.round((performance.now() - t0) * 100) / 100;
      const mem = process.memoryUsage();

      return res.status(200).json({
        ok: true,
        uptimeSec: Math.round((Date.now() - startedAtMs) / 1000),
        httpRequestsTotal,
        sseConnectedClients: sseHub.getClientCount(),
        db: {
          dialect: db.dialect,
          latencyMs: dbLatencyMs,
          counts: {
            users: Number(uRow?.cnt ?? 0),
            telemetryLogs: Number(tRow?.cnt ?? 0),
            deviceEvents: Number(eRow?.cnt ?? 0),
            schedules: Number(sRow?.cnt ?? 0),
            activeRuns: Number(aRow?.cnt ?? 0),
            cropProfiles: Number(cRow?.cnt ?? 0),
            auditLogs: Number(audRow?.cnt ?? 0),
          },
        },
        mqtt: {
          connected: Boolean(mqttWorker?.isConnected?.()),
          ...(mqttWorker?.getMetrics?.() || {}),
        },
        memory: {
          rssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
          heapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  app.use(
    '/api/v1/auth',
    authLimiter,
    createAuthRouter({ authService, requireAuth })
  );
  app.use(
    '/api/v1/users',
    createUsersRouter({ authService, requireAuth, requireAdmin })
  );
  app.use(
    '/api/v1/audit-logs',
    createAuditRouter({ auditService, requireAuth, requireAdmin })
  );
  app.use(
    '/api/v1/telemetry',
    createTelemetryRouter({ telemetryService, requireAuth })
  );
  app.use(
    '/api/v1/events',
    createEventsRouter({ eventService, requireAuth })
  );
  app.use(
    '/api/v1/schedules',
    createSchedulesRouter({ scheduleService, requireAuth, requireAdmin })
  );
  app.use(
    '/api/v1/settings',
    createSettingsRouter({
      settingsService,
      notificationService,
      requireAuth,
      requireAdmin,
    })
  );
  app.use(
    '/api/v1/crops',
    createCropsRouter({ agronomyService, requireAuth, requireAdmin })
  );
  app.use(
    '/api/v1/analytics',
    createAnalyticsRouter({ agronomyService, weatherService, requireAuth })
  );
  app.use(
    '/api/v1/weather',
    createAnalyticsRouter({ agronomyService, weatherService, requireAuth })
  );
  app.use(
    '/api/v1/reports',
    createReportsRouter({ reportService, authService })
  );

  app.use((_req, _res, next) => {
    next(
      new AppError(404, 'Không tìm thấy đường dẫn API yêu cầu.', 'NOT_FOUND')
    );
  });

  app.use(errorHandler);

  return {
    app,
    services: {
      sseHub,
      auditService,
      authService,
      telemetryService,
      settingsService,
      notificationService,
      eventService,
      eventDetector,
      scheduleService,
      agronomyService,
      weatherService,
      aiGatewayService,
      aiAgentService,
      telegramBotService,
      reportService,
      requireAuth,
      requireAdmin,
    },
  };
}
