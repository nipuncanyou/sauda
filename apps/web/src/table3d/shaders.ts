/** Shader pieces shared by the wood, the cloth, the brass and the cards. World space and view space share axes: the film is parallel to the table. */

export const LIGHT_PARS = /* glsl */`
uniform sampler2D uLeaf; uniform vec4 uPool; uniform float uDapple, uDim; uniform vec3 uSun;
varying vec3 vW;
// The window light: strongest at the top left, falling off across the table, broken up by leaves outside.
float keyLight(vec3 w, float dapple) {
	vec2 g = w.xy - uSun.xy / uSun.z * w.z;
	float pool = mix(1.16, 0.62, smoothstep(0.0, 1.0, length((g - uPool.xy) * uPool.zw)));
	float leaf = textureLod(uLeaf, g / 1150.0 + vec2(0.37, 0.61), 2.2).r;
	return pool * (1.0 - dapple * uDapple * leaf);
}
`;
const dirLoop = 'getDirectionalLightInfo( directionalLight, directLight );';
/** Applies the window light to the first directional light only. */
export const keyed = (chunk: string, dapple: string) => chunk.replace(dirLoop, `${dirLoop}
		#if UNROLLED_LOOP_INDEX == 0
		directLight.color *= keyLight( vW, ${dapple} );
		#endif`);

/** Planar reflection: the real cards, drawn again below the table, blurred more the higher they fly. */
export const MIRROR_PARS = /* glsl */`
uniform sampler2D uMirror, uMirrorHigh; uniform vec4 uMirrorSize; uniform float uMirrorOn;
vec4 planar(vec2 frag, vec2 bump, float rough) {
	if (uMirrorOn < 0.5) return vec4(0.0);
	vec2 uv = frag * uMirrorSize.xy;
	vec4 a = textureLod(uMirror, uv, 3.0);
	float wide = textureLod(uMirror, uv, 4.5).a;
	if (wide < 0.003) return vec4(0.0);
	float high = textureLod(uMirrorHigh, uv, 3.0).r / max(textureLod(uMirror, uv, 3.0).a, 0.04) * 400.0;
	high = min(high, 400.0);
	float rad = (1.0 + high * 0.8 * rough) * uMirrorSize.z;            // in mirror texels
	float lod = clamp(log2(max(rad, 1.0)) - 0.4, 0.0, 6.0);
	uv += bump * (2.0 + high * 0.25) * uMirrorSize.z * uMirrorSize.w;
	vec4 s = vec4(0.0);
	for (int i = 0; i < MIRROR_TAPS; i++) {
		float t = float(i) * 2.399963, r = sqrt((float(i) + 0.5) / float(MIRROR_TAPS)) * rad;
		s += textureLod(uMirror, uv + vec2(cos(t), sin(t)) * r * uMirrorSize.w * vec2(1.0, uMirrorSize.y / uMirrorSize.x), lod);
	}
	return s / float(MIRROR_TAPS);
}
`;
export const MIRROR_APPLY = /* glsl */`
	{ vec4 pr = planar(gl_FragCoord.xy, normal.xy, roughnessFactor); radiance = (radiance * vec3(1.04, 0.98, 0.87) * (1.0 - pr.a) + pr.rgb * uGloss) * uPolish; }
`;

export const NOISE = /* glsl */`
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
`;

/* ---- cards ------------------------------------------------------------ */

