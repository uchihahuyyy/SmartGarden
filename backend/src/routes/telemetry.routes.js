import { Router } from 'express';
import { z } from 'zod';
import { validateQuery } from '../middlewares/validateMiddleware.js';

const RangeQuerySchema = z.object({
  range: z.enum(['1h', '24h', '7d']).default('1h'),
});

const SummaryQuerySchema = z.object({
  range: z.enum(['1h', '24h', '7d']).default('24h'),
});

export function createTelemetryRouter({ telemetryService, requireAuth }) {
  const router = Router();

  router.get('/latest', requireAuth, async (_req, res, next) => {
    try {
      const data = await telemetryService.getLatest();
      return res.status(200).json({ ok: true, ...data });
    } catch (err) {
      return next(err);
    }
  });

  router.get(
    '/history',
    requireAuth,
    validateQuery(RangeQuerySchema),
    async (req, res, next) => {
      try {
        const data = await telemetryService.getHistory(req.validatedQuery.range);
        return res.status(200).json({ ok: true, ...data });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.get(
    '/summary',
    requireAuth,
    validateQuery(SummaryQuerySchema),
    async (req, res, next) => {
      try {
        const data = await telemetryService.getSummary(req.validatedQuery.range);
        return res.status(200).json({ ok: true, ...data });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}
