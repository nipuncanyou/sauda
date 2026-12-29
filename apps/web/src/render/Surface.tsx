import { clothBand } from '../scene/layout.js';
import { memo } from 'react';

/** Walnut with drawn grain, a brass inlay near the edge, and the block-printed cloth across the middle. All flat colour. */
export const Surface = memo(function Surface({ width: W, height: H, runner: r }: { width: number; height: number; runner: { x: number; y: number; width: number; height: number } }) {
  const band = clothBand(r.height);
  const across = r.width < W - 1;
  return (
    <svg className="surface" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <Wood W={W} H={H} />
      <defs>
        <pattern id="buti" width={band * 1.5} height={band} patternUnits="userSpaceOnUse" x={r.x} y={r.y}>
          <Print s={band} />
        </pattern>
        <pattern id="buti2" width={band * 1.5} height={band} patternUnits="userSpaceOnUse" x={r.x} y={r.y + r.height - band}>
          <Print s={band} />
        </pattern>
      </defs>
      <rect x={r.x} y={r.y} width={r.width} height={r.height} fill="#E2D5BB" />
      <rect x={r.x} y={r.y} width={r.width} height={band} fill="url(#buti)" />
      <rect x={r.x} y={r.y + r.height - band} width={r.width} height={band} fill="url(#buti2)" />
      <path d={`M${r.x} ${r.y + band + 2.5}h${r.width}M${r.x} ${r.y + r.height - band - 2.5}h${r.width}`} stroke="#A93B2B" strokeWidth="1" />
      {across && <path d={`M${r.x} ${r.y}v${r.height}M${r.x + r.width} ${r.y}v${r.height}`} stroke="#C9B994" strokeWidth="3" strokeDasharray="2 2" />}
      <path d={`M3.500 3.500H${W - 3.5}V${H - 3.5}H3.500z`} fill="none" stroke="#8C6E30" strokeWidth="1" />
    </svg>
  );
});

function Print({ s }: { s: number }) {
  const w = s * 1.5;
  return (
    <g fill="#A93B2B">
      <path d={`M${w / 2} ${s * 0.12}L${w * 0.72} ${s * 0.5}L${w / 2} ${s * 0.88}L${w * 0.28} ${s * 0.5}z`} />
      <path d={`M0 ${s * 0.32}L${w * 0.1} ${s * 0.5}L0 ${s * 0.68}zM${w} ${s * 0.32}L${w * 0.9} ${s * 0.5}L${w} ${s * 0.68}z`} />
      <path fill="#E2D5BB" d={`M${w / 2} ${s * 0.36}L${w * 0.58} ${s * 0.5}L${w / 2} ${s * 0.64}L${w * 0.42} ${s * 0.5}z`} />
    </g>
  );
}

/** Long, slightly wandering lines. The same every time: wood does not change between visits. */
const Wood = memo(function Wood({ W, H }: { W: number; H: number }) {
  let s = 11;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const lines: string[] = [];
  for (let y = -20; y < H + 30; y += 9 + rnd() * 17) {
    let d = `M-10 ${y.toFixed(1)}`;
    let at = y;
    for (let x = 0; x < W + 200; x += 180) { at += (rnd() - 0.5) * 9; d += `S${x + 90} ${(at + (rnd() - 0.5) * 7).toFixed(1)} ${x + 180} ${at.toFixed(1)}`; }
    lines.push(d);
  }
  return (
    <>
      <rect width={W} height={H} fill="#3A2519" />
      <path d={lines.filter((_, i) => i % 3 !== 0).join('')} fill="none" stroke="#332015" strokeWidth="1.500" />
      <path d={lines.filter((_, i) => i % 3 === 0).join('')} fill="none" stroke="#432C1F" strokeWidth="2.500" />
    </>
  );
});
