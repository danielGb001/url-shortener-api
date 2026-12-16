import { DataSource } from 'typeorm';
import { AppDependencies } from './app';
import { config } from './config';
import { AuthService } from './modules/auth/auth.service';
import { Argon2PasswordHasher } from './modules/auth/password-hasher';
import { RefreshTokenService } from './modules/auth/refresh-token.service';
import { TokenService } from './modules/auth/token.service';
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
  return { authService, tokenService };
}
