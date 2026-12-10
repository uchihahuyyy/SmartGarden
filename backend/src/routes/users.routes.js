import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../middlewares/validateMiddleware.js';
import { AppError } from '../middlewares/errorHandler.js';

const UpdateUserSchema = z
  .object({
    role: z.enum(['admin', 'viewer']).optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (obj) => obj.role !== undefined || obj.isActive !== undefined,
    'Cần cung cấp role hoặc isActive để cập nhật.'
  );

export function createUsersRouter({ authService, requireAuth, requireAdmin }) {
  const router = Router();

  router.get('/', requireAuth, requireAdmin, async (_req, res, next) => {
    try {
      const users = await authService.listUsers();
      return res.status(200).json({ ok: true, users });
    } catch (err) {
      return next(err);
    }
  });

  router.patch(
    '/:id',
    requireAuth,
    requireAdmin,
    validateBody(UpdateUserSchema),
    async (req, res, next) => {
      try {
        const id = Number.parseInt(req.params.id, 10);
        if (!Number.isInteger(id) || id <= 0) {
          throw new AppError(400, 'ID người dùng không hợp lệ.', 'INVALID_ID');
        }
        const user = await authService.updateUser(
          req.auth,
          id,
          req.validatedBody,
          req.ip
        );
        return res.status(200).json({ ok: true, user });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}
