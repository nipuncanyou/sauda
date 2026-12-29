import { GROUPS, type StateView } from '@sauda/contracts';
import { isBuilding } from './queue.js';
import { RATIO } from './poses.js';
import { zoneKey, type Scene, type SlotBox, type Zone } from './types.js';

export interface Rect { x: number; y: number; width: number; height: number }
export type Kind = 'phone' | 'tablet' | 'laptop';

export interface SeatLayout {
  seat: number;
  box: Rect;
  name: Rect;
  handCount: Rect;
  bankTotal: Rect;
  sets: Rect;
  /** Type size here, over 1: a narrow place holds it back. */
  type: number;
  /** Room for whole phrases beside the little cards. */
  long: boolean;
}
export interface Layout {
  kind: Kind;
  width: number;
  height: number;
  slots: Map<string, SlotBox>;
  seats: SeatLayout[];
  runner: Rect;
  caption: Rect;
  /** What you can do now, in a sentence. */
  status: Rect;
  /** Your bank and sets in words, End turn, help and menu. */
  bar: Rect;
  bankBox: Rect;
  mySets: Rect;
  hand: Rect;
  /** Where choices and questions open. `bottom` is measured from the bottom edge. */
  slip: { x: number; width: number; bottom: number; maxHeight: number };
  /** For reading one card at full size, over the hand on a phone. */
  readSlip: { x: number; width: number; bottom: number; maxHeight: number };
  /** The full height for paying: the hand is not needed then. */
  paySlip: { x: number; width: number; bottom: number; maxHeight: number };
  log: Rect | null;
  /** Type on the table grows with the reader's setting as far as the table allows. */
  type: number;
}

const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

interface SetSize { zone: Extract<Zone, { at: 'set' }>; cards: number }

/** The largest cards that let every set fit in the box, in rows, each card showing its coloured edge. */
export function packSets(box: Rect, sets: readonly SetSize[], max: number, centred = false): { zone: SetSize['zone']; slot: SlotBox }[] {
  if (!sets.length) return [];
  const plan = (w: number, edge: number, gap: number) => {
    const rows: { sets: { s: SetSize; width: number }[]; width: number }[] = [{ sets: [], width: 0 }];
    for (const s of sets) {
      const width = w + Math.max(0, s.cards - 1) * edge;
      const row = rows.at(-1)!;
      if (row.sets.length && row.width + gap + width > box.width) rows.push({ sets: [{ s, width }], width });
      else { row.width += (row.sets.length ? gap : 0) + width; row.sets.push({ s, width }); }
    }
    const rowGap = Math.max(4, gap * 0.7);
    const fits = rows.every((r) => r.width <= box.width + 0.5) && rows.length * w * RATIO + (rows.length - 1) * rowGap <= box.height + 0.5;
    return fits ? { rows, rowGap } : null;
  };
  const place = (w: number, gap: number, p: NonNullable<ReturnType<typeof plan>>) => {
    const h = w * RATIO;
    const top = box.y + (box.height - p.rows.length * h - (p.rows.length - 1) * p.rowGap) * (centred ? 0.5 : 0); // a rival's sets start under their name
    return p.rows.flatMap((row, r) => {
      let x = box.x + (centred ? (box.width - row.width) / 2 : 0);
      return row.sets.map(({ s, width }) => {
        const slot = { x, y: top + r * (h + p.rowGap), width, height: h, cardWidth: w };
        x += width + gap;
        return { zone: s.zone, slot };
      });
    });
  };
  const most = Math.floor(Math.min(max, box.height / RATIO));
  // Side by side, so every name can be read, as long as that does not make the cards much smaller.
  for (let w = most; w >= Math.max(58, most * 0.66); w--) {
    const p = plan(w, w * 1.03, w * 0.24);
    if (p) return place(w, w * 0.24, p);
  }
  for (let w = most; w >= 14; w--) {
    const gap = Math.max(5, w * 0.14);
    // The stub is 28 percent of a card. Small cards show less of it before they shrink.
    for (const edge of [0.29, 0.2]) {
      const p = plan(w, Math.max(4, w * edge), gap);
      if (p) return place(w, gap, p);
    }
  }
  const w = 14;
  return place(w, 3, { rows: [{ sets: sets.map((s) => ({ s, width: w + (s.cards - 1) * 3 })), width: box.width }], rowGap: 3 });
}

