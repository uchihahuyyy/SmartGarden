import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../middlewares/validateMiddleware.js';

const ExpoTokenRegex = /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/;

const UpdateSettingsSchema = z.object({
  soilThreshold: z.number().int().min(0).max(100).optional(),
  sampleIntervalSec: z.number().int().min(5).max(3600).optional(),
  alertCooldownMin: z.number().int().min(1).max(1440).optional(),
  telegramEnabled: z.boolean().optional(),
  telegramChatId: z.string().trim().max(64).optional(),
  expoPushTokens: z
    .array(
      z.string().regex(ExpoTokenRegex, 'Định dạng Expo Push Token không hợp lệ.')
    )
    .max(20)
    .optional(),
  emailEnabled: z.boolean().optional(),
  notifyEmail: z
    .union([
      z.literal(''),
      z.string().trim().email('Email nhận cảnh báo không hợp lệ.'),
    ])
    .optional(),
  activeCropId: z.number().int().positive().nullable().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  weatherGuardEnabled: z.boolean().optional(),
  rainSkipProbability: z.number().int().min(10).max(100).optional(),
  maxPumpRuntimeMin: z.number().int().min(1).max(120).optional(),
});

export function createSettingsRouter({
  settingsService,
  notificationService,
  requireAuth,
  requireAdmin,
}) {
  const router = Router();

  router.get('/', requireAuth, async (_req, res, next) => {
    try {
      const settings = await settingsService.getPublicSettings();
      return res.status(200).json({ ok: true, settings });
    } catch (err) {
      return next(err);
    }
  });

  router.put(
    '/',
    requireAuth,
    requireAdmin,
    validateBody(UpdateSettingsSchema),
    async (req, res, next) => {
      try {
        const result = await settingsService.updateSettings(
          req.validatedBody,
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
    '/test-notify',
    requireAuth,
    requireAdmin,
    async (_req, res, next) => {
      try {
        const dispatch = await notificationService.dispatchAlert(
          {
            eventType: 'TEST_NOTIFICATION',
            severity: 'info',
            title: 'Thông báo kiểm thử Smart Garden',
            message: 'Kết nối kênh cảnh báo từ Backend hoạt động tốt!',
            source: 'USER_API',
          },
          { bypassCooldown: true }
        );
        return res.status(200).json({ ok: true, ...dispatch });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}
