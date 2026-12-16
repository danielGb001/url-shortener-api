import { RequestHandler, Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../../middlewares/validate';
import { LoginSchema, RegisterSchema } from './auth.schemas';
import { AuthService } from './auth.service';

const RefreshSchema = z.object({ refreshToken: z.string().min(1).max(512) });

export function createAuthRouter(
  authService: AuthService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();

  router.post('/register', validateBody(RegisterSchema), async (req, res) => {
    const user = await authService.register(req.body);
    res.status(201).json({ success: true, data: { user } });
  });

  router.post('/login', validateBody(LoginSchema), async (req, res) => {
    const result = await authService.login(req.body);
    res.json({ success: true, data: result });
  });

  router.post('/refresh', validateBody(RefreshSchema), async (req, res) => {
    const result = await authService.refresh(req.body.refreshToken);
    res.json({ success: true, data: result });
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ success: true, data: { user: req.user } });
  });

  return router;
}