function setsOf(scene: Scene, seat: number): SetSize[] {
  const found = new Map<string, SetSize>();
  for (const c of scene.cards) {
    if (c.zone.at !== 'set' || c.zone.seat !== seat) continue;
    const k = zoneKey(c.zone);
    const s = found.get(k) ?? { zone: c.zone, cards: 0 };
    if (!isBuilding(c.key as string)) s.cards++;
    found.set(k, s);
  }
  return [...found.values()].map((s) => ({ ...s, cards: Math.max(1, s.cards) }))
    .sort((a, b) => GROUPS.indexOf(a.zone.group) - GROUPS.indexOf(b.zone.group) || Number(a.zone.setId.slice(1)) - Number(b.zone.setId.slice(1)));
}

export interface Size { width: number; height: number; /** Root font size over 16. */ text: number }

export function layoutFor(size: Size, scene: Scene, view: Pick<StateView, 'you' | 'config'>): Layout {
  const { width: W, height: H } = size;
  const others = scene.seats.filter((s) => s.place > 0).sort((a, b) => a.place - b.place).map((s) => s.seat);
  const kind: Kind = W >= 900 && W > H * 1.05 ? 'laptop' : W >= 600 && H >= 560 ? 'tablet' : W > H * 1.2 ? 'laptop' : 'phone';
  const out = kind === 'laptop' ? laptop(W, H, others, size.text) : portrait(W, H, others, kind, size.text);

  const { slots } = out;
  const big = kind === 'phone' ? 84 : kind === 'tablet' ? 104 : Math.min(150, H * 0.15);
  for (const s of out.seats) for (const { zone, slot } of packSets(s.sets, setsOf(scene, s.seat), big * 0.86)) slots.set(zoneKey(zone), slot);
  for (const { zone, slot } of packSets(out.mySets, setsOf(scene, view.you), big, kind === 'laptop')) slots.set(zoneKey(zone), slot);
  slots.set(`hand:${view.you}`, { ...out.hand, cardWidth: out.handCard });
  slots.set(`bank:${view.you}`, slots.get('bank:me')!);
  slots.delete('bank:me');
  // Not a place for cards: the 3D table lays its cloth here.
  slots.set('runner', { ...out.runner, cardWidth: out.runner.width });
  return out;
}

type Base = Layout & { handCard: number };

/** One player's place: name, hand and bank, then sets. A narrow place gives the name a line of its own. */
function seatBox(slots: Map<string, SlotBox>, seat: number, box: Rect, head: number, text: number, size: number, tall = false): SeatLayout {
  const cw = Math.min(size, box.width * 0.11);
  const ch = cw * RATIO;
  const stacked = tall && box.width < 420;
  const cards = 2.9 * cw + 19; // the little fan, the bank card and the gaps
  const name = stacked ? 0 : 146;
  // "7 cards in hand" where there is room for it, "7 in hand" where there is not.
  const long = (box.width - cards) / (name + 176) >= Math.min(text, 1.15);
  const wide = long ? { hand: 90, bank: 86 } : { hand: 55, bank: 56 };
  const t = Math.min(text, (box.width - cards) / (name + wide.hand + wide.bank));
  const line = stacked ? 21 * t : 0;
  const row = stacked ? Math.max(ch * 1.08, 18 * t) : head;
  const y = box.y + line;
  const mid = y + row / 2;
  const bankText = wide.bank * t;
  const handText = wide.hand * t;
  const sets = rect(box.x, y + row + 3, box.width, box.height - line - row - 3);
  const spread = (key: string, x: number, width: number, w: number) => slots.set(key, { x, y: mid - (w * RATIO) / 2, width, height: w * RATIO, cardWidth: w });
  const fan = cw * 1.9;
  // Beside the name everything keeps to the right edge; under it, to the left.
  const handX = stacked ? box.x : box.x + box.width - bankText - cw - 6 - 10 - handText - fan - 3;
  const countX = handX + fan + 3;
  const bankX = countX + handText + 10;
  spread(`hand:${seat}`, handX, fan, cw);
  spread(`bank:${seat}`, bankX, cw, cw);
  return {
    seat, box, sets, type: t, long, handCount: rect(countX, y, handText, row), bankTotal: rect(bankX + cw + 6, y, bankText, row),
    name: stacked ? rect(box.x, box.y, box.width, line) : rect(box.x, y, handX - box.x - 6, row),
  };
}

/** Printed border along each edge of the cloth, with its line. */
export const clothBand = (height: number) => Math.min(16, height * 0.13);
/** What is left for a pile between the borders, with its number under it. */
const pileRoom = (height: number) => height - 2 * (clothBand(height) + 4) - 15;

