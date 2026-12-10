import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { InvalidRefreshTokenError } from '../../exceptions/app-errors';
import { RefreshToken } from './refresh-token.entity';

export interface IssuedRefreshToken {
  token: string;
  userId: string;
  familyId: string;
  expiresAt: Date;
}

export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

export class RefreshTokenService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly ttlDays: number,
  ) {}

  async issue(
    userId: string,
    familyId: string = randomUUID(),
    manager: EntityManager = this.dataSource.manager,
  ): Promise<IssuedRefreshToken> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + this.ttlDays * 24 * 60 * 60 * 1000);
    await manager.insert(RefreshToken, {
      userId,
      familyId,
      tokenHash: hashToken(token),
      expiresAt,
    });
    return { token, userId, familyId, expiresAt };
  }

  async rotate(presented: string): Promise<IssuedRefreshToken> {
    const repo = this.dataSource.getRepository(RefreshToken);
    const existing = await repo.findOneBy({ tokenHash: hashToken(presented) });
    if (!existing) throw new InvalidRefreshTokenError();

    // An already-used token is being replayed: assume theft, burn the whole family.
    if (existing.revokedAt !== null) {
      await this.revokeFamily(existing.familyId);
      throw new InvalidRefreshTokenError();
    }
    if (existing.expiresAt.getTime() <= Date.now()) {
      throw new InvalidRefreshTokenError();
    }

    // Atomic: only one caller can flip this row from "not revoked" to "revoked".
    const rotated = await this.dataSource.transaction(async (manager) => {
      const result = await manager.update(
        RefreshToken,
        { id: existing.id, revokedAt: IsNull() },
        { revokedAt: new Date() },
      );
      if (result.affected !== 1) return null;
      return this.issue(existing.userId, existing.familyId, manager);
    });

    if (!rotated) {
      await this.revokeFamily(existing.familyId);
      throw new InvalidRefreshTokenError();
    }
    return rotated;
  }

  async revokeFamily(familyId: string): Promise<void> {
    await this.dataSource
      .getRepository(RefreshToken)
      .update({ familyId, revokedAt: IsNull() }, { revokedAt: new Date() });
  }
}