export const CARD_VERT_PARS = /* glsl */`
attribute float part; attribute vec4 iFace; attribute vec4 iBend; attribute vec4 iMisc;
varying vec2 vUvC; varying float vPart, vZ; varying vec4 vFace, vMisc; varying vec3 vW;
`;
/** iBend: curl, direction x y, width over thickness. */
export const CARD_BEND_N = /* glsl */`
vec3 objectNormal = normal;
float bu = dot(position.xy, iBend.yz);
if (iBend.x != 0.0) { float sl = 2.0 * iBend.x * iBend.w * bu; objectNormal = part < 1.5 ? vec3(-sl * iBend.yz * sign(normal.z), normal.z) : normal; }
`;
export const CARD_BEND_P = /* glsl */`
vec3 transformed = position;
transformed.z += iBend.x * iBend.w * bu * bu;
vUvC = uv; vPart = part; vZ = position.z + 0.5; vFace = iFace; vMisc = iMisc;
`;
export const CARD_FRAG_PARS = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uFaces, uTiny; uniform vec3 uPaper;
varying vec2 vUvC; varying float vPart, vZ; varying vec4 vFace, vMisc;
${NOISE}
// iMisc: cards in this slab, seed, how much it shows in the polish, unused
vec3 cardColour() {
	if (vPart > 1.5) {
		// Cut edge: paper with a darker core, or the streaks of many edges in a pile.
		float n = vMisc.x;
		if (n < 1.5) return uPaper * mix(0.96, 0.8, smoothstep(0.2, 0.5, vZ) * (1.0 - smoothstep(0.5, 0.8, vZ)));
		float along = (vUvC.x + vUvC.y) * 46.0, id = vZ * n;
		float a = h21(vec2(floor(id), vMisc.y)), line = 0.5 + 0.5 * cos(id * 6.2832);
		float soft = clamp(1.0 - fwidth(id) * 0.8, 0.0, 1.0);
		float streak = vn(vec2(along * 0.4, id * 0.55 + vMisc.y * 9.0));
		return uPaper * (0.7 + 0.2 * streak + 0.16 * a * soft - 0.26 * line * soft);
	}
	float layer = vPart < 0.5 ? vFace.x : vFace.y;
	if (layer < -0.5) return uPaper;
	vec2 fu = vec2(vUvC.x, 1.0 - vUvC.y), fx = dFdx(fu), fy = dFdy(fu);
	return layer > 999.5 ? textureGrad(uTiny, vec3(fu, layer - 1000.0), fx, fy).rgb : textureGrad(uFaces, vec3(fu, layer), fx, fy).rgb;
}
`;

export const MIRROR_VERT = /* glsl */`
${CARD_VERT_PARS}
varying vec3 vN;
void main() {
	${CARD_BEND_N}
	${CARD_BEND_P}
	mat3 im = mat3(instanceMatrix); vec3 n = objectNormal / vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2]));
	vN = normalize(im * n);
	vec4 w = instanceMatrix * vec4(transformed, 1.0); vW = w.xyz;
	gl_Position = projectionMatrix * modelViewMatrix * w;
}`;
export const MIRROR_FRAG = /* glsl */`
precision highp float;
layout(location = 1) out vec4 outHigh;
varying vec3 vN; varying vec3 vW; uniform vec3 uSun;
${CARD_FRAG_PARS}
void main() {
	vec3 c = cardColour(); float l = 0.95 + 0.6 * max(0.0, dot(normalize(vN), uSun));
	gl_FragColor = vec4(c * l * vec3(1.0, 0.9, 0.76), 1.0) * vFace.w * vMisc.z;
	outHigh = vec4(clamp(vW.z / 400.0, 0.0, 1.0), 0.0, 0.0, 1.0) * vFace.w * vMisc.z;
}`;
/** Brass and turned wood in the mirror pass. */
export const MIRROR_PROP_VERT = /* glsl */`
varying vec3 vN, vW;
void main() {
	vec4 w = vec4(position, 1.0);
	#ifdef USE_INSTANCING
	w = instanceMatrix * w; vN = normalize(mat3(instanceMatrix) * normal);
	#else
	w = uProp * w; vN = normalize(mat3(uProp) * normal);
	#endif
	vW = w.xyz; gl_Position = projectionMatrix * modelViewMatrix * w;
}`;
export const MIRROR_PROP_FRAG = /* glsl */`
precision highp float;
layout(location = 1) out vec4 outHigh;
varying vec3 vN, vW; uniform vec3 uSun, uTint;
void main() {
	vec3 n = normalize(vN); float l = 0.22 + 0.5 * pow(0.5 + 0.5 * dot(n, uSun), 3.0) + 0.9 * pow(max(0.0, 1.0 - abs(n.x + 0.55) * 2.2), 3.0);
	gl_FragColor = vec4(uTint * l, 1.0); outHigh = vec4(clamp(vW.z / 400.0, 0.0, 1.0), 0.0, 0.0, 1.0);
}`;

/* ---- contact shadows --------------------------------------------------- */

/** One quad per card. It lies just under the card but is placed so that, from the eye, it falls on the surface below. */
export const SHADOW_VERT = /* glsl */`
attribute vec4 iAt; attribute vec4 iSize; attribute vec4 iTone;
uniform vec3 uEye, uSun;
varying vec2 vP; varying vec2 vOff; varying vec4 vSize; varying vec4 vTone;
void main() {
	// iAt: x, y, quad z, yaw. iSize: half width, half height, corner, height above the surface. iTone: strength, key sigma, contact sigma.
	float h = iSize.w; vec2 off = -uSun.xy / uSun.z * h;
	vec2 half2 = iSize.xy + iTone.y * 2.6 + abs(off) * 0.0;
	float c = cos(iAt.w), s = sin(iAt.w); mat2 R = mat2(c, s, -s, c);
	vec2 ext = abs(vec2(c, s)) * half2.x + abs(vec2(s, c)) * half2.y + abs(off) * 0.5 + iTone.z * 1.4;
	vec2 g = position.xy * ext + off * 0.5;          // on the receiving surface, relative to the caster
	vP = g * R; vOff = off * R; vSize = iSize; vTone = iTone;
	float zr = iAt.z - h; vec2 x = iAt.xy + g;
	vec2 q = uEye.xy + (x - uEye.xy) * (uEye.z - iAt.z) / (uEye.z - zr);
	gl_Position = projectionMatrix * viewMatrix * vec4(q, iAt.z, 1.0);
}`;
export const SHADOW_FRAG = /* glsl */`
precision highp float;
varying vec2 vP; varying vec2 vOff; varying vec4 vSize; varying vec4 vTone;
float phi(float x) { return 1.0 / (1.0 + exp(-1.702 * x)); }
float shadeOf(vec2 p, vec2 b, float r, float s) {
	vec2 q = abs(p) - b + r; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
	float hard = phi(-d / s);
	float wide = (phi((p.x + b.x) / s) - phi((p.x - b.x) / s)) * (phi((p.y + b.y) / s) - phi((p.y - b.y) / s));
	return mix(hard, wide, smoothstep(2.0, 5.0, s));
}
void main() {
	float k = shadeOf(vP - vOff, vSize.xy, vSize.z, vTone.y) * 0.6;
	float a = shadeOf(vP, vSize.xy, vSize.z, vTone.z) * 0.42 / (1.0 + vSize.w * 0.07);
	float s = (1.0 - (1.0 - k) * (1.0 - a)) * vTone.x;
	if (s < 0.004) discard;
	gl_FragColor = vec4(vec3(0.02, 0.008, 0.004), s);
	#include <colorspace_fragment>
}`;

/* ---- leaves outside the window ----------------------------------------- */

export const LEAF_VERT = /* glsl */`
attribute vec4 iLeaf; attribute vec4 iTwig; uniform float uTime, uGust;
varying vec2 vL;
void main() {
	// iLeaf: x, y, angle, length. iTwig: twig x, y, phase, stiffness. The twig swings, the leaf flutters on it.
	float ph = iTwig.z, t = uTime;
	float swing = (sin(t * 1.1 + ph) + 0.5 * sin(t * 2.3 + ph * 1.7)) * 0.05 * iTwig.w;
	float flutter = (sin(t * 4.1 + ph * 9.0 + iLeaf.x * 14.0) + sin(t * 6.7 + iLeaf.y * 23.0)) * 0.13 * iTwig.w;
	vec2 rel = iLeaf.xy - iTwig.xy; float c = cos(swing), s = sin(swing);
	vec2 root = iTwig.xy + mat2(c, s, -s, c) * rel;
	float a = iLeaf.z + swing + flutter; vL = position.xy;
	vec2 p = vec2((position.x * 0.5 + 0.5) * iLeaf.w, position.y * iLeaf.w * 0.17 * (0.75 + 0.25 * cos(flutter * 6.0)));
	float ca = cos(a), sa = sin(a);
	gl_Position = vec4(root + mat2(ca, sa, -sa, ca) * p, 0.0, 1.0);
}`;
export const LEAF_FRAG = /* glsl */`
precision mediump float; varying vec2 vL;
void main() { float x = vL.x * 0.5 + 0.5; float w = 1.9 * pow(x, 0.6) * pow(1.0 - x, 0.85); if (abs(vL.y) > w) discard; gl_FragColor = vec4(0.8); }`;
