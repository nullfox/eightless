// D8: an optional bearer token for protected procedures. Off until set; loopback (Python, the
// scripts, fs-token over SSH) is always allowed.
import { createHash, timingSafeEqual } from 'node:crypto';

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function isLoopback(remoteAddress: string | undefined): boolean {
  return remoteAddress !== undefined && LOOPBACK.has(remoteAddress);
}

export function isAuthorized(request: {
  tokenHash: string | null;
  authorization: string | undefined;
  remoteAddress: string | undefined;
}): boolean {
  if (request.tokenHash === null || isLoopback(request.remoteAddress)) return true;
  const match = /^Bearer (.+)$/.exec(request.authorization ?? '');
  const token = match?.[1];
  if (token === undefined) return false;
  // Both sides are fixed-length hex digests, so timingSafeEqual never sees different lengths.
  return timingSafeEqual(
    Buffer.from(hashToken(token), 'hex'),
    Buffer.from(request.tokenHash, 'hex'),
  );
}
