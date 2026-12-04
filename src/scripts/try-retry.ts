import { dataSource } from '../database/data-source';
import { createUrl } from '../modules/urls/create-url';
import { generateShortCode } from '../modules/urls/short-code';
import { Url } from '../modules/urls/url.entity';
import { User } from '../modules/users/user.entity';

function sequence(codes: string[]): () => string {
  let i = 0;
  return () => codes[Math.min(i++, codes.length - 1)] ?? 'fallback';
}

async function attempt(label: string, run: () => Promise<unknown>): Promise<void> {
  try {
    const result = (await run()) as Url;
    console.log(`${label}: OK, code =`, result.shortCode, `(custom: ${result.isCustom})`);
  } catch (error) {
    const e = error as { name?: string; statusCode?: number; message: string };
    console.log(`${label}: FAILED ->`, e.name, e.statusCode ?? '', e.message);
  }
}

async function main(): Promise<void> {
  await dataSource.initialize();
  const users = dataSource.getRepository(User);
  const urls = dataSource.getRepository(Url);
  const email = 'race-test@example.com';

  await users.delete({ email });
  const user = await users.save(
    users.create({ name: 'Race Test', email, passwordHash: 'x' }),
  );
  const base = { userId: user.id, originalUrl: 'https://example.com/page' };

  try {
    await attempt('1 seed', () => createUrl(urls, base, () => 'taken01'));

    let tries = 0;
    await attempt('2 collide twice, then fresh', () =>
      createUrl(urls, base, sequence(['taken01', 'taken01', 'fresh01']), () => tries++),
    );
    console.log('   generator was called', tries, 'times');

    let tries3 = 0;
    await attempt('3 always collides', () =>
      createUrl(urls, base, () => 'taken01', () => tries3++),
    );
    console.log('   generator was called', tries3, 'times');

    let tries4 = 0;
    await attempt('4 custom alias taken', () =>
      createUrl(urls, { ...base, customAlias: 'taken01' }, generateShortCode, () => tries4++),
    );
    console.log('   generator was called', tries4, 'times');

    await attempt('5 real random code', () => createUrl(urls, base, generateShortCode));
  } finally {
    await users.delete({ id: user.id });
    await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
