// 발사장 둘레의 실제 땅: 위성 사진(Sentinel-2·NASA)과 지형 높이로 만든 나로우주센터와 남해안
// 게임 지구는 실제의 1/16이라, 발사장 가까이는 실제 크기로 두고 멀어질수록 1/16로 이어지게 늘여 붙임
import * as THREE from './vendor/three.module.min.js';
import { PLANET, V, RUNWAY, LZ_LIST } from './physics3d.js';
import { noiseTexture } from './surfaces.js';

export const RANGE = 40000;            // 여기서부터는 지구 전체 사진과 같은 비율 (게임 m)
const REAL_R = PLANET.R * 16, SEA = -30, D2R = Math.PI / 180, EAST = [112, 22, 32, 24];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const warpK = d => 1 + 15 * Math.min(d / RANGE, 1);

// ── 셰이더: 늘여 붙이기와 사진 고르기 (P = 발사장에서 게임 x, z 방향으로 지면을 따라 잰 거리) ──
export const LAND_GLSL = `
uniform sampler2D uNaro; uniform sampler2D uNaroW; uniform sampler2D uGo; uniform sampler2D uGoW; uniform sampler2D uEast; uniform sampler2D uEastW; uniform mat3 uRot; uniform float uLand;
const float GROUND_R = ${PLANET.R.toFixed(1)}, RANGE = ${RANGE.toFixed(1)};
float warpK(float d){ return 1.0 + 15.0 * min(d / RANGE, 1.0); }
vec3 warpDir(vec2 P, float d){ float t = d * warpK(d) / (16.0 * GROUND_R); return vec3(P / max(d, 0.001) * sin(t), cos(t)).xzy; }
vec2 localOf(vec3 n){ float l = length(n.xz); return n.y > 0.0 ? n.xz / max(l, 1e-6) * asin(min(l, 1.0)) * GROUND_R : vec2(1e7); }
// base: 지구 전체 사진의 색과 바다. nw: 늘여 붙인 뒤의 게임 방향
vec4 landTex(vec2 P, float d, vec3 nw, vec4 base){
  if (uLand < 0.5) return base;
  vec3 e = uRot * nw; vec2 ll = degrees(vec2(atan(e.y, e.x), asin(clamp(e.z, -1.0, 1.0)))), eu = (ll - vec2(${EAST[0]}.0, ${EAST[1]}.0)) / vec2(${EAST[2]}.0, ${EAST[3]}.0), ed = min(eu, 1.0 - eu);
  vec2 r = d < RANGE ? vec2(-P.x, P.y) * warpK(d) : vec2(1e6); float q = length(r);
  vec2 dx = dFdx(eu), dy = dFdy(eu), rx = dFdx(r), ry = dFdy(r); if (length(rx) + length(ry) > 9e5) { rx = ry = vec2(1e4, 0.0); }
  float we = smoothstep(0.0, 0.08, min(ed.x, ed.y)), wg = 1.0 - smoothstep(40000.0, 57000.0, q), wn = 1.0 - smoothstep(7200.0, 9000.0, q);
  if (we > 0.0 && wg < 1.0) base = mix(base, vec4(textureGrad(uEast, eu, dx, dy).rgb, textureGrad(uEastW, eu, dx, dy).r), we);
  if (wg > 0.0 && wn < 1.0) base = mix(base, vec4(textureGrad(uGo, r / 120000.0 + 0.5, rx / 120000.0, ry / 120000.0).rgb, textureGrad(uGoW, r / 120000.0 + 0.5, rx / 120000.0, ry / 120000.0).r), wg);
  if (wn > 0.0) base = mix(base, vec4(textureGrad(uNaro, r / 19800.0 + 0.5, rx / 19800.0, ry / 19800.0).rgb, textureGrad(uNaroW, r / 19800.0 + 0.5, rx / 19800.0, ry / 19800.0).r), wn);
  return base;
}
`;

