import { randomUUID } from 'node:crypto';
import express, { Express } from 'express';
import pinoHttp from 'pino-http';
import { logger } from './logger';
import { authenticate, requireRole } from './middlewares/authenticate';
import { errorHandler, notFoundHandler } from './middlewares/error-handler';
import { createAuthRouter } from './modules/auth/auth.routes';
import { AuthService } from './modules/auth/auth.service';
import { TokenService } from './modules/auth/token.service';
import { createUrlsRouter } from './modules/urls/urls.routes';
import { UrlsService } from './modules/urls/urls.service';

export interface AppDependencies {
  authService: AuthService;
  tokenService: TokenService;
  urlsService: UrlsService;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();
  const requireAuth = authenticate(deps.tokenService);

  app.disable('x-powered-by');

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id = typeof incoming === 'string' && incoming ? incoming : randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
    }),
  );
  app.use(express.json({ limit: '10kb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/v1/auth', createAuthRouter(deps.authService, requireAuth));
  app.use('/api/v1/urls', createUrlsRouter(deps.urlsService, requireAuth));

  // Temporary route for the 401 vs 403 experiment. We remove it later.
  app.get('/api/v1/admin/ping', requireAuth, requireRole('admin'), (_req, res) => {
    res.json({ success: true, data: { message: 'pong, admin' } });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
