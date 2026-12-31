// 표면 질감: 절차적 노이즈(얼룩·균열·녹), 노멀(리벳·용접선·패널 틈), 거칠기(무광 페인트와 닳은 금속)
import * as THREE from './vendor/three.module.min.js';

const SMALL = Math.min(screen.width, screen.height) < 600;      // 휴대폰은 텍스처를 절반 크기로

// ── 이어 붙여도 표가 나지 않는 노이즈 텍스처. R: 큰 얼룩, G: 고운 알갱이, B: 균열, A: 중간 얼룩 ──
let _noise = null;
export function noiseTexture() {
  if (_noise) return _noise;
  const N = 256, d = new Uint8Array(N * N * 4);
  const h = (x, y, s) => { let v = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); v = Math.imul(v ^ (v >>> 13), 1274126177); return ((v ^ (v >>> 16)) >>> 0) / 4294967295; };
  const sm = t => t * t * (3 - 2 * t);
  const vn = (x, y, p, s) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = sm(x - xi), v = sm(y - yi), w = a => ((a % p) + p) % p;
    const a = h(w(xi), w(yi), s), b = h(w(xi + 1), w(yi), s), c = h(w(xi), w(yi + 1), s), e = h(w(xi + 1), w(yi + 1), s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v;
  };
  const fbm = (x, y, p, o, s) => { let a = 0, w = 0.5, t = 0; for (let i = 0; i < o; i++) { a += w * vn(x * p, y * p, p, s + i); t += w; p *= 2; w *= 0.5; } return a / t; };
  const G = 7, cells = Array.from({ length: G * G }, (_, i) => [h(i, 1, 91), h(i, 2, 92)]);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i / N, y = j / N, k = (j * N + i) * 4;
    const wx = (fbm(x, y, 8, 2, 40) - 0.5) * 0.7, wy = (fbm(x, y, 8, 2, 50) - 0.5) * 0.7, cx = x * G + wx, cy = y * G + wy;
    let f1 = 9, f2 = 9;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const gx = Math.floor(cx) + a, gy = Math.floor(cy) + b, q = cells[(((gy % G) + G) % G) * G + (((gx % G) + G) % G)], r = Math.hypot(gx + q[0] - cx, gy + q[1] - cy);
      if (r < f1) { f2 = f1; f1 = r; } else if (r < f2) f2 = r;
    }
    const crack = Math.max(0, 1 - (f2 - f1) / 0.045) * Math.max(0, Math.min(1, (fbm(x, y, 5, 2, 70) - 0.45) * 6));   // 군데군데 끊긴 균열
    d[k] = fbm(x, y, 4, 5, 10) * 255; d[k + 1] = (0.55 * vn(x * 128, y * 128, 128, 3) + 0.45 * vn(x * 64, y * 64, 64, 4)) * 255; d[k + 2] = crack * 255; d[k + 3] = fbm(x, y, 12, 4, 20) * 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return (_noise = t);
}

// 발사장 좌표의 원점 (떠다니는 원점 방식이라 매 프레임 바뀜)
export const PAD_ORIGIN = { value: new THREE.Vector3() };

// ── 젖은 바닥: 모든 발사장 재질이 함께 쓰는 값 ──
const BLANK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); BLANK.needsUpdate = true;
export const WET = { k: { value: 0 }, rain: { value: 0 }, time: { value: 0 }, sky: { value: new THREE.Color() }, refl: { value: BLANK }, reflM: { value: new THREE.Matrix4() }, reflOn: { value: 0 } };
const WET_PARS = `uniform float uWet; uniform float uRain; uniform float uWetT; uniform vec3 uWetSky; uniform sampler2D uRefl; uniform mat4 uReflM; uniform float uReflOn; uniform vec3 uPadO;
float ringH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 ripple(vec2 p){                                       // 빗방울이 만든 동그란 물결
  vec2 s = vec2(0.0);
  for (int i = 0; i < 2; i++) { vec2 q = p * (i == 0 ? 1.1 : 1.7) + float(i) * 7.3, c = floor(q); float h = ringH(c), t = fract(uWetT * (0.9 + 0.5 * h) + h * 9.0);
    vec2 d = q - c - 0.3 - 0.4 * vec2(ringH(c + 3.1), ringH(c + 5.7)); float r = length(d), w = r - t * 0.45; s += d / max(r, 0.02) * sin(w * 60.0) * exp(-w * w * 900.0) * (1.0 - t); }
  return s;
}
`;
// 재질의 색·거칠기를 정한 다음: 젖은 곳은 어둡고 매끄럽게, 낮은 곳은 물웅덩이
const WET_COLOR = `
  float upK = smoothstep(0.8, 0.95, nG.y), wetK = uWet * upK * WET_AREA, pudH = texture2D(uNoise, vPadP.xz * 0.021 + 0.53).r * 0.88 + nM.a * 0.12;
  float pudK = upK * step(0.01, uWet) * WET_AREA * (1.0 - smoothstep(0.27 + 0.2 * uWet, 0.31 + 0.2 * uWet, pudH));
  diffuseColor.rgb *= (1.0 - 0.4 * wetK) * (1.0 - 0.45 * pudK); roughK = mix(mix(roughK, 0.4, wetK), 0.1, pudK); bumpK *= 1.0 - pudK;`;
