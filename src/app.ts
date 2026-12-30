import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { Express } from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { config } from './config';
import { logger } from './logger';
import { authenticate } from './middlewares/authenticate';
import { errorHandler, notFoundHandler } from './middlewares/error-handler';
import { RateLimiter } from './middlewares/rate-limit';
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
  rateLimit: RateLimiter;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();
  const requireAuth = authenticate(deps.tokenService);

  app.disable('x-powered-by');
  // How many reverse proxies to believe about the client's IP. 0 locally.
  app.set('trust proxy', config.TRUST_PROXY);
  app.use(helmet());

  app.use(
    pinoHttp({
      logger,
      // Log only what we need: no headers, no IP address, no query string.
      serializers: {
        req: (req: { id: unknown; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          path: req.url.split('?')[0],
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id = typeof incoming === 'string' && incoming ? incoming : randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
    }),
  );
  app.use('/api', cors({ origin: config.CORS_ORIGINS }));

  // Limits run before body parsing, so a blocked request costs almost nothing.
  app.post('/api/v1/auth/login', deps.rateLimit('login', 10, 60));
  app.post('/api/v1/auth/register', deps.rateLimit('register', 10, 900));

  app.use(express.json({ limit: '10kb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/v1/auth', createAuthRouter(deps.authService, requireAuth));
  app.use('/api/v1/urls', createAnalyticsRouter(deps.analyticsService, requireAuth));
  app.use('/api/v1/urls', createUrlsRouter(deps.urlsService, requireAuth));

  // Order matters (first match wins): the catch-all-looking /:shortCode goes after every fixed route.
  app.get('/:shortCode', deps.rateLimit('redirect', 100, 60));
  app.use(createRedirectRouter(deps.redirectService));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
