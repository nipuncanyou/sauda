import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { CARDS, type PlayerAction } from '@sauda/contracts';
import { autoplay, begin, bySeat, Client, dice, post, serve, sleep, stopAll, table, until } from './helper.js';

afterEach(stopAll);

async function started(names: string[], options: Parameters<typeof serve>[0] = {}) {
  const { url, server } = await serve({ newSeed: () => 'wire', ...options });
  const clients = await table(url, names);
  await begin(clients);
  return { url, server, clients, seats: bySeat(clients) };
}

describe('intents', () => {
  test('the seat on the wire is ignored', async () => {
    const { seats: [first, second] } = await started(['Asha', 'Bilal']);
    expect(await second!.ask({ type: 'draw', seat: 0 })).toMatchObject({ type: 'reject', code: 'notYourTurn' });
    expect(await first!.ask({ type: 'draw', seat: 1 })).toMatchObject({ type: 'ack' });
    await until('the draw', () => first!.view!.hand.length === 7);
  });

  test('a repeated intent applies once and gets the same answer, on a new socket too', async () => {
    const { seats: [first] } = await started(['Asha', 'Bilal']);
    const draw: PlayerAction = { type: 'draw', seat: 0 };
    expect(await first!.ask(draw, 7)).toMatchObject({ type: 'ack', clientSeq: 7 });
    expect(await first!.ask(draw, 7)).toMatchObject({ type: 'ack', clientSeq: 7 });
    first!.socket.disconnect();
    await sleep(30);
    await first!.connect();
    expect(await first!.ask(draw, 7)).toMatchObject({ type: 'ack', clientSeq: 7 });
    expect(first!.view!.hand).toHaveLength(7);
    // The same number for a different move is a client bug, and is said out loud.
    expect(await first!.ask({ type: 'endTurn', seat: 0 }, 7)).toMatchObject({ code: 'noChange', detail: 'clientSeqUsed' });
    expect(first!.view!.turn.seat).toBe(0);
  });

  test('five malformed messages end the socket, and the player can come back', async () => {
    const { seats: [first, second] } = await started(['Asha', 'Bilal']);
    const junk = [null, 'draw', { type: 'intent' }, { type: 'intent', clientSeq: 1, action: { type: 'bank', seat: 0, card: 'no-such-card' } }, 42];
    junk.slice(0, 4).forEach((x) => first!.socket.emit('intent', x));
    await sleep(50);
    expect(first!.closed).toEqual([]);
    first!.socket.emit('intent', junk[4]);
    await until('the door', () => first!.closed.length === 1);
    expect(first!.errors).toEqual(Array(5).fill('badRequest'));
    await until('the table to see it', () => !second!.view!.players[0]!.connected);
    await first!.connect();
    expect(await first!.ask({ type: 'draw', seat: 0 })).toMatchObject({ type: 'ack' });
  });

  test('naming cards you do not hold counts, playing out of turn does not', async () => {
    const { seats: [first, second] } = await started(['Asha', 'Bilal']);
    for (let i = 0; i < 8; i++) expect(await second!.ask({ type: 'draw', seat: 0 })).toMatchObject({ code: 'notYourTurn' });
    expect(second!.closed).toEqual([]);
    await first!.ask({ type: 'draw', seat: 0 });
    const theirs = second!.view!.hand[0]!;
    for (let i = 0; i < 5; i++) first!.send({ type: 'bank', seat: 0, card: theirs });
    await until('the door', () => first!.closed.length === 1);
  });

  test('30 intents in a second: 20 are answered, the rest are refused once', async () => {
    const { seats: [, second] } = await started(['Asha', 'Bilal']);
    await sleep(1000);
    for (let i = 0; i < 30; i++) second!.send({ type: 'draw', seat: 0 });
    await until('the answers and the refusal', () => second!.replies.length >= 20 && second!.errors.length >= 1);
    await sleep(200); // room for a 21st answer to show itself
    expect(second!.replies).toHaveLength(20);
    expect(second!.errors).toEqual(['tooManyRequests']);
    await sleep(1000);
    expect(await second!.ask({ type: 'draw', seat: 0 })).toMatchObject({ code: 'notYourTurn' });
  });

  test('a message over 4 KB is refused unless it is a payment', async () => {
    const { seats: [first] } = await started(['Asha', 'Bilal']);
    first!.socket.emit('intent', { type: 'intent', clientSeq: 1, action: { type: 'draw', seat: 0 }, pad: 'x'.repeat(5000) });
    await until('the refusal', () => first!.errors.length === 1);
    expect(first!.errors).toEqual(['badRequest']);
    const cards = Object.keys(CARDS); // three whole decks, more than any player can own
    expect(JSON.stringify(cards).length).toBeGreaterThan(4096);
    expect(await first!.ask({ type: 'pay', seat: 0, cards })).toMatchObject({ code: 'wrongPhase' });
  });

  test('a payload over 8 KB ends the socket and touches nothing', async () => {
    const { seats: [first, second] } = await started(['Asha', 'Bilal']);
    first!.socket.emit('intent', { type: 'intent', clientSeq: 1, action: { type: 'draw', seat: 0 }, pad: 'x'.repeat(9000) });
    await until('the door', () => first!.closed.length === 1);
    expect(second!.view!.phase).toBe('awaitDraw');
  });
});

