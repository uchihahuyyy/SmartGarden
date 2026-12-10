import { Router } from 'express';
import { z } from 'zod';
import { validateQuery } from '../middlewares/validateMiddleware.js';

const AuditQuerySchema = z.object({
  action: z.string().trim().max(64).optional().default(''),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export function createAuditRouter({ auditService, requireAuth, requireAdmin }) {
  const router = Router();

  router.get(
    '/',
    requireAuth,
    requireAdmin,
    validateQuery(AuditQuerySchema),
    async (req, res, next) => {
      try {
        const data = await auditService.list(req.validatedQuery);
        return res.status(200).json({ ok: true, ...data });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}
