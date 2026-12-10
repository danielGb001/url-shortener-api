import { IsNull } from 'typeorm';
import { config } from '../config';
import { dataSource } from '../database/data-source';
import { RefreshToken } from '../modules/auth/refresh-token.entity';
import { RefreshTokenService, hashToken } from '../modules/auth/refresh-token.service';
import { User } from '../modules/users/user.entity';

async function attempt(label: string, run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
    console.log(`${label}: OK`);
  } catch (error) {
    const e = error as { name: string; statusCode?: number };
    console.log(`${label}: FAILED -> ${e.name} ${e.statusCode ?? ''}`);
  }
}

async function main(): Promise<void> {
  await dataSource.initialize();
  const users = dataSource.getRepository(User);
  const tokens = dataSource.getRepository(RefreshToken);
  const service = new RefreshTokenService(dataSource, config.REFRESH_TOKEN_TTL_DAYS);

  const email = 'refresh-test@example.com';
  await users.delete({ email });
  const user = await users.save(users.create({ name: 'Refresh Test', email, passwordHash: 'x' }));

  try {
    const t1 = await service.issue(user.id);
    const row = await tokens.findOneByOrFail({ familyId: t1.familyId });
    console.log('stored hash length:', row.tokenHash.length, '| stored equals token?', row.tokenHash === t1.token);
    console.log('stored equals sha256(token)?', row.tokenHash === hashToken(t1.token));

    const t2 = await service.rotate(t1.token);
    console.log('1. rotated: same family?', t2.familyId === t1.familyId, '| new token differs?', t2.token !== t1.token);

    const t3 = await service.rotate(t2.token);
    console.log('2. rotated again: family size now', await tokens.countBy({ familyId: t1.familyId }));

    await attempt('3. replay OLD token t1 (reuse)', () => service.rotate(t1.token));
    await attempt('4. legit latest token t3 after reuse', () => service.rotate(t3.token));
    await attempt('5. unknown token', () => service.rotate('not-a-real-token'));

    const expiring = await service.issue(user.id);
    await tokens.update({ tokenHash: hashToken(expiring.token) }, { expiresAt: new Date(Date.now() - 1000) });
    await attempt('6. expired token', () => service.rotate(expiring.token));

    const racer = await service.issue(user.id);
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => service.rotate(racer.token)));
    const wins = results.filter((r) => r.status === 'fulfilled').length;
    const active = await tokens.countBy({ familyId: racer.familyId, revokedAt: IsNull() });
    console.log('7. five parallel refreshes with one token -> successes:', wins, '| active tokens left in family:', active);
  } finally {
    await users.delete({ id: user.id });
    await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
