import { Request, RequestHandler, Router } from 'express';
import { z } from 'zod';
import { UnauthorizedError } from '../../exceptions/app-errors';
import { AnalyticsService } from './analytics.service';

const IdSchema = z.string().uuid();
const DaysSchema = z.coerce.number().int().min(1).max(90).default(30);

const userIdOf = (req: Request): string => {
  if (!req.user) throw new UnauthorizedError();
  return req.user.id;
};

export function createAnalyticsRouter(service: AnalyticsService, requireAuth: RequestHandler): Router {
  const router = Router();

  router.get('/:id/stats', requireAuth, async (req, res) => {
    const id = IdSchema.parse(req.params['id']);
    const days = DaysSchema.parse(req.query['days']);
    const stats = await service.forLink(userIdOf(req), id, days);
    res.json({ success: true, data: stats });
  });

  return router;
}