/** `over`: on a phone, cards are played on top of the used pile, so the words get the rest of the cloth. */
function middle(slots: Map<string, SlotBox>, runner: Rect, pile: number, centre: number, pad: number, over = false): Rect {
  const y = (w: number) => runner.y + (runner.height - w * RATIO) / 2 - 7; // the pile's number goes under it
  const at = (key: string, x: number, w: number, width = w) => slots.set(key, { x, y: y(w), width, height: w * RATIO, cardWidth: w });
  let x = runner.x + pad;
  at('draw', x, pile); x += pile + pad * 0.7;
  at('discard', x, pile);
  if (!over) x += pile + pad;
  at('centre', x, centre, centre * 1.35); x += (over ? pile * 1.3 : centre * 1.35) + pad;
  return rect(x, runner.y + 6, runner.x + runner.width - pad - x, runner.height - 12);
}

/** Phone and tablet: everyone else above, the cloth across the middle, you at the bottom. */
function portrait(W: number, H: number, others: number[], kind: Kind, text: number): Base {
  const slots = new Map<string, SlotBox>();
  const phone = kind === 'phone';
  const pad = phone ? 8 : 20;
  const t = clamp(text, 1, phone ? (H > 740 ? 1.5 : 1.15) : 1.7);
  // Two rows of five on a phone, each card whole, so every name can be read without touching anything.
  const handCard = Math.round(phone ? Math.min(118, W * 0.3) : clamp(H * 0.15, 100, 170));
  const five = ((W - 24) / 5) * RATIO;
  const handH = Math.min(phone ? five * 2 + 14 : H, H * (phone ? (H < 600 ? 0.265 : 0.292) : 0.25));
  const lineH = (phone ? 23 : 30) * t;
  const rowH = Math.max(46, 46 * t);
  const barH = rowH + lineH;
  const runnerH = clamp(H * (phone ? 0.135 : 0.16), 84, 190);
  const cols = phone ? 1 : others.length > 1 ? 2 : 1;
  const rows = Math.ceil(others.length / cols);
  const head = phone ? 21 * t : 40 * t;
  const gap = phone ? 5 : 16;
  const top = phone ? 6 : 14;
  const rest = H - top - handH - barH - runnerH - gap * (rows + 2);
  const share = (rest - rows * (head + 3)) / (rows + 1.3);
  const seatH = head + 3 + Math.min(share, phone ? 150 : 210);
  const colW = (W - pad * 2 - (cols - 1) * 28) / cols;
  const seats = others.map((seat, i) => {
    // Clockwise: up the left side, then down the right.
    const col = cols === 1 ? 0 : i < rows ? 0 : 1;
    const row = cols === 1 ? i : col === 0 ? rows - 1 - i : i - rows;
    return seatBox(slots, seat, rect(pad + col * (colW + 28), top + row * (seatH + gap), colW, seatH), head, t, phone ? 13 : 26);
  });
  const runnerY = top + rows * (seatH + gap);
  const spare = H - handH - barH - runnerY - gap * 2 - runnerH - Math.max(48, share * 1.3);
  const runnerFinal = clamp(runnerH + Math.max(0, spare) * 0.4, 84, 230);
  const runner = rect(0, runnerY, W, runnerFinal);
  const pile = Math.min(pileRoom(runner.height) / RATIO, phone ? W * 0.15 : 104);
  const caption = middle(slots, runner, pile, pile, phone ? 10 : 24, phone);
  const setsY = runner.y + runner.height + gap;
  const status = rect(pad, H - handH - barH, W - pad * 2, lineH);
  const bar = rect(pad, status.y + lineH, W - pad * 2, rowH);
  const bankBox = rect(bar.x, bar.y, Math.min((phone ? 162 : 210) * t, bar.width * 0.46), rowH);
  const bc = (rowH - 10) / RATIO;
  slots.set('bank:me', { x: bankBox.x + 4, y: bar.y + 5, width: bc, height: rowH - 10, cardWidth: bc });
  return {
    kind, width: W, height: H, slots, seats, runner, caption, status, bar, bankBox, handCard, type: t, log: null,
    mySets: rect(pad, setsY, W - pad * 2, status.y - setsY - 4),
    hand: rect(phone ? 3 : pad, H - handH + 2, W - (phone ? 6 : pad * 2), handH - 6),
    slip: { x: 0, width: W, bottom: handH, maxHeight: H - handH - (phone ? 8 : 60) },
    readSlip: phone ? { x: 0, width: W, bottom: 0, maxHeight: H - 8 } : { x: (W - 620) / 2, width: Math.min(W, 620), bottom: handH, maxHeight: H - handH - 20 },
    paySlip: { x: 0, width: W, bottom: 0, maxHeight: H - runner.y },
  };
}

