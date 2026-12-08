import { createHmac, timingSafeEqual } from 'node:crypto';

const encode = (input: string): string => Buffer.from(input).toString('base64url');
const decode = (input: string): string => Buffer.from(input, 'base64url').toString('utf8');

function sign(payload: Record<string, unknown>, secret: string): string {
  const header = encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = encode(JSON.stringify(payload));
  const signature = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

function verify(token: string, secret: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts as [string, string, string];

  const expected = createHmac('sha256', secret).update(`${header}.${body}`).digest();
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  const payload = JSON.parse(decode(body)) as Record<string, unknown>;
  const exp = payload['exp'];
  if (typeof exp === 'number' && exp < Date.now() / 1000) return null;
  return payload;
}

const SECRET = 'demo-secret-do-not-use-in-real-life';
const now = Math.floor(Date.now() / 1000);

const token = sign({ sub: 'user-1', role: 'user', exp: now + 900 }, SECRET);
console.log('token:', token, '\n');

const [h, p] = token.split('.') as [string, string, string];
console.log('header  (readable by anyone):', decode(h));
console.log('payload (readable by anyone):', decode(p), '\n');

console.log('1. right secret       ->', verify(token, SECRET));
console.log('2. wrong secret       ->', verify(token, 'some-other-secret'));

const forgedPayload = encode(JSON.stringify({ sub: 'user-1', role: 'admin', exp: now + 900 }));
const sig = token.split('.')[2] as string;
console.log('3. role edited to admin, old signature ->', verify(`${h}.${forgedPayload}.${sig}`, SECRET));

const expired = sign({ sub: 'user-1', role: 'user', exp: now - 10 }, SECRET);
console.log('4. expired token      ->', verify(expired, SECRET));