const WET_LIGHT = `
  if (max(wetK, pudK) > 0.01) {
    float ndv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), wF = 0.05 + 0.95 * pow(1.0 - ndv, 4.0), wm = max(wetK, pudK);
    vec2 rip = uRain > 0.01 ? ripple(vPadP.xz) * uRain * (1.0 - smoothstep(30.0, 90.0, length(vViewPosition))) : vec2(0.0);
    vec3 wr = uWetSky * (1.0 + 2.0 * rip.x);
    if (uReflOn > 0.5 && abs(vPadP.y + 4.0) < 0.4) { vec4 q = uReflM * vec4(vPadP + uPadO, 1.0); wr = texture2D(uRefl, q.xy / q.w + rip * 0.02 + (nF.rg - 0.5) * 0.02 * (1.0 - pudK), (1.0 - pudK) * 4.5).rgb; }
    outgoingLight = mix(outgoingLight - reflectedLight.indirectSpecular * wm, min(wr, vec3(12.0)), wF * mix(0.4, 1.0, pudK) * wm);
  }
#include <opaque_fragment>`;

// 앞마당 물웅덩이에 비친 모습: 바닥 아래에 뒤집힌 카메라를 두고 절반 크기로 한 번 더 그림 (높음 등급 전용)
export class PuddleMirror {
  constructor() {
    this.cam = new THREE.PerspectiveCamera(); this.cam.layers.enable(1); this.rt = null;
    this.bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.fwd = new THREE.Vector3(); this.up = new THREE.Vector3(); this.size = new THREE.Vector2();
  }
  off() { WET.reflOn.value = 0; WET.refl.value = BLANK; }
  dispose() { this.off(); if (this.rt) { this.rt.dispose(); this.rt = null; } }
  // y: 바닥 높이(화면 좌표), hide: 바닥 아래에 있어 거울 속에서 빼야 할 물체, sky: 카메라를 따라다니는 하늘
  render(renderer, scene, camera, y, hide, sky) {
    this.off(); if (camera.position.y <= y + 0.2) return;
    renderer.getDrawingBufferSize(this.size); const w = Math.max(64, this.size.x >> 1), h = Math.max(64, this.size.y >> 1);
    if (!this.rt) this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    else if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    const c = this.cam; camera.updateMatrixWorld();
    camera.getWorldDirection(this.fwd); this.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    c.position.set(camera.position.x, 2 * y - camera.position.y, camera.position.z);
    c.up.set(this.up.x, -this.up.y, this.up.z).negate();
    c.lookAt(c.position.x + this.fwd.x, c.position.y - this.fwd.y, c.position.z + this.fwd.z);
    c.near = camera.near; c.far = camera.far; c.projectionMatrix.copy(camera.projectionMatrix); c.projectionMatrixInverse.copy(camera.projectionMatrixInverse); c.updateMatrixWorld();
    WET.reflM.value.copy(this.bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const was = hide.map(o => o && o.visible), auto = renderer.shadowMap.autoUpdate, target = renderer.getRenderTarget();
    hide.forEach(o => { if (o) o.visible = false; });
    for (const s of sky) s.position.copy(c.position);
    renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, c);
    renderer.setRenderTarget(target); renderer.shadowMap.autoUpdate = auto;
    for (const s of sky) s.position.copy(camera.position);
    hide.forEach((o, i) => { if (o) o.visible = was[i]; });
    WET.refl.value = this.rt.texture; WET.reflOn.value = 1;
  }
}

