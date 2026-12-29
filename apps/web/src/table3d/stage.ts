import {
  AmbientLight, CanvasTexture, Color, CustomBlending, DataArrayTexture, DirectionalLight, DynamicDrawUsage, GLSL3, Group as Group3, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry,
  InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, NeutralToneMapping, NoColorSpace, OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Quaternion,
  RepeatWrapping, Scene as Scene3, ShaderChunk, ShaderMaterial, SRGBColorSpace, TextureLoader, UnsignedByteType, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget, type BufferGeometry, type Material, type Texture,
} from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { DECK } from '@sauda/contracts';
import type { SlotBox, TableProps } from '../scene/types.ts';
import { borderBlock, fieldBlock } from './cloth.ts';
import { faceKey, lookup, sizeFor, type FaceSource } from './faces.ts';
import { bellGeometry, cardGeometry, coinGeometry, quadGeometry, stampFootGeometry, stampHandleGeometry } from './geometry.ts';
import { ASPECT } from './layout.ts';
import { Leaves } from './leaves.ts';
import { Motion, THICK, type Frame, type Ink } from './motion.ts';
import { makeOptics, unproject, type Optics } from './optics.ts';
import * as G from './shaders.ts';
import { clamp, smooth } from './spring.ts';

export type Tier = 'high' | 'medium';
export interface StageOptions { faces: FaceSource; base: string; tier: Tier; pinned?: boolean; onBeatDone: (id: number) => void; inkFont?: string }
export interface Stats { frames: number; frameMs: number[]; calls: number; triangles: number; textureBytes: number; tier: Tier; tile: string; faces: number }

const MAX = 420, MAX_COINS = 8;
const PAPER = new Color('#F7F4EF');
/** Key light: from the upper left, about 50 degrees up. */
const SUN = new Vector3(-0.44, 0.5, 1).normalize();
const loadTex = (url: string, colour: boolean) => new Promise<Texture>((ok, no) => new TextureLoader().load(url, (t) => {
  t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = colour ? SRGBColorSpace : NoColorSpace; t.anisotropy = 4; t.minFilter = LinearMipmapLinearFilter; ok(t);
}, undefined, () => no(new Error(`could not load ${url}`))));

/** The faces in use, one per layer of a texture array, each drawn at the size it is shown so it is as sharp as the page. */
interface Want { card: string | null; as?: string | undefined; px: number; held?: number | undefined; rent?: number | undefined }
class Atlas {
  tex!: DataArrayTexture; w = 0; h = 0; layers = 0;
  private at = new Map<string, number>(); private used = new Map<string, number>(); private busy = new Set<string>(); private stamp = 0; private dirty = false; private gen = 0;
  constructor(private r: WebGLRenderer, private src: FaceSource, private changed: () => void) {}
  size(w: number, layers: number) {
    w = Math.round(w); const h = Math.round(w * ASPECT);
    if (w === this.w && layers === this.layers) return;
    this.tex?.dispose(); this.gen++; this.at.clear(); this.busy.clear(); this.used.clear();
    this.w = w; this.h = h; this.layers = layers;
    const t = new DataArrayTexture(null, w, h, layers); t.colorSpace = SRGBColorSpace; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4; t.source.dataReady = false; t.needsUpdate = true;
    this.r.initTexture(t); this.tex = t;
  }
  get count() { return this.at.size; }
  get pending() { return this.busy.size; }
  tick() { this.stamp++; }
  get(key: string) { const l = this.at.get(key); if (l !== undefined) this.used.set(key, this.stamp); return l; }
  /** Any drawing of the same card, for the moment before the right one is ready. */
  like(base: string) { for (const [k, l] of this.at) if (k.startsWith(`${base}|`)) { this.used.set(k, this.stamp); return l; } return undefined; }
  /** Draws the rest of the deck a face at a time while nothing else is going on. */
  async preload(wants: Want[]) {
    const gen = this.gen, idle = () => new Promise<void>((r) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout: 900 }) : setTimeout(r, 60)));
    for (const q of wants) { const k = keyOf(q); if (this.at.has(k) || this.busy.has(k)) continue; await idle(); if (gen !== this.gen || this.at.size >= this.layers - 8) return; await this.load(k, q, true); }
  }
  ask(key: string, q: Want) { this.used.set(key, this.stamp); if (!this.busy.has(key) && this.busy.size < 6) void this.load(key, q); }
  private free(): number {
    const taken = new Set(this.at.values()); for (let i = 0; i < this.layers; i++) if (!taken.has(i)) return i;
    let old = '', t = this.stamp; for (const k of this.at.keys()) { const u = this.used.get(k) ?? 0; if (u < t && !k.startsWith('back')) { t = u; old = k; } }
    if (!old) return -1; const l = this.at.get(old)!; this.at.delete(old); return l;
  }
  private async load(key: string, q: Want, quiet = false) {
    this.busy.add(key); const gen = this.gen, { w, h } = this;
    try {
      const pic = await this.src(q.card ? lookup(q.card) : null, { size: sizeFor(q.px), px: q.px, as: q.as as never, held: q.held, rent: q.rent }, w, h);
      if (gen !== this.gen) return;
      const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')!;
      x.imageSmoothingQuality = 'high'; x.fillStyle = '#F7F4EF'; x.fillRect(0, 0, w, h); x.drawImage(pic, 0, 0, w, h);
      const l = this.free(); if (l < 0) return;
      const gl = this.r.getContext() as WebGL2RenderingContext, st = this.r.state;
      st.bindTexture(gl.TEXTURE_2D_ARRAY, this.name());
      for (const p of [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL]) st.pixelStorei(p, false as never);
      for (const p of [gl.UNPACK_ROW_LENGTH, gl.UNPACK_IMAGE_HEIGHT, gl.UNPACK_SKIP_PIXELS, gl.UNPACK_SKIP_ROWS, gl.UNPACK_SKIP_IMAGES]) st.pixelStorei(p, 0);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, l, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, c);
      this.at.set(key, l); this.dirty = true;
    } catch (e) { console.warn('table3d: face failed', key, e); }
    finally { if (gen === this.gen) { this.busy.delete(key); if (!quiet) this.changed(); } }
  }
  private name() { return (this.r.properties.get(this.tex) as { __webglTexture: WebGLTexture }).__webglTexture; }
  /** Mipmaps once per frame, not once per face. */
  flush() {
    if (!this.dirty) return; this.dirty = false; const gl = this.r.getContext() as WebGL2RenderingContext;
    this.r.state.bindTexture(gl.TEXTURE_2D_ARRAY, this.name()); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }
  get bytes() { return this.w * this.h * 4 * 1.333 * this.layers; }
  dispose() { this.gen++; this.tex?.dispose(); }
}
const baseOf = (q: Want) => faceKey(q.card, q.as);
const keyOf = (q: Want) => `${baseOf(q)}|${sizeFor(q.px)}${q.held === undefined ? '' : `|${q.held}|${q.rent ?? ''}`}`;
/** Two sets of tiles: one for cards you read, one for the thumbnails other people's cards are drawn as. Thumbnails are layers from 1000 up. */
class Faces {
  main: Atlas; tiny: Atlas;
  constructor(r: WebGLRenderer, src: FaceSource, changed: () => void) { this.main = new Atlas(r, src, changed); this.tiny = new Atlas(r, src, changed); }
  layer(q: Want): number {
    const small = sizeFor(q.px) === 'tiny', a = small ? this.tiny : this.main, k = keyOf(q), l = a.get(k); if (l !== undefined) return small ? l + 1000 : l;
    a.ask(k, q);
    for (const b of [baseOf(q), faceKey(q.card, undefined)]) { const m = a.like(b); if (m !== undefined) return small ? m + 1000 : m; const o = (small ? this.main : this.tiny).like(b); if (o !== undefined) return small ? o : o + 1000; }
    return -1;
  }
  /** A card in the air turns over only when a drawing made for its own size is there. */
  sharp(q: Want) { const l = this.layer(q); return l >= 0 && (sizeFor(q.px) === 'tiny') === (l >= 1000); }
  get pending() { return this.main.pending + this.tiny.pending; } get count() { return this.main.count + this.tiny.count; } get bytes() { return this.main.bytes + this.tiny.bytes; }
  tick() { this.main.tick(); this.tiny.tick(); } flush() { this.main.flush(); this.tiny.flush(); } dispose() { this.main.dispose(); this.tiny.dispose(); }
}

