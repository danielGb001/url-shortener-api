import { DataSource } from 'typeorm';
import { AppDependencies } from './app';
import { RedisCacheStore, createRedisClient } from './cache/redis';
import { config } from './config';
import { logger } from './logger';
import { createRateLimiter } from './middlewares/rate-limit';
import { AnalyticsService } from './modules/analytics/analytics.service';
import { ClickWorker } from './modules/analytics/click-worker';
import { RedisClickStream } from './modules/analytics/click-stream';
import { AuthService } from './modules/auth/auth.service';
import { Argon2PasswordHasher } from './modules/auth/password-hasher';
import { RefreshTokenService } from './modules/auth/refresh-token.service';
import { TokenService } from './modules/auth/token.service';
import { LinkCache } from './modules/urls/link-cache';
import { RedirectService } from './modules/urls/redirect.service';
import { generateShortCode } from './modules/urls/short-code';
import { Url } from './modules/urls/url.entity';
import { UrlsService } from './modules/urls/urls.service';
import { User } from './modules/users/user.entity';

// The composition root: the one place where real dependencies are wired together.
export function buildContainer(dataSource: DataSource): AppDependencies {
  const hasher = new Argon2PasswordHasher({
    memoryCost: config.ARGON2_MEMORY_KIB,
    timeCost: config.ARGON2_TIME_COST,
    parallelism: config.ARGON2_PARALLELISM,
  });
  const tokenService = new TokenService(config.JWT_ACCESS_SECRET, config.ACCESS_TOKEN_TTL_SECONDS);
  const refreshTokens = new RefreshTokenService(dataSource, config.REFRESH_TOKEN_TTL_DAYS);
  const authService = new AuthService(
    dataSource.getRepository(User),
    hasher,
    tokenService,
    refreshTokens,
    config.ACCESS_TOKEN_TTL_SECONDS,
  );

  // Redis: connect in the background. The app starts and works even if Redis is down.
  const redis = createRedisClient(config.REDIS_URL);
  redis.connect().catch((error: unknown) => {
    logger.warn({ reason: error instanceof Error ? error.message : 'unknown' }, 'redis connect failed');
  });
  const linkCache = new LinkCache(new RedisCacheStore(redis));

  const urlRepo = dataSource.getRepository(Url);
  // The public base URL becomes a config setting in the deployment stage.
  const urlsService = new UrlsService(
    urlRepo,
    () => generateShortCode(),
    `http://localhost:${config.PORT}`,
    linkCache,
    config.LINK_QUOTA,
  );
  const redirectService = new RedirectService(urlRepo, linkCache, new RedisClickStream(redis));
  const analyticsService = new AnalyticsService(urlRepo, dataSource);

  // The batch worker runs inside this process (modular monolith). Stage 18 adds a clean shutdown for it.
  new ClickWorker(redis, dataSource).start();

  return { authService, tokenService, urlsService, redirectService, analyticsService, rateLimit: createRateLimiter(redis) };
}
