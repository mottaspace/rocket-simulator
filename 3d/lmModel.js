// 아폴로 달 착륙선: NASA 3D Resources의 공개 모형(Apollo Lunar Module)을 가볍게 줄여 씀 (앞 +x, 실제의 약 1/3)
import * as THREE from './vendor/three.module.min.js';
import { stdMat } from './rocketModel.js';

let parts = null;
// 꼭짓점·면을 읽어 부품별 지오메트리로. 실패하면 lander.js의 단순한 모형을 씀
export const lmReady = fetch(new URL('./models/lm.bin', import.meta.url)).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => {
  const n = new DataView(b).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), V = H.g.reduce((a, g) => a + g.v, 0);
  const P = new Int16Array(b, 4 + n, V * 4), N = new Int8Array(b, 4 + n + V * 8, V * 4), I = new Uint16Array(b, 4 + n + V * 12), out = [];
  let v0 = 0, i0 = 0;
  for (const g of H.g) {
    const pos = new Float32Array(g.v * 3), nor = new Float32Array(g.v * 3), uv = new Float32Array(g.v * 2);
    for (let i = 0; i < g.v; i++) {
      const s = (v0 + i) * 4; for (let k = 0; k < 3; k++) { pos[i * 3 + k] = P[s + k] / H.q; nor[i * 3 + k] = N[s + k] / 127; }
      const [x, y, z] = pos.subarray(i * 3, i * 3 + 3), ax = Math.abs(nor[i * 3]), ay = Math.abs(nor[i * 3 + 1]), az = Math.abs(nor[i * 3 + 2]);   // 무늬는 상자처럼 여섯 방향에서 비춤
      uv[i * 2] = ax > az && ax >= ay ? z : x; uv[i * 2 + 1] = ay > ax && ay > az ? z : y;
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(I.slice(i0, i0 + g.i), 1)); const [stage, m] = g.k.split('|'); out.push({ stage, m: m.replace(/SG.*|Gr.*/, ''), geo }); v0 += g.v; i0 += g.i;
  }
  parts = out; return true;
}).catch(e => { console.warn('착륙선 모형을 불러오지 못해 단순한 모형을 써요', e); return false; });
export const hasLM = () => !!parts;