const pixels = (img, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
export const redMap = (img, w, h) => { const d = pixels(img, w, h), a = new Uint8Array(w * h); for (let i = 0; i < a.length; i++) a[i] = d[i * 4]; return { w, h, a }; };
const heightMap = (img, k) => { const w = img.width, h = img.height, d = pixels(img, w, h), a = new Float32Array(w * h); for (let i = 0; i < a.length; i++) a[i] = (d[i * 4] * 256 + d[i * 4 + 1]) / k; return { w, h, a }; };
// u: 왼→오, v: 아래→위 (0~1)
export function bilinear({ w, h, a }, u, v) {
  const x = clamp(u * w - 0.5, 0, w - 1.001), y = clamp((1 - v) * h - 0.5, 0, h - 1.001), i = x | 0, j = y | 0, s = x - i, t = y - j, k = j * w + i;
  return (a[k] * (1 - s) + a[k + 1] * s) * (1 - t) + (a[k + w] * (1 - s) + a[k + w + 1] * s) * t;
}

export async function loadLand(tierKey, base = 'textures/') {
  const L = new THREE.TextureLoader(), hi = tierKey === 'high', s = hi ? 2048 : 1024;
  const tex = (f, srgb) => L.loadAsync(base + f).then(t => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = tierKey === 'low' ? 1 : 8; return t; });
  const [naro, naroW, go, goW, east, eastW, h1, h2] = await Promise.all([tex(`naro_${s}.jpg`, true), tex('naro_water.png'), tex(`goheung_${s}.jpg`, true), tex('goheung_water.png'), tex(`east_${hi ? 4096 : 2048}.jpg`, true), tex('east_water.png'), tex('naro_h.png'), tex('korea_h.png')]);
  const P = pixels(naro.image, 1024, 1024);
  return { tex: { naro, naroW, go, goW, east, eastW }, naroW: redMap(naroW.image, 1024, 1024), goW: redMap(goW.image, 1024, 1024), eastW: redMap(eastW.image, 1024, 768), naroH: heightMap(h1.image, 64), koreaH: heightMap(h2.image, 16),
    photo: (x, z) => { const d = Math.hypot(x, z), k = warpK(d) / 19800, i = clamp(Math.floor((0.5 - x * k) * 1024), 0, 1023), j = clamp(Math.floor((0.5 - z * k) * 1024), 0, 1023), q = (j * 1024 + i) * 4; return [P[q], P[q + 1], P[q + 2]]; } };
}
export function landUniforms(earth, rot) {
  const l = earth && earth.land, t = l ? l.tex : {}, u = v => ({ value: v || null });
  return { uLand: { value: l ? 1 : 0 }, uNaro: u(t.naro), uNaroW: u(t.naroW), uGo: u(t.go), uGoW: u(t.goW), uEast: u(t.east), uEastW: u(t.eastW), uRot: { value: rot } };
}

// ── 바다를 메운 평지: 활주로·착륙장·진입로 (실제 섬에는 없는 게임 시설) ──
const local = p => { const n = V.norm(p), l = Math.hypot(n[0], n[2]), d = Math.asin(Math.min(1, l)) * PLANET.R; return [n[0] / (l || 1) * d, n[2] / (l || 1) * d]; };
const along = (a, b, w, ext = 0) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, ux: dx / l, uz: dz / l, L: l / 2 + ext, W: w }; };
const PLATS = (() => {
  const rc = local(RUNWAY.center), at = s => local(V.add(RUNWAY.center, V.mul(RUNWAY.dir, s * RUNWAY.len / 2))), end = at(1), z0 = local(LZ_LIST[0]), z1 = local(LZ_LIST[LZ_LIST.length - 1]), m = [(z0[0] + z1[0]) / 2, (z0[1] + z1[1]) / 2], k = l => 70 / Math.hypot(...l);
  void rc; return [along(at(-1), end, 75, 70), along(z0, z1, 62, 60), along([end[0] * k(end), end[1] * k(end)], end, 9), along([m[0] * k(m), m[1] * k(m)], m, 9)];
})();
const boxDist = (b, x, z) => { const dx = x - b.x, dz = z - b.z, a = Math.abs(dx * b.ux + dz * b.uz) - b.L, c = Math.abs(-dx * b.uz + dz * b.ux) - b.W; return Math.hypot(Math.max(a, 0), Math.max(c, 0)) + Math.min(Math.max(a, c), 0); };
const platDist = (x, z) => Math.min(...PLATS.map(b => boxDist(b, x, z)));

