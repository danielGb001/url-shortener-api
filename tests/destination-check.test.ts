import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertPublicDestination } from '../src/modules/urls/destination-check';

// IP addresses instead of names, so these tests need no internet.
for (const host of ['127.0.0.1', '10.0.0.5', '192.168.1.1', '169.254.169.254', '[::1]']) {
  test(`rejects the private address ${host}`, async () => {
    await assert.rejects(assertPublicDestination(`http://${host}/`), { code: 'DESTINATION_NOT_ALLOWED' });
  });
}

test('accepts a public address', async () => {
  await assert.doesNotReject(assertPublicDestination('https://8.8.8.8/'));
});
