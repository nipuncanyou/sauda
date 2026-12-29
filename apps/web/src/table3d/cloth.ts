import { CanvasTexture, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping } from 'three';

/**
 * Two hand-cut wood blocks for the runner, drawn here so nothing is borrowed: a madder band with flowers and
 * leaves left bare, and a small folded leaf for the field. Red channel is madder ink, green is the darker outline block.
 */
const canvas = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
  const el = document.createElement('canvas'); el.width = w; el.height = h; const c = el.getContext('2d')!;
  c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'lighter'; draw(c);
  const t = new CanvasTexture(el); t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.colorSpace = NoColorSpace; t.anisotropy = 4; return t;
};
const RED = '#f00', DARK = '#0f0';
const petal = (c: CanvasRenderingContext2D, x: number, y: number, a: number, l: number, w: number, fill: string | null, line = 0) => {
  c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(0, 0);
  c.bezierCurveTo(w, -l * 0.25, w * 0.9, -l * 0.75, 0, -l); c.bezierCurveTo(-w * 0.9, -l * 0.75, -w, -l * 0.25, 0, 0);
  if (fill) { c.fillStyle = fill; c.fill(); } if (line) { c.strokeStyle = DARK; c.lineWidth = line; c.stroke(); } c.restore();
};
const dot = (c: CanvasRenderingContext2D, x: number, y: number, r: number, f = RED) => { c.fillStyle = f; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };

/** 512 x 256: outer edge at the top. A solid madder band with eight-petal flowers and leaf pairs left in the cloth's own colour. */
export const borderBlock = () => canvas(512, 256, (c) => {
  c.fillStyle = RED; c.fillRect(0, 8, 512, 9); c.fillRect(0, 34, 512, 176); c.fillRect(0, 226, 512, 9);
  const bare = (f: () => void) => { c.globalCompositeOperation = 'source-over'; f(); c.globalCompositeOperation = 'lighter'; };
  for (let i = -1; i < 3; i++) {
    const x = i * 256 + 128, y = 122;
    bare(() => { for (let k = 0; k < 8; k++) petal(c, x, y, (k * Math.PI) / 4, 66, 20, '#000'); dot(c, x, y, 17, RED); dot(c, x, y, 9, '#000'); });
    // Between flowers, a stem with a pair of leaves each way.
    bare(() => { const v = x + 128; for (const d of [1, -1]) { petal(c, v, y + d * 6, d > 0 ? Math.PI : 0, 58, 13, '#000'); petal(c, v, y + d * 10, (d > 0 ? Math.PI : 0) + 0.95, 46, 13, '#000'); petal(c, v, y + d * 10, (d > 0 ? Math.PI : 0) - 0.95, 46, 13, '#000'); } });
  }
});
/** 512 x 512, half-drop repeat: a folded leaf, once in madder and once in the dark block. */
export const fieldBlock = () => canvas(512, 512, (c) => {
  const leaf = (x: number, y: number, f: string) => {
    petal(c, x - 46, y, Math.PI / 2, 104, 34, f);
    c.globalCompositeOperation = 'source-over'; petal(c, x - 34, y, Math.PI / 2, 74, 20, '#000'); c.globalCompositeOperation = 'lighter';
    petal(c, x - 26, y, Math.PI / 2, 44, 10, f); c.strokeStyle = f; c.lineWidth = 6; c.beginPath(); c.moveTo(x - 44, y); c.quadraticCurveTo(x - 62, y + 2, x - 70, y - 14); c.stroke();
  };
  leaf(128, 128, RED); leaf(384, 384, DARK);
});
