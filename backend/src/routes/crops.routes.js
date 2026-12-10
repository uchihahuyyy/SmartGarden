import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../middlewares/validateMiddleware.js';
import { AppError } from '../middlewares/errorHandler.js';

const CreateCropSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().max(240).optional().default(''),
    recommendedSoilThreshold: z.number().int().min(5).max(90),
    soilMin: z.number().int().min(0).max(95),
    soilMax: z.number().int().min(5).max(100),
    tempMin: z.number().min(0).max(45),
    tempMax: z.number().min(5).max(50),
    humidityMin: z.number().min(10).max(95),
    humidityMax: z.number().min(20).max(100),
    lightMin: z.number().int().min(0).max(95),
    lightMax: z.number().int().min(5).max(100),
  })
  .refine((d) => d.soilMin < d.soilMax && d.tempMin < d.tempMax, {
    message: 'Ngưỡng tối thiểu phải nhỏ hơn ngưỡng tối đa.',
  });

export function createCropsRouter({
  agronomyService,
  requireAuth,
  requireAdmin,
}) {
  const router = Router();

  router.get('/', requireAuth, async (_req, res, next) => {
    try {
      const crops = await agronomyService.listCrops();
      return res.status(200).json({ ok: true, crops });
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/',
    requireAuth,
    requireAdmin,
    validateBody(CreateCropSchema),
    async (req, res, next) => {
      try {
        const crop = await agronomyService.createCrop(
          req.auth,
          req.validatedBody,
          req.ip
        );
        return res.status(201).json({ ok: true, crop });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.post('/:id/apply', requireAuth, requireAdmin, async (req, res, next) => {
    try {
      const id = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(id) || id <= 0) {
        throw new AppError(400, 'ID cây trồng không hợp lệ.', 'INVALID_ID');
      }
      const result = await agronomyService.applyCrop(req.auth, id, req.ip);
      return res.status(200).json({ ok: true, ...result });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

export function createAnalyticsRouter({
  agronomyService,
  weatherService,
  requireAuth,
}) {
  const router = Router();

  router.get('/diagnostics', requireAuth, async (_req, res, next) => {
    try {
      const data = await agronomyService.getDiagnostics();
      return res.status(200).json({ ok: true, ...data });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/forecast', requireAuth, async (_req, res, next) => {
    try {
      const forecast = await weatherService.getForecast();
      return res.status(200).json({ ok: true, ...forecast });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
