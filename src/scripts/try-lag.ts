import { pbkdf2Sync } from 'node:crypto';
import { hash } from '@node-rs/argon2';

const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

async function measure(label: string, work: () => Promise<void>): Promise<void> {
  let maxDelay = 0;
  let last = performance.now();
  const timer = setInterval(() => {
    const now = performance.now();
    maxDelay = Math.max(maxDelay, now - last - 10);
    last = now;
  }, 10);

  const t0 = performance.now();
  await work();
  const total = Math.round(performance.now() - t0);

  // Let the timer fire once more, so a blocked loop shows up in the number.
  await new Promise((resolve) => setTimeout(resolve, 30));
  clearInterval(timer);

  console.log(`${label}: total ${total} ms, worst event-loop delay ${Math.round(maxDelay)} ms`);
}

async function main(): Promise<void> {
  await measure('50 argon2 hashes (async, off the main thread)', async () => {
    await Promise.all(Array.from({ length: 50 }, () => hash('password', OPTIONS)));
  });

  await measure('50 pbkdf2Sync hashes (blocking, on the main thread)', async () => {
    for (let i = 0; i < 50; i++) {
      pbkdf2Sync('password', 'salt', 100_000, 32, 'sha256');
    }
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
