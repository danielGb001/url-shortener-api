import { lookup } from 'node:dns/promises';
import { BlockList } from 'node:net';
import { DestinationNotAllowedError } from '../../exceptions/app-errors';

const blocked = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3],
] as const) blocked.addSubnet(network, prefix, 'ipv4');
for (const [network, prefix] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10]] as const) {
  blocked.addSubnet(network, prefix, 'ipv6');
}

// Checked when the link is saved. DNS can change later, so this narrows the gap but does not close it.
export async function assertPublicDestination(destination: string): Promise<void> {
  const host = new URL(destination).hostname.replace(/^\[|\]$/g, '');
  const addresses = await lookup(host, { all: true }).catch(() => []);
  const unsafe = addresses.some((a) => blocked.check(a.address, a.family === 6 ? 'ipv6' : 'ipv4'));
  if (addresses.length === 0 || unsafe) throw new DestinationNotAllowedError();
}
