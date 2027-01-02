// 달 착륙지: 달에 붙어 도는 좌표계와 지형(운석구덩이·굴곡). 그림(moonbase.js)과 물리(landing.js)가 같은 높이를 씀
import { MOON, moonState } from './moon.js';
const D2R = Math.PI / 180, R = MOON.R;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]);

export const SITES = { lm: { name: '고요의 바다', lat: 0.674, lon: 23.473 }, lk: { name: '폭풍의 바다', lat: 1, lon: -42 } };
export const PATCH = 9000;                 // 자세한 지형의 반지름 (m)
export const SAFE = [-110, 0];             // 안내 장치가 고르는 평평한 곳 (동쪽, 북쪽 m). 원래 목표 [0, 0]은 바위투성이 구덩이
export const PIT = 42;                     // 원래 목표에 있는 구덩이의 반지름
const CEN = [-70, 0], RINGS = 116, SEG = 192, R0 = 1.2, GROW = Math.pow(PATCH / R0, 1 / (RINGS - 1));

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function makeNoise(seed) {
  const r = rng(seed), T = Array.from({ length: 4096 }, r), at = (i, j) => T[((i & 63) * 64 + (j & 63))], s = t => t * t * (3 - 2 * t);
  return (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = s(x - i), v = s(y - j); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v - 0.5; };
}

