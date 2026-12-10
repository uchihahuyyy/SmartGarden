import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../middlewares/validateMiddleware.js';
import { AppError } from '../middlewares/errorHandler.js';

const TimeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

const CreateScheduleSchema = z.object({
  label: z.string().trim().min(2, 'Tên lịch hẹn tối thiểu 2 ký tự.').max(80),
  targetDevice: z.enum(['PUMP', 'GROWLIGHT']),
  startTime: z
    .string()
    .regex(
      TimeRegex,
      'Giờ bắt đầu phải theo định dạng HH:mm (00:00–23:59).'
    ),
  durationMinutes: z.number().int().min(1).max(120),
  daysOfWeek: z
    .array(z.number().int().min(1).max(7))
    .min(1, 'Phải chọn ít nhất 1 ngày trong tuần.'),
  skipIfSoilAbove: z.number().int().min(0).max(100).nullable().optional(),
  weatherGuardEnabled: z.boolean().optional().default(false),
  enabled: z.boolean().optional().default(true),
});

const PatchScheduleSchema = CreateScheduleSchema.partial().refine(
  (obj) => Object.keys(obj).length > 0,
  'Phải gửi ít nhất 1 trường cần cập nhật.'
);

const QuickRunSchema = z.object({
  targetDevice: z.enum(['PUMP', 'GROWLIGHT']),
  durationMinutes: z.number().int().min(1).max(60),
  label: z.string().trim().min(2).max(80).optional().default('Chạy nhanh tức thì'),
});

function parseId(param) {
  const id = Number.parseInt(param, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Mã lịch hẹn không hợp lệ.', 'INVALID_ID');
  }
  return id;
}

export function createSchedulesRouter({
  scheduleService,
  requireAuth,
  requireAdmin,
}) {
  const router = Router();

  router.get('/', requireAuth, async (_req, res, next) => {
    try {
      const schedules = await scheduleService.listSchedules();
      return res.status(200).json({ ok: true, schedules });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/active', requireAuth, async (_req, res, next) => {
    try {
      const activeRuns = await scheduleService.getActiveRuns();
      return res.status(200).json({ ok: true, activeRuns });
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/quick-run',
    requireAuth,
    requireAdmin,
    validateBody(QuickRunSchema),
    async (req, res, next) => {
      try {
        const result = await scheduleService.quickRun(
          req.auth,
          req.validatedBody,
          req.ip
        );
        return res.status(201).json({ ok: true, ...result });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.post(
    '/stop-active',
    requireAuth,
    requireAdmin,
    async (req, res, next) => {
      try {
        const result = await scheduleService.stopAllActiveRuns(
          req.auth,
          req.ip
        );
        return res.status(200).json({ ok: true, ...result });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.post(
    '/',
    requireAuth,
    requireAdmin,
    validateBody(CreateScheduleSchema),
    async (req, res, next) => {
      try {
        const schedule = await scheduleService.createSchedule(
          req.auth,
          req.validatedBody,
          req.ip
        );
        return res.status(201).json({ ok: true, schedule });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.post(
    '/:id/run-now',
    requireAuth,
    requireAdmin,
    async (req, res, next) => {
      try {
        const id = parseId(req.params.id);
        const result = await scheduleService.runScheduleNow(
          req.auth,
          id,
          req.ip
        );
        return res.status(200).json({ ok: true, ...result });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.patch(
    '/:id',
    requireAuth,
    requireAdmin,
    validateBody(PatchScheduleSchema),
    async (req, res, next) => {
      try {
        const id = parseId(req.params.id);
        const schedule = await scheduleService.updateSchedule(
          id,
          req.validatedBody,
          req.auth,
          req.ip
        );
        return res.status(200).json({ ok: true, schedule });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.delete('/:id', requireAuth, requireAdmin, async (req, res, next) => {
    try {
      const id = parseId(req.params.id);
      const result = await scheduleService.deleteSchedule(id, req.auth, req.ip);
      return res.status(200).json({ ok: true, ...result });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