// 재질 하나에 얼룩·균열·녹을 입힘. kind: concrete(콘크리트) · apron(앞마당 지면) · paint(칠한 철골) · steel(맨 금속) · panel(흰 외벽·탱크)
const WEATHER = {
  concrete: `
  float st = smoothstep(0.35, 0.72, nL.r), dr = smoothstep(0.5, 0.75, nM.a) * (1.0 - abs(nG.y));
  diffuseColor.rgb *= mix(0.62, 1.1, nL.r) * (0.86 + 0.28 * nF.g) * (1.0 - 0.28 * dr);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.70, 0.60), st * 0.5);
  crackK = nC.b; diffuseColor.rgb *= 1.0 - 0.6 * crackK;
  float burn = (1.0 - smoothstep(3.0, 10.5, length(vPadP.xz) + (nM.a - 0.5) * 6.0)) * step(-0.6, vPadP.y);
  diffuseColor.rgb *= 1.0 - 0.78 * burn; roughK = 0.92 + 0.08 * nF.g; bumpK = nF.g * 0.006 + nM.a * 0.012 - crackK * 0.02;`,
  apron: `
  float gray = 1.0 - smoothstep(0.02, 0.09, max(max(vColor.r, vColor.g), vColor.b) - min(min(vColor.r, vColor.g), vColor.b));
  vec2 slab = abs(fract(vPadP.xz / 8.0) - 0.5) * 8.0; float joint = smoothstep(3.93, 3.975, max(slab.x, slab.y));
  float tone = 0.92 + 0.16 * fract(sin(dot(floor(vPadP.xz / 8.0), vec2(12.9, 78.2))) * 43758.5);          // 콘크리트 판마다 조금씩 다른 색
  float oil = smoothstep(0.66, 0.78, nM.a) * smoothstep(0.45, 0.6, nL.r);
  vec3 g = diffuseColor.rgb * mix(0.62, 1.16, nL.r) * (0.88 + 0.24 * nF.g) * tone;
  g = mix(g, g * vec3(0.84, 0.76, 0.66), smoothstep(0.4, 0.75, nM.a) * 0.55); g *= 1.0 - 0.5 * oil;
  crackK = nC.b * gray; g *= (1.0 - 0.6 * nC.b) * (1.0 - 0.55 * joint);
  float jet = (1.0 - smoothstep(2.0, 9.0, abs(vPadP.x) + (nM.a - 0.5) * 5.0)) * smoothstep(24.0, 33.0, vPadP.z) * (1.0 - smoothstep(38.0, 62.0, vPadP.z));   // 화염유도로 끝의 그을음
  g *= 1.0 - 0.7 * jet;
  diffuseColor.rgb = mix(diffuseColor.rgb * mix(0.8, 1.15, nL.r), g, gray);
  roughK = mix(1.0, 0.96 - 0.35 * oil, gray); bumpK = (nF.g * 0.006 + nM.a * 0.01 - nC.b * 0.02 - joint * 0.03) * gray;`,
  paint: `
  float rust = smoothstep(0.62, 0.74, nM.a * 0.65 + nL.r * 0.42 + (nF.g - 0.5) * 0.16);
  float streak = smoothstep(0.55, 0.8, texture2D(uNoise, vec2((nG.x > nG.z ? vPadP.z : vPadP.x) * 0.9, vPadP.y * 0.045)).a) * (1.0 - abs(nG.y));
  diffuseColor.rgb *= mix(0.74, 1.12, nL.r) * (0.9 + 0.2 * nF.g);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19, 0.075, 0.03) * (0.6 + 0.8 * nF.g), max(rust * 0.8, streak * 0.28));
  roughK = mix(0.5 + 0.22 * nM.a, 0.94, rust); metalK = mix(metalnessFactor, 0.15, rust); bumpK = rust * (nF.g - 0.3) * 0.012;`,
  steel: `
  float worn = smoothstep(0.4, 0.7, nM.a);
  diffuseColor.rgb *= mix(0.7, 1.08, nL.r) * (0.92 + 0.16 * nF.g);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.12, 0.06), smoothstep(0.66, 0.78, nM.a * 0.6 + nL.r * 0.45) * 0.6);
  roughK = mix(0.24, 0.62, worn); bumpK = nF.g * 0.002;`,
  panel: `
  float run = texture2D(uNoise, vec2((nG.x > nG.z ? vPadP.z : vPadP.x) * 0.55, vPadP.y * 0.03)).a * (1.0 - abs(nG.y));       // 빗물 자국
  diffuseColor.rgb *= mix(0.84, 1.03, nL.r) * (1.0 - 0.3 * smoothstep(0.5, 0.78, run)) * (0.95 + 0.1 * nF.g);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.86, 0.76, 0.64), smoothstep(0.55, 0.8, run) * 0.5);
  roughK = 0.42 + 0.4 * nM.a; bumpK = nM.a * 0.003;`,
};
export function weather(m, kind, bump = true) {
  const wet = kind === 'concrete' || kind === 'apron';
  m.onBeforeCompile = sh => {
    sh.uniforms.uNoise = { value: noiseTexture() }; sh.uniforms.uPadO = PAD_ORIGIN;
    if (wet) Object.assign(sh.uniforms, { uWet: WET.k, uRain: WET.rain, uWetT: WET.time, uWetSky: WET.sky, uRefl: WET.refl, uReflM: WET.reflM, uReflOn: WET.reflOn });
    sh.vertexShader = 'varying vec3 vPadP; uniform vec3 uPadO;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
#ifdef USE_INSTANCING
  vPadP = (instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
  vPadP = (modelMatrix * vec4(transformed, 1.0)).xyz - uPadO;
#endif`);
    sh.fragmentShader = 'varying vec3 vPadP; uniform sampler2D uNoise;\n' + (wet ? WET_PARS : '') + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
  float roughK = roughness, metalK = metalness, bumpK = 0.0, crackK = 0.0, metalnessFactor = metalness;
  vec3 nG = abs(normalize(cross(dFdx(vPadP), dFdy(vPadP)) + 1e-9));
  vec2 pUv = nG.y > 0.6 ? vPadP.xz : nG.x > nG.z ? vPadP.zy : vPadP.xy;      // 면이 향한 쪽에 맞춰 무늬를 입힘
  vec4 nL = texture2D(uNoise, pUv * 0.043), nM = texture2D(uNoise, pUv * 0.21 + 0.37), nF = texture2D(uNoise, pUv * 0.9), nC = texture2D(uNoise, pUv * 0.075 + 0.11);
${WEATHER[kind]}${wet ? WET_COLOR.replaceAll('WET_AREA', kind === 'apron' ? 'gray' : '1.0') : ''}`)
      .replace('#include <opaque_fragment>', wet ? WET_LIGHT : '#include <opaque_fragment>')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughK, 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'metalnessFactor = metalK;')
      .replace('#include <normal_fragment_maps>', !bump ? '#include <normal_fragment_maps>' : `#include <normal_fragment_maps>
  {   // 높낮이로 빛을 받는 방향을 살짝 틀어 울퉁불퉁하게 (멀면 약하게)
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); float fade = 1.0 - smoothstep(25.0, 90.0, length(vViewPosition));
    vec3 r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1);
    vec3 gr = sign(det) * (dFdx(bumpK) * r1 + dFdy(bumpK) * r2) * fade * 1.6;
    normal = normalize(abs(det) * normal - gr);
  }`);
  };
  m.customProgramCacheKey = () => 'weather-' + kind + bump;
  return m;
}

// ── 로켓 외벽: 한 칸 = 1.96 m 정사각형. 패널 틈·리벳·용접선·점검 덮개를 높낮이로 그린 뒤 노멀맵으로 바꿈 ──
export const PANEL_M = 1.96;
let _hull = null;
export function hullMaps() {
  if (_hull) return _hull;
  const N = SMALL ? 512 : 1024, u = N / 1024;
  const canvas = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c; };
  const rnd = (() => { let k = 4711; return () => (k = (k * 16807) % 2147483647) / 2147483647; })();
  const hc = canvas(), h = hc.getContext('2d', { willReadFrequently: true });
  h.fillStyle = 'rgb(128,128,128)'; h.fillRect(0, 0, N, N);
  const line = (x0, y0, x1, y1, w, v) => { h.strokeStyle = `rgb(${v},${v},${v})`; h.lineWidth = w * u; h.beginPath(); h.moveTo(x0 * u, y0 * u); h.lineTo(x1 * u, y1 * u); h.stroke(); };
  const rivet = (x, y, r = 5) => { const g = h.createRadialGradient(x * u, y * u, 0, x * u, y * u, r * u); g.addColorStop(0, 'rgba(215,215,215,1)'); g.addColorStop(0.6, 'rgba(190,190,190,1)'); g.addColorStop(1, 'rgba(128,128,128,0)'); h.fillStyle = g; h.fillRect((x - r) * u, (y - r) * u, 2 * r * u, 2 * r * u); };
  // 용접선(가로): 물결 진 볼록한 띠
  for (const y of [256, 768]) for (let x = 0; x < 1024; x += 6) { h.fillStyle = 'rgb(168,168,168)'; h.beginPath(); h.ellipse((x + 3) * u, y * u, 4.5 * u, 6 * u, 0, 0, 7); h.fill(); }
  // 패널 틈(홈) + 양옆 리벳 줄
  for (const q of [0, 512, 1024]) { line(0, q, 1024, q, 6, 40); line(q, 0, q, 1024, 6, 40); }
  for (const q of [0, 512]) for (let t = 16; t < 1024; t += 32) for (const s of [-20, 20]) { const e = ((q + s) + 1024) % 1024; rivet(t, e); rivet(e, t); }
  // 점검 덮개
  h.strokeStyle = 'rgb(50,50,50)'; h.lineWidth = 5 * u; h.beginPath(); h.roundRect(640 * u, 90 * u, 230 * u, 120 * u, 22 * u); h.stroke();
  for (let i = 0; i < 6; i++) { rivet(662 + i * 37, 108, 4); rivet(662 + i * 37, 192, 4); }
  const src = h.getImageData(0, 0, N, N).data, H = (x, y) => src[(((y + N) % N) * N + ((x + N) % N)) * 4] / 255;
  const nz = noiseTexture().image.data, noise = (x, y, c, k) => nz[((Math.floor(y * k) & 255) * 256 + (Math.floor(x * k) & 255)) * 4 + c] / 255;
  const out = (fn, srgb) => {
    const c = canvas(), g = c.getContext('2d'), im = g.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = (y * N + x) * 4, v = fn(x, y); im.data[k] = v[0]; im.data[k + 1] = v[1]; im.data[k + 2] = v[2]; im.data[k + 3] = 255; }
    g.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const S = 256 / N, amp = 2.4 * u;
  const normal = out((x, y) => { const dx = (H(x + 1, y) - H(x - 1, y)) * amp, dy = (H(x, y + 1) - H(x, y - 1)) * amp, l = Math.hypot(dx, dy, 1); return [(-dx / l * 0.5 + 0.5) * 255, (dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255]; });
  // 거칠기: 칠한 면 0.6~0.85, 리벳 머리·용접선은 닳아 반들, 틈은 먼지로 무광
  const rough = out((x, y) => { const e = H(x, y), n = noise(x, y, 3, S) * 0.6 + noise(x, y, 0, S) * 0.4; let r = 0.62 + (n - 0.5) * 0.7; if (e > 0.6) r *= 0.72; if (e < 0.4) r = 1; const v = Math.max(0.3, Math.min(1, r)) * 255; return [v, v, v]; });
  // 색: 거의 흰색(재질 색이 곱해짐) + 옅은 얼룩과 흘러내린 자국, 틈은 어둡게
  const streaks = Array.from({ length: 14 }, () => [rnd() * N, (3 + rnd() * 12) * u, 0.03 + rnd() * 0.05, rnd() * N, (0.2 + rnd() * 0.5) * N]);
  const color = out((x, y) => {
    let v = 0.93 + (noise(x, y, 0, S) - 0.5) * 0.13 + (noise(x, y, 1, S * 2) - 0.5) * 0.025;
    for (const [sx, w, a, y0, len] of streaks) { const d = Math.abs(((x - sx + N * 1.5) % N) - N / 2), t = ((y - y0 + N) % N) / len; if (d < w && t < 1) v -= a * (1 - d / w) * (1 - t); }
    const e = H(x, y); if (e < 0.42) v *= 0.5 + e; const c = Math.max(0, Math.min(1, v)) * 255; return [c, c * 0.995, c * 0.98];
  }, true);
  return (_hull = { normal, rough, color });
}
// 작은 금속 부품용 거칠기 얼룩 (리벳 없음)
let _wear = null;
export function wearMap() {
  if (_wear) return _wear;
  const N = 256, nz = noiseTexture().image.data, d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { const v = Math.max(0.35, Math.min(1, 0.35 + nz[i * 4 + 3] / 255 * 0.85 + (nz[i * 4 + 1] / 255 - 0.5) * 0.12)) * 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return (_wear = t);
}
