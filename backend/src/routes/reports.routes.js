import { Router } from 'express';
import { z } from 'zod';
import { validateQuery } from '../middlewares/validateMiddleware.js';

const ReportRangeSchema = z.object({
  range: z.enum(['24h', '7d', '30d']).default('24h'),
});

export function createReportsRouter({ reportService, authService }) {
  const router = Router();

  // Support both Bearer header and ?token= query param so browser direct download links work seamlessly
  async function authHeaderOrQuery(req, _res, next) {
    try {
      const header = req.headers.authorization || '';
      const rawToken = header.startsWith('Bearer ')
        ? header.slice('Bearer '.length).trim()
        : String(req.query.token || '').trim();
      const claims = authService.verifyAccessToken(rawToken);
      req.auth = await authService.getActiveUserById(claims.id);
      return next();
    } catch (err) {
      return next(err);
    }
  }

  router.get(
    '/telemetry.csv',
    authHeaderOrQuery,
    validateQuery(ReportRangeSchema),
    async (req, res, next) => {
      try {
        const range = req.validatedQuery.range;
        const csv = await reportService.exportTelemetryCsv(range);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="smartgarden-telemetry-${range}.csv"`
        );
        return res.status(200).send(csv);
      } catch (err) {
        return next(err);
      }
    }
  );

  router.get(
    '/events.csv',
    authHeaderOrQuery,
    validateQuery(ReportRangeSchema),
    async (req, res, next) => {
      try {
        const range = req.validatedQuery.range;
        const csv = await reportService.exportEventsCsv(range);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="smartgarden-events-${range}.csv"`
        );
        return res.status(200).send(csv);
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}
