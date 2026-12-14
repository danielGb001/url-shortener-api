import { config } from '../config';
import { dataSource } from '../database/data-source';
import { LoginSchema, RegisterSchema } from '../modules/auth/auth.schemas';
import { AuthService } from '../modules/auth/auth.service';
import { Argon2PasswordHasher } from '../modules/auth/password-hasher';
import { RefreshToken } from '../modules/auth/refresh-token.entity';
import { RefreshTokenService } from '../modules/auth/refresh-token.service';
import { TokenService } from '../modules/auth/token.service';
import { User } from '../modules/users/user.entity';

async function avgMs(runs: number, fn: () => Promise<unknown>): Promise<number> {
  let total = 0;
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    try {
      await fn();
    } catch {
      // failures are expected here
    }
    total += performance.now() - t0;
  }
  return Math.round((total / runs) * 10) / 10;
}

async function main(): Promise<void> {
  await dataSource.initialize();
  const users = dataSource.getRepository(User);
  const hasher = new Argon2PasswordHasher({
    memoryCost: config.ARGON2_MEMORY_KIB,
    timeCost: config.ARGON2_TIME_COST,
    parallelism: config.ARGON2_PARALLELISM,
  });
  const tokens = new TokenService(config.JWT_ACCESS_SECRET, config.ACCESS_TOKEN_TTL_SECONDS);
  const refreshTokens = new RefreshTokenService(dataSource, config.REFRESH_TOKEN_TTL_DAYS);
  const service = new AuthService(users, hasher, tokens, refreshTokens, config.ACCESS_TOKEN_TTL_SECONDS);

  const email = 'login-test@example.com';
  await users.delete({ email });

  try {
    const registered = await service.register(
      RegisterSchema.parse({ name: 'Login Test', email, password: 'correct-horse9' }),
    );

    const ok = await service.login(LoginSchema.parse({ email, password: 'correct-horse9' }));
    console.log('1. login ok: keys =', Object.keys(ok), '| expiresIn =', ok.expiresIn);
    console.log('   access token verifies as:', tokens.verifyAccessToken(ok.accessToken));
    console.log('   user in response has hash?', 'passwordHash' in ok.user);
    console.log('   refresh tokens stored for user:', await dataSource.getRepository(RefreshToken).countBy({ userId: registered.id }));

    const wrong = LoginSchema.parse({ email, password: 'wrong-password1' });
    const unknown = LoginSchema.parse({ email: 'nobody@example.com', password: 'wrong-password1' });

    for (const [label, input] of [['2. wrong password', wrong], ['3. unknown email ', unknown]] as const) {
      try {
        await service.login(input);
      } catch (error) {
        const e = error as { name: string; statusCode: number; message: string };
        console.log(`${label} ->`, e.name, e.statusCode, e.message);
      }
    }

    await service.login(unknown).catch(() => undefined); // warm up the dummy hash

    const naive = async (e: string, p: string): Promise<void> => {
      const user = await users.findOneBy({ email: e });
      if (!user) throw new Error('invalid');
      if (!(await hasher.verify(user.passwordHash, p))) throw new Error('invalid');
    };

    console.log('\naverage over 40 tries:');
    console.log('  service, known email, wrong password :', await avgMs(40, () => service.login(wrong)), 'ms');
    console.log('  service, UNKNOWN email               :', await avgMs(40, () => service.login(unknown)), 'ms');
    console.log('  naive,   UNKNOWN email (returns early):', await avgMs(40, () => naive(unknown.email, unknown.password)), 'ms');
  } finally {
    await users.delete({ email });
    await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
