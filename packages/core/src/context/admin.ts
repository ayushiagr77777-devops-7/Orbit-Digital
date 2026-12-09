import { createHash, timingSafeEqual } from 'node:crypto';
import { forbidden } from '../errors';

/**
 * Constant-time token check. Both values are hashed first so they always have
 * the same length, and the comparison time reveals nothing about the token.
 * An empty configured token never matches anything.
 */
export function isValidAdminToken(provided: string | undefined, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

export function requireAdmin(ctx: { isAdmin: boolean }): void {
  if (!ctx.isAdmin) throw forbidden();
}
