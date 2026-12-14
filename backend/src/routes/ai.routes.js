import express, { Router } from 'express';
import { z } from 'zod';
import { validateBody, validateQuery } from '../middlewares/validateMiddleware.js';

const ChatBodySchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập nội dung cần hỏi hoặc yêu cầu AI.')
    .max(2000, 'Tin nhắn tối đa 2000 ký tự.'),
  autoExecute: z.boolean().optional().default(false),
  imageBase64: z
    .string()
    .max(6 * 1024 * 1024, 'Ảnh đính kèm vượt quá giới hạn an toàn (6MB).')
    .nullable()
    .optional(),
});

const HistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export function createAiRouter({ aiAgentService, requireAuth, requireAdmin }) {
  const router = Router();
  const aiJsonParser = express.json({ limit: '8mb' });

  router.get('/status', requireAuth, async (_req, res, next) => {
    try {
      const status = await aiAgentService.getStatus();
      return res.status(200).json({ ok: true, ...status });
    } catch (err) {
      return next(err);
    }
  });

  router.get(
    '/history',
    requireAuth,
    validateQuery(HistoryQuerySchema),
    async (req, res, next) => {
      try {
        const messages = await aiAgentService.getHistory({
          userId: req.auth.id,
          channel: 'app',
          limit: req.validatedQuery.limit,
        });
        return res.status(200).json({ ok: true, messages });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.delete('/history', requireAuth, async (req, res, next) => {
    try {
      const result = await aiAgentService.clearHistory({
        userId: req.auth.id,
        channel: 'app',
      });
      return res.status(200).json({ ok: true, ...result });
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/chat',
    aiJsonParser,
    requireAuth,
    validateBody(ChatBodySchema),
    async (req, res, next) => {
      try {
        const result = await aiAgentService.chat({
          actor: req.auth,
          message: req.validatedBody.message,
          channel: 'app',
          autoExecute: req.validatedBody.autoExecute,
          imageBase64: req.validatedBody.imageBase64 || null,
          ipAddress: req.ip,
        });
        return res.status(200).json({ ok: true, ...result });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.post(
    '/actions/:token/execute',
    requireAuth,
    requireAdmin,
    async (req, res, next) => {
      try {
        const result = await aiAgentService.executePendingAction(
          req.auth,
          req.params.token,
          req.ip
        );
        return res.status(200).json({ ok: true, ...result });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.post(
    '/actions/:token/cancel',
    requireAuth,
    requireAdmin,
    async (req, res, next) => {
      try {
        const result = await aiAgentService.cancelPendingAction(
          req.auth,
          req.params.token,
          req.ip
        );
        return res.status(200).json({ ok: true, ...result });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}
