/** Runs in the page. Everything it returns is something a person would see as broken. */
export function faults() {
  const out = [];
  const q = window.sauda?.getState().queue;
  if (q && (q.current || q.waiting.length)) return out; // things in flight may cross
  const W = innerWidth, H = innerHeight;
  const doc = document.scrollingElement;
  if (doc.scrollHeight > H + 1 || doc.scrollWidth > W + 1) out.push(`page scrolls ${doc.scrollWidth}x${doc.scrollHeight}`);
  const box = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const cross = (a, b) => Math.min(Math.min(a.r, b.r) - Math.max(a.l, b.l), Math.min(a.b, b.b) - Math.max(a.t, b.t));
  const name = (el) => `${el.className || el.tagName}:${(el.getAttribute('aria-label') ?? el.textContent ?? '').slice(0, 34)}`;
  const seen = (el) => { const b = box(el); return b.w > 0 && b.h > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const table = document.querySelector('.table');
  const you = window.sauda?.getState().view?.you;

  if (table && !document.querySelector('.sheet')) {
    const zones = new Map();
    const st = window.sauda.getState();
    const up = [st.lifted, st.drag?.key, st.sent?.at?.key];
    for (const el of document.querySelectorAll('.flat')) {
      if (up.includes(el.dataset.key)) continue;
      const b = box(el.firstElementChild);
      if (b.l < -1.5 || b.t < -1.5 || b.r > W + 1.5 || b.b > H + 1.5) out.push(`off screen ${el.dataset.key} in ${el.dataset.zone} ${Math.round(b.l)},${Math.round(b.t)},${Math.round(b.r)},${Math.round(b.b)}`);
      const z = zones.get(el.dataset.zone);
      zones.set(el.dataset.zone, z ? { l: Math.min(z.l, b.l), t: Math.min(z.t, b.t), r: Math.max(z.r, b.r), b: Math.max(z.b, b.b) } : b);
    }
    const all = [...zones];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (![all[i][0], all[j][0]].every((z) => /^(centre|discard)/.test(z)) && cross(all[i][1], all[j][1]) > 2) out.push(`cards of ${all[i][0]} over ${all[j][0]} by ${cross(all[i][1], all[j][1]).toFixed(1)}`);
    const paperTop = document.querySelector('.slip')?.getBoundingClientRect().top ?? H;
    const texts = [...document.querySelectorAll('.seat-name .name, .seat-name em, .count, .caption .said, .caption .felt-amount, .pile-count, .status, .actions > *, .bank-text span')].filter(seen).filter((el) => el.getBoundingClientRect().bottom <= paperTop + 1).map((el) => {
      const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect();
      return [name(el), b.width ?  { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height } : box(el), el];
    });
    for (const [n, b] of texts) {
      if (b.l < -1 || b.r > W + 1 || b.t < -1 || b.b > H + 1) out.push(`text off screen ${n}`);
      for (const [z, c] of all) if (cross(b, c) > 2) out.push(`text ${n} over ${z} by ${cross(b, c).toFixed(1)}`);
    }
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) if (!(texts[i][0] + texts[j][0]).includes('felt-amount') && !texts[i][2].contains(texts[j][2]) && !texts[j][2].contains(texts[i][2]) && cross(texts[i][1], texts[j][1]) > 2) out.push(`text ${texts[i][0]} over ${texts[j][0]}`);
    const cap = document.querySelector('.caption');
    if (cap.scrollHeight > cap.clientHeight + 1) out.push(`caption cut ${cap.scrollHeight}>${cap.clientHeight} "${cap.textContent}"`);
    document.querySelectorAll('.seat-name .name').forEach((el) => { if (el.scrollWidth > el.clientWidth + 1) out.push(`name cut ${el.textContent}`); });
    // Every card in your hand keeps a strip wide enough to read and to hit.
    const hand = [...document.querySelectorAll('.hand button')].map(box);
    hand.forEach((b, i) => { const n = hand[i + 1]; const strip = n && Math.abs(n.t - b.t) < b.h * 0.4 ? n.l - b.l : b.w; if (strip < 24) out.push(`hand strip ${strip.toFixed(0)} px of ${hand.length}`); });
    // Sets at their smallest.
    document.querySelectorAll('.flat').forEach((el) => { if (el.dataset.zone.startsWith('set:') && box(el.firstElementChild).w < 20) out.push(`tiny set card ${Math.round(box(el.firstElementChild).w)} px seat ${el.dataset.zone}`); });
    if (you === undefined) out.push('no test hook');
  }
  const paper = document.querySelector('.slip');
  if (paper) {
    const b = box(paper);
    if (b.t < -1 || b.b > H + 1 || b.l < -1 || b.r > W + 1) out.push(`slip off screen ${paper.className}`);
    paper.querySelectorAll('.use').forEach((el) => { if (box(el).h < 56) out.push(`use button ${Math.round(box(el).h)} px`); });
    paper.querySelectorAll('.reading-card svg text').forEach((el) => { const h = el.getBoundingClientRect().height; if (h && h < 13) out.push(`small print on the big card ${h.toFixed(1)} px "${el.textContent.slice(0, 30)}"`); });
    if (paper.scrollHeight > paper.clientHeight + 2) out.push(`slip scrolls ${paper.className} ${paper.scrollHeight}>${paper.clientHeight}`);
    paper.querySelectorAll('button, .reading-card').forEach((el) => { const q = box(el); if (seen(el) && (q.r > b.r + 1 || q.l < b.l - 1)) out.push(`cut at the side of the slip: ${name(el)}`); });
    const pc = paper.querySelector('.pay-cards');
    if (pc && pc.clientHeight < 90) out.push(`pay cards squeezed ${pc.clientHeight}`);
  }
  const small = new Set();
  for (const el of document.querySelectorAll('button, input')) {
    if (!seen(el) || el.closest('.hand')) continue;
    const b = box(el);
    if (el.closest('.table') && document.querySelector('.sheet') && !el.closest('.sheet')) continue;
    if (b.h < 43.5 || b.w < 43.5) small.add(`target ${Math.round(b.w)}x${Math.round(b.h)} ${name(el)}`);
    // The ending throws things in from outside the screen on purpose.
    if (!el.matches('.ending') && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow === 'hidden') out.push(`button text cut ${name(el)}`);
    if (b.r > W + 1 || b.l < -1) out.push(`button off side ${name(el)}`);
  }
  out.push(...small);
  return [...new Set(out)];
}
