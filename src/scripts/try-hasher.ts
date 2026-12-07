import { config } from '../config';
import { Argon2PasswordHasher } from '../modules/auth/password-hasher';

async function main(): Promise<void> {
  const hasher = new Argon2PasswordHasher({
    memoryCost: config.ARGON2_MEMORY_KIB,
    timeCost: config.ARGON2_TIME_COST,
    parallelism: config.ARGON2_PARALLELISM,
  });

  const stored = await hasher.hash('s3cret-passw0rd');
  console.log('right password :', await hasher.verify(stored, 's3cret-passw0rd'));
  console.log('wrong password :', await hasher.verify(stored, 'nope'));
  console.log('empty password :', await hasher.verify(stored, ''));
  console.log('garbage hash   :', await hasher.verify('not-a-hash', 's3cret-passw0rd'));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
