import { config } from '../config';
import { dataSource } from '../database/data-source';
import { RegisterSchema } from '../modules/auth/auth.schemas';
import { AuthService } from '../modules/auth/auth.service';
import { Argon2PasswordHasher } from '../modules/auth/password-hasher';
import { User } from '../modules/users/user.entity';

async function main(): Promise<void> {
  await dataSource.initialize();
  const users = dataSource.getRepository(User);
  const service = new AuthService(
    users,
    new Argon2PasswordHasher({
      memoryCost: config.ARGON2_MEMORY_KIB,
      timeCost: config.ARGON2_TIME_COST,
      parallelism: config.ARGON2_PARALLELISM,
    }),
  );

  const email = 'grace@example.com';
  await users.delete({ email });

  try {
    const good = RegisterSchema.parse({ name: ' Grace ', email: '  GRACE@Example.com ', password: 'hopper1906x' });
    console.log('normalised input:', { name: good.name, email: good.email });

    const created = await service.register(good);
    console.log('registered:', created);
    console.log('response has a hash?', 'passwordHash' in created);

    try {
      await service.register(good);
    } catch (error) {
      const e = error as { name: string; statusCode: number; message: string };
      console.log('duplicate ->', e.name, e.statusCode, e.message);
    }

    const weak = RegisterSchema.safeParse({ name: 'X', email: 'not-an-email', password: 'short' });
    if (!weak.success) {
      for (const issue of weak.error.issues) {
        console.log('weak input ->', issue.path.join('.'), ':', issue.message);
      }
    }

    const row = await users.findOneByOrFail({ email });
    console.log('stored hash starts with:', row.passwordHash.slice(0, 30) + '...');
    console.log('stored value contains the password?', row.passwordHash.includes('hopper1906x'));
  } finally {
    await users.delete({ email });
    await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
