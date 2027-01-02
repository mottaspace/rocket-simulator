// 달: 1/16 지구에 맞춰 거리·크기도 1/16로 줄임. 위치는 실제 시계로 계산해 어느 기기에서나 같아요.
// 중력은 '중력권(SOI)' 방식: 중력권 밖에서는 지구만, 안에서는 달만 끌어당긴다고 봄.
// 좌표는 언제나 지구 중심 기준이고, 달 근처에서는 달 기준 상대 위치·속도로 계산함. (physics3d.js가 이 파일을 쓰므로 여기서는 그쪽을 불러오지 않음)
const GM = 9.81 * 400000 * 400000, EARTH_TOP = 400000 + 45000;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export const MOON = { name: '달', R: 1737400 / 16, D: 384400000 / 16, g: 1.62 };
MOON.mu = MOON.g * MOON.R * MOON.R;
MOON.SOI = MOON.D * Math.pow(MOON.mu / GM, 0.4);          // 중력권 반지름 (약 4,100 km)
MOON.W = Math.sqrt(GM / MOON.D ** 3);                     // 공전 각속도
export const MOON_NORMAL = [0, 0, 1];                     // 궤도면의 법선: 발사장에서 정동쪽으로 쏘면 같은 면에 올라감 (지상국이 기다리지 않도록 단순화)
const EPOCH = Date.UTC(2026, 0, 1);

export const moonAngle = tMs => MOON.W * (tMs - EPOCH) / 1000;
export function moonState(tMs) {
  const u = moonAngle(tMs), c = Math.cos(u), s = Math.sin(u), w = MOON.D * MOON.W;
  return { pos: [MOON.D * c, MOON.D * s, 0], vel: [-w * s, w * c, 0] };
}

// 케플러 운동을 식으로 바로 계산 (보편 변수법): 몇 시간을 한 번에 건너뛰어도 정확함
function stumpff(z) {
  if (z > 1e-6) { const q = Math.sqrt(z); return [(1 - Math.cos(q)) / z, (q - Math.sin(q)) / (q * z)]; }
  if (z < -1e-6) { const q = Math.sqrt(-z); return [(1 - Math.cosh(q)) / z, (Math.sinh(q) - q) / (q * -z)]; }
  return [0.5 - z / 24, 1 / 6 - z / 120];
}
export function kepler(r0, v0, dt, mu) {
  const r = len(r0), vr = dot(r0, v0) / r, al = 2 / r - dot(v0, v0) / mu, sm = Math.sqrt(mu);
  const F = x => { const z = al * x * x, [C, S] = stumpff(z); return [r * vr / sm * x * x * C + (1 - al * r) * x * x * x * S + r * x - sm * dt, r * vr / sm * x * (1 - z * S) + (1 - al * r) * x * x * C + r, C, S, z]; };
  // F는 x에 대해 늘기만 하므로, 답을 사이에 가둔 뒤 뉴턴법 + 이분법으로 찾음
  let lo = 0, hi = sm * dt / r; for (let i = 0; i < 80 && F(hi)[0] < 0; i++) { lo = hi; hi *= 2; }
  let x = (lo + hi) / 2;
  for (let i = 0; i < 80; i++) {
    const [f, d] = F(x); if (f > 0) hi = x; else lo = x;
    let n = x - f / d; if (!(n > lo && n < hi)) n = (lo + hi) / 2;
    if (Math.abs(n - x) < 1e-10 * Math.max(1, Math.abs(x))) { x = n; break; } x = n;
  }
  const [, , C, S, z] = F(x), f = 1 - x * x / r * C, g = dt - x * x * x / sm * S, p = add(mul(r0, f), mul(v0, g)), q = len(p);
  return [p, add(mul(r0, sm / (q * r) * (z * S - 1) * x), mul(v0, 1 - x * x / q * C))];
}
export function periapsis(r, v, mu) { const h = len(cross(r, v)), e2 = 1 + (dot(v, v) - 2 * mu / len(r)) * h * h / (mu * mu); return h * h / mu / (1 + Math.sqrt(Math.max(0, e2))); }