export class Stage {
  readonly motion: Motion; readonly renderer: WebGLRenderer;
  private o: Optics; private cam = new PerspectiveCamera(); private scene = new Scene3(); private mirror = new Scene3(); private mirrorGroup = new Group3();
  private atlas: Faces; private wide = 0; private leaves = new Leaves(); private uni: Record<string, { value: unknown }>;
  private cards!: InstancedMesh; private mirrorCards!: InstancedMesh; private face!: InstancedBufferAttribute; private bend!: InstancedBufferAttribute; private misc!: InstancedBufferAttribute;
  private shade!: Mesh<InstancedBufferGeometry>; private sAt!: InstancedBufferAttribute; private sSize!: InstancedBufferAttribute; private sTone!: InstancedBufferAttribute;
  private wood!: Mesh; private runner!: Mesh; private inlay!: Mesh[]; private bell!: Mesh; private bellM!: Mesh; private foot!: Mesh; private footM!: Mesh; private handle!: Mesh; private handleM!: Mesh;
  private coins!: InstancedMesh; private coinsM!: InstancedMesh; private ink: { mesh: Mesh; tex: CanvasTexture; c: CanvasRenderingContext2D; key: string }[] = [];
  private rt: WebGLRenderTarget; private junk: { dispose(): void }[] = [];
  private raf = 0; private last = 0; private ready = false; private dead = false; private slots: TableProps['slots'] = new Map();
  private bellAt: { x: number; y: number; r: number } | null = null; private clothFor = ''; private band = { x0: 0, x1: 0, y0: 0, y1: 0 }; private leafOnce = true;
  private dpr = 1; private screen = 1; private slow = 0;
  stats: Stats; tier: Tier;
  /** Set by tests: no animation frames, time only moves when advance() is called. */
  manual = false;

