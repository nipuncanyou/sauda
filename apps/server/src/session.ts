import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newRoomCode = (): string =>
  Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
export const newSessionId = (): string => randomBytes(12).toString('base64url');

export interface Claims { code: string; sid: string; issuedAt: number }

/** Tokens name a session, never a player id, so nothing about the device can be read out of one. */
export class Sessions {
  constructor(private readonly secret: string, private readonly ttl: number) {}

  private mac(purpose: string, text: string): Buffer {
    return createHmac('sha256', this.secret).update(`${purpose}\n${text}`).digest();
  }

  issue(code: string, sid: string, now = Date.now()): string {
    const body = `${code}.${sid}.${now.toString(36)}`;
    return `${body}.${this.mac('session', body).toString('base64url')}`;
  }

  verify(token: unknown, now = Date.now()): Claims | null {
    if (typeof token !== 'string' || token.length > 512) return null;
    const cut = token.lastIndexOf('.');
    if (cut < 0) return null;
    const given = Buffer.from(token.slice(cut + 1), 'base64url');
    const wanted = this.mac('session', token.slice(0, cut));
    if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null;
    const [code, sid, at] = token.slice(0, cut).split('.');
    const issuedAt = parseInt(at ?? '', 36);
    if (!code || !sid || !(now < issuedAt + this.ttl)) return null;
    return { code, sid, issuedAt };
  }

  /** The same for both players and in every room, and says nothing about either id. */
  pairKey(a: string, b: string): string {
    return this.mac('pair', [a, b].sort().join('\n')).toString('base64url').slice(0, 22);
  }
}
