import { config } from '../config';
import { TokenService } from '../modules/auth/token.service';

const encode = (value: object): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

async function main(): Promise<void> {
  const tokens = new TokenService(config.JWT_ACCESS_SECRET, config.ACCESS_TOKEN_TTL_SECONDS);
  const token = tokens.signAccessToken({ sub: 'user-1', role: 'user' });

  console.log('1. valid token        ->', tokens.verifyAccessToken(token));

  const other = new TokenService('x'.repeat(40), 900);
  console.log('2. wrong secret       ->', other.verifyAccessToken(token));

  const exp = Math.floor(Date.now() / 1000) + 900;
  const noneToken = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ sub: 'user-1', role: 'admin', exp })}.`;
  console.log('3. alg:none forgery   ->', tokens.verifyAccessToken(noneToken));

  const short = new TokenService(config.JWT_ACCESS_SECRET, 1);
  const shortToken = short.signAccessToken({ sub: 'user-1', role: 'user' });
  await new Promise((resolve) => setTimeout(resolve, 2100));
  console.log('4. expired token      ->', short.verifyAccessToken(shortToken));

  console.log('5. garbage            ->', tokens.verifyAccessToken('not.a.token'));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
