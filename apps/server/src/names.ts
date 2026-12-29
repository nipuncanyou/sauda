import { JoinRequest } from '@sauda/contracts';

// Control characters, zero-width space, and the marks that flip text direction. Joiners stay: Hindi needs them.
const HIDDEN = /[\p{Cc}\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/gu;

export const cleanName = (name: string): string =>
  name.replace(/<[^>]*>/g, '').replace(/[<>]/g, '').replace(HIDDEN, ' ').replace(/\s+/g, ' ').trim();

export function parseJoin(body: unknown): JoinRequest | null {
  const first = JoinRequest.safeParse(body);
  if (!first.success) return null;
  const again = JoinRequest.safeParse({ ...first.data, name: cleanName(first.data.name) });
  // A name of nothing but joiners would be invisible.
  return again.success && /[^\u200C\u200D\s]/.test(again.data.name) ? again.data : null;
}
