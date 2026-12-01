import { QueryFailedError } from 'typeorm';
import { dataSource } from '../database/data-source';
import { User } from '../modules/users/user.entity';

function pgCode(error: unknown): string | undefined {
  if (error instanceof QueryFailedError) {
    const driverError = error.driverError as { code?: string } | undefined;
    return driverError?.code;
  }
  return undefined;
}

async function main(): Promise<void> {
  await dataSource.initialize();
  const users = dataSource.getRepository(User);
  const email = 'ada@example.com';

  await users.delete({ email });

  await users.insert({ name: 'Ada', email, passwordHash: 'not-a-real-hash' });
  console.log('first insert OK');

  try {
    await users.insert({ name: 'Ada Again', email, passwordHash: 'not-a-real-hash' });
    console.log('second insert OK (unexpected!)');
  } catch (error) {
    console.log('second insert failed, postgres code:', pgCode(error));
  } finally {
    await users.delete({ email });
    await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