export class Site {
  constructor(kit) {
    const s = SITES[kit], la = s.lat * D2R, lo = s.lon * D2R; this.name = s.name; this.kit = kit;
    this.u = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];   // 달 고정 좌표 (x = 지구 쪽, z = 북극)
    this.e = [-Math.sin(lo), Math.cos(lo), 0]; this.n = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
    const r = rng(kit === 'lm' ? 1969 : 1972), noise = makeNoise(kit === 'lm' ? 11 : 7), C = [[0, 0, PIT, 1]];
    for (let i = 0; i < 900 && C.length < 260; i++) {
      const a = r() * 6.283, q = 30 + Math.pow(r(), 1.7) * PATCH * 0.9, rad = Math.min(7 * Math.pow(r() + 1e-3, -0.62), 60 + q * 0.07), e = CEN[0] + Math.cos(a) * q, n = CEN[1] + Math.sin(a) * q;
      if (rad < 7 || Math.hypot(e - SAFE[0], n - SAFE[1]) < rad * 1.9 + 40 || Math.hypot(e, n) < rad + PIT * 1.4) continue;
      C.push([e, n, rad, 0.35 + 0.65 * r()]);
    }
    this.craters = C;
    const raw = (e, n) => {
      const q = Math.hypot(e - CEN[0], n - CEN[1]), fade = Math.max(0, 1 - Math.pow(q / (PATCH * 0.96), 6)), flat = 0.25 + 0.75 * Math.min(1, Math.hypot(e - SAFE[0], n - SAFE[1]) / 260);
      let h = (noise(e / 1300, n / 1300) * 44 + noise(e / 330 + 9, n / 330) * 9 * flat + noise(e / 70, n / 70 + 5) * 1.3 * flat);
      for (const [ce, cn, rad, f] of C) { const t = Math.hypot(e - ce, n - cn) / rad; if (t < 2.2) h += rad * 0.2 * f * (t < 1 ? (t * t - 1) * 0.78 + 0.22 * t * t : 0.22 * Math.exp(-(t - 1) * 3.2) * (t > 1.6 ? (2.2 - t) / 0.6 : 1)); }
      return h * fade;
    };
    const base = raw(SAFE[0], SAFE[1]);
    const H = this.H = new Float32Array(RINGS * SEG + 1); this.rings = RINGS; this.seg = SEG; this.cen = CEN;
    H[RINGS * SEG] = raw(CEN[0], CEN[1]); void base;
    for (let i = 0; i < RINGS; i++) for (let j = 0; j < SEG; j++) { const [e, n] = this.node(i, j); H[i * SEG + j] = raw(e, n); }
    // 바위: 구덩이 둘레에 몰려 있고, 멀리에도 조금씩. [동, 북, 반지름, 회전]
    const B = this.rocks = [];
    for (let i = 0; i < 190; i++) { const a = r() * 6.283, q = PIT * (0.75 + Math.pow(r(), 1.5) * 1.1); B.push([Math.cos(a) * q, Math.sin(a) * q, 0.18 + Math.pow(r(), 4) * 1.9, r() * 6]); }
    for (let i = 0; i < 260; i++) { const a = r() * 6.283, q = 7 + Math.pow(r(), 1.6) * 260, e = SAFE[0] + Math.cos(a) * q, n = SAFE[1] + Math.sin(a) * q; B.push([e, n, q < 26 ? 0.05 + 0.1 * r() : 0.07 + Math.pow(r(), 5) * 1.1, r() * 6]); }
  }
  node(i, j) { const q = R0 * Math.pow(GROW, i), a = j / SEG * Math.PI * 2; return [CEN[0] + Math.cos(a) * q, CEN[1] + Math.sin(a) * q]; }
  // 그물의 칸을 찾아 사이를 채움 (화면에 그려지는 삼각형과 거의 같은 높이)
  height(e, n) {
    const x = e - CEN[0], y = n - CEN[1], q = Math.hypot(x, y); if (q > PATCH) return 0;
    let a = Math.atan2(y, x) / (Math.PI * 2) * SEG; if (a < 0) a += SEG; const j = Math.floor(a) % SEG, j1 = (j + 1) % SEG, v = a - Math.floor(a), H = this.H;
    if (q < R0) { const o = H[RINGS * SEG], b = H[j] * (1 - v) + H[j1] * v; return o + (b - o) * q / R0; }
    const i = Math.min(RINGS - 2, Math.floor(Math.log(q / R0) / Math.log(GROW))), q0 = R0 * Math.pow(GROW, i), u = (q - q0) / (q0 * (GROW - 1)), at = (a1, b1) => H[a1 * SEG + b1];
    return (at(i, j) * (1 - v) + at(i, j1) * v) * (1 - u) + (at(i + 1, j) * (1 - v) + at(i + 1, j1) * v) * u;
  }
  slope(e, n) { const d = 1.6; return Math.hypot(this.height(e + d, n) - this.height(e - d, n), this.height(e, n + d) - this.height(e, n - d)) / (2 * d); }
  // 내리기 좋은 곳인지: 구덩이 안·가파른 곳·큰 바위 위가 아니어야 함
  danger(e, n) {
    if (Math.hypot(e, n) < PIT * 1.12) return '구덩이 위예요';
    if (this.rocks.some(b => b[2] > 0.3 && Math.hypot(e - b[0], n - b[1]) < b[2] + 1.7)) return '큰 바위가 있어요';
    return this.slope(e, n) > 0.16 ? '땅이 기울었어요' : null;
  }
  // 그 시각에 착륙지의 위쪽·동쪽·북쪽 (지구 기준 방향)과 달의 위치
  axes(clock) {
    const M = moonState(clock), x = mul(M.pos, -1 / MOON.D), y = [-x[1], x[0], 0], w = a => [x[0] * a[0] + y[0] * a[1], x[1] * a[0] + y[1] * a[1], a[2]];
    return { M, x, y, U: w(this.u), E: w(this.e), N: w(this.n) };
  }
  // (동, 북, 땅에서 높이) → 달 중심에서 본 위치
  rel(e, n, h, A) { const d = add(A.U, add(mul(A.E, e / R), mul(A.N, n / R))); return mul(d, (R + this.height(e, n) + h) / len(d)); }
  local(rel, A) { const r = len(rel), u = dot(rel, A.U) / r, e = R * dot(rel, A.E) / r / u, n = R * dot(rel, A.N) / r / u; return { e, n, h: r - R - (u > 0.9 ? this.height(e, n) : 0), far: u < 0.9 }; }
  ground(rel) { return [-MOON.W * rel[1], MOON.W * rel[0], 0]; }   // 달이 도는 데 따른 땅의 속도
}
