import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../middlewares/validateMiddleware.js';

const RegisterSchema = z.object({
  email: z.string().trim().email('Địa chỉ email không hợp lệ.').max(120),
  password: z
    .string()
    .min(8, 'Mật khẩu phải có ít nhất 8 ký tự.')
    .max(128, 'Mật khẩu không vượt quá 128 ký tự.'),
  fullName: z
    .string()
    .trim()
    .min(2, 'Họ tên phải có ít nhất 2 ký tự.')
    .max(80, 'Họ tên không vượt quá 80 ký tự.'),
});

const LoginSchema = z.object({
  email: z.string().trim().email('Địa chỉ email không hợp lệ.'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu.'),
});

const RefreshSchema = z.object({
  refreshToken: z.string().min(10, 'Thiếu refreshToken hợp lệ.'),
});

const LogoutSchema = z.object({
  refreshToken: z.string().optional().default(''),
});

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại.'),
  newPassword: z
    .string()
    .min(8, 'Mật khẩu mới phải có ít nhất 8 ký tự.')
    .max(128),
});

export function createAuthRouter({ authService, requireAuth }) {
  const router = Router();

  router.post('/register', validateBody(RegisterSchema), async (req, res, next) => {
    try {
      const result = await authService.register(req.validatedBody, req.ip);
      return res.status(201).json({ ok: true, ...result });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/login', validateBody(LoginSchema), async (req, res, next) => {
    try {
      const result = await authService.login(req.validatedBody, req.ip);
      return res.status(200).json({ ok: true, ...result });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/refresh', validateBody(RefreshSchema), async (req, res, next) => {
    try {
      const result = await authService.refresh(
        req.validatedBody.refreshToken,
        req.ip
      );
      return res.status(200).json({ ok: true, ...result });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/logout', validateBody(LogoutSchema), async (req, res, next) => {
    try {
      const result = await authService.logout(
        req.validatedBody.refreshToken,
        req.auth || null,
        req.ip
      );
      return res.status(200).json({ ok: true, ...result });
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/change-password',
    requireAuth,
    validateBody(ChangePasswordSchema),
    async (req, res, next) => {
      try {
        const result = await authService.changePassword(
          req.auth.id,
          req.validatedBody,
          req.ip
        );
        return res.status(200).json({ ok: true, ...result });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.get('/me', requireAuth, async (req, res, next) => {
    try {
      const user = await authService.getUserById(req.auth.id);
      return res.status(200).json({ ok: true, user });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
