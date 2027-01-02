import './test-env';
import assert from 'node:assert/strict';
import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createClient } from 'redis';
import { createApp } from '../../src/app';
import { buildContainer } from '../../src/container';
import { dataSource } from '../../src/database/data-source';

let server: Server;
let base: string;

before(async () => {
  await dataSource.initialize();
  await dataSource.runMigrations();
  // Safety check: the next lines delete data.
  assert.match(String(dataSource.driver.database), /_test$/);
  await dataSource.query('TRUNCATE users CASCADE');
  const redis = createClient({ url: process.env.REDIS_URL });
  await redis.connect();
  await redis.flushDb();
  await redis.close();

  server = createApp(buildContainer(dataSource)).listen(0); // 0 = any free port
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  server.close();
  await dataSource.destroy();
});

async function post(path: string, body: object, token?: string) {
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

async function signUp(email: string): Promise<string> {
  const password = 'correct-horse9';
  await post('/api/v1/auth/register', { name: 'Test', email, password });
  return (await post('/api/v1/auth/login', { email, password })).body.data.accessToken;
}

test('a new link redirects to its destination', async () => {
  const token = await signUp('a@example.com');
  const created = await post('/api/v1/urls', { originalUrl: 'https://8.8.8.8/page', customAlias: 'my-link' }, token);
  assert.equal(created.status, 201);

  const res = await fetch(`${base}/my-link`, { redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), 'https://8.8.8.8/page');
});

test("one user cannot read another user's link", async () => {
  const owner = await signUp('owner@example.com');
  const stranger = await signUp('stranger@example.com');
  const created = await post('/api/v1/urls', { originalUrl: 'https://8.8.8.8/private' }, owner);

  const res = await fetch(`${base}/api/v1/urls/${created.body.data.id}`, {
    headers: { Authorization: `Bearer ${stranger}` },
  });
  assert.equal(res.status, 404);
});
