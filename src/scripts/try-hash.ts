import { hash, verify } from '@node-rs/argon2';

const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

async function main(): Promise<void> {
  const password = 'correct horse battery staple';

  const t0 = performance.now();
  const hash1 = await hash(password, OPTIONS);
  const ms = Math.round(performance.now() - t0);

  const hash2 = await hash(password, OPTIONS);

  console.log('hash 1:', hash1);
  console.log('hash 2:', hash2);
  console.log('same hash twice?', hash1 === hash2);
  console.log('one hash took', ms, 'ms');
  console.log('verify right password:', await verify(hash1, password));
  console.log('verify wrong password:', await verify(hash1, 'wrong'));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