describe('sessions', () => {
  test('two sockets on one session: the newer wins and the older is told', async () => {
    const { url, seats: [first, second] } = await started(['Asha', 'Bilal']);
    const again = new Client(url, first!.name, first!.playerId);
    Object.assign(again, { code: first!.code, token: first!.token });
    await again.connect();
    await until('the older to close', () => first!.closed.length === 1);
    expect(first!.errors).toEqual(['openedElsewhere']);
    expect(await again.ask({ type: 'draw', seat: 0 })).toMatchObject({ type: 'ack' });
    expect(second!.room!.members.every((m) => m.connected)).toBe(true);
    // The swap was not an absence, so the table never heard of one.
    expect(second!.updates.flatMap((u) => u.events).some((e) => e.type === 'connection')).toBe(false);
  });

  test('resume sends what was missed, or the view alone when that makes no sense', async () => {
    const { seats: [first, second] } = await started(['Asha', 'Bilal'], { maxTail: 5 });
    const seq = second!.lastSeq;
    await first!.ask({ type: 'draw', seat: 0 });
    await until('the draw', () => second!.lastSeq > seq);
    const resume = async (lastSeq: number) => {
      const from = second!.updates.length;
      second!.socket.emit('intent', { type: 'resume', token: second!.token, lastSeq });
      await until('the resume', () => second!.updates.length > from);
      return second!.updates.at(-1)!;
    };
    const tail = await resume(seq);
    expect(tail.events).toHaveLength(1);
    expect(tail.events[0]).toMatchObject({ type: 'drew', count: 2, cards: [] });
    expect((await resume(999)).events).toEqual([]);
    expect((await resume(second!.lastSeq)).events).toEqual([]);
    second!.socket.emit('intent', { type: 'resume', token: first!.token, lastSeq: -1 });
    await until('the refusal', () => second!.errors.length === 1);
    expect(second!.errors).toEqual(['sessionExpired']);
  });

  test('a forged token is refused, and one from before a restart says so', async () => {
    const sessionSecret = 'the same secret on both sides of a restart';
    const old = await started(['Asha', 'Bilal'], { sessionSecret });
    const [asha, bilal] = old.clients;
    const leaving = old.server.stop(50);
    await until('the news', () => asha!.closed.length === 1 && bilal!.closed.length === 1);
    expect(asha!.errors).toEqual(['serverRestarting']);
    await leaving;
    await sleep(5);

    const { url } = await serve({ sessionSecret });
    const back = new Client(url, 'Asha');
    back.token = asha!.token;
    await back.connect();
    expect(back.errors).toEqual(['serverRestarting']);
    const forged = new Client(url, 'Asha');
    forged.token = `${asha!.token.slice(0, -4)}AAAA`;
    await forged.connect();
    expect(forged.errors).toEqual(['sessionExpired']);
  });
});

describe('the reaction hold', () => {
  /** Plays until someone is asked, and stops everyone with the window just open. */
  async function reachWindow(names: string[], wanted: (c: Client) => boolean) {
    for (let n = 0; n < 60; n++) {
      const { url } = await serve({ newSeed: () => `hold-${n}`, intentsPerSecond: 1000 });
      const clients = await table(url, names);
      await begin(clients);
      let asked: Client | null = null;
      const stops = clients.map((c, i) => autoplay(c, dice(n * 10 + i), (a) => {
        if (asked) return false;
        if (a.type !== 'accept' && a.type !== 'nahi') return true;
        if (wanted(c)) asked = c;
        return false;
      }));
      await until('a window', () => clients.some((c) => c.view!.phase === 'reaction' || c.view!.phase === 'over'), 30_000);
      await sleep(10);
      stops.forEach((stop) => stop());
      if (asked) return { clients, asked: asked as Client };
      await stopAll();
    }
    throw new Error('no such window in 60 games');
  }

  const charged = (c: Client) => c.view!.pending!.effect.type === 'charge' && c.view!.pending!.targets.length === 1;

  test.each(['accept', 'nahi'] as const)('an instant %s is acknowledged at once and shown after 700 ms', async (type) => {
    const { clients, asked } = await reachWindow(['Asha', 'Bilal'], (c) => charged(c) && c.legal().some((a) => a.type === type));
    const source = clients.find((c) => c !== asked)!;
    const opened = asked.updates.at(-1)!;
    const { nahiSeconds, paySeconds } = opened.stateView.config;
    const counts = clients.map((c) => c.updates.length);
    const action = asked.legal().find((a) => a.type === type)!;
    const ack = await asked.ask(action);
    expect(ack.type).toBe('ack');

    await until('the answer to show', () => clients.every((c, i) => c.updates.length > counts[i]!));
    // The ack came first. Exact milliseconds are checked on a fake clock in room.test.ts.
    expect(ack.at).toBeLessThanOrEqual(asked.updates[counts[clients.indexOf(asked)]!]!.at);
    const shown = source.updates[counts[clients.indexOf(source)]!]!;
    const openedAt = opened.events.find((e) => e.type === 'charged')!.at;
    expect(shown.events[0]!.at - openedAt).toBeGreaterThanOrEqual(700);
    expect(shown.events[0]!.type).toBe(type === 'nahi' ? 'nahi' : 'accepted');
    // The window that opens next is a full one, measured from the moment the answer was applied and shown.
    const next = shown.stateView.pending?.targets[0];
    const left = next?.deadline ? next.deadline - shown.events[0]!.at : null;
    if (type === 'nahi') expect(left).toBe(nahiSeconds * 1000);
    else if (left !== null) expect(left).toBe(paySeconds * 1000);
  });

});

