import { createElement, type ComponentType } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import * as client from '../render/CardFace.tsx';
import { fontCss, svgFaces, type FaceSource } from './faces.ts';

/** The page's own @font-face rules, with the files put inside: an svg used as a picture sees nothing outside itself. */
async function pageFonts() {
  const files: { family: string; url: string; extra: string }[] = [];
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList; try { rules = sheet.cssRules; } catch { continue; } // a sheet from somewhere else
    for (const r of rules) if (r instanceof CSSFontFaceRule) {
      const get = (k: string) => r.style.getPropertyValue(k), src = /url\(\s*["']?([^"')]+)/.exec(get('src'))?.[1]; if (!src) continue;
      files.push({ family: get('font-family'), url: new URL(src, sheet.href ?? document.baseURI).href, extra: ['font-weight', 'font-stretch', 'font-style', 'unicode-range'].filter((k) => get(k)).map((k) => `${k}:${get(k)}`).join(';') });
    }
  }
  return fontCss(files);
}

/**
 * Takes each face from the client's own <CardFace>, whatever it draws today, and copies the svg it made.
 * So a card is the same picture on the flat table and on this one, and a new set of faces needs no change here.
 */
export function appFaces(): FaceSource {
  const box = document.createElement('div'), root = createRoot(box), xml = new XMLSerializer();
  const take = (el: Parameters<typeof root.render>[0], pick: string) => { flushSync(() => root.render(el)); const e = box.querySelector(pick); if (!e) throw new Error('CardFace drew no svg'); return xml.serializeToString(e); };
  const { FaceDefs: Defs, DEFS } = client as { FaceDefs?: ComponentType; DEFS?: string }; // some sets of faces share drawings, some do not
  let made: Promise<FaceSource> | null = null;
  const make = async () => {
    const css = await pageFonts();
    return svgFaces({
      fontCss: css, ...(Defs && DEFS !== '' ? { defs: take(createElement(Defs), 'svg') } : {}),
      face: (c, o) => take(createElement(client.CardFace, { card: c.id, size: o.size, as: o.as, held: o.held, rent: o.rent }), 'svg'),
      back: (o) => take(createElement(client.CardFace, { card: null, size: o.size }), 'svg'),
    });
  };
  return async (c, o, w, h) => (await (made ??= make()))(c, o, w, h);
}