/** Laptop: people on three sides, your hand in one row along the bottom, the log as a column. */
function laptop(W: number, H: number, others: number[], text: number): Base {
  const slots = new Map<string, SlotBox>();
  const short = H < 560;
  const t = clamp(text, 1, short ? 1 : 1.6);
  const logW = W >= 1000 && !short ? clamp(W * 0.19, 208, 330) : 0;
  const TW = W - logW;
  const pad = clamp(W * 0.016, 10, 30);
  const handCard = Math.round(clamp(H * 0.18, 66, 190));
  const handH = clamp(H * 0.31, 130, 370);
  const n = others.length;
  const sides = n >= 3;
  const sideW = sides ? clamp(TW * 0.235, 130, 420) : 0;
  const area = H - handH - pad;
  const topH = area * 0.4;
  const runnerH = area * 0.28;
  const head = clamp(H * 0.055, 28, 56) * Math.min(t, 1.3);
  const small = (head - 4) / RATIO;
  const box = (seat: number, r: Rect) => seatBox(slots, seat, r, head, t, small, true);

  const topSeats = sides ? others.slice(1, -1) : others;
  const inner = TW - (sides ? 2 * (sideW + pad) : 0) - pad * 2;
  const x0 = pad + (sides ? sideW + pad : 0);
  const each = Math.min((inner - (topSeats.length - 1) * pad * 1.6) / topSeats.length, n <= 2 ? TW * 0.46 : 1e4);
  const span = each * topSeats.length + (topSeats.length - 1) * pad * 1.6;
  const seats = topSeats.map((seat, i) => box(seat, rect(x0 + (inner - span) / 2 + i * (each + pad * 1.6), pad, each, topH - pad * 0.4)));
  if (sides) {
    const tall = topH + runnerH;
    seats.unshift(box(others[0]!, rect(pad, pad, sideW, tall - pad)));
    seats.push(box(others.at(-1)!, rect(TW - pad - sideW, pad, sideW, tall - pad)));
  }
  const runner = rect(sides ? x0 - pad * 0.4 : 0, pad + topH, sides ? inner + pad * 0.8 : TW, runnerH);
  const pile = Math.min(pileRoom(runner.height) / RATIO, 118, runner.width * 0.15);
  const caption = middle(slots, runner, pile, pile, clamp(runner.width * 0.03, 8, 34));
  const setsY = runner.y + runner.height + pad * 0.6;

  const leftW = clamp(TW * 0.2, 190, 320);
  const rightW = clamp(TW * 0.12, 112, 200);
  const hand = rect(leftW + pad, H - handH + 4, TW - leftW - rightW - pad * 2, handH - 10);
  const bar = rect(pad, H - handH, TW - pad * 2, handH - 8);
  const bh = Math.min(handH * 0.42, 92);
  const bankBox = rect(pad, H - pad * 0.6 - bh - 4, leftW - pad, bh + 4);
  const status = rect(pad, H - handH + 2, leftW - pad, bankBox.y - (H - handH) - 6);
  slots.set('bank:me', { x: bankBox.x + 4, y: bankBox.y + 2, width: bh / RATIO, height: bh, cardWidth: bh / RATIO });
  const slipW = Math.min(620, TW - pad * 2);
  return {
    kind: 'laptop', width: W, height: H, slots, seats, runner, caption, status, bar, bankBox, hand, handCard, type: t,
    mySets: rect(pad, setsY, TW - pad * 2, H - handH - setsY - pad * 0.4),
    slip: { x: (TW - slipW) / 2, width: slipW, bottom: handH, maxHeight: H - handH - 12 },
    readSlip: { x: (TW - Math.min(660, TW - pad * 2)) / 2, width: Math.min(660, TW - pad * 2), bottom: 8, maxHeight: H - 16 },
    paySlip: { x: (TW - Math.min(760, TW - pad * 2)) / 2, width: Math.min(760, TW - pad * 2), bottom: 0, maxHeight: H - runner.y },
    log: logW ? rect(TW, 0, logW, H) : null,
  };
}