// 엔진을 끈 채 날아가기. s = { pos, vel, body, clock(ms) }. 지면·대기권에 다가가면 멈추고 남은 시간을 돌려줌
export function coast(s, dt, each) {
  let { pos, vel, body, clock } = s, left = dt;
  for (let i = 0; i < 20000 && left > 1e-9; i++) {
    const M = moonState(clock), rm = sub(pos, M.pos), vm = sub(vel, M.vel), d = len(rm), inMoon = body === 'moon';
    if (!inMoon && d < MOON.SOI) { body = 'moon'; continue; }
    if (inMoon && d > MOON.SOI * 1.01) { body = 'earth'; continue; }
    const r = inMoon ? rm : pos, v = inMoon ? vm : vel, mu = inMoon ? MOON.mu : GM, top = inMoon ? MOON.R : EARTH_TOP, rl = len(r), sp = len(v);
    let h = Math.min(left, Math.max(5, (inMoon ? MOON.SOI * 1.01 - d : d - MOON.SOI) / Math.max(250, len(vm)) * 0.7));
    if (dot(r, v) < 0 && periapsis(r, v, mu) < top + 300) { const gap = rl - top - 1500; if (gap <= 0) break; h = Math.min(h, Math.max(0.5, gap / sp * 0.6)); }
    if (each) { h = Math.min(h, Math.max(2, 0.07 * rl / sp)); if (each(pos, vel, body, clock) === false) break; }
    const [p, q] = kepler(r, v, h, mu);
    clock += h * 1000; left -= h;
    if (inMoon) { const N = moonState(clock); pos = add(N.pos, p); vel = add(N.vel, q); } else { pos = p; vel = q; }
  }
  return { pos, vel, body, clock, left };
}

// 이대로 가면 달을 어떻게 지나는지. 달 중력권에 닿지 않으면 null
export function encounter(s, maxT = 220000) {
  let hit = s.body === 'moon' ? s : null;
  if (!hit) coast(s, maxT, (pos, vel, body, clock) => { if (body === 'moon') { hit = { pos, vel, body, clock }; return false; } });
  if (!hit) return null;
  const M = moonState(hit.clock), r = sub(hit.pos, M.pos), v = sub(hit.vel, M.vel), E = dot(v, v) / 2 - MOON.mu / len(r);
  return { clock: hit.clock, r, v, rp: periapsis(r, v, MOON.mu), E };
}
// 쌍곡선 접근에서 '빗나가는 거리' 벡터 b (달이 끌어당기지 않는다면 지나갈 지점)와 들어오는 방향 s
export function missVector(r, v) {
  const mu = MOON.mu, E = dot(v, v) / 2 - mu / len(r); if (E <= 0) return null;
  const vi = Math.sqrt(2 * E), h = cross(r, v), hl = len(h), ev = sub(mul(cross(v, h), 1 / mu), mul(r, 1 / len(r))), e = len(ev), P = mul(ev, 1 / e), Q = cross(mul(h, 1 / hl), P), c = -1 / e, n = Math.sqrt(1 - c * c);
  const sIn = mul(add(mul(P, c), mul(Q, -n)), -1);
  return { b: mul(cross(sIn, h), 1 / vi), s: sIn, vi };
}
// 근월점까지 걸리는 시간 (쌍곡선·타원 모두, 지나갔으면 음수)
export function timeToPeri(r, v, mu) {
  const rl = len(r), E = dot(v, v) / 2 - mu / rl, a = -mu / (2 * E), e = Math.max(1e-9, 1 - periapsis(r, v, mu) / a), rv = dot(r, v);
  if (E > 0) { const H = Math.asinh(rv / (e * Math.sqrt(-a * mu))); return -(e * Math.sinh(H) - H) * Math.sqrt(-a * a * a / mu); }
  const X = Math.atan2(rv / Math.sqrt(a * mu), 1 - rl / a); return -(X - e * Math.sin(X)) * Math.sqrt(a * a * a / mu);
}
