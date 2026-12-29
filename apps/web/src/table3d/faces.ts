import { CARDS, type Card, type Group } from '@sauda/contracts';

import { sizeFor, type FaceSize } from '../render/CardFace.tsx';
export { sizeFor, type FaceSize };
export interface FaceLook {
  size: FaceSize;
  /** Width on the table in CSS pixels. */
  px: number;
  /** Group a wild counts as. */
  as?: Group | undefined;
  /** On the top card of a set: cards held, and the rent once the set is full. */
  held?: number | undefined; rent?: number | undefined;
}
/** Gives the picture of a face at exactly w x h device pixels. `card` is null for the back. */
export type FaceSource = (card: Card | null, look: FaceLook, w: number, h: number) => Promise<CanvasImageSource>;

/** Second and third decks share the faces of the first: cash-01-01-d2 looks like cash-01-01. */
export const plainId = (id: string) => id.replace(/-d\d+$/, '');
/** Cards that look the same share one picture: the copy number does not count. (Notes print a serial, but at table size it is a tenth of a millimetre high.) */
export const faceKey = (id: string | null, as: string | undefined): string => {
  if (!id) return 'back';
  const plain = plainId(id), c = CARDS[plain];
  return (c && c.kind !== 'property' ? plain.replace(/-\d\d$/, '') : plain) + (as && c?.kind === 'wild' ? `:${as}` : '');
};
export const lookup = (id: string): Card | null => CARDS[plainId(id)] ?? null;

export interface SvgFaces {
  /** Returns one <svg> string. */
  face: (card: Card, look: FaceLook, width: number) => string;
  back: (look: FaceLook, width: number) => string;
  /** Shared <defs>, if faces point at them. Only the ones a face uses are copied into it. */
  defs?: string;
  /** @font-face rules with data: urls. An svg used as a picture cannot see the page's fonts. */
  fontCss?: string;
}
/** Draws svg faces. This is what art/faces/face.ts needs; a set of finished images can use imageFaces instead. */
export function svgFaces(s: SvgFaces): FaceSource {
  const parts = new Map<string, string>();
  if (s.defs) { const doc = new DOMParser().parseFromString(s.defs, 'image/svg+xml'); for (const e of doc.querySelectorAll('defs > [id]')) parts.set(e.id, new XMLSerializer().serializeToString(e)); }
  // A picture inside an svg image cannot load files, so each photograph is read once and put inside.
  const files = new Map<string, Promise<string>>(), inline = (u: string) => { let f = files.get(u); if (!f) files.set(u, f = fetch(u).then((x) => { if (!x.ok) throw new Error(`no picture ${u}`); return x.blob(); }).then((b) => new Promise<string>((ok, no) => { const d = new FileReader(); d.onload = () => ok(d.result as string); d.onerror = no; d.readAsDataURL(b); }))); return f; };
  // Only the fonts a face asks for go into it. An unused one costs time on every single face.
  const rules = (s.fontCss?.match(/@font-face\{.*?\}/gs) ?? []).map((css) => ({ css, name: /font-family:\s*["']?([^"';]+)/.exec(css)?.[1] ?? '', weight: /font-weight:\s*(\d+)\s*[;}]/.exec(css)?.[1], rupee: /20B9/i.test(css) }));
  return async (card, look, w, h) => {
    let svg = card ? s.face(card, look, w) : s.back(look, w);
    for (const u of new Set([...svg.matchAll(/<image[^>]*?href="([^"#]+)"/g)].map((m) => m[1]!))) if (!u.startsWith('data:')) svg = svg.replaceAll(`href="${u}"`, `href="${await inline(u).catch(() => { files.delete(u); return 'data:,'; })}"`);
    const need = new Set<string>(), scan = (x: string) => { for (const m of x.matchAll(/(?:href="|url\()#([\w-]+)/g)) { const id = m[1]!; if (!need.has(id) && parts.has(id)) { need.add(id); scan(parts.get(id)!); } } };
    scan(svg);
    svg = svg.replace(/^<svg[^>]*>/, (m) => m.replace(/ (width|height|preserveAspectRatio)="[^"]*"/g, '').replace('<svg', `<svg width="${w}" height="${h}" preserveAspectRatio="none"`))
      .replace(/^<svg[^>]*>/, (m) => `${m}<defs>${s.fontCss ? `<style>${rules.filter((f) => svg.includes(f.name) && (!f.weight || svg.includes(`font-weight="${f.weight}"`)) && (!f.rupee || svg.includes('\u20B9'))).map((f) => f.css).join('')}</style>` : ''}${[...need].map((i) => parts.get(i)).join('')}</defs>`);
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try { const img = new Image(); img.decoding = 'async'; img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); }
  };
}
/** Finished pictures by url. */
export const imageFaces = (url: (card: Card | null, look: FaceLook) => string): FaceSource => async (card, look) => {
  const img = new Image(); img.decoding = 'async'; img.src = url(card, look); await img.decode(); return img;
};
export async function fontCss(files: { family: string; url: string; extra?: string }[]) {
  const one = async (f: { family: string; url: string; extra?: string }) => {
    const b = new Uint8Array(await (await fetch(f.url)).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
    return `@font-face{font-family:${f.family};src:url(data:font/woff2;base64,${btoa(s)});${f.extra ?? ''}}`;
  };
  return (await Promise.all(files.map(one))).join('');
}
