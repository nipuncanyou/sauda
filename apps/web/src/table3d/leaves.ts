import { InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera, RepeatWrapping, Scene, ShaderMaterial, AddEquation, CustomBlending, OneFactor, OneMinusSrcColorFactor, UnsignedByteType, WebGLRenderTarget, type WebGLRenderer } from 'three';
import { quadGeometry } from './geometry.ts';
import { hash } from './spring.ts';
import { LEAF_FRAG, LEAF_VERT } from './shaders.ts';

/** A mango branch outside the window, scattered as instances and seen only by its shade. One small draw, and only while the air moves. */
export class Leaves {
  readonly target = new WebGLRenderTarget(256, 256, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, depthBuffer: false, type: UnsignedByteType });
  private scene = new Scene(); private cam = new OrthographicCamera(-1, 1, 1, -1, -1, 1); private mat: ShaderMaterial; private geo = new InstancedBufferGeometry();
  private time = 4.2; readonly count: number;
  constructor() {
    const leaf: number[] = [], twig: number[] = [];
    // Twigs along five boughs, and a whorl of drooping leaves at each twig's end, the way mango leaves grow.
    for (let b = 0; b < 5; b++) {
      let x = -1.15 + hash(b, 1) * 0.5, y = -0.9 + b * 0.44 + hash(b, 2) * 0.2, dir = 0.25 - hash(b, 3) * 0.6;
      for (let k = 0; k < 9; k++) {
        x += Math.cos(dir) * 0.24; y += Math.sin(dir) * 0.24; dir += (hash(b * 31 + k, 4) - 0.5) * 0.7;
        const side = k % 2 ? 1 : -1, tx = x + Math.cos(dir + side * 0.9) * 0.1, ty = y + Math.sin(dir + side * 0.9) * 0.1, ph = hash(b, k) * 6.28;
        for (let i = 0; i < 6; i++) {
          const s = b * 1000 + k * 10 + i, a = dir + side * 0.9 + (i - 2.5) * 0.62 + (hash(s, 1) - 0.5) * 0.4;
          for (const ox of [0, 2]) for (const oy of [0, 2]) { // wrapped, so the shade repeats without a seam
            const px = tx - ox * Math.sign(tx || 1) * (ox ? 1 : 0), py = ty - oy * Math.sign(ty || 1) * (oy ? 1 : 0);
            if (Math.abs(px) > 1.35 || Math.abs(py) > 1.35) continue;
            leaf.push(px, py, a, 0.2 + hash(s, 2) * 0.13); twig.push(px - (tx - x), py - (ty - y), ph, 0.7 + hash(s, 3) * 0.6);
          }
        }
      }
    }
    this.count = leaf.length / 4;
    const q = quadGeometry(); this.geo.index = q.index; this.geo.setAttribute('position', q.getAttribute('position'));
    this.geo.setAttribute('iLeaf', new InstancedBufferAttribute(new Float32Array(leaf), 4)); this.geo.setAttribute('iTwig', new InstancedBufferAttribute(new Float32Array(twig), 4));
    this.geo.instanceCount = this.count;
    this.mat = new ShaderMaterial({ vertexShader: LEAF_VERT, fragmentShader: LEAF_FRAG, uniforms: { uTime: { value: 0 }, uGust: { value: 0 } }, depthTest: false, depthWrite: false, transparent: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcColorFactor });
    const m = new Mesh(this.geo, this.mat); m.frustumCulled = false; this.scene.add(m);
  }
  /** `wind` 0 to 1. Time itself slows to a stop, so the shade settles instead of freezing mid-swing. */
  blow(dt: number, wind: number) { this.time += dt * wind * 0.8; }
  render(r: WebGLRenderer) {
    this.mat.uniforms['uTime']!.value = this.time;
    r.setRenderTarget(this.target); r.setClearColor(0, 1); r.clear(); r.render(this.scene, this.cam); r.setRenderTarget(null);
  }
  dispose() { this.target.dispose(); this.geo.dispose(); this.mat.dispose(); }
}