export class Terrain {
  constructor(earth, tierKey, rot, toEarth) {
    this.land = earth.land; this.earth = earth; this.toEarth = toEarth; this.key = tierKey;
    const [N, S] = tierKey === 'high' ? [200, 320] : tierKey === 'medium' ? [120, 192] : [64, 112]; this.N = N; this.S = S;
  }
  // 게임 방향(단위 벡터)이 바다인 정도 0~1
  water(n) {
    const [x, z] = n[1] > 0 ? local(n) : [1e7, 0], d = Math.hypot(x, z);
    if (d < RANGE) { const k = warpK(d); if (d < 230 || platDist(x, z) < 0) return 0; const q = d * k; if (q < 8300) return bilinear(this.land.naroW, 0.5 - x * k / 19800, 0.5 + z * k / 19800) / 255; if (q < 50000) return bilinear(this.land.goW, 0.5 - x * k / 120000, 0.5 + z * k / 120000) / 255; const t = d * k / REAL_R; n = [x / d * Math.sin(t), Math.cos(t), z / d * Math.sin(t)]; }
    const e = this.toEarth(n), lon = Math.atan2(e[1], e[0]) / D2R, lat = Math.asin(clamp(e[2], -1, 1)) / D2R, u = (lon - EAST[0]) / EAST[2], v = (lat - EAST[1]) / EAST[3];
    if (Math.min(u, v, 1 - u, 1 - v) > 0.04) return bilinear(this.land.eastW, u, v) / 255;
    return bilinear(this.earth.waterMap, lon / 360 + 0.5, lat / 180 + 0.5) / 255;
  }
  // 사진과 지형 자료로 정한 땅 높이 (발사장 = 0, 바다 = -30)
  natural(x, z) {
    const d = Math.hypot(x, z); if (d < 120) return -0.05;
    const k = warpK(d), q = d * k, near = bilinear(this.land.naroH, 0.5 - x * k / 19800, 0.5 + z * k / 19800), w1 = 1 - step(7200, 9000, q);
    let h = w1 > 0 ? near * w1 : 0; if (w1 < 1) h += (1 - w1) * bilinear(this.land.koreaH, 0.5 - x * k / 600000, 0.5 + z * k / 600000);
    h = h / k * (1 + 0.7 * (1 - 1 / k)) * (1 - step(20000, 26500, d)); h = Math.max(2, h - 95 * Math.exp(-((d / 1500) ** 2)));
    const s = Math.sin(d / PLANET.R), n = [x / d * s, Math.cos(d / PLANET.R), z / d * s], w = this.water(n);
    let y = mix(SEA + 2 + h, SEA - 0.6, step(0.25, 0.7, w));
    const p = platDist(x, z); y = Math.min(y, -3 + Math.max(0, p - 130) * 0.4);
    return mix(-0.05, y, step(165, 285, d));
  }
  // 그린 면과 똑같은 높이 (나무·착지·카메라가 땅에 딱 맞게)
  meshY(x, z) {
    const d = Math.hypot(x, z); if (d >= RANGE || d < this.R0) return d < this.R0 ? 0 : SEA;
    const f = Math.pow((d - this.R0) / (RANGE - this.R0), 1 / 2.6) * this.N, i = Math.min(this.N - 1, f | 0), a = ((Math.atan2(z, x) / (2 * Math.PI) + 1) % 1) * this.S, j = a | 0, t = a - j, r0 = this.rad[i], s = (d - r0) / (this.rad[i + 1] - r0), Y = this.Y, S = this.S, j1 = (j + 1) % S, j0 = j % S;
    return mix(mix(Y[i * S + j0], Y[i * S + j1], t), mix(Y[(i + 1) * S + j0], Y[(i + 1) * S + j1], t), s);
  }
  floor(x, z) { const d = Math.hypot(x, z); if (d < 170 || platDist(x, z) < 4) return 0; return Math.max(SEA, this.meshY(x, z)); }
  floorAt(pos) { const n = V.norm(pos); if (n[1] < 0.99) return null; const [x, z] = local(n); return Math.hypot(x, z) < 27000 ? this.floor(x, z) : null; }

  build(R0, colorAt, uniforms, gtex, shadows, glsl) {
    const { N, S } = this, g = new THREE.Group(), c = new THREE.Color(); this.R0 = R0; this.rad = []; this.Y = new Float32Array((N + 1) * S);
    const pos = new Float32Array((N + 1) * S * 3), P = new Float32Array((N + 1) * S * 2), col = new Float32Array((N + 1) * S * 3), idx = [];
    for (let i = 0; i <= N; i++) {
      const d = R0 + (RANGE - R0) * Math.pow(i / N, 2.6), th = d / PLANET.R; this.rad.push(d);
      for (let j = 0; j < S; j++) {
        const a = j / S * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a), k = i * S + j, y = i === N ? SEA - 2 : this.natural(ux * d, uz * d), R = PLANET.R + y; this.Y[k] = y;
        pos[k * 3] = R * Math.sin(th) * ux; pos[k * 3 + 1] = R * Math.cos(th) - PLANET.R; pos[k * 3 + 2] = R * Math.sin(th) * uz; P[k * 2] = ux * d; P[k * 2 + 1] = uz * d;
        if (d < 900) { colorAt(ux * d, uz * d, c); col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b; }
        if (i < N) { const b = i * S + (j + 1) % S, e = k + S, f = b + S; idx.push(k, b, e, b, f, e); }
      }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aP', new THREE.BufferAttribute(P, 2)); geo.setAttribute('aCol', new THREE.BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(P.map(v => v / 30), 2)); geo.setIndex(idx); geo.computeVertexNormals();
    this.mesh = new THREE.Mesh(geo, groundMaterial(uniforms, gtex, this.key, glsl)); this.mesh.receiveShadow = shadows; g.add(this.mesh);
    this.plats = platforms(); this.plats.receiveShadow = shadows; g.add(this.plats); return g;
  }
}