describe('http', () => {
  test('names, codes, full rooms and running games', async () => {
    const { url } = await serve();
    const id = (n: number) => `device-number-${n}-abcdef`;
    const make = await post(`${url}/api/rooms`, { name: '  <b>Asha</b>\u202e  ', playerId: id(0) });
    expect(make.status).toBe(201);
    const { code } = (await make.json()) as { code: string };
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    const join = async (name: string, n: number, to = code) => {
      const res = await post(`${url}/api/rooms/${to}/join`, { name, playerId: id(n) });
      return [res.status, ((await res.json()) as { code: string }).code];
    };
    expect(await join('asha', 1)).toEqual([409, 'nameTaken']);
    expect(await join('<i></i>', 1)).toEqual([400, 'badRequest']);
    expect(await join('Bilal', 1, 'ZZZZZZ')).toEqual([404, 'roomNotFound']);
    expect(await join('Bilal', 1, 'O0O0O0')).toEqual([404, 'roomNotFound']);
    expect(await join('Bilal', 1, code.toLowerCase())).toEqual([200, code]);
    for (const n of [2, 3, 4]) await join(`P${n}`, n);
    expect(await join('Farah', 5)).toEqual([409, 'roomFull']);
    expect(await join('Bilal', 1)).toEqual([200, code]);
    expect((await fetch(`${url}/api/rooms`, { method: 'POST', body: '{', headers: { 'content-type': 'application/json' } })).status).toBe(400);
    expect((await post(`${url}/api/rooms`, { name: 'x'.repeat(5000), playerId: id(1) })).status).toBe(413);
    expect((await fetch(`${url}/api/rooms/${code}/record`)).status).toBe(401);
  });

  test('rate limits, and nothing new while shutting down', async () => {
    const { url, server } = await serve({ limits: { create: 2, join: 2, record: 2, connect: 2 } });
    const make = () => post(`${url}/api/rooms`, { name: 'Asha', playerId: 'device-of-asha-0123' }).then((r) => r.status);
    expect([await make(), await make(), await make()]).toEqual([201, 201, 429]);
    server.rooms.closing = true;
    expect((await post(`${url}/api/rooms/ABCDEF/join`, { name: 'Asha', playerId: 'device-of-asha-0123' })).status).toBe(503);
  });

  test('serves the built client with a strict policy, sensible caching and a fallback', async () => {
    const webRoot = mkdtempSync(join(tmpdir(), 'sauda-web-'));
    mkdirSync(join(webRoot, 'assets'));
    writeFileSync(join(webRoot, 'index.html'), '<!doctype html><title>sauda</title>');
    writeFileSync(join(webRoot, 'assets', 'index-abc123.js'), 'export {}');
    writeFileSync(join(webRoot, 'table.ktx2'), 'x');
    const { url } = await serve({ webRoot });
    const get = async (path: string) => {
      const res = await fetch(url + path);
      return { status: res.status, cache: res.headers.get('cache-control'), csp: res.headers.get('content-security-policy'), body: await res.text() };
    };
    expect(await get('/')).toMatchObject({ status: 200, cache: 'no-cache' });
    expect(await get('/r/ABCDEF')).toMatchObject({ status: 200, cache: 'no-cache', body: expect.stringContaining('sauda') });
    expect((await get('/assets/index-abc123.js')).cache).toContain('immutable');
    expect((await get('/table.ktx2')).cache).toBe('public, max-age=3600');
    expect((await get('/assets/gone.js')).status).toBe(404);
    expect((await get('/api/nothing')).status).toBe(404);
    expect((await get('/%2e%2e/package.json')).status).not.toBe(200);
    expect((await get('/')).csp).toContain("script-src 'self' 'wasm-unsafe-eval';");
    expect(await get('/health')).toMatchObject({ status: 200, cache: 'no-store' });
  });
});
