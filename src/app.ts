import { randomUUID } from 'node:crypto';
import express, { Express } from 'express';
import pinoHttp from 'pino-http';
import { logger } from './logger';
import { authenticate } from './middlewares/authenticate';
import { errorHandler, notFoundHandler } from './middlewares/error-handler';
import { createAnalyticsRouter } from './modules/analytics/analytics.routes';
import { AnalyticsService } from './modules/analytics/analytics.service';
import { createAuthRouter } from './modules/auth/auth.routes';
import { AuthService } from './modules/auth/auth.service';
import { TokenService } from './modules/auth/token.service';
import { createRedirectRouter } from './modules/urls/redirect.routes';
import { RedirectService } from './modules/urls/redirect.service';
import { createUrlsRouter } from './modules/urls/urls.routes';
import { UrlsService } from './modules/urls/urls.service';

export interface AppDependencies {
  authService: AuthService;
  tokenService: TokenService;
  urlsService: UrlsService;
  redirectService: RedirectService;
  analyticsService: AnalyticsService;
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
  app.use('/api/v1/urls', createAnalyticsRouter(deps.analyticsService, requireAuth));
  app.use('/api/v1/urls', createUrlsRouter(deps.urlsService, requireAuth));

  // Order matters (first match wins): the catch-all-looking /:shortCode goes after every fixed route.
  app.use(createRedirectRouter(deps.redirectService));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
