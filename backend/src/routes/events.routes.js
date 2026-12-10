import { Router } from 'express';
import { z } from 'zod';
import { validateQuery } from '../middlewares/validateMiddleware.js';

const EventsQuerySchema = z.object({
  severity: z.enum(['', 'info', 'warning', 'danger', 'success']).optional().default(''),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export function createEventsRouter({ eventService, requireAuth }) {
  const router = Router();

  router.get('/', requireAuth, validateQuery(EventsQuerySchema), async (req, res, next) => {
    try {
      const data = await eventService.listEvents(req.validatedQuery);
      return res.status(200).json({ ok: true, ...data });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
