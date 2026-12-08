import jwt from 'jsonwebtoken';
import { UserRole } from '../users/user.entity';

export interface AccessTokenClaims {
  sub: string;
  role: UserRole;
}

export class TokenService {
  constructor(
    private readonly secret: string,
    private readonly accessTtlSeconds: number,
  ) {}

  signAccessToken(claims: AccessTokenClaims): string {
    return jwt.sign({ role: claims.role }, this.secret, {
      algorithm: 'HS256',
      subject: claims.sub,
      expiresIn: this.accessTtlSeconds,
    });
  }

  verifyAccessToken(token: string): AccessTokenClaims | null {
    try {
      // Pin the algorithm: never let the token's own header choose it.
      const payload = jwt.verify(token, this.secret, { algorithms: ['HS256'] });
      if (typeof payload === 'string' || typeof payload.sub !== 'string') return null;
      const role = payload['role'];
      if (role !== 'user' && role !== 'admin') return null;
      return { sub: payload.sub, role };
    } catch {
      return null;
    }
  }
}
