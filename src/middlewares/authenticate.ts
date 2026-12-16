import { RequestHandler } from 'express';
import { ForbiddenError, UnauthorizedError } from '../exceptions/app-errors';
import { TokenService } from '../modules/auth/token.service';
import { UserRole } from '../modules/users/user.entity';

export const authenticate =
  (tokens: TokenService): RequestHandler =>
  (req, _res, next) => {
    const [scheme, token] = req.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) {
      next(new UnauthorizedError());
      return;
    }
    const claims = tokens.verifyAccessToken(token);
    if (!claims) {
      next(new UnauthorizedError());
      return;
    }
    req.user = { id: claims.sub, role: claims.role };
    next();
  };

export const requireRole =
  (...roles: UserRole[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) {
      next(new UnauthorizedError());
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new ForbiddenError());
      return;
    }
    next();
  };