// 지면 재질: 사진 + 가까이서 보이는 숲·풀 잔무늬, 바다는 물결과 햇빛 반사
function groundMaterial(uniforms, gtex, key, glsl) {
  const m = new THREE.MeshStandardMaterial({ map: gtex, roughness: 1 }), rich = key !== 'low'; m.userData.u = { uSky: { value: new THREE.Color(0.3, 0.47, 0.78) }, uT: { value: 0 } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms, m.userData.u, { uNz: { value: noiseTexture() } });
    sh.vertexShader = 'attribute vec2 aP; attribute vec3 aCol; varying vec2 vP; varying vec3 vCol; varying vec3 vPw;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vP = aP; vCol = aCol; vPw = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = `varying vec2 vP; varying vec3 vCol; varying vec3 vPw; uniform sampler2D uSurf; uniform sampler2D uNz; uniform vec3 uSky; uniform float uT;\n` + glsl + LAND_GLSL + `
vec3 bumpy(vec3 P, vec3 N, float h){ vec3 a = dFdx(P), b = dFdy(P), r1 = cross(b, N), r2 = cross(N, a); float det = dot(a, r1); return normalize(abs(det) * N - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)); }
` + sh.fragmentShader
      .replace('#include <map_fragment>', `
  float gd = length(vP), vd = length(vViewPosition), hB = 0.0; vec3 nw = warpDir(vP, gd); vec4 bs = sampleSph(uSurf, nw, 0.0); vec4 L = landTex(vP, gd, nw, vec4(pow(bs.rgb, vec3(2.2)), bs.a));
  float wat = smoothstep(0.35, 0.65, L.a) * smoothstep(215.0, 285.0, gd), k1 = 1.0 - smoothstep(500.0, 3500.0, vd), k2 = 1.0 - smoothstep(3000.0, 22000.0, vd);
  vec3 cc = min(L.rgb, vec3(0.34, 0.33, 0.31)); cc = mix(vCol, cc, smoothstep(150.0, 420.0, gd));
  vec4 n1 = texture2D(uNz, vP * 0.019), n2 = texture2D(uNz, vP * 0.0031 + 0.37), n3 = texture2D(uNz, vP * 0.083 + 0.11);
  float wood = smoothstep(0.0, 0.018, cc.g - max(cc.r, cc.b) * 1.02) * smoothstep(150.0, 420.0, gd), edge = 1.0 - smoothstep(0.02, 0.35, L.a);
  cc *= 1.0 + k2 * ((n2.r - 0.5) * 0.5 + (n2.a - 0.5) * 0.35) + k1 * ((n1.a - 0.5) * mix(0.35, 1.0, wood) + (n3.r - 0.5) * mix(0.3, 0.7, wood));
  hB = (n1.a * 7.0 + n3.r * 2.2) * wood * k1 + n2.a * 16.0 * wood * k2;
  cc = mix(cc, vec3(0.30, 0.27, 0.22) * (0.6 + 0.8 * n1.a), (1.0 - edge) * (1.0 - wat) * 0.7 * step(300.0, gd) * (1.0 - smoothstep(2500.0, 4500.0, gd)));         // 바닷가 바위와 모래
  vec2 wv = vP * 0.011; float w1 = texture2D(uNz, wv + vec2(uT * 0.0021, uT * 0.0013)).a, w2 = texture2D(uNz, wv * 3.7 - vec2(uT * 0.004, -uT * 0.003)).a, w3 = texture2D(uNz, wv * 0.19 + uT * 0.0002).r;
  vec3 sea = L.rgb * (0.82 + 0.36 * w3); float foam = smoothstep(0.36, 0.5, L.a) * (1.0 - smoothstep(0.55, 0.93, L.a)) * smoothstep(0.42, 0.62, w1 * 0.6 + w2 * 0.45) * k2 * step(285.0, gd);
  sea = mix(sea, vec3(0.62, 0.66, 0.68), foam * 0.75);
  diffuseColor.rgb = mix(cc * mix(vec3(1.0), texture2D(map, vMapUv).rgb * 1.2, k1), sea, wat);
  hB = mix(hB, (w1 * 1.1 + w2 * 0.35) * (1.0 - smoothstep(300.0, 5000.0, vd)), wat);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(1.0, mix(0.34, 0.95, smoothstep(1500.0, 16000.0, vd)), wat * (1.0 - foam));')
      .replace('#include <normal_fragment_maps>', rich ? '#include <normal_fragment_maps>\n normal = bumpy(-vViewPosition, normal, hB);' : '#include <normal_fragment_maps>')
      .replace('#include <opaque_fragment>', `float fr = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0); outgoingLight = mix(outgoingLight, uSky * 0.9, wat * (0.03 + 0.55 * fr) * (1.0 - 0.75 * smoothstep(6000.0, 26000.0, vd)));
 float pm = smoothstep(6000.0, 20000.0, vd); if (pm > 0.0) { float th = gd / GROUND_R; outgoingLight = mix(outgoingLight, shadePlanet(L.rgb, L.a, vec3(vP / max(gd, 0.001) * sin(th), cos(th)).xzy, vPw), pm); }
#include <opaque_fragment>`)
      .replace('#include <fog_fragment>', '#ifdef USE_FOG\n gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar, vFogDepth) * (1.0 - pm));\n#endif');
  };
  return m;
}
// 메운 땅: 평평한 윗면과 바위 비탈
function platforms() {
  const pos = [], col = [], idx = []; let base = 0;
  PLATS.forEach((b, q) => {
    const road = b.W < 20, sl = road ? 16 : 42, n = Math.ceil(b.L / 30), T = [-b.L - sl, ...Array.from({ length: n + 1 }, (_, i) => -b.L + 2 * b.L * i / n), b.L + sl], C = [-b.W - sl, -b.W, -b.W + 5, 0, b.W - 5, b.W, b.W + sl];
    T.forEach((t, i) => C.forEach((c, j) => {
      const out = !i || i === T.length - 1 || !j || j === C.length - 1, x = b.x + b.ux * t - b.uz * c, z = b.z + b.uz * t + b.ux * c, d = Math.hypot(x, z), th = d / PLANET.R, R = PLANET.R + (out ? SEA - 2 : road ? -0.22 : -0.14), v = 0.9 + 0.2 * Math.abs(Math.sin(i * 12.9 + j * 78.2) * 43758.5 % 1);
      pos.push(R * Math.sin(th) * x / d, R * Math.cos(th) - PLANET.R, R * Math.sin(th) * z / d);
      const k = out ? [0.07, 0.068, 0.062] : road ? [0.13, 0.13, 0.135] : j === 1 || j === 5 ? [0.16, 0.15, 0.13] : q ? [0.19, 0.19, 0.185] : [0.10, 0.145, 0.06]; col.push(k[0] * v, k[1] * v, k[2] * v);
    }));
    const m = C.length; for (let i = 0; i < T.length - 1; i++) for (let j = 0; j < m - 1; j++) { const a = base + i * m + j; idx.push(a, a + 1, a + m, a + 1, a + m + 1, a + m); } base += T.length * m;
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
}

// 나무 한 그루: 울퉁불퉁한 둥근 수관
export function treeGeometry(detail) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, c = new Float32Array(p.count * 3), h = (x, y, z) => { const s = Math.sin(x * 12.9 + y * 78.2 + z * 37.7) * 43758.5; return s - Math.floor(s); };
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.78 + 0.42 * h(Math.round(x * 50), Math.round(y * 50), Math.round(z * 50)), s = 0.45 + 0.55 * (y * 0.5 + 0.5); p.setXYZ(i, x * k * 2.5, 3.9 + y * k * 3.4, z * k * 2.5); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = s; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); 
  const N = g.attributes.normal; for (let i = 0; i < p.count; i++) { const n = new THREE.Vector3(p.getX(i) / 2.5, (p.getY(i) - 3.0) / 3.2, p.getZ(i) / 2.5).normalize(); N.setXYZ(i, n.x, n.y, n.z); } return g;   // 매끈한 둥근 빛
}
export { platDist };