  constructor(private canvas: HTMLCanvasElement, private opt: StageOptions) {
    this.tier = opt.tier;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false });
    const r = this.renderer; r.toneMapping = NeutralToneMapping; r.toneMappingExposure = 1; r.autoClear = false; r.info.autoReset = false;
    this.o = makeOptics(1, 1); this.motion = new Motion(this.o, opt.onBeatDone);
    this.atlas = new Faces(r, opt.faces, () => this.wake()); this.motion.faceReady = (q) => this.atlas.sharp(q);
    this.rt = new WebGLRenderTarget(4, 4, { count: 2, type: UnsignedByteType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    this.stats = { frames: 0, frameMs: [], calls: 0, triangles: 0, textureBytes: 0, tier: this.tier, tile: '', faces: 0 };
    this.uni = {
      uLeaf: { value: this.leaves.target.texture }, uPool: { value: new Vector4() }, uDapple: { value: 0.2 }, uDim: { value: 0 }, uSun: { value: SUN }, uEye: { value: new Vector3() },
      uMirror: { value: this.rt.textures[0] }, uMirrorHigh: { value: this.rt.textures[1] }, uMirrorSize: { value: new Vector4() }, uMirrorOn: { value: 0 }, uPolish: { value: 1.05 }, uGloss: { value: 4 },
      uFaces: { value: null }, uTiny: { value: null }, uPaper: { value: PAPER }, uBand: { value: new Vector4() }, uPrint: { value: 1 },
    };
  }

  /** Loads the table. Resolves when it can be shown. */
  async load() {
    const b = this.opt.base, [colour, surface, cotton, room] = await Promise.all([loadTex(`${b}wood-colour.webp`, true), loadTex(`${b}wood-surface.webp`, false), loadTex(`${b}cotton-surface.webp`, false), new HDRLoader().setDataType(HalfFloatType).loadAsync(`${b}room.hdr`)]);
    if (this.dead) return;
    const pm = new PMREMGenerator(this.renderer), env = pm.fromEquirectangular(room); this.scene.environment = env.texture; this.scene.environmentIntensity = 0.62; room.dispose(); pm.dispose();
    const key = new DirectionalLight('#FFE3BE', 2.75), fill = new DirectionalLight('#B9CCE6', 0.66); key.position.copy(SUN); fill.position.set(0.8, 0.12, 0.72); this.scene.add(key, fill, new AmbientLight('#FFEBD6', 0.34));
    this.junk.push(colour, surface, cotton, env);
    this.build(colour, surface, cotton); this.place(); this.ready = true; this.wake();
    // Do not lift the curtain on blank cards.
    for (let i = 0; i < 50 && (i < 2 || this.atlas.pending); i++) { await new Promise((r) => setTimeout(r, 50)); if (this.dead) return; }
    this.preload();
  }

  /** A standard PBR material with our extra light, print, or reflection spliced in. */
  private skin(m: MeshStandardMaterial, extra: Record<string, { value: unknown }>, o: { vertPars?: string; normalV?: string; posV?: string; worldPos?: string; pars?: string; map?: string; rough?: string; normal?: string; after?: string; mirror?: boolean; dapple?: string; dims?: boolean }) {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uni, extra);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${o.vertPars ?? 'varying vec3 vW;'}`)
        .replace('#include <beginnormal_vertex>', o.normalV ?? '#include <beginnormal_vertex>').replace('#include <begin_vertex>', o.posV ?? '#include <begin_vertex>')
        .replace('#include <project_vertex>', `#include <project_vertex>\n${o.worldPos ?? `vec4 wp0 = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwp0 = instanceMatrix * wp0;\n#endif\nvW = (modelMatrix * wp0).xyz;`}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${G.LIGHT_PARS}\n${o.mirror ? `uniform float uPolish, uGloss;\n#define MIRROR_TAPS ${this.tier === 'high' ? 12 : 6}\n${G.MIRROR_PARS}` : ''}\n${o.pars ?? ''}`)
        .replace('#include <map_fragment>', o.map ?? '#include <map_fragment>').replace('#include <roughnessmap_fragment>', o.rough ?? '#include <roughnessmap_fragment>')
        .replace('#include <normal_fragment_maps>', o.normal ?? '#include <normal_fragment_maps>')
        .replace('#include <lights_fragment_begin>', G.keyed(ShaderChunk.lights_fragment_begin, o.dapple ?? '1.0'))
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${o.mirror ? G.MIRROR_APPLY : ''}`)
        .replace('#include <opaque_fragment>', `${o.after ?? ''}\n${o.dims === false ? '' : 'outgoingLight *= 1.0 - uDim;'}\n#include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => `${m.name}-${this.tier}`; this.junk.push(m); return m;
  }

  private build(colour: Texture, surface: Texture, cotton: Texture) {
    const high = this.tier === 'high', u = this.uni;
    /* wood */
    const woodM = this.skin(new MeshStandardMaterial({ name: 'wood', roughness: 1, metalness: 0 }), { uCol: { value: colour }, uSurf: { value: surface } }, {
      mirror: true,
      pars: `uniform sampler2D uCol, uSurf; ${G.NOISE} vec3 wN; float wR;`,
      map: /* glsl */`{
        // Boards, each cut from a different part of the veneer.
        const float B = 236.0, T = 860.0; float yy = vW.y + 1000.0 * B + 74.0, row = floor(yy / B), fy = fract(yy / B);
        vec2 p = vW.xy / T, dx = dFdx(p), dy = dFdy(p); vec2 uv = p + vec2(h21(vec2(row, 3.0)) * 7.0, h21(vec2(row, 9.0)) * 5.0);
        if (h21(vec2(row, 5.0)) > 0.5) { uv.x = -uv.x; dx.x = -dx.x; dy.x = -dy.x; }
        vec3 c = textureGrad(uCol, uv, dx, dy).rgb, s = textureGrad(uSurf, uv, dx, dy).rgb;
        vec3 fine = textureGrad(uCol, uv * vec2(2.3, 2.9) + 0.31, dx * 2.3, dy * 2.9).rgb;
        float g = dot(c, vec3(0.3, 0.59, 0.11)), f = dot(fine, vec3(0.3, 0.59, 0.11));
        // Oil soaks in: darker, redder, and the grain opens up.
        c = pow(c / 0.36, vec3(2.0, 2.15, 2.25)) * vec3(0.068, 0.0415, 0.0248) * mix(0.72, 1.3, clamp(f / 0.36 - 0.5, 0.0, 1.0));
        c *= 0.86 + 0.28 * h21(vec2(row, 1.0));
        // Pores: short dark dashes along the grain, which a 1K scan is too soft to show up close.
        vec2 pg = vec2(vW.x + row * 311.0, vW.y); float px = fwidth(vW.y);
        float pore = smoothstep(0.72, 0.95, vn(pg * vec2(0.05, 1.5)) * (0.55 + 0.6 * vn(pg * vec2(0.012, 0.09)))) + 0.7 * smoothstep(0.78, 0.98, vn(pg * vec2(0.085, 2.3) + 40.0));
        pore *= clamp(1.5 - px, 0.0, 1.0); c *= 1.0 - 0.24 * min(pore, 1.0);
        c *= 0.93 + 0.14 * vn(pg * vec2(0.03, 0.8));
        float seam = min(fy, 1.0 - fy) * B; c *= 1.0 - 0.72 * exp(-seam * seam / 0.9);
        diffuseColor.rgb = c;
        wN = vec3((s.rg * 2.0 - 1.0) * vec2(0.55, 0.55), 1.0); wN.y += (fy < 0.5 ? -1.0 : 1.0) * 0.35 * exp(-seam * seam / 2.2);
        float wear = vn(vW.xy / 190.0) * 0.6 + vn(vW.xy / 47.0) * 0.4;
        wR = 0.2 + 0.24 * s.b + 0.12 * wear + 0.1 * clamp(0.5 - g, 0.0, 0.5) + 0.1 * min(pore, 1.0);
      }`,
      rough: 'float roughnessFactor = wR;', normal: 'normal = normalize(wN);',
    });
    this.wood = new Mesh(new PlaneGeometry(1, 1), woodM); this.scene.add(this.wood);

    /* runner */
    const border = borderBlock(), field = fieldBlock(); this.junk.push(border, field);
    const clothM = this.skin(new MeshStandardMaterial({ name: 'cloth', roughness: 1, metalness: 0, transparent: true }), { uWeave: { value: cotton }, uBorder: { value: border }, uField: { value: field } }, {
      pars: `uniform sampler2D uWeave, uBorder, uField; uniform vec4 uBand; uniform float uPrint; ${G.NOISE} vec3 cN;`,
      map: /* glsl */`{
        float edge = (vn(vec2(vW.x * 0.021, 3.0)) - 0.5) * 2.4 + (vn(vec2(vW.x * 0.19, 9.0)) - 0.5) * 0.7;
        float top = uBand.x - vW.y + edge, bot = vW.y - uBand.y + edge * 0.8, d = min(top, bot);   // px in from the nearer long edge
        float end = min(vW.x - uBand.z, uBand.w - vW.x) + edge;
        float aa = fwidth(d); diffuseColor.a = clamp(d / aa + 0.5, 0.0, 1.0) * clamp(end / fwidth(end) + 0.5, 0.0, 1.0); if (diffuseColor.a < 0.01) discard;
        vec3 w = texture2D(uWeave, vW.xy / 168.0).rgb; float thread = w.b;
        // Each block is pressed by hand: a touch out of line, and never inked quite the same.
        float BW = 104.0 * uPrint, BH = 52.0 * uPrint, F = 64.0 * max(uPrint, 0.62);
        float cell = floor(vW.x / BW); vec2 slip = (vec2(h21(vec2(cell, 1.0 + step(top, bot))), h21(vec2(cell, 5.0))) - 0.5) * 0.7;
        vec2 bu = vec2(vW.x + slip.x, 0.0) / BW; float inB = (d - 6.0 * uPrint + slip.y * uPrint) / BH;
        vec4 pr = texture2D(uBorder, vec2(bu.x, 1.0 - inB)) * step(0.0, inB) * step(inB, 1.0);
        // Flowers sit in whole rows, counted from the middle, and stop before the border.
        float mid = (uBand.x + uBand.y) * 0.5, hr = F * 0.5, fr = (floor((vW.y - mid) / hr) + 0.5) * hr; vec2 fp = vec2(vW.x, vW.y - mid);
        float whole = step(abs(fr) + hr * 0.5, (uBand.x - uBand.y) * 0.5 - 6.0 * uPrint - BH);
        vec2 fc = floor(fp / F); vec2 fs = (vec2(h21(fc + 11.0), h21(fc + 23.0)) - 0.5) * 1.3;
        vec4 fl = texture2D(uField, (fp + fs) / F) * whole;
        float press = 0.9 + 0.1 * h21(vec2(cell, 77.0)), worn = vn(vW.xy * 0.33) * 0.55 + vn(vW.xy * 1.3) * 0.45;
        float takes = smoothstep(0.1, 0.55, worn * 0.62 + thread * 0.5);
        float red = clamp(max(pr.r, fl.r * 0.45) * press * takes, 0.0, 1.0), dark = clamp((pr.g + fl.g * 0.5) * takes, 0.0, 1.0);
        vec3 cream = vec3(0.62, 0.505, 0.345) * (0.9 + 0.16 * vn(vW.xy / 130.0));
        vec3 c = cream * mix(0.74, 1.1, thread);
        c = mix(c, vec3(0.30, 0.032, 0.022) * mix(0.8, 1.12, thread), red * 0.9); c = mix(c, vec3(0.055, 0.018, 0.014), dark * 0.62);
        // Hem: a turned edge and a row of stitches.
        c *= 1.0 - 0.2 * exp(-pow((d - 4.6) / 0.7, 2.0)) - 0.24 * exp(-d * d / 1.6);
        c *= 1.0 - 0.2 * exp(-pow((end - 4.6) / 0.7, 2.0)) - 0.24 * exp(-end * end / 1.6);
        diffuseColor.rgb = c;
        float e = 1.0; vec2 q = vW.xy / 210.0;
        #define FOLD(p) (vn((p) * vec2(0.8, 1.7) + 3.0) + 0.45 * vn((p) * vec2(2.3, 3.6)))
        vec2 slope = vec2(FOLD(q + vec2(0.02, 0)) - FOLD(q - vec2(0.02, 0)), FOLD(q + vec2(0, 0.02)) - FOLD(q - vec2(0, 0.02))) / 0.04;
        cN = vec3((w.rg * 2.0 - 1.0) * 1.0 - slope * 0.055, 1.0); cN.y += (top < bot ? 1.0 : -1.0) * 0.5 * exp(-d * d / 5.0); cN.x += (vW.x < (uBand.z + uBand.w) * 0.5 ? -1.0 : 1.0) * 0.5 * exp(-end * end / 5.0);
      }`,
      rough: 'float roughnessFactor = 0.93;', normal: 'normal = normalize(cN);',
    });
    this.runner = new Mesh(new PlaneGeometry(1, 1), clothM); this.runner.renderOrder = 2; this.scene.add(this.runner);

    /* brass */
    const brass = (name: string, rough: number, mirror: boolean) => this.skin(new MeshStandardMaterial({ name, color: new Color(0.82, 0.53, 0.2), metalness: 1, roughness: rough, envMapIntensity: 1.35 }), {}, {
      mirror, pars: G.NOISE, rough: `float roughnessFactor = roughness + 0.14 * vn(vW.xy * 0.21) + 0.06 * vn(vW.xy * vec2(1.7, 0.4));`, after: 'outgoingLight *= 0.86 + 0.2 * vn(vW.xy * 0.13);',
    });
    const inlayM = brass('inlay', 0.3, true), propM = brass('brass', 0.2, false);
    this.inlay = Array.from({ length: 4 }, () => { const m = new Mesh(new PlaneGeometry(1, 1), inlayM); m.position.z = 0.04; m.renderOrder = 1; this.scene.add(m); return m; });
    const mirrorProp = (tint: Color, prop: boolean) => { const m = new ShaderMaterial({ glslVersion: GLSL3, vertexShader: (prop ? 'uniform mat4 uProp;\n' : '') + G.MIRROR_PROP_VERT, fragmentShader: fix(G.MIRROR_PROP_FRAG), uniforms: { uTint: { value: tint }, uSun: u['uSun']!, uProp: { value: new Matrix4() } } }); this.junk.push(m); return m; };
    const pair = (g: BufferGeometry, m: Material, tint: Color) => { const a = new Mesh(g, m); a.matrixAutoUpdate = false; a.frustumCulled = false; a.renderOrder = 3; const b = new Mesh(g, mirrorProp(tint, true)); b.frustumCulled = false; this.scene.add(a); this.mirrorGroup.add(b); a.visible = b.visible = false; this.junk.push(g); return [a, b] as const; };
    const gold = new Color(0.8, 0.52, 0.19);
    [this.bell, this.bellM] = pair(bellGeometry(), propM, gold); [this.foot, this.footM] = pair(stampFootGeometry(), propM, gold);
    const handleM = this.skin(new MeshStandardMaterial({ name: 'handle', roughness: 0.32 }), { uCol: { value: colour } }, { pars: 'uniform sampler2D uCol;', map: 'vec3 hc = texture2D(uCol, vec2(vW.x, vW.y + vW.z) / 170.0).rgb; diffuseColor.rgb = pow(hc / 0.36, vec3(1.7, 2.0, 2.2)) * vec3(0.17, 0.07, 0.03);' });
    [this.handle, this.handleM] = pair(stampHandleGeometry(), handleM, new Color(0.14, 0.06, 0.03));
    const cg = coinGeometry(), coinMat = brass('coin', 0.24, false); this.coins = new InstancedMesh(cg, coinMat, MAX_COINS); this.coinsM = new InstancedMesh(cg, mirrorProp(gold, false), MAX_COINS); this.coinsM.instanceMatrix = this.coins.instanceMatrix;
    for (const c of [this.coins, this.coinsM]) { c.frustumCulled = false; c.count = 0; c.renderOrder = 3; } this.scene.add(this.coins); this.mirrorGroup.add(this.coinsM); this.junk.push(cg);

    /* cards */
    const g = cardGeometry(), at = (n: number) => { const a = new InstancedBufferAttribute(new Float32Array(MAX * n), n); a.setUsage(DynamicDrawUsage); return a; };
    this.face = at(4); this.bend = at(4); this.misc = at(4); g.setAttribute('iFace', this.face); g.setAttribute('iBend', this.bend); g.setAttribute('iMisc', this.misc); this.junk.push(g);
    const paper = new MeshPhysicalMaterial({ name: 'card', roughness: 0.55, clearcoat: high ? 0.15 : 0, clearcoatRoughness: 0.32, specularIntensity: 0.55, transparent: true });
    this.skin(paper, {}, {
      vertPars: G.CARD_VERT_PARS, normalV: G.CARD_BEND_N, posV: G.CARD_BEND_P, dims: false, dapple: '0.45', pars: G.CARD_FRAG_PARS,
      map: 'diffuseColor.rgb = cardColour(); diffuseColor.a = vFace.w;',
      normal: high ? 'if (vPart < 1.5) { vec2 bw = (vUvC - 0.5) * (vec2(h21(vec2(vMisc.y, 3.0)), h21(vec2(vMisc.y, 8.0))) * 0.12 + 0.02); normal = normalize(normal + vec3(bw, 0.0)); vec2 pq = vUvC * vec2(63.0, 88.0) * 3.1; normal = normalize(normal + vec3(vn(pq) - vn(pq + vec2(0.7, 0.0)), vn(pq) - vn(pq + vec2(0.0, 0.7)), 0.0) * 0.028); }' : '',
      after: `if (vFace.z >= 0.0 && vPart < 1.5) { // one pass of light over the ink
        float at = (vUvC.x + vUvC.y * 0.7) - mix(-0.35, 2.0, vFace.z); float glint = exp(-at * at / 0.012);
        outgoingLight += vec3(1.0, 0.78, 0.42) * glint * (0.12 + 0.5 * dot(diffuseColor.rgb, vec3(0.33))); }`,
    });
    this.cards = new InstancedMesh(g, paper, MAX); this.cards.instanceMatrix.setUsage(DynamicDrawUsage); this.cards.frustumCulled = false; this.cards.renderOrder = 10; this.scene.add(this.cards);
    const mm = new ShaderMaterial({ glslVersion: GLSL3, vertexShader: G.MIRROR_VERT, fragmentShader: fix(G.MIRROR_FRAG), uniforms: { uFaces: u['uFaces']!, uTiny: u['uTiny']!, uPaper: u['uPaper']!, uSun: u['uSun']! }, transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }); this.junk.push(mm);
    this.mirrorCards = new InstancedMesh(g, mm, MAX); this.mirrorCards.instanceMatrix = this.cards.instanceMatrix; this.mirrorCards.frustumCulled = false; this.mirrorGroup.add(this.mirrorCards);
    this.mirrorGroup.scale.z = -1; this.mirror.add(this.mirrorGroup);

    /* shadows */
    const sg = new InstancedBufferGeometry(), q = quadGeometry(), big = (n: number) => { const a = new InstancedBufferAttribute(new Float32Array((MAX + 40) * n), n); a.setUsage(DynamicDrawUsage); return a; }; sg.index = q.index; sg.setAttribute('position', q.getAttribute('position'));
    this.sAt = big(4); this.sSize = big(4); this.sTone = big(4); sg.setAttribute('iAt', this.sAt); sg.setAttribute('iSize', this.sSize); sg.setAttribute('iTone', this.sTone);
    const sm = new ShaderMaterial({ vertexShader: G.SHADOW_VERT, fragmentShader: G.SHADOW_FRAG, uniforms: { uEye: u['uEye']!, uSun: u['uSun']! }, transparent: true, depthWrite: false, toneMapped: false });
    this.shade = new Mesh(sg, sm); this.shade.frustumCulled = false; this.shade.renderOrder = 20; this.scene.add(this.shade); this.junk.push(sg, sm);

    /* ink on the cloth */
    for (let i = 0; i < 2; i++) {
      const c = document.createElement('canvas'); c.width = 1024; c.height = 160; const tex = new CanvasTexture(c); tex.colorSpace = NoColorSpace;
      const m = new ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { uInk: { value: tex }, uAlpha: { value: 0 }, uTint: { value: new Color() }, uWeave: { value: cotton } },
        vertexShader: 'varying vec2 vU; varying vec2 vG; void main(){ vU = uv; vec4 w = modelMatrix * vec4(position,1.0); vG = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: 'uniform sampler2D uInk, uWeave; uniform float uAlpha; uniform vec3 uTint; varying vec2 vU; varying vec2 vG; void main(){ float a = texture2D(uInk, vU).r; float t = texture2D(uWeave, vG / 168.0).b; a *= uAlpha * (0.66 + 0.34 * smoothstep(0.2, 0.62, t)); if (a < 0.01) discard; gl_FragColor = vec4(uTint, a); \n#include <colorspace_fragment>\n }' });
      const mesh = new Mesh(new PlaneGeometry(1, 1), m); mesh.renderOrder = 4; mesh.visible = false; mesh.position.z = 0.1; this.scene.add(mesh); this.ink.push({ mesh, tex, c: c.getContext('2d')!, key: '' }); this.junk.push(tex, m, mesh.geometry);
    }
  }

  /* ---- layout ----------------------------------------------------------- */

  resize(width: number, height: number, dpr: number) {
    const cap = this.tier === 'high' ? 3 : 2; this.screen = dpr; this.dpr = Math.min(dpr, cap);
    if (width === this.o.width && height === this.o.height && this.renderer.getPixelRatio() === this.dpr) return;
    this.o = makeOptics(width, height); this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(width, height, false);
    const { D, S } = this.o, n = D * 0.3, k = n / D, c = this.cam;
    c.position.set(0, -S, D); c.near = n; c.far = D + 60; c.projectionMatrix.makePerspective(-width / 2 * k, width / 2 * k, (height / 2 + S) * k, (-height / 2 + S) * k, n, D + 60, c.coordinateSystem); c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.updateMatrixWorld();
    (this.uni['uEye']!.value as Vector3).copy(c.position);
    // Half of a CSS pixel per texel on a laptop, a little finer on a phone.
    const scale = this.tier === 'high' ? 0.5 : 0.34; this.rt.setSize(Math.max(8, Math.round(width * scale)), Math.max(8, Math.round(height * scale)));
    (this.uni['uMirrorSize']!.value as Vector4).set(1 / (width * this.dpr), 1 / (height * this.dpr), scale, 1 / (width * scale));
    (this.uni['uPool']!.value as Vector4).set(-width * 0.34, height * 0.36, 1 / (width * 1.15), 1 / (height * 1.12));
    this.motion.resize(this.o); this.place(); this.wake();
  }

  private place() {
    if (!this.runner) return;
    const { width: W, height: H } = this.o, boxes = ['draw', 'discard', 'centre'].map((k) => this.slots.get(k)).filter((b): b is SlotBox => !!b);
    // The runner lies under whatever is in the middle of the table, wide enough for its two borders.
    const cloth = this.slots.get('runner'); let y0 = H * 0.36, y1 = H * 0.62, x0 = 0, x1 = W;
    if (cloth) { y0 = cloth.y; y1 = cloth.y + cloth.height; x0 = cloth.x; x1 = x0 + cloth.width; }
    else if (boxes.length) {
      y0 = Math.min(...boxes.map((b) => b.y)); y1 = Math.max(...boxes.map((b) => b.y + b.height)); const pad = clamp((y1 - y0) * 0.18, 16, 26); y0 -= pad; y1 += pad;
      // Someone sitting at the side has their own cards there, so the cloth stops short of them.
      const a = Math.min(...boxes.map((b) => b.x)), z = Math.max(...boxes.map((b) => b.x + b.width));
      for (const [k, b] of this.slots) if (/^(hand|bank|set):/.test(k) && b.y < y1 && b.y + b.height > y0) { if (b.x + b.width < a) x0 = Math.max(x0, b.x + b.width + 16); if (b.x > z) x1 = Math.min(x1, b.x - 16); }
    }
    // Without a runner slot the cloth may give way to a neighbour's cards once, but never swings back and forth.
    if (!cloth) { const at = `${W}x${H}:${[...this.slots.keys()].filter((k) => k.startsWith('hand:')).length}`; if (this.clothFor === at) { x0 = Math.max(x0, this.band.x0); x1 = Math.min(x1, this.band.x1); } this.clothFor = at; }
    if (x0 <= 0) x0 = -20; if (x1 >= W) x1 = W + 20;
    this.band = { x0, x1, y0, y1 }; (this.uni['uBand']!.value as Vector4).set(H / 2 - y0, H / 2 - y1, x0 - W / 2, x1 - W / 2); this.uni['uPrint']!.value = clamp((y1 - y0) / 290, 0.3, 1);
    this.runner.scale.set(x1 - x0 + 8, y1 - y0 + 8, 1); this.runner.position.set((x0 + x1 - W) / 2, H / 2 - (y0 + y1) / 2, 0.06);
    this.wood.scale.set(W + 40, H + 40, 1);
    const m = W < 700 ? 3.5 : 13, t = W < 700 ? 1.6 : 2.4, L = W / 2 - m, T = H / 2 - m;
    ([[0, T, 2 * L + t, t], [0, -T, 2 * L + t, t], [-L, 0, t, 2 * T + t], [L, 0, t, 2 * T + t]] as const).forEach(([x, y, w, h], i) => { this.inlay[i]!.position.set(x, y, 0.04); this.inlay[i]!.scale.set(w, h, 1); });
    this.bellAt = this.findBell(); this.leafOnce = true;
  }
  /** The bell stands in its own slot if the page gives it one, otherwise in a clear corner of the wood, otherwise nowhere. */
  private findBell() {
    const s = this.slots.get('bell'); if (s) return { x: s.x + s.width / 2, y: s.y + s.height / 2, r: Math.min(s.width, s.height * 0.55) * 0.5 };
    // Only at a table for two: with more people there is no corner that stays clear.
    const { width: W, height: H } = this.o; if (W < 900 || [...this.slots.keys()].filter((k) => k.startsWith('hand:')).length > 2) return null;
    const r = 25, all = [...this.slots.values()];
    for (const [x, y] of [[W * 0.075, H * 0.2], [W * 0.925, H * 0.2], [W * 0.075, H * 0.72], [W * 0.925, H * 0.72], [W * 0.25, H * 0.2], [W * 0.75, H * 0.2]] as const)
      if ((y + 30 < this.band.y0 || y - 90 > this.band.y1) && all.every((b) => x + 46 < b.x || x - 46 > b.x + b.width || y + 40 < b.y || y - 90 > b.y + b.height)) return { x, y, r };
    return null;
  }

  /** The faces most likely to be wanted next: the whole deck, thumbnails first because they are quick. */
  private preload() {
    const seen = new Set<string>(), deck = DECK.filter((c) => { const k = faceKey(c.id, undefined); if (seen.has(k)) return false; seen.add(k); return true; }), px = this.slots.get('hand:0')?.cardWidth ?? this.wide;
    void this.atlas.tiny.preload(deck.map((c) => ({ card: c.id, px: 40 }))).then(() => this.atlas.main.preload(deck.map((c) => ({ card: c.id, px: Math.max(54, px) }))));
  }
  update(p: TableProps) {
    if (this.slots !== p.slots) {
      this.slots = p.slots; this.place();
      // Card widths change as sets fill up. The tiles only ever grow, so a new set does not redraw every face.
      const all = [...p.slots.entries()].filter(([k]) => !['bell', 'name', 'runner'].includes(k)).map(([, b]) => b.cardWidth), big = Math.max(60, ...all.filter((w) => w >= 54)), cap = this.tier === 'high' && this.o.width >= 700 ? 420 : 288;
      this.wide = Math.max(this.wide, big); this.atlas.main.size(Math.min(Math.round(this.wide * this.dpr), cap), 56); this.atlas.tiny.size(Math.min(Math.round(50 * this.dpr), 128), 64);
      if (this.uni['uFaces']!.value !== this.atlas.main.tex || this.uni['uTiny']!.value !== this.atlas.tiny.tex) { this.uni['uFaces']!.value = this.atlas.main.tex; this.uni['uTiny']!.value = this.atlas.tiny.tex; if (this.ready) this.preload(); }
    }
    this.motion.set(p); this.wake();
  }

  /* ---- drawing ----------------------------------------------------------- */

  wake() { if (this.dead || this.manual) return; this.motion.active = true; if (!this.raf) { this.last = 0; this.raf = requestAnimationFrame(this.loop); } }
  private loop = (now: number) => {
    this.raf = 0; if (this.dead || this.manual) return;
    const gap = this.last ? now - this.last : 16.7; this.last = now;
    const more = this.advance(Math.min(gap / 1000, 0.05));
    if (this.last && gap < 200) this.watch(gap);
    // Something told during the step may have asked for the next frame already. Two loops would draw everything twice.
    if (this.raf) return; if (more || this.atlas.pending) this.raf = requestAnimationFrame(this.loop); else this.last = 0;
  };
  /** Drops a tier if a phone cannot keep up, judged by real frames and not by its name. */
  private watch(gap: number) {
    const f = this.stats.frameMs; f.push(gap); if (f.length > 240) f.shift();
    this.slow = gap > (this.tier === 'high' ? 24 : 50) ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow > 45 && this.tier === 'high' && !this.opt.pinned) { this.slow = 0; this.setTier('medium'); }
    // Under 20 frames a second on the lighter one as well: the flat table is the better game.
    else if (this.slow > 60 && this.tier === 'medium' && !this.opt.pinned) { this.slow = 0; this.onTooSlow?.(); }
  }
  setTier(t: Tier) {
    if (t === this.tier) return; this.tier = this.stats.tier = t; this.onTier?.(t);
    // Changed in place: the pictures already drawn stay, so nothing on the table blinks.
    if (this.cards) { (this.cards.material as MeshPhysicalMaterial).clearcoat = t === 'high' ? 0.15 : 0; for (const m of [this.wood, this.inlay[0]!, this.cards]) (m.material as Material).needsUpdate = true; }
    this.resize(this.o.width, this.o.height, this.screen); this.wake();
  }
  onTier?: (t: Tier) => void;
  onTooSlow?: () => void;

  /** Moves time on by dt seconds and draws. Returns true if there is more to come. */
  advance(dt: number): boolean {
    const more = this.motion.step(dt);
    if (this.ready && this.o.width > 1) this.draw(this.motion.frame(), dt);
    return more;
  }

  private m4 = new Matrix4(); private q = new Quaternion(); private q2 = new Quaternion(); private p3 = new Vector3(); private s3 = new Vector3();
  private static X = new Vector3(1, 0, 0); private static Y = new Vector3(0, 1, 0); private static Z = new Vector3(0, 0, 1);
  private draw(f: Frame, dt: number) {
    const r = this.renderer, { D } = this.o; r.info.reset(); this.atlas.tick();
    let highest = 0, ns = 0;
    const shadow = (x: number, y: number, zq: number, yaw: number, hw: number, hh: number, rad: number, h: number, tone: number) => {
      if (ns >= MAX + 40) return; this.sAt.setXYZW(ns, x, y, zq, yaw); this.sSize.setXYZW(ns, hw, hh, rad, h); this.sTone.setXYZW(ns, tone, 0.55 + h * 0.17, 1.5 + h * 0.62, 0); ns++;
    };
    // The cloth has an edge, so it has a shadow.
    const b = this.band; shadow((b.x0 + b.x1 - this.o.width) / 2, this.o.height / 2 - (b.y0 + b.y1) / 2, 0.05, 0, (b.x1 - b.x0) / 2, (b.y1 - b.y0) / 2, 1, 1.1, 0.8);
    const n = Math.min(f.cards.length, MAX);
    for (let i = 0; i < n; i++) {
      const c = f.cards[i]!, t = c.w * THICK * c.stack;
      this.q.setFromAxisAngle(Stage.Z, c.yaw);
      if (c.tx) this.q.multiply(this.q2.setFromAxisAngle(Stage.X, c.tx)); if (c.ty) this.q.multiply(this.q2.setFromAxisAngle(Stage.Y, c.ty)); if (c.flip) this.q.multiply(this.q2.setFromAxisAngle(Stage.Y, c.flip));
      this.p3.set(c.x, c.y, c.z - t / 2); this.s3.set(c.w, c.w, t); this.m4.compose(this.p3, this.q, this.s3); this.cards.setMatrixAt(i, this.m4);
      const slab = c.key.startsWith('pile'), back = this.atlas.layer({ card: null, px: c.px }), front = c.card ? this.atlas.layer({ card: c.card, as: c.as, px: c.px, held: c.held, rent: c.rent }) : back;
      this.face.setXYZW(i, slab ? back : front, back, c.shimmer, c.alpha); this.bend.setXYZW(i, c.curl, c.cdx, c.cdy, 1 / (THICK * c.stack)); this.misc.setXYZW(i, slab ? Math.max(2, Math.round(c.stack * THICK / 0.0052)) : 1, i % 17, smooth((c.h - 1.5) / 9), 0);
      const lean = c.w * (Math.abs(Math.sin(c.flip)) * 0.5 + Math.abs(Math.sin(c.ty)) * 0.5 + Math.abs(Math.sin(c.tx)) * 0.7), low = c.z - t - lean, h = Math.max(0, c.h);
      highest = Math.max(highest, slab ? 0 : c.h - 1.5);
      if (h > 0 || !slab) shadow(c.x, c.y, low - 0.02, c.yaw, c.w * 0.5 * Math.max(0.06, Math.abs(Math.cos(c.flip))), c.w * ASPECT * 0.5, c.w * 0.047, h, c.alpha * c.shade);
    }
    this.cards.count = this.mirrorCards.count = n; for (const a of [this.cards.instanceMatrix, this.face, this.bend, this.misc]) a.needsUpdate = true;

    f.coins.slice(0, MAX_COINS).forEach((c, i) => {
      this.q.setFromAxisAngle(Stage.X, c.rx).multiply(this.q2.setFromAxisAngle(Stage.Y, c.ry)).multiply(this.q2.setFromAxisAngle(Stage.Z, c.spin)); const s = c.r * (0.5 + 0.5 * c.alpha) * (c.alpha > 0.02 ? 1 : 0);
      this.coins.setMatrixAt(i, this.m4.compose(this.p3.set(c.x, c.y, c.z), this.q, this.s3.setScalar(s))); highest = Math.max(highest, c.z);
      shadow(c.x, c.y, Math.max(0.12, c.z - c.r * 0.2), 0, c.r, c.r, c.r, Math.max(0.2, c.z - 1), c.alpha);
    });
    this.coins.count = this.coinsM.count = Math.min(f.coins.length, MAX_COINS); this.coins.instanceMatrix.needsUpdate = true;

    const prop = (a: Mesh, m: Mesh, mat: Matrix4 | null) => { a.visible = m.visible = !!mat; if (mat) { a.matrix.copy(mat); a.matrixWorldNeedsUpdate = true; ((m.material as ShaderMaterial).uniforms['uProp']!.value as Matrix4).copy(mat); } };
    let bell: Matrix4 | null = null;
    if (this.bellAt) {
      const B = this.bellAt, [x, y] = unproject(this.o, B.x, B.y, 0), a = f.bell * 0.32;
      bell = new Matrix4().compose(new Vector3(x + Math.sin(a) * B.r * 0.9, y, Math.abs(Math.sin(a)) * B.r * 0.95), this.q.setFromAxisAngle(Stage.Y, a), this.s3.setScalar(B.r));
      // Near the side of a wide screen the lens makes upright things lean outwards. Straighten most of it, as an architect's camera would.
      bell.premultiply(new Matrix4().set(1, 0, -0.8 * x / D, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1));
      for (const [h, w] of [[0, 0.98], [0.5, 0.78], [1, 0.62], [1.5, 0.2], [2.1, 0.2]] as const) shadow(x + a * h * B.r, y, 0.12, 0, B.r * w, B.r * w, B.r * w, Math.max(0.4, h * B.r), h ? 0.7 : 1);
      highest = Math.max(highest, B.r * 2.6);
    }
    prop(this.bell, this.bellM, bell);
    let stamp: Matrix4 | null = null;
    if (f.stamp) { const s = f.stamp, w = s.w / 2; stamp = new Matrix4().compose(new Vector3(s.x, s.y, s.z), this.q.identity(), this.s3.setScalar(w)); shadow(s.x, s.y, s.z - 0.05, 0, w, w, w, Math.max(0.6, s.z), clamp(1.3 - s.z / 330, 0, 1)); highest = Math.max(highest, s.z + w * 2); }
    prop(this.foot, this.footM, stamp); prop(this.handle, this.handleM, stamp);
    this.shade.geometry.instanceCount = ns; for (const a of [this.sAt, this.sSize, this.sTone]) a.needsUpdate = true;
    this.drawInk(f.inks);

    this.uni['uDim']!.value = f.dim; this.uni['uDapple']!.value = this.tier === 'high' ? 0.24 : 0.2;
    this.atlas.flush();
    if (f.wind > 0 || this.leafOnce) { this.leaves.blow(dt, f.wind); this.leaves.render(r); this.leafOnce = false; }
    const mirror = highest > 1.2; this.uni['uMirrorOn']!.value = mirror ? 1 : 0;
    if (mirror) { r.setRenderTarget(this.rt); r.setClearColor(0, 0); r.clear(); r.render(this.mirror, this.cam); r.setRenderTarget(null); }
    r.clear(); r.render(this.scene, this.cam);
    const s = this.stats; s.frames++; s.calls = r.info.render.calls; s.triangles = r.info.render.triangles; s.tile = `${this.atlas.main.w}x${this.atlas.main.h} + ${this.atlas.tiny.w}x${this.atlas.tiny.h}`; s.faces = this.atlas.count; s.textureBytes = this.bytes();
  }
  private bytes() {
    const px = this.o.width * this.o.height, d = this.dpr ** 2, m = this.rt.width * this.rt.height;
    return Math.round(this.atlas.bytes + 1024 * 1024 * 4 * 1.333 * 2 + 512 * 512 * 4 * 1.333 + (512 * 512 + 512 * 256) * 4 * 1.333 + 1024 * 160 * 4 * 2 + 256 * 256 * 4 * 1.333 + 256 * 256 * 6 * 8 * 1.333 + m * (8 * 1.333 + 4)) + 0 * px * d;
  }
  private drawInk(inks: Ink[]) {
    this.ink.forEach((s, i) => {
      const k = inks[i]; s.mesh.visible = !!k && k.alpha > 0; if (!k) return;
      const font = this.opt.inkFont ?? '600 104px Fraunces, serif', shown = [...k.text].slice(0, Math.round([...k.text].length * k.shown)).join(''), key = `${k.id}${shown}`;
      s.c.font = font; const full = Math.min(1000, s.c.measureText(k.text).width);
      if (key !== s.key) { s.key = key; const c = s.c; c.fillStyle = '#000'; c.fillRect(0, 0, 1024, 160); c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.fillText(shown, 512 - full / 2, 84, 1000); s.tex.needsUpdate = true; }
      const m = s.mesh.material as ShaderMaterial, sy = this.o.height / 2 - k.y, onCloth = sy > this.band.y0 && sy < this.band.y1;
      m.uniforms['uAlpha']!.value = k.alpha * (onCloth ? 0.92 : 0.86); (m.uniforms['uTint']!.value as Color).set(onCloth ? '#1B1412' : '#E8D9B4');
      s.mesh.position.set(k.x, k.y, 0.1); s.mesh.scale.set(k.size * 1024 / 104, k.size * 160 / 104, 1);
    });
  }

  /** Shows or hides parts, for tests. */
  probe(part: 'cards' | 'shade' | 'all') { this.shade.visible = part !== 'cards'; }

  dispose() {
    this.dead = true; if (this.raf) cancelAnimationFrame(this.raf); for (const j of this.junk) j.dispose(); this.atlas.dispose(); this.leaves.dispose(); this.rt.dispose(); this.renderer.dispose();
  }
}
/** three adds the GLSL3 colour output itself; ours needs the old name as well as a second output. */
const fix = (s: string) => s.replace(/gl_FragColor/g, 'outColour').replace('layout(location = 1)', 'layout(location = 0) out vec4 outColour;\nlayout(location = 1)');