// 높이 → 노멀 무늬. f(u, v): 0~1, 이어 붙일 수 있어야 함
function bumpTexture(N, k, f) {
  const h = new Float32Array(N * N), d = new Uint8Array(N * N * 4); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = f(i / N, j / N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = (h[j * N + (i + 1) % N] - h[j * N + (i + N - 1) % N]) * k, b = (h[((j + 1) % N) * N + i] - h[((j + N - 1) % N) * N + i]) * k, l = Math.hypot(a, b, 1), q = (j * N + i) * 4;
    d[q] = (-a / l * 0.5 + 0.5) * 255; d[q + 1] = (-b / l * 0.5 + 0.5) * 255; d[q + 2] = (1 / l * 0.5 + 0.5) * 255; d[q + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
// 구겨진 은박지: 흩어진 점마다 기울기가 다른 조각면 + 접힌 자국
function foilTexture() {
  const R = (i, s) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
  const layer = (G, s) => (u, v) => {
    const x = u * G, y = v * G, cx = Math.floor(x), cy = Math.floor(y); let f1 = 9, f2 = 9, t = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = (((cy + b) % G + G) % G) * G + ((cx + a) % G + G) % G, dx = cx + a + R(q, s) - x, dy = cy + b + R(q, s + 1) - y, r = Math.hypot(dx, dy); if (r < f1) { f2 = f1; f1 = r; t = dx * (R(q, s + 2) - 0.5) + dy * (R(q, s + 3) - 0.5); } else if (r < f2) f2 = r; }
    return t * 1.3 + Math.min(0.1, f2 - f1) * 0.5;
  };
  const a = layer(4, 1), b = layer(11, 7), c = layer(23, 13);
  return bumpTexture(256, 9, (u, v) => a(u, v) + b(u, v) * 0.5 + c(u, v) * 0.22);
}
// 상승단 겉판: 크기가 제각각인 얇은 판이 살짝 울어 있는 모양
const panelTexture = () => {
  const cuts = [[0, 0.31, 0.52, 0.86], [0, 0.22, 0.61, 0.78], [0, 0.4, 0.69, 0.9]], rows = [0, 0.27, 0.64], W = 0.006;
  const gap = (v, c) => { let m = 9; for (const q of c) { const d = Math.abs(v - q); m = Math.min(m, d, 1 - d); } return m; };
  return bumpTexture(256, 4, (u, v) => { const r = v < 0.27 ? 0 : v < 0.64 ? 1 : 2, e = Math.min(gap(u, cuts[r]), gap(v, rows)), w = Math.PI * 2; return Math.min(1, e / W) * 0.22 + 0.1 * Math.sin(u * w * 3 + Math.sin(v * w * 2) * 1.6) * Math.sin(v * w * 4 + Math.cos(u * w) * 2); });
};

let MAT = null;
function mats() {
  if (MAT) return MAT;
  const foil = foilTexture(), panel = panelTexture(), rep = (t, n) => { const c = t.clone(); c.repeat.set(n, n); c.needsUpdate = true; return c; }, f = rep(foil, 2.1), ff = rep(foil, 3.4), p = rep(panel, 1.5), S = (o, n, k) => stdMat({ ...o, ...(n ? { normalMap: n, normalScale: new THREE.Vector2(k, k) } : {}) });
  const gold = S({ color: 0xe0a13a, roughness: 0.3, metalness: 0.88 }, f, 1), black = S({ color: 0x17181b, roughness: 0.72, metalness: 0.15 }, f, 0.35), silver = S({ color: 0xc9ccd1, roughness: 0.36, metalness: 0.8 }, ff, 0.3);
  const alu = S({ color: 0xa4a6a8, roughness: 0.52, metalness: 0.45 }, p, 0.55), pale = S({ color: 0xc2c3c2, roughness: 0.6, metalness: 0.3 }, p, 0.4), dark = S({ color: 0x35373c, roughness: 0.62, metalness: 0.35 }, p, 0.4);
  return (MAT = {
    base: { blinn1: gold, blinn4: silver, blinn2: dark, blinn5: S({ color: 0x4b4a4c, roughness: 0.5, metalness: 0.65 }), blinn6: black, blinn7: S({ color: 0x6d675f, roughness: 0.42, metalness: 0.75 }, ff, 0.5) },
    leg: { blinn1: gold, blinn4: silver, blinn6: black, initialShading: dark, blinn9: S({ color: 0xa8591c, roughness: 0.38, metalness: 0.8 }, f, 1) },
    asc: { blinn1: S({ color: 0x8b8d91, roughness: 0.4, metalness: 0.75 }), blinn4: silver, blinn2: dark, blinn3: pale, blinn6: black, blinn7: S({ color: 0xd2d3d2, roughness: 0.5, metalness: 0.3 }), initialShading: alu, blinn10: stdMat({ color: 0xfff2c4, emissive: 0xfff0b8, emissiveIntensity: 0.8, roughness: 0.3 }) },
  });
}
// 안쪽으로 기운 삼각 창문 두 개 (실제처럼 아래를 내려다봄)
const WIN = [[[0.532, 0.524, -0.136], [0.509, 0.664, -0.26], [0.647, 0.691, -0.102]], [[0.512, 0.664, 0.226], [0.535, 0.529, 0.107], [0.647, 0.691, 0.073]]];
function windows(g) {
  const frame = stdMat({ color: 0x1b1c1f, roughness: 0.6 }), glass = stdMat({ color: 0x0c1420, roughness: 0.06, metalness: 0.9 });
  for (const T of WIN) for (const [k, lift, m] of [[0.9, 0.003, frame], [0.72, 0.006, glass]]) {
    const [a, b, c] = T.map(p => new THREE.Vector3(...p)), o = a.clone().add(b).add(c).divideScalar(3), n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const geo = new THREE.BufferGeometry().setFromPoints([a, b, c].map(p => p.sub(o).multiplyScalar(k).add(o).addScaledVector(n, lift))); geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2)); geo.computeVertexNormals(); g.add(new THREE.Mesh(geo, m));
  }
}
// stages: 'base'(하강단 몸통) 'leg'(다리) 'asc'(상승단, 바닥 y = 0)
export function lmParts(...stages) {
  const g = new THREE.Group(), M = mats(); for (const p of parts) if (stages.includes(p.stage)) g.add(new THREE.Mesh(p.geo, M[p.stage][p.m] || M.asc.blinn4)); if (stages.includes('asc')) windows(g); return g;
}
