import { QueryFailedError } from 'typeorm';
import { dataSource } from '../database/data-source';

const ATTEMPTS = 20;
const CODE = 'abc123';

function pgCode(error: unknown): string | undefined {
  if (error instanceof QueryFailedError) {
    const driverError = error.driverError as { code?: string } | undefined;
    return driverError?.code;
  }
  return undefined;
}

type Outcome = 'inserted' | 'saw-taken' | 'duplicate-error';

// NOTE: table names cannot be passed as $1 parameters, so we only ever
// interpolate the two constant names below, never user input.
async function checkThenInsert(table: string): Promise<Outcome> {
  const rows = await dataSource.query(`SELECT 1 FROM ${table} WHERE code = $1`, [CODE]);
  if (rows.length > 0) return 'saw-taken';

  // Real code does some work here (validation, logging...), so the gap is real.
  await new Promise((resolve) => setTimeout(resolve, 20));

  try {
    await dataSource.query(`INSERT INTO ${table} (code) VALUES ($1)`, [CODE]);
    return 'inserted';
  } catch (error) {
    if (pgCode(error) === '23505') return 'duplicate-error';
    throw error;
  }
}

async function run(table: string): Promise<void> {
  const outcomes = await Promise.all(
    Array.from({ length: ATTEMPTS }, () => checkThenInsert(table)),
  );
  const tally: Record<string, number> = {};
  for (const outcome of outcomes) {
    tally[outcome] = (tally[outcome] ?? 0) + 1;
  }
  const result = await dataSource.query(`SELECT count(*) FROM ${table}`);
  console.log(`${table}: outcomes`, tally, '| rows stored:', result[0].count);
}

async function main(): Promise<void> {
  await dataSource.initialize();
  try {
    await dataSource.query('DROP TABLE IF EXISTS race_plain, race_unique');
    await dataSource.query('CREATE TABLE race_plain (code text NOT NULL)');
    await dataSource.query('CREATE TABLE race_unique (code text NOT NULL UNIQUE)');

    await run('race_plain');
    await run('race_unique');
  } finally {
    await dataSource.query('DROP TABLE IF EXISTS race_plain, race_unique');
    await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
