// 3차원 로켓 비행 물리 (행성 중심 = 원점, 단위 m, 배열 [x, y, z])
// 설계 = { stack: [부품 id, 위→아래], radial: [{ at, id, n }], livery, flame, launch }
import { MOON, moonState, coast } from './moon.js';
const { PARTS } = window.Parts;

export const PLANET = { R: 400000, g0: 9.81, atm: 45000, rho0: 1.2, H: 5500 };
PLANET.mu = PLANET.g0 * PLANET.R * PLANET.R;
export const SUN = (() => { const l = Math.hypot(0.55, 0.62, 0.56); return [0.55 / l, 0.62 / l, 0.56 / l]; })();

const G0 = 9.81, DT = 0.02;
const AREA = Math.PI * 0.625 * 0.625;
const CHUTE_AREA = 400, CHUTE_CD = 1.3, CHUTE_SAFE_SPEED = 250, CHUTE_SAFE_ALT = 20000;
const fmtImpact = v => Math.round(v).toLocaleString('ko-KR');
const ROT_RATE = 0.9, SAFE_LANDING = 12, RADIAL_DEC_MASS = 50;
// 실패 기준 (모의 비행으로 맞춘 값 — 자동 비행의 최대값보다 넉넉하게)
// 엄빌리칼 타워(K134) 위치: 발사장 기준 x(서쪽), 한 변의 절반, 높이(로켓에 맞춰 launchpad.js가 바꿈)
export const PAD_TOWER = { x: -7.4, z: 0, half: 3, h: 34 };
export const LIMITS = { maxQ: 110000, sideLoad: 14000, heatNoShield: 450, heatShield: 3200, unstableAoa: 0.22, unstableQ: 7000 };
const BALLOON_TOP = 18000, BALLOON_CLIMB = 30, RAIL_SPEED = 110, SAIL_FORCE = 150;

// ── 벡터 도우미 ──
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]),
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  rot: (v, k, t) => {
    const c = Math.cos(t), s = Math.sin(t), kv = V.cross(k, v), d = V.dot(k, v) * (1 - c);
    return [v[0] * c + kv[0] * s + k[0] * d, v[1] * c + kv[1] * s + k[1] * d, v[2] * c + kv[2] * s + k[2] * d];
  },
  // a를 b 쪽으로 최대 각 maxAng만큼 돌린 단위벡터
  toward: (a, b, maxAng) => {
    const ang = Math.acos(Math.max(-1, Math.min(1, V.dot(a, b))));
    if (ang < 1e-6) return a;
    let axis = V.cross(a, b); if (V.len(axis) < 1e-9) return a;
    return V.norm(V.rot(a, V.norm(axis), Math.min(ang, maxAng)));
  },
  angle: (a, b) => Math.acos(Math.max(-1, Math.min(1, V.dot(V.norm(a), V.norm(b))))),
};

export function density(alt) { return alt >= PLANET.atm ? 0 : PLANET.rho0 * Math.exp(-Math.max(0, alt) / PLANET.H); }
function soundSpeed(alt) { return alt < 11000 ? 340 - alt * 0.004 : 296; }
function machFactor(M) { return 1 + 0.9 * Math.exp(-Math.pow((M - 1.05) / 0.3, 2)) + (M > 1.05 ? 0.3 : 0); }

export function horizon(pos) {
  const up = V.norm(pos);
  let north = V.sub([0, 0, 1], V.mul(up, up[2]));
  if (V.len(north) < 1e-6) north = V.sub([1, 0, 0], V.mul(up, up[0]));
  north = V.norm(north);
  return { up, north, east: V.cross(north, up) }; // 오른손 좌표계에서 실제 지리상 동쪽
}

export function orbit(r, v, body = PLANET) {
  const mu = body.mu, rl = V.len(r), v2 = V.dot(v, v);
  const h = V.cross(r, v), hl = V.len(h);
  const eps = v2 / 2 - mu / rl;
  const ev = V.sub(V.mul(V.cross(v, h), 1 / mu), V.mul(r, 1 / rl));
  const e = V.len(ev), p = hl * hl / mu;
  let ra = Infinity, rp = p / (1 + e), a = Infinity;
  if (eps < 0) { a = -mu / (2 * eps); ra = a * (1 + e); rp = a * (1 - e); }
  const P = e > 1e-6 ? V.mul(ev, 1 / e) : V.norm(r);
  const hn = hl > 1e-9 ? V.mul(h, 1 / hl) : horizon(r).north;
  const Q = V.cross(hn, P);
  return { e, p, a, eps, P, Q, ap: ra - body.R, pe: rp - body.R, escape: eps >= 0, flat: hl < 1 };
}


// ───────── 부스터 재착륙 (팰컨 9·팰컨 헤비·슈퍼 헤비처럼) ─────────
// 착륙 다리나 격자 날개가 달린 단은 연료를 15% 남기고 분리되어 스스로 돌아와 착륙해요.
export const RESERVE = 0.22;
const PAD_POS = [0, PLANET.R, 0];
// 발사장 옆 착륙장(LZ): 발사장에서 남동쪽 약 1.3 km (늘 육지)
const lzAt = (e, n) => { const hz = horizon(PAD_POS); return V.mul(V.norm(V.add(PAD_POS, V.add(V.mul(hz.east, e), V.mul(hz.north, n)))), PLANET.R); };
export const LZ_LIST = [lzAt(900, -900), lzAt(1000, -800)];   // 착륙장 2곳 (팰컨 헤비 부스터 2개가 나란히 내림)
export const LZ_POS = LZ_LIST[0];

// ───────── 우주왕복선 활공 ─────────
// 활주로: 발사장에서 궤도가 지나가는 방향(북동쪽, 방위 약 49°)과 나란히, 발사장 남서쪽 2.6 km
export const GEAR_H = 1.35;        // 바퀴를 내렸을 때 궤도선 꼬리 아래(원점)가 땅에서 떠 있는 높이 (m)
export const GLIDE_S = 18;          // 궤도선 날개 넓이 (m², 1/16 지구에 맞춤)
export const RUNWAY = (() => {
  const hz = horizon(PAD_POS), az = Math.asin(Math.min(1, Math.cos(51.6 * Math.PI / 180) / Math.cos(34.43 * Math.PI / 180)));
  const H = V.norm(V.add(V.mul(hz.north, Math.cos(az)), V.mul(hz.east, Math.sin(az))));
  const center = V.mul(V.norm(V.add(PAD_POS, V.mul(H, -2600))), PLANET.R), up = V.norm(center);
  const dir = V.norm(V.sub(H, V.mul(up, V.dot(H, up))));
  return { center, dir, side: V.norm(V.cross(dir, up)), len: 2400, width: 80 };
})();
// 활주로 기준 위치: along = 활주로 방향(+는 발사장 쪽 끝), cross = 옆
export function runwayLocal(pos) {
  const d = V.sub(V.mul(V.norm(pos), PLANET.R), RUNWAY.center);
  return { along: V.dot(d, RUNWAY.dir), cross: V.dot(d, RUNWAY.side) };
}
// 날개 공기력: 받음각이 클수록 양력↑(45°에서 최대), 항력도 커짐. 에어브레이크는 항력만 키움
export function glideAero(rho, rel, fwd, brake) {
  const va = V.len(rel); if (va < 0.01 || rho <= 0) return { F: [0, 0, 0], CL: 0, aoa: 0 };
  const r = V.mul(rel, 1 / va), aoa = V.angle(fwd, r), n0 = V.sub(fwd, V.mul(r, V.dot(fwd, r))), nl = V.len(n0);
  const qS = 0.5 * rho * va * va * GLIDE_S, CL = 0.95 * Math.sin(2 * Math.min(aoa, Math.PI / 2)), CD = 0.05 + 1.6 * Math.sin(aoa) ** 2 + (brake || 0) * 0.3;
  let F = V.mul(r, -qS * CD);
  if (nl > 1e-6) F = V.add(F, V.mul(n0, qS * CL / nl));
  return { F, CL, aoa };
}
export const SEA_DECK = -29;     // 해상 착륙선 갑판 높이 (바다 표면이 행성 반지름보다 30 m 낮게 그려짐)
const surfDist = (a, b) => PLANET.R * Math.acos(Math.max(-1, Math.min(1, V.dot(V.norm(a), V.norm(b)))));

// 분리된 단을 착륙선(lander)으로 만들기. 연료로 낼 수 있는 Δv를 보고 착륙장 귀환 또는 해상 착륙을 고름
export function makeLander(d, info) {
  const m0 = info.dry + info.fuel, ve = info.isp * G0, dv = ve * Math.log(m0 / info.dry);
  const hz = horizon(d.pos), vh = V.sub(d.vel, V.mul(hz.up, V.dot(d.vel, hz.up)));
  const backDv = V.len(vh) * 1.9 + 250;
  const L = { ...info, phase: 'flip', burn: 0, legs: false, grid: false, t: 0, result: null, dv, entryDone: false };
  if (dv > backDv + 600) { L.mode = 'rtls'; L.target = LZ_LIST[(info.slot || 0) % LZ_LIST.length].slice(); L.ground = 0; }
  else {
    const pr = predictImpact(d.pos, d.vel, 'booster', 2.0 * AREA * (info.area || 1) / m0);
    L.mode = 'ship'; L.target = pr.orbit ? V.mul(V.norm(d.pos), PLANET.R) : pr.pos; L.ground = SEA_DECK; L.phase = 'coast';
  }
  return L;
}

// 착륙선 한 걸음 (h초)
function landerStep(d, h) {
  const L = d.lander;
  if (L.result) return;
  const r = V.len(d.pos), alt = r - PLANET.R, up = V.mul(d.pos, 1 / r), hz = horizon(d.pos);
  const g = PLANET.mu / (r * r), m = L.dry + L.fuel, Tmax = L.thrust;
  const vz = V.dot(d.vel, up), vh = V.sub(d.vel, V.mul(up, vz));
  const tgtH = (() => { const t = V.sub(L.target, d.pos); return V.sub(t, V.mul(up, V.dot(t, up))); })();
  const dist = V.len(tgtH), hAlt = alt - L.ground;
  let dir = null, thr = 0, aLat = [0, 0, 0];
  L.t += h;
  L.grid = hAlt < 70000 && L.phase !== 'flip' && L.phase !== 'boost';
  if (L.phase === 'flip') {                        // 엔진이 돌아갈 방향으로 뒤집기
    dir = V.norm(V.mul(vh, -1)); if (L.t > 3) L.phase = L.mode === 'rtls' ? 'boost' : 'coast';
  } else if (L.phase === 'boost') {                // 역추진: 떨어질 곳이 착륙장이 되도록 (0.5초마다 낙하 지점 다시 계산)
    if ((L.predT = (L.predT || 0) - h) <= 0) {
      L.predT = 0.1;
      const pr = predictImpact(d.pos, d.vel, null, 2.0 * AREA * (L.area || 1) / m);
      L.predErr = pr.orbit ? tgtH : (() => { const e = V.sub(L.target, pr.pos); return V.sub(e, V.mul(up, V.dot(e, up))); })();
    }
    const e = L.predErr, landFuel = L.dry * (Math.exp(450 / (L.isp * G0)) - 1);
    if (V.len(e) < 120 || L.fuel <= landFuel) L.phase = 'coast';
    else { dir = V.norm(e); thr = V.dot(d.fwd, dir) > 0.97 ? Math.min(1, V.len(e) / 40000 + 0.04) : 0; }
  }
  if (L.phase === 'coast' || L.phase === 'entry') {
    // 격자 날개로 목표 쪽으로 미끄러지기 (공기가 짙을수록 잘 듦)
    const rho = density(Math.max(0, alt)), q = 0.5 * rho * V.dot(d.vel, d.vel);
    const tf = Math.max(6, hAlt / Math.max(30, -vz)), want = V.mul(tgtH, 1 / tf), err = V.sub(want, vh), lim = Math.min(35, q / 700);
    if (V.len(err) > 0) aLat = V.mul(V.norm(err), Math.min(lim, V.len(err) * 0.8));
    dir = V.norm(V.mul(d.vel, -1));
    // 재진입 연소: 공기가 짙어지기 전에 속도를 줄여 열을 막음
    const landFuel = L.dry * (Math.exp(430 / (L.isp * G0)) - 1);
    if (!L.entryDone && hAlt < 32000 && hAlt > 9000 && V.len(d.vel) > (L.phase === 'entry' ? 480 : 700) && L.fuel > landFuel) { L.phase = 'entry'; thr = 1; }
    else if (L.phase === 'entry') { L.phase = 'coast'; L.entryDone = true; }
    // 착륙 연소 시작: 지금 속도를 멈추는 데 걸리는 시간보다 땅까지 남은 시간이 짧아지면
    const aMax = Tmax / m - g, sp = V.len(d.vel);
    if (aMax > 1 && vz < 0 && (hAlt <= vz * vz / (2 * aMax * 0.8) + 60 || hAlt / -vz <= V.len(vh) / (aMax * 0.5))) L.phase = 'land';
  }
  if (L.phase === 'land') {                        // 착륙 연소: 땅에 닿을 때 속도가 0이 되도록 (호버슬램)
    const hh = Math.max(0.5, hAlt - 0.5);
    const az = vz < -2 ? g + vz * vz / (2 * hh) * 1.08 : g + (-1.5 - vz) * 2.5;
    const tgo = Math.max(1, hh / Math.max(2, -vz));
    const aH = V.add(V.mul(vh, -1.25 / tgo), V.mul(tgtH, Math.min(1, hAlt / 300) * 0.8 / (tgo * tgo)));
    const A = V.add(V.mul(up, Math.max(0, az)), aH);
    dir = V.norm(A); thr = Math.max(0, Math.min(1, V.len(A) * m / Tmax));
    if (thr < 0.05) thr = 0;
    L.legs = L.legs || hAlt < 800;
  }
  if (L.fuel <= 0) thr = 0;
  // 자세: 원하는 방향으로 빠르게 돌림
  if (dir) d.fwd = V.toward(d.fwd, dir, 1.6 * h);
  const thrust = Tmax * thr;
  if (thrust > 0) L.fuel = Math.max(0, L.fuel - thrust / (L.isp * G0) * h);
  L.burn = thr;
  // 힘: 추력 + 중력 + 공기저항(엔진 쪽이 앞이라 뭉툭) + 격자 날개
  const rho = density(Math.max(0, alt)), sp = V.len(d.vel);
  const drag = sp > 0 ? V.mul(d.vel, -0.5 * rho * sp * (L.grid ? 2.0 : 1.0) * AREA * (L.area || 1) / m) : [0, 0, 0];
  const acc = V.add(V.add(V.mul(d.fwd, thrust / m), V.mul(up, -g)), V.add(drag, aLat));
  d.vel = V.add(d.vel, V.mul(acc, h));
  d.pos = V.add(d.pos, V.mul(d.vel, h));
  const nAlt = V.len(d.pos) - PLANET.R - L.ground;
  if (nAlt <= 0) {
    const speed = V.len(d.vel), tilt = V.angle(d.fwd, up), miss = surfDist(d.pos, L.target);
    d.pos = V.mul(V.norm(d.pos), PLANET.R + L.ground);
    const ok = speed < 6 && tilt < 0.3 && (L.mode === 'rtls' ? miss < 150 : miss < 60);
    L.result = { ok, speed, miss, where: L.mode === 'rtls' ? '착륙장' : '해상 착륙선' };
    if (ok) { d.vel = [0, 0, 0]; d.fwd = up; d.life = 240; L.burn = 0; }
    else { d.life = 0; L.result.reason = speed >= 6 ? '너무 빨리 내려왔어요' : tilt >= 0.3 ? '기울어져 넘어졌어요' : (L.mode === 'rtls' ? '착륙장을 벗어났어요' : '배를 놓치고 바다에 빠졌어요'); }
  }
}

// 분리된 부품이 어디에 떨어질지 미리 계산 (중력 + 공기저항, 바람은 무시)
// 돌려줌: { pos: 지표 낙하점, t: 걸리는 시간(초) } 또는 { orbit: true } (궤도에 남음 = 우주 쓰레기)
export function predictImpact(pos, vel, kind, dragPerMass) {
  const o = orbit(pos, vel);
  if (o.escape || o.pe > PLANET.atm) return { orbit: true, ap: o.ap, pe: o.pe };
  let p = pos.slice(), v = vel.slice(), t = 0;
  const kk = dragPerMass != null ? dragPerMass : 0.9 * AREA / 1000 * (kind === 'balloon' ? 40 : 1);
  while (t < 30000) {
    const r = V.len(p), alt = r - PLANET.R;
    if (alt <= 0) return { pos: V.mul(p, PLANET.R / r), t };
    const h = alt > PLANET.atm ? 2 : alt > 12000 ? 0.4 : 0.15;
    const g = PLANET.mu / (r * r), sp = V.len(v), k = 0.5 * density(Math.max(0, alt)) * sp * kk;
    v = V.add(v, V.mul(V.add(V.mul(p, -g / r), V.mul(v, -k)), h));
    p = V.add(p, V.mul(v, h)); t += h;
  }
  return { orbit: true, ap: o.ap, pe: o.pe };
}

export function satElements(r, v, epoch) {
  const o = orbit(r, v);
  if (o.escape) return null;
  const cosNu = V.dot(V.norm(r), o.P), sinNu = V.dot(V.norm(r), o.Q), nu = Math.atan2(sinNu, cosNu);
  const E = 2 * Math.atan2(Math.sqrt(1 - o.e) * Math.sin(nu / 2), Math.sqrt(1 + o.e) * Math.cos(nu / 2));
  return { a: o.a, e: o.e, P: o.P, Q: o.Q, M0: E - o.e * Math.sin(E), n: Math.sqrt(PLANET.mu / (o.a ** 3)), epoch, ap: o.ap, pe: o.pe, period: 2 * Math.PI * Math.sqrt(o.a ** 3 / PLANET.mu) };
}
export function satPosition(el, tMs) {
  const M = el.M0 + el.n * (tMs - el.epoch) / 1000;
  let E = M;
  for (let i = 0; i < 8; i++) E -= (E - el.e * Math.sin(E) - M) / (1 - el.e * Math.cos(E));
  return V.add(V.mul(el.P, el.a * (Math.cos(E) - el.e)), V.mul(el.Q, el.a * Math.sqrt(1 - el.e * el.e) * Math.sin(E)));
}

// ── 날씨 ──
export const WEATHERS = {
  clear:  { key: 'clear',  name: '맑음',     icon: '☀️', wind0: 3,  jet: 25, gust: 0.15, clouds: 0.25, rain: 0, lightning: 0 },
  cloudy: { key: 'cloudy', name: '구름 많음', icon: '⛅', wind0: 6,  jet: 35, gust: 0.25, clouds: 0.8,  rain: 0, lightning: 0 },
  windy:  { key: 'windy',  name: '강풍',     icon: '💨', wind0: 17, jet: 75, gust: 0.45, clouds: 0.45, rain: 0, lightning: 0 },
  wet:    { key: 'wet',    name: '비 갠 뒤',  icon: '🌦️', wind0: 4,  jet: 28, gust: 0.2,  clouds: 0.5,  rain: 0, lightning: 0, wet: 0.85 },
  fog:    { key: 'fog',    name: '안개',     icon: '🌫️', wind0: 1,  jet: 22, gust: 0.05, clouds: 0.5,  rain: 0, lightning: 0, wet: 0.3, fog: 1 },
  storm:  { key: 'storm',  name: '뇌우',     icon: '⛈️', wind0: 13, jet: 45, gust: 0.6,  clouds: 1.0,  rain: 1, lightning: 0.07, wet: 1 },
};
export function makeWeather(key) {
  if (!WEATHERS[key]) { const ks = Object.keys(WEATHERS); key = ks[Math.floor(Math.random() * ks.length)]; }
  return { ...WEATHERS[key], dir: Math.random() * Math.PI * 2, phase: Math.random() * 100 };
}
// 고도별 바람 세기: 지상풍 → 고도 11 km 제트기류 → 25 km 위에서 잦아듦
export function windSpeed(w, alt) {
  if (!w || alt > 32000) return 0;
  const jet = (w.jet - w.wind0) * Math.exp(-Math.pow((alt - 11000) / 5000, 2));
  const fade = alt < 20000 ? 1 : Math.max(0, 1 - (alt - 20000) / 12000);
  return Math.max(0, (w.wind0 * (1 + Math.min(alt, 3000) / 3000 * 0.5) + jet) * fade);
}
// 날씨에 따른 발사 허용 기준 (실제 발사 기준을 단순화)
export function launchCriteria(w) {
  return [
    { ok: w.wind0 <= 15, text: '지상 바람 15 m/s 이하', now: Math.round(w.wind0) + ' m/s' },
    { ok: !w.lightning, text: '주변에 낙뢰 위험 없음', now: w.lightning ? '뇌우 경보' : '없음' },
    { ok: w.jet <= 60, text: '상층 제트기류 60 m/s 이하', now: Math.round(w.jet) + ' m/s' },
  ];
}

// ── 과학 실험 (실험실 부품) ──
export const EXPERIMENTS = [
  { id: 'ground', name: '지상 기압 측정', pts: 5, test: r => r.ignited, fact: '지상의 공기는 약 1기압(101 kPa)으로 손톱만 한 넓이에 1 kg쯤 되는 무게로 누르고 있어요.' },
  { id: 'cloud', name: '구름 속 물방울 채집', pts: 10, test: r => r.alt > 1500 && r.alt < 5000 && r.weather && r.weather.clouds > 0.5, fact: '구름은 수증기가 아니라 아주 작은 물방울과 얼음 알갱이가 모인 거예요.' },
  { id: 'tropo', name: '대류권 끝 기온 측정', pts: 10, test: r => r.alt > 10000, fact: '높이 올라갈수록 추워져서, 비행기가 나는 10 km 높이는 영하 50 °C 정도예요.' },
  { id: 'ozone', name: '오존층 관측', pts: 15, test: r => r.alt > 20000 && r.alt < 30000, fact: '성층권의 오존층이 해로운 자외선을 막아 생명을 지켜 줘요.' },
  { id: 'space', name: '우주 방사선 측정', pts: 20, test: r => r.alt > PLANET.atm, fact: '실제 지구는 고도 100 km(카르만 선)부터 우주예요. 이 게임 행성은 45 km로 줄였어요.' },
  { id: 'zeroG', name: '미세중력 실험', pts: 25, test: r => r.orbited, fact: '궤도에서 몸이 뜨는 건 중력이 없어서가 아니라, 옆으로 아주 빠르게 날며 계속 떨어지고 있기 때문이에요.' },
  { id: 'plasma', name: '재진입 플라스마 관측', pts: 25, test: r => r.heat > 600 && r.vertSpeed < 0, fact: '재진입 때 앞쪽 공기가 압축되며 수천 도로 달아올라 빛나는 플라스마가 생겨요.' },
];

// ── 설계 → 단(stage) ──
export function normalizeDesign(d) {
  if (Array.isArray(d)) d = { stack: d, radial: [] };
  const stack = (d.stack || []).filter(id => PARTS[id]);
  return {
    stack,
    radial: (d.radial || []).filter(r => PARTS[r.id] && r.at < stack.length),
    livery: { body: '#f1f2f4', accent: '#141518', flag: 'KR', ...(d.livery || {}) },
    flame: d.flame || 'kerosene',
    launch: d.launch || 'pad',
    real: d.real || null,   // 실제 로켓 예제에서 시작했는지 (미션 판정용)
  };
}
function topSegIndex(stack) {
  const out = []; let s = 0;
  stack.forEach((id, i) => { if (PARTS[id].kind === 'dec' && i > 0) s++; out.push(s); });
  return out;
}
export function buildSegments(design) {
  const { stack, radial } = normalizeDesign(design);
  const tops = topSegIndex(stack), nTop = stack.length ? tops[tops.length - 1] + 1 : 0;
  const segs = [];
  for (let k = nTop - 1; k >= 0; k--) {
    const idx = stack.map((_, i) => i).filter(i => tops[i] === k), ids = idx.map(i => stack[i]);
    const seg = { ids, idx, dry: 0, liquid: 0, liquidMax: 0, solids: [], boosters: [], fins: [], reserve: 0 };
    for (const id of ids) {
      const p = PARTS[id]; seg.dry += p.mass;
      if (p.kind === 'tank') { seg.liquid += p.fuel; seg.liquidMax += p.fuel; }
      if (p.kind === 'srb') seg.solids.push({ id, fuel: p.fuel, max: p.fuel });
    }
    for (const r of radial) if (idx.includes(r.at)) {
      if (PARTS[r.id].kind === 'fin') { seg.fins.push({ id: r.id, n: r.n, at: r.at }); seg.dry += PARTS[r.id].mass * r.n; }
      else seg.boosters.push({ id: r.id, n: r.n, at: r.at, fuel: PARTS[r.id].fuel, max: PARTS[r.id].fuel, attached: true });
    }
    // 착륙 다리·격자 날개가 있으면 다시 쓰는 단: 연료 15%를 착륙용으로 남김
    if (seg.fins.some(f => ['legs', 'grid'].includes(PARTS[f.id].look)) && seg.ids.some(id => PARTS[id].kind === 'engine')) seg.reserve = seg.liquidMax * RESERVE;
    for (const b of seg.boosters) b.reserve = PARTS[b.id].look === 'core' ? b.max * RESERVE : 0;
    segs.push(seg);
  }
  return segs;
}
function segMass(s) {
  let m = s.dry + s.liquid;
  for (const x of s.solids) m += x.fuel;
  for (const b of s.boosters) if (b.attached) m += b.n * (PARTS[b.id].mass + RADIAL_DEC_MASS + b.fuel);
  return m;
}
const has = (s, kind) => s.ids.some(id => PARTS[id].kind === kind);
const isSatSeg = s => has(s, 'sat') && !has(s, 'pod') && !s.ids.some(id => PARTS[id].thrust && !PARTS[id].ion);

export function analyze3d(design) {
  const d = normalizeDesign(design), segs = buildSegments(d);
  const stages = []; let total = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    let m = 0; for (let j = i; j < segs.length; j++) m += segMass(segs[j]);
    const m0 = m, first = i === 0, isp = p => first && !d.stack.includes('balloon') ? (p.ispSL + p.ispV) / 2 : p.ispV;
    let Fc = 0, qc = 0; for (const id of s.ids) { const p = PARTS[id]; if (p.kind === 'engine') { const F = first && p.ion && !d.stack.includes('balloon') ? p.thrust * 0.02 : p.thrust; Fc += F; qc += p.thrust / (isp(p) * G0); } }
    let Fs = 0, qs = 0, fuelS = 0; for (const x of s.solids) { const p = PARTS[x.id]; Fs += p.thrust; qs += p.thrust / (isp(p) * G0); fuelS += x.fuel; }
    let Fb = 0, qb = 0, fuelB = 0, dryB = 0; for (const b of s.boosters) { const p = PARTS[b.id]; Fb += b.n * p.thrust; qb += b.n * p.thrust / (isp(p) * G0); fuelB += b.n * p.fuel; dryB += b.n * (p.mass + RADIAL_DEC_MASS); }
    const liquid = qc > 0 ? s.liquid : 0, F0 = (liquid > 0 ? Fc : 0) + Fs + Fb;
    let dv = 0, t = 0, coreLeft = liquid, solLeft = fuelS, bLeft = fuelB;
    for (let guard = 0; guard < 6; guard++) {
      const F = (coreLeft > 0 ? Fc : 0) + (solLeft > 0 ? Fs : 0) + (bLeft > 0 ? Fb : 0);
      const q = (coreLeft > 0 ? qc : 0) + (solLeft > 0 ? qs : 0) + (bLeft > 0 ? qb : 0);
      if (q <= 0) break;
      const dt = Math.min(coreLeft > 0 ? coreLeft / qc : Infinity, solLeft > 0 ? solLeft / qs : Infinity, bLeft > 0 ? bLeft / qb : Infinity);
      const burned = q * dt, Fv = (coreLeft > 0 ? s.ids.reduce((a, id) => a + (PARTS[id].kind === 'engine' ? PARTS[id].thrust : 0), 0) : 0) + (solLeft > 0 ? Fs : 0) + (bLeft > 0 ? Fb : 0);
      dv += (Fv / q) * Math.log(m / (m - burned));
      m -= burned; t += dt;
      if (coreLeft > 0) coreLeft = Math.max(0, coreLeft - qc * dt);
      if (solLeft > 0) solLeft = Math.max(0, solLeft - qs * dt);
      if (bLeft > 0) { bLeft -= qb * dt; if (bLeft <= 1e-6) { m -= dryB; bLeft = 0; } }
    }
    stages.push({ index: i + 1, mass: m0, dv, twr: F0 / (m0 * G0), burn: t, thrust: F0, boosters: s.boosters.reduce((a, b) => a + b.n, 0), sat: isSatSeg(s) });
    total += dv;
  }
  const mass = segs.reduce((a, s) => a + segMass(s), 0);
  const w = [], st = d.stack, kinds = st.map(id => PARTS[id].kind), hasK = k => kinds.includes(k);
  if (!st.length) w.push({ t: '부품이 없어요.', fatal: true });
  else {
    if (!hasK('pod') && !hasK('sat') && !hasK('lab') && !d.stack.some(id => PARTS[id].control)) w.push({ t: '조종할 부품(캡슐·위성·실험실)이 필요해요.', fatal: true });
    if (!stages[0] || !stages[0].thrust) w.push({ t: '맨 아래 단에 엔진이나 부스터가 없어요.', fatal: true });
    else if (stages[0].twr < 1 && !hasK('balloon')) w.push({ t: '추력이 무게보다 약해서 이륙할 수 없어요 (추력/무게 < 1).', fatal: true });
    else if (stages[0].twr < 1.25) w.push({ t: '추력/무게가 1.25보다 작아요. 중력에 연료를 많이 빼앗겨 궤도에 못 갈 수 있어요.', fatal: false });
    segs.forEach((s, i) => { if (s.ids.some(id => PARTS[id].kind === 'engine') && !s.liquid) w.push({ t: (i + 1) + '단 엔진에 연료탱크가 없어요.', fatal: true }); });
    if (kinds[kinds.length - 1] === 'dec') w.push({ t: '맨 아래에 분리기가 있어요.', fatal: true });
    if (hasK('balloon') && kinds[0] !== 'balloon') w.push({ t: '풍선은 맨 위에 달아야 해요.', fatal: true });
    if (hasK('sat') && segs.length && !isSatSeg(segs[segs.length - 1])) w.push({ t: '위성은 맨 위 단에 두고, 바로 아래에 분리기를 넣어야 궤도에서 떼어 낼 수 있어요.', fatal: false });
    if (hasK('pod') && !hasK('chute') && !d.stack.some(id => PARTS[id].glider)) w.push({ t: '낙하산이 없으면 캡슐이 안전하게 착륙할 수 없어요.', fatal: false });
    const glider = d.stack.some(id => PARTS[id].glider);   // 궤도선: 날개와 내열 타일이 있음
    if (hasK('pod') && !hasK('shield') && !glider && total > 2500) w.push({ t: '열 방패가 없으면 궤도에서 돌아올 때 타 버릴 수 있어요.', fatal: false });
    if (!glider && !d.radial.some(r => PARTS[r.id].kind === 'fin')) w.push({ t: '날개가 없으면 기울일 때 자세가 흔들려요. 맨 아래 부품에 날개를 붙여 보세요.', fatal: false });
  }
  return { stages, totalDv: total, mass, warnings: w, ok: !w.some(x => x.fatal) };
}

export class Rocket3D {
  constructor(design, weather) {
    this.design = normalizeDesign(design);
    this.weather = weather || makeWeather('clear');
    this.segs = buildSegments(this.design);
    this.pos = [0, PLANET.R, 0];
    this.vel = [0, 0, 0];
    this.fwd = [0, 1, 0];
    this.throttle = 1;
    this.tiltDir = [0, 0, 0];
    this.sas = 'off';
    this.t = 0;
    this.ignited = false; this.lifted = false;
    this.state = 'pad';
    this.chute = 'none';
    this.balloon = this.design.stack[0] === 'balloon' ? 'ready' : 'none';
    this.fairing = this.design.stack.some(id => PARTS[id].kind === 'fairing') ? 'on' : 'none';
    this.debris = []; this.events = [];
    this.max = { alt: 0, vel: 0, q: 0, heat: 0, hvel: 0, aoa: 0 };
    this.reachedSpace = false; this.orbited = false;
    this.thrustNow = 0; this.coreThrust = 0; this.acc = 0;
    this.q = 0; this.aoa = 0; this.heat = 0; this.wind = [0, 0, 0]; this.windSpeed = 0;
    this.version = 0;
    this.deployedSat = null;
    this.impacts = []; this.stageNo = 0; this.landings = [];   // 분리된 부품 낙하 예측
    this.fail = null;
    this.science = { points: 0, done: new Set() };
    this.unstableWarned = false; this.fuelOut = false;
    this.lockSasUntil = 0; this.lockThrottleUntil = 0; this.strikeAt = -1;
    this.sailOpen = false;
    // 발사 시퀀스: 실제 로켓 예제를 고치지 않고 쓸 때만 그 로켓의 순서를 따름
    const real = REAL_ROCKETS.find(e => e.key === this.design.real);
    this.seq = real && real.design.stack.join() === this.design.stack.join() ? SEQUENCES[real.key] : null;
    this.hold = false; this.holdT = 0; this.hot = null; this.sepT = -99;
    // 달: 지금 누구의 중력권에 있는지, 우주 시계(ms), 배속이 클 때 식으로 건너뛸지
    this.body = 'earth'; this.clock = 0; this.rails = false; this.lunar = { soi: false, orbit: false, tli: false, tliErr: null, loiErr: null, pe: 0, ap: 0 };
    // 달 착륙: kit = 실은 착륙선 종류, cargo = 착륙선 무게(kg), view = 화면에 그릴 모습, moored = 달 땅에 서 있을 때의 위치 함수, soft = 땅에 닿았을 때 부르는 함수
    this.kit = null; this.cargo = 0; this.view = null; this.moored = null; this.soft = null; this.lunarShield = false; this.floor = 0;
  }
  // 점화를 이륙 몇 초 전에 하는지 (고체 로켓은 끌 수 없어서 이륙 순간에 켬)
  get ignitionLead() {
    const s = this.active;
    if (this.lifted || this.design.launch === 'rail' || !s || !s.ids.some(id => PARTS[id].kind === 'engine' && !PARTS[id].ion)) return 0;
    return this.seq ? this.seq.lead : 3;
  }
  // 아직 남은 윗단들이 낼 수 있는 속도 변화량
  get dvAbove() {
    let m = 0, dv = 0;
    for (let i = this.segs.length - 1; i >= 1; i--) {
      const s = this.segs[i], e = s.ids.map(id => PARTS[id]).filter(q => q.kind === 'engine' && !q.ion); m += segMass(s);
      const F = e.reduce((a, q) => a + q.thrust, 0), use = Math.max(0, s.liquid - s.reserve);
      if (F && use) dv += F / e.reduce((a, q) => a + q.thrust / q.ispV, 0) * G0 * Math.log(m / (m - use));
    }
    return dv;
  }
  // 다음 분리가 '로켓에서 우주선 분리'인지 (소유즈·새턴 5·N1)
  get craftNext() { return !!(!this.view && this.seq && this.seq.craft && this.segs.length === 2); }
  get upperPowered() { return this.segs.slice(1).some(s => s.ids.some(id => PARTS[id].kind === 'engine' && !PARTS[id].ion)); }

  get parts() {
    const stack = [], radial = [];
    for (let i = this.segs.length - 1; i >= 0; i--) {
      const s = this.segs[i];
      for (const b of s.boosters) if (b.attached) radial.push({ at: stack.length + s.idx.indexOf(b.at), id: b.id, n: b.n });
      for (const f of s.fins) radial.push({ at: stack.length + s.idx.indexOf(f.at), id: f.id, n: f.n });
      stack.push(...s.ids);
    }
    return { ...this.design, stack, radial };
  }
  // 고도·속도는 지금 끌어당기는 천체(지구 또는 달) 기준
  get onMoon() { return this.body === 'moon'; }
  get ground() { return this.onMoon ? MOON : PLANET; }
  get relPos() { return this.onMoon ? V.sub(this.pos, moonState(this.clock).pos) : this.pos; }
  get relVel() { return this.onMoon ? V.sub(this.vel, moonState(this.clock).vel) : this.vel; }
  get r() { return V.len(this.relPos); }
  get alt() { return this.r - this.ground.R; }
  get geoAlt() { return V.len(this.pos) - PLANET.R; }
  get speed() { return V.len(this.relVel); }
  get vertSpeed() { return V.dot(this.relVel, V.norm(this.relPos)); }
  get horizSpeed() { const up = V.norm(this.relPos), v = this.relVel; return V.len(V.sub(v, V.mul(up, V.dot(v, up)))); }
  get mass() { return this.segs.reduce((a, s) => a + segMass(s), this.cargo); }
  get active() { return this.segs[0]; }
  get height() { return this.segs.reduce((a, s) => a + s.ids.reduce((b, id) => b + PARTS[id].h, 0), 0); }
  hasPart(kind) { return this.segs.some(s => has(s, kind)); }
  get hasChute() { return this.segs.some(s => has(s, 'chute')); }
  get gliding() { return this.segs.length === 1 && this.segs[0].ids.some(id => PARTS[id].glider); }
  get hasFins() { return this.segs.some(s => s.fins.length || s.ids.some(id => PARTS[id].glider)); }
  get isSatellite() { return this.segs.length === 1 && isSatSeg(this.segs[0]); }
  get stageFuelFrac() {
    const s = this.active; if (!s) return 0;
    let max = s.liquidMax - s.reserve, cur = s.liquid - s.reserve;
    for (const x of s.solids) { max += x.max; cur += x.fuel; }
    for (const b of s.boosters) if (b.attached) { max += (b.max - (b.reserve || 0)) * b.n; cur += (b.fuel - (b.reserve || 0)) * b.n; }
    return max ? Math.max(0, cur / max) : 0;
  }
  get anyFuel() {
    return this.segs.some(s => (s.liquid > s.reserve && s.ids.some(id => PARTS[id].kind === 'engine')) || s.solids.some(x => x.fuel > 0) || s.boosters.some(b => b.attached && b.fuel > (b.reserve || 0)));
  }
  get nextAction() {
    if (this.state !== 'pad' && this.state !== 'flying') return 'none';
    if (this.balloon === 'ready') return 'balloon';
    if (this.balloon === 'rising') return 'release';
    if (!this.ignited) return 'launch';
    if (this.hold || this.hot) return 'none';   // 고정장치가 붙잡고 있거나 핫 스테이징 중
    const s = this.active;
    if (s && s.boosters.some(b => b.attached)) return 'boosters';
    if (this.segs.length > 1) return this.segs.length === 2 && isSatSeg(this.segs[1]) ? 'deploy' : 'stage';
    if (this.hasChute && this.chute === 'none') return 'chute';
    return 'none';
  }
  orbit() { return orbit(this.relPos, this.relVel, this.ground); }
  // 가장 굵은 부품 기준 정면 면적 배수 (굵은 로켓은 공기저항도 큼)
  get areaK() {
    if (this._akV !== this.version) { this._akV = this.version; let w = 1; for (const s of this.segs) for (const id of s.ids) w = Math.max(w, PARTS[id].dw || PARTS[id].w || 1); this._ak = w * w; }
    return this._ak;
  }
  addImpact(d, name) {
    if (d.lander) { this.impacts.push({ name, landing: true, lander: d.lander, pos: d.lander.target, at: this.t }); this.log(name + ' 착륙 비행 시작: ' + (d.lander.mode === 'rtls' ? '발사장 옆 착륙장으로 돌아와요' : '바다의 해상 착륙선에 내려요'), 'info'); return; }
    const pr = predictImpact(d.pos, d.vel, d.kind);
    this.impacts.push({ name, ...pr, at: this.t, alt: this.alt, speed: this.speed });
  }
  log(text, kind, extra) { this.events.push({ t: this.t, text, kind: kind || 'info', ...(extra || {}) }); }

  sideDirs(n) {
    const hz = horizon(this.pos);
    let a = V.cross(this.fwd, hz.north); if (V.len(a) < 1e-6) a = V.cross(this.fwd, hz.east);
    a = V.norm(a); const b = V.cross(a, this.fwd);
    return Array.from({ length: n }, (_, k) => { const t = k / n * Math.PI * 2; return V.add(V.mul(a, Math.cos(t)), V.mul(b, Math.sin(t))); });
  }

  removePart(kind) { // 페어링·풍선 떼어 내기
    for (const s of this.segs) {
      const i = s.ids.findIndex(id => PARTS[id].kind === kind);
      if (i >= 0) {
        const id = s.ids[i]; s.ids.splice(i, 1); s.idx.splice(i, 1); s.dry -= PARTS[id].mass;
        const at = V.add(this.pos, V.mul(this.fwd, this.height)), tower = PARTS[id].look === 'les';
        const shed = (dir, dv, half) => this.debris.push({ design: { stack: [id], radial: [], livery: this.design.livery }, pos: V.add(at, V.mul(dir, half ? 0.15 : 0)), vel: V.add(this.vel, V.mul(dir, dv)), fwd: this.fwd.slice(), spin: half ? half * 0.5 : 0.8, life: 40, kind, half });
        if (kind === 'fairing' && !tower) { const q = this.sideDirs(4); shed(q[1], 6, 1); shed(q[3], 6, -1); }   // 페어링은 두 쪽으로 갈라져 양옆으로
        else if (tower) { shed(this.fwd, 22, 0); this.debris[this.debris.length - 1].vel = V.add(this.debris[this.debris.length - 1].vel, V.mul(this.sideDirs(1)[0], 7)); this.debris[this.debris.length - 1].spin = 0.15; }   // 탈출 타워는 앞쪽으로 날아감
        else shed(this.sideDirs(1)[0], 6, 0);
        if (kind === 'fairing') this.addImpact(this.debris[this.debris.length - 1], PARTS[id].look === 'les' ? '탈출 타워' : '페어링');
        this.version++;
        return true;
      }
    }
    return false;
  }

  // 이륙 전 점화: 지상고정장치가 붙잡은 채 추력을 키움 (연료는 아직 줄지 않는 것으로 단순화)
  beginIgnition() {
    if (this.nextAction !== 'launch') return;
    this.ignited = true; this.state = 'flying'; this.hold = true; this.holdT = 0;
    this.log(this.seq && this.seq.ign || '엔진 점화! 지상고정장치가 로켓을 붙잡은 채 추력을 키워요.');
  }
  release() {
    if (!this.hold) return;
    this.hold = false;
    if (this.seq && this.seq.rel) this.log(this.seq.rel);
  }
  ignite() {
    this.ignited = true; this.state = 'flying';
    if (this.design.launch === 'rail' && !this.lifted && this.balloon === 'none') {
      this.vel = V.mul(horizon(this.pos).up, RAIL_SPEED); this.lifted = true;
      this.log('전자기 사출! 출발 속도 ' + RAIL_SPEED + ' m/s', 'good', { fact: '전자석의 힘으로 처음 속도를 얻으면 가장 무거울 때 쓰는 연료를 아낄 수 있어요(매스 드라이버 구상).' });
    } else this.log('점화!');
  }

  stage() {
    const a = this.nextAction;
    if (a === 'balloon') { this.balloon = 'rising'; this.state = 'flying'; this.lifted = true; this.log('풍선 출발! 18 km까지 천천히 올라가요.', 'good', { fact: '헬륨은 공기보다 가벼워서 떠올라요. 높이 올라갈수록 기압이 낮아져 풍선이 점점 부풀어요.' }); return a; }
    if (a === 'release') { this.releaseBalloon(); return a; }
    if (a === 'launch') { this.ignite(); return a; }
    if (a === 'boosters') {
      const s = this.active;
      for (const b of s.boosters) {
        if (!b.attached) continue;
        b.attached = false;
        const pb = PARTS[b.id];
        this.sideDirs(b.n).forEach((dir, k) => {
          const d = { design: { stack: [b.id], radial: [], livery: this.design.livery }, pos: V.add(this.pos, V.mul(dir, 1.3)), vel: V.add(this.vel, V.mul(dir, 4)), fwd: this.fwd.slice(), spin: (Math.random() - 0.5) * 0.8, life: 50 };
          this.debris.push(d);
          if (b.reserve && b.fuel > 0) { d.life = Infinity; d.spin = 0; d.name = '측면 부스터 ' + (k + 1); d.lander = makeLander(d, { dry: pb.mass, fuel: b.fuel, thrust: pb.thrust, isp: (pb.ispSL + pb.ispV) / 2, name: d.name, slot: k }); this.addImpact(d, d.name); }
          else if (k === 0) this.addImpact(d, (pb.look === 'sts' ? '고체 부스터 ' : '측면 부스터 ') + b.n + '개');
        });
      }
      this.version++; this.sepT = this.t; this.log('측면 부스터 분리!', 'info', this.seq && this.seq.boost ? { fact: this.seq.boost } : {});
      return a;
    }
    // 핫 스테이징: 윗단 엔진을 먼저 켜고 잠시 뒤 아랫단을 떼어 냄
    if (a === 'stage' && this.seq && this.seq.hot && this.upperPowered && !this.craftNext) {
      this.hot = { t: 0.9 };
      this.log((this.stageNo + 2 + (this.seq.no || 0)) + '단 엔진 점화! 붙어 있는 채로 켜는 핫 스테이징이에요.', 'info', { fact: this.seq.hot });
      return a;
    }
    if (a === 'chute') { this.chute = 'armed'; this.log('낙하산 준비 — 안전한 속도가 되면 자동으로 펴져요.'); return a; }
    return this.separate(a);
  }

  separate(a) {
    if (a === 'stage' || a === 'deploy') {
      const craft = this.craftNext;
      if (a === 'deploy' && this.fairing === 'on') { this.removePart('fairing'); this.fairing = 'off'; this.log('페어링 분리'); }
      const seg = this.segs.shift();
      const h = seg.ids.reduce((x, id) => x + PARTS[id].h, 0);
      const fins = seg.fins.map(f => ({ at: seg.idx.indexOf(f.at), id: f.id, n: f.n }));
      this.debris.push({ design: { stack: seg.ids, radial: fins, livery: this.design.livery }, pos: this.pos.slice(), vel: V.sub(this.vel, V.mul(this.fwd, 2)), fwd: this.fwd.slice(), spin: (Math.random() - 0.5) * 0.5, life: 60 });
      this.stageNo++; this.sepT = this.t;
      if (seg.reserve && seg.liquid > 0) {
        const d = this.debris[this.debris.length - 1], eng = seg.ids.filter(id => PARTS[id].kind === 'engine').map(id => PARTS[id]);
        d.life = Infinity; d.spin = 0; d.name = this.stageNo + '단';
        d.lander = makeLander(d, { dry: seg.dry, fuel: seg.liquid, thrust: eng.reduce((a, p) => a + p.thrust, 0), isp: eng.reduce((a, p) => a + (p.ispSL + p.ispV) / 2, 0) / Math.max(1, eng.length), area: Math.max(1, ...seg.ids.map(id => (PARTS[id].dw || PARTS[id].w || 1) ** 2)), name: d.name });
      }
      const isET = seg.ids.some(id => PARTS[id].look === 'et');
      this.addImpact(this.debris[this.debris.length - 1], a === 'deploy' ? '위성을 올린 마지막 단' : isET ? '외부 탱크' : (this.stageNo + (this.seq && this.seq.no || 0)) + '단');
      // 외부 탱크 옆에 붙은 궤도선은 위로 옮겨 가지 않음 (탱크 아래쪽과 거의 같은 높이)
      this.pos = V.add(this.pos, V.mul(this.fwd, seg.ids.some(id => PARTS[id].look === 'et') ? 0.9 : h));
      this.version++;
      if (a === 'deploy') {
        const ob = this.orbit(), ok = !ob.escape && ob.pe > PLANET.atm;
        this.deployedSat = { ok, ids: this.segs[0].ids.slice() };
        this.log(ok ? '위성 분리 성공! 궤도를 돌기 시작했어요.' : '위성을 분리했지만 궤도가 낮아 다시 떨어져요…', ok ? 'good' : 'bad');
      } else this.log(isET ? '외부 탱크 분리! 이제 궤도선의 작은 엔진(OMS)으로 궤도를 다듬어요.' : craft ? '로켓 마지막 단에서 우주선 분리!' : (this.stageNo + (this.seq && this.seq.no || 0)) + '단 분리!', 'info', this.seq && !this.orbited && (this.seq.hot || isET) && this.seq.sep && this.seq.sep[this.stageNo - 1] ? { fact: this.seq.sep[this.stageNo - 1] } : {});
      // 핫 스테이징이 아니면 조금 떨어진 뒤에 윗단 엔진을 켬
      if (a === 'stage' && !craft && !(this.seq && this.seq.hot) && this.segs[0].ids.some(id => PARTS[id].kind === 'engine' && !PARTS[id].ion)) { this.lockThrottleUntil = Math.max(this.lockThrottleUntil, this.t + (this.seq && this.seq.gap || 1.5)); this.lit = false; }
      return a;
    }
    return a;
  }

  releaseBalloon() {
    this.balloon = 'released';
    this.removePart('balloon');
    this.log('풍선 분리 — 이제 점화하세요!', 'good');
  }

  destroy(code, text, fact) {
    if (this.fail) return;
    this.fail = { code, text, fact };
    this.state = 'crashed';
    for (const s of this.segs) {
      this.debris.push({ design: { stack: s.ids, radial: [] }, pos: this.pos.slice(), vel: V.add(this.vel, V.mul(V.norm([Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5]), 15)), fwd: V.norm([Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5]), spin: (Math.random() - 0.5) * 3, life: 30 });
    }
    this.segs = []; this.version++;
    this.log(text, 'bad', { fact, boom: true });
  }

  get burning() { const s = this.active; return !!s && this.ignited && (s.solids.some(x => x.fuel > 0) || s.boosters.some(b => b.attached && b.fuel > (b.reserve || 0)) || (this.throttle > 0 && s.liquid > s.reserve && s.ids.some(id => PARTS[id].kind === 'engine'))); }
  // 중력권이 바뀌었는지 (지구 ↔ 달)
  setBody(b) {
    if (b === this.body) return;
    this.body = b;
    if (b === 'moon') { const first = !this.lunar.soi; this.lunar.soi = true; if (first) this.log('달 중력권에 들어왔어요! 이제 달이 더 세게 끌어당겨요.', 'good', { fact: '지구를 떠난 뒤로 계속 느려지던 우주선이 여기서부터 달로 떨어지며 다시 빨라져요.' }); }
    else this.log('달 중력권을 벗어났어요. 다시 지구가 끌어당겨요.', 'info');
  }
  update(dt) {
    if (this.moored && this.state === 'flying') {   // 달 땅에 서 있음: 달과 함께 돌기만 함
      this.t += dt; this.clock += dt * 1000; [this.pos, this.vel] = this.moored(this.clock); this.thrustNow = this.coreThrust = this.q = this.acc = 0;
      for (const d of this.debris) this.stepDebris(d, dt); this.debris = this.debris.filter(d => d.life > 0); return;
    }
    this.advance(dt);
    for (const d of this.debris) if (d.rel) d.pos = V.add(this.pos, d.rel);   // 도킹 장면처럼 우주선에 맞춰 움직이는 것
  }
  advance(dt) {
    // 먼 우주에서 엔진을 끄고 시간을 빨리 감을 때: 잘게 나누지 않고 궤도 식으로 한 번에
    if (this.rails && dt > 0.3 && this.state === 'flying' && this.lifted && !this.hold && !this.hot && !this.rcs && this.geoAlt > PLANET.atm + 5000 && !this.burning) {
      const c = coast(this, dt), used = dt - c.left;
      if (used > 0) {
        this.steer(Math.min(dt, 2), this.relVel, 0); this.q = 0; this.acc = 0; this.thrustNow = 0; this.coreThrust = 0; this.heat *= Math.exp(-used / 4);
        this.pos = c.pos; this.vel = c.vel; this.clock = c.clock; this.t += used; this.setBody(c.body);
        this.max.alt = Math.max(this.max.alt, this.geoAlt);
        for (const d of this.debris) this.stepDebris(d, used);
        this.debris = this.debris.filter(d => d.life > 0);
        dt = c.left; if (dt < 1e-6) return;
      }
    }
    // dt를 정확히 나눠서 진행 (반올림하면 로켓 시간이 우주 시계와 어긋나 ISS와 멀어짐)
    const n = Math.max(1, Math.ceil(dt / DT - 1e-9)), h = dt / n;
    const late = new Map();   // 이번 계산 도중에 떨어져 나온 부품은 남은 시간만큼만 움직임 (안 그러면 앞으로 튀어 나감)
    for (let i = 0; i < n; i++) {
      const n0 = this.debris.length, hot = !!this.hot, c0 = this.clock; this.step(h); this.clock = c0 + h * 1000;
      for (let k = n0; k < this.debris.length; k++) late.set(this.debris[k], (hot ? n - i : n - 1 - i) * h);
    }
    for (const d of this.debris) { const q = late.has(d) ? late.get(d) : dt; if (q > 1e-9) this.stepDebris(d, q); }
    this.debris = this.debris.filter(d => d.life > 0);
  }

  windAt(pos, alt) {
    const w = this.weather, hz = horizon(pos);
    const t = this.t + w.phase;
    const gust = 1 + w.gust * (0.6 * Math.sin(t * 0.7) + 0.4 * Math.sin(t * 2.3 + 1.7));
    const s = windSpeed(w, alt) * Math.max(0, gust);
    const dir = w.dir + 0.3 * Math.sin(alt / 4000);
    return V.add(V.mul(hz.east, Math.cos(dir) * s), V.mul(hz.north, Math.sin(dir) * s));
  }

  steer(dt, rel, q) {
    if (this.glideCtl && this.gliding) return;   // 귀환 도우미가 자세를 직접 정함
    const hz = horizon(this.relPos);
    if (this.chute === 'open') { this.fwd = V.toward(this.fwd, hz.up, dt * 1.5); return; }
    if (!this.lifted || this.balloon === 'rising') { this.fwd = hz.up; return; }
    const sasOk = this.t >= this.lockSasUntil;
    if (sasOk && this.sas !== 'off' && this.speed > 3) {
      let target = V.norm(this.relVel);
      if (this.sas === 'retro') target = V.mul(target, -1);
      this.fwd = V.toward(this.fwd, target, ROT_RATE * dt);
    }
    const mag = V.len(this.tiltDir);
    if (mag > 0.01) this.fwd = V.norm(V.rot(this.fwd, V.norm(V.cross(hz.up, this.tiltDir)), Math.min(1, mag) * ROT_RATE * dt));
    // 공기역학 회전력: 날개가 있으면 바람 방향으로 정렬(화살), 없으면 받음각이 크면 점점 더 틀어짐
    const va = V.len(rel);
    if (va > 20 && q > 500) {
      const relDir = V.mul(rel, 1 / va);
      // 뒤로 날 때(열 방패가 앞): 배드민턴 셔틀콕처럼 뒤쪽 방향으로 안정
      if (this.aoa > Math.PI / 2) this.fwd = V.toward(this.fwd, V.mul(relDir, -1), Math.min(1, q / 15000) * 0.8 * dt);
      else if (this.hasFins) this.fwd = V.toward(this.fwd, relDir, Math.min(1, q / 15000) * 0.8 * dt);
      else if (this.aoa > LIMITS.unstableAoa && q > LIMITS.unstableQ) {
        const away = V.norm(V.sub(this.fwd, V.mul(relDir, V.dot(this.fwd, relDir))));
        this.fwd = V.norm(V.add(this.fwd, V.mul(away, this.aoa * q / 14000 * dt)));
        if (!this.unstableWarned) { this.unstableWarned = true; this.log('자세가 불안정해요! [진행]을 눌러 날아가는 방향에 맞추세요.', 'bad', { fact: '화살 깃처럼 뒤쪽에 날개가 있으면 공기가 로켓을 바로 세워 줘요(무게중심보다 압력중심이 뒤에 있어야 안정).' }); }
      }
    }
  }

  step(dt) {
    if (this.moored) { this.t += dt; return; }   // 계산 도중에 달 땅에 닿음
    if (this.state === 'landed' || this.state === 'crashed') return;
    if (this.hold) {   // 고정된 채 추력 상승
      this.holdT += dt; const k = Math.min(1, this.holdT / 1.6) * this.throttle, a = this.active; this.fwd = horizon(this.pos).up; this.vel = [0, 0, 0];
      this.coreThrust = k * a.ids.reduce((x, id) => x + (PARTS[id].kind === 'engine' && !PARTS[id].ion ? PARTS[id].thrust : 0), 0);
      this.thrustNow = this.coreThrust + k * a.boosters.reduce((x, b) => x + (LIQUID_BOOSTER(b.id) ? PARTS[b.id].thrust * b.n : 0), 0);
      if (!this.fullTold && k > 0.99 && this.holdT > this.ignitionLead * 0.6) { this.fullTold = true; this.log(this.seq && this.seq.full || '추력 충분! 곧 지상고정장치를 풀어요.'); }
      return;
    }
    if (this.hot && (this.hot.t -= dt) <= 0) { this.hot = null; this.separate('stage'); }
    if (this.lit === false && this.t >= this.lockThrottleUntil && this.throttle > 0) { this.lit = true; if (this.active && this.active.liquid > 0 && !this.active.ids.some(id => PARTS[id].look === 'oms')) this.log((this.stageNo + 1 + (this.seq && this.seq.no || 0)) + '단 엔진 점화!', 'info', this.seq && this.seq.sep && this.seq.sep[this.stageNo - 1] ? { fact: this.seq.sep[this.stageNo - 1] } : {}); }
    if (this.onMoon || this.pos[0] * this.pos[0] + this.pos[1] * this.pos[1] > 3e14) { const d = V.len(V.sub(this.pos, moonState(this.clock).pos)); this.setBody(d < MOON.SOI * (this.onMoon ? 1.01 : 1) ? 'moon' : 'earth'); }
    const onMoon = this.onMoon, rp = this.relPos, r = V.len(rp), alt = r - this.ground.R, up = V.mul(rp, 1 / r);
    const rho = onMoon ? 0 : density(alt), press = rho / PLANET.rho0;
    this.wind = onMoon ? moonState(this.clock).vel : this.windAt(this.pos, alt); this.windSpeed = onMoon ? 0 : V.len(this.wind);

    // 고고도 풍선: 바람을 타고 천천히 상승
    if (this.balloon === 'rising') {
      this.vel = V.add(V.mul(up, BALLOON_CLIMB), V.mul(this.wind, 0.9));
      this.pos = V.add(this.pos, V.mul(this.vel, dt)); this.t += dt;
      this.fwd = up;
      if (this.alt > this.max.alt) this.max.alt = this.alt;
      this.science_();
      if (this.alt >= BALLOON_TOP) this.releaseBalloon();
      return;
    }

    // 활주로 위를 달리며 멈추는 중 (바퀴 브레이크 + 감속 낙하산)
    if (this.rolling) {
      const hz2 = horizon(this.pos);
      let v = V.sub(this.vel, V.mul(hz2.up, V.dot(this.vel, hz2.up))); const sp = V.len(v);
      // 바퀴 브레이크 + 감속 낙하산(착지 1초 뒤 펼침, 초속 25 m 아래에서 분리)
      const since = this.t - this.touchdown.t;
      if (!this.dragChute && since > 1.0 && sp > 25 && !this.chuteDone) { this.dragChute = true; this.log('감속 낙하산 펼침!', 'info'); }
      if (this.dragChute && sp <= 25) { this.dragChute = false; this.chuteDone = true; this.log('감속 낙하산 분리 — 바퀴 브레이크로 멈춰요', 'info'); }
      const nsp = Math.max(0, sp - (2.8 + (this.dragChute ? 4.6 : 0)) * dt);
      v = sp > 0 ? V.mul(v, nsp / sp) : [0, 0, 0];
      this.vel = v; this.pos = V.mul(V.norm(V.add(this.pos, V.mul(v, dt))), PLANET.R + GEAR_H);
      if (sp > 0.5) this.fwd = V.toward(this.fwd, V.norm(V.add(V.mul(v, 1 / Math.max(sp, 1e-6)), V.mul(hz2.up, 0.05))), dt);
      this.t += dt; this.q = 0; this.thrustNow = 0; this.coreThrust = 0;
      if (nsp <= 0.3) { this.rolling = false; this.vel = [0, 0, 0]; this.state = 'landed'; this.impact = this.touchdown.vs; this.log('궤도선이 활주로에 멈췄어요! 무사 귀환 (내려앉는 속도 ' + this.touchdown.vs.toFixed(1) + ' m/s)', 'good', { fact: '우주왕복선은 엔진 없이 거대한 글라이더처럼 내려와요. 기회는 단 한 번이라 재진입 전에 계산을 아주 정확히 해요.' }); }
      return;
    }
    const rel = V.sub(this.vel, this.wind), va = V.len(rel);
    this.q = 0.5 * rho * va * va;
    this.aoa = va > 5 ? V.angle(this.fwd, rel) : 0;
    this.steer(dt, rel, this.q);
    // 번개
    const w = this.weather;
    if (w.lightning && alt > 400 && alt < 9000 && Math.random() < w.lightning * dt) this.lightning();

    const m = this.mass;
    let F = [0, 0, 0];
    this.thrustNow = 0; this.coreThrust = 0;
    const s = this.active;
    const throttle = this.t < this.lockThrottleUntil ? 0 : this.throttle;
    if (s && this.ignited) {
      const isp = p => p.ispV + (p.ispSL - p.ispV) * press;
      let flow = 0;
      for (const id of s.ids) {
        const p = PARTS[id];
        if (p.kind === 'engine' && s.liquid > s.reserve && throttle > 0) {
          const f = p.thrust * throttle * (p.ion ? Math.pow(Math.max(0, 1 - press), 6) : 1);
          this.thrustNow += f; flow += p.thrust * throttle / (isp(p) * G0) * (p.ion ? 0.5 : 1);
        }
      }
      if (flow > 0) { s.liquid = Math.max(s.reserve, s.liquid - flow * dt); if (s.reserve && s.liquid <= s.reserve && !s.meco) { s.meco = true; this.log('1단 엔진 정지(MECO): 착륙용 연료를 남겼어요. 단을 분리하세요!', 'info'); } }
      for (const x of s.solids) if (x.fuel > 0) { const p = PARTS[x.id]; this.thrustNow += p.thrust; x.fuel = Math.max(0, x.fuel - p.thrust / (isp(p) * G0) * dt); if (!x.fuel) this.log('고체 로켓 연소 종료'); }
      this.coreThrust = this.thrustNow;
      for (const b of s.boosters) if (b.attached && b.fuel > (b.reserve || 0)) { const p = PARTS[b.id]; this.thrustNow += p.thrust * b.n; b.fuel = Math.max(b.reserve || 0, b.fuel - p.thrust / (isp(p) * G0) * dt); if (b.fuel <= (b.reserve || 0)) this.log(b.reserve ? '측면 부스터 엔진 정지 — 착륙용 연료를 남겼어요. 분리하세요!' : '측면 부스터 연소 끝 — 분리하세요!'); }
      F = V.mul(this.fwd, this.thrustNow);
    }
    // 태양 돛: 우주에서 햇빛이 미는 힘 (행성 그림자 안에서는 없음)
    this.sailOpen = this.hasPart('sail') && alt > PLANET.atm;
    if (this.sailOpen) {
      const along = V.dot(this.pos, SUN), perp = V.len(V.sub(this.pos, V.mul(SUN, along)));
      if (along > 0 || perp > PLANET.R) F = V.add(F, V.mul(SUN, SAIL_FORCE));
    }
    if (this.chute === 'armed' && alt < CHUTE_SAFE_ALT && this.speed < CHUTE_SAFE_SPEED && rho > 0) { this.chute = 'open'; this.log('낙하산이 펴졌어요!', 'good'); }

    // 공기 저항: 앞면(진행 방향)과 옆면(옆바람)으로 나눠 계산
    if (this.gliding && rho > 0 && va > 0.01) {
      const ga = glideAero(rho, rel, this.fwd, this.brake);
      F = V.add(F, ga.F); this.CL = ga.CL;
    } else if (rho > 0 && va > 0.01) {
      const top = this.segs.length ? PARTS[this.segs[this.segs.length - 1].ids[0]] : null;
      const pointy = top && (top.kind === 'nose' || top.kind === 'fairing');
      const backward = this.aoa > Math.PI / 2; // 열 방패가 앞: 뭉툭한 면이 공기를 받아 저항이 큼
      let cdA = (backward ? 1.25 : pointy ? 0.32 : 0.45) * machFactor(va / soundSpeed(alt)) * AREA * this.areaK;
      if (this.active && this.active.boosters.some(b => b.attached)) cdA *= 1.6;
      // 낙하산: 모든 방향의 상대 바람에 저항
      if (this.chute === 'open') F = V.sub(F, V.mul(rel, 0.5 * rho * va * CHUTE_CD * CHUTE_AREA));
      const ax = V.mul(this.fwd, V.dot(rel, this.fwd)), side = V.sub(rel, ax);
      F = V.sub(F, V.mul(ax, 0.5 * rho * V.len(ax) * cdA));
      const sideA = this.chute === 'open' ? 0 : 0.2 * this.height * 1.25; // 옆면 저항(작은 받음각에서는 작게)
      F = V.sub(F, V.mul(side, 0.5 * rho * V.len(side) * sideA));
    }
    const g = this.ground.mu / (r * r);
    let a = V.sub(V.mul(F, 1 / m), V.mul(up, g));
    if (onMoon) a = V.sub(a, V.mul(moonState(this.clock).pos, MOON.W * MOON.W));   // 달도 지구로 떨어지며 돌고 있으므로 함께 움직임
    if (this.rcs && this.lifted) a = V.add(a, this.rcs);   // 자세 제어 추진기(RCS): 방향을 바꾸지 않고 앞뒤·좌우·위아래로 살짝 밀기
    if (!this.lifted && V.dot(a, up) <= 0) { this.vel = [0, 0, 0]; this.acc = 0; if (this.ignited) this.t += dt; return; }
    this.vel = V.add(this.vel, V.mul(a, dt));
    this.pos = V.add(this.pos, V.mul(this.vel, dt));
    this.t += dt; this.clock += dt * 1000;
    this.acc = V.len(V.mul(F, 1 / m)) / G0;

    // 열: 공기 밀도의 제곱근 × 속도³에 비례 (시간 상수 4초로 달아오르고 식음)
    const heatEq = 1.1e-6 * Math.sqrt(rho) * va * va * va;
    this.heat += (heatEq - this.heat) * Math.min(1, dt / 4);

    const nalt = this.alt;
    if (!this.lifted && nalt > 0.5) { this.lifted = true; this.log('이륙!', 'good'); }
    const mx = this.max, far = onMoon ? this.geoAlt : nalt;
    if (far > mx.alt) mx.alt = far;
    if (this.speed > mx.vel) mx.vel = this.speed;
    if (this.q > mx.q) mx.q = this.q;
    if (this.heat > mx.heat) mx.heat = this.heat;
    const hs = this.horizSpeed; if (hs > mx.hvel) mx.hvel = hs;
    if (this.q > 2000 && this.aoa > mx.aoa) mx.aoa = this.aoa;

    if (onMoon) return this.moonStep(nalt, up);
    // 실패 판정
    if (this.q > LIMITS.maxQ * (this.aoa > Math.PI / 2 ? 1.6 : 1)) return this.destroy('maxq', '공기 압력이 너무 커서 기체가 부서졌어요! (최대 동압 ' + Math.round(this.q / 1000) + ' kPa)', '빠르게 날수록 공기가 세게 부딪혀요. 실제 로켓은 공기가 짙은 낮은 고도에서 일부러 추력을 줄여 "최대 동압(Max-Q)"을 넘기지 않아요.');
    if (this.q * Math.sin(this.aoa) > LIMITS.sideLoad && this.chute !== 'open' && !this.gliding) return this.destroy('aoa', '옆으로 받는 바람에 기체가 꺾였어요! (받음각 ' + Math.round(this.aoa * 57.3) + '°)', '빠를 때 로켓을 급하게 기울이면 옆면에 엄청난 공기 힘이 걸려요. 공기가 짙을 땐 날아가는 방향과 거의 같게 유지해야 해요.');
    const hotMax = this.lunarShield ? 6000 : LIMITS.heatShield, shield = this.hasPart('shield') || this.segs.some(s => s.ids.some(id => PARTS[id].glider));
    if (this.heat > (shield ? hotMax : LIMITS.heatNoShield) && this.vertSpeed < 0) return this.destroy('heat', '재진입 열에 기체가 타 버렸어요! (' + Math.round(this.heat) + ' °C)', '우주에서 돌아올 때는 공기가 압축되며 엄청 뜨거워져요. 캡슐 아래에 열 방패를 달고, 너무 가파르게 들어오지 않아야 해요.');
    // 발사탑 충돌 (강풍에 밀려서)
    if (nalt < PAD_TOWER.h && this.lifted) {
      // 발사장 근처에서는 월드 x·z가 곧 동서·남북 (발사장은 [0, R, 0])
      const dx = this.pos[0] - PAD_TOWER.x, dz = this.pos[2] - PAD_TOWER.z;
      if (Math.abs(dx) < PAD_TOWER.half + 0.6 && Math.abs(dz) < PAD_TOWER.half + 0.6) return this.destroy('tower', '바람에 밀려 발사탑에 부딪혔어요!', '그래서 실제 발사는 지상 바람이 약할 때만 해요. 강풍 속에서는 로켓이 옆으로 밀려 위험해요.');
    }
    if (nalt > PLANET.atm && !this.reachedSpace) { this.reachedSpace = true; this.log('우주에 도착했어요!', 'good'); }
    if (nalt > PLANET.atm && !this.orbited) { const ob = this.orbit(); if (!ob.escape && ob.pe > PLANET.atm) { this.orbited = true; this.log(this.hasPart('pod') && this.segs.some(s2 => s2.ids.includes('catPod')) ? '궤도 진입 성공! 냥~ 무중력이다냥!' : '궤도 진입 성공!', 'good'); } }
    if (this.fairing === 'on' && nalt > (this.seq ? this.seq.fairAlt || PLANET.atm : 50000) && this.t - this.sepT > 5 && !this.hot && (this.seq && this.seq.fair === 'boosters' ? !this.active.boosters.some(b => b.attached) : this.stageNo > 0 || !this.upperPowered)) { this.removePart('fairing'); this.fairing = 'off'; this.log(PARTS[this.design.stack[0]].look === 'les' ? '비상 탈출 타워 분리 — 위험한 구간을 지나 이제 필요 없어요.' : '페어링 분리 — 공기가 거의 없어 이제 벗겨도 돼요.', 'info', this.seq && this.seq.fairFact ? { fact: this.seq.fairFact } : {}); }
    // 연료가 바닥났는데 궤도에 못 오름
    if (!this.fuelOut && this.ignited && !this.orbited && nalt > 2000 && !this.anyFuel && !this.isSatellite) {
      this.fuelOut = true;
      const need = Math.sqrt(PLANET.mu / Math.max(this.r, PLANET.R + PLANET.atm));
      this.log('연료가 바닥났어요 — 궤도 진입 실패 (수평 속도 ' + Math.max(0, Math.round(need - this.horizSpeed)) + ' m/s 부족)', 'bad');
    }
    this.science_();
    if (this.lifted && nalt <= GEAR_H && this.gliding) {
      const rw = runwayLocal(this.pos), onRw = Math.abs(rw.along) < RUNWAY.len / 2 && Math.abs(rw.cross) < RUNWAY.width / 2, vs = -this.vertSpeed;
      this.pos = V.mul(V.norm(this.pos), PLANET.R + GEAR_H);
      if (onRw && vs < 6 && this.speed < 190) { this.rolling = true; this.touchdown = { vs, speed: this.speed, along: rw.along, cross: rw.cross, t: this.t }; this.log('터치다운! 바퀴가 활주로에 닿았어요 (초속 ' + vs.toFixed(1) + ' m로 내려앉음)', 'good'); return; }
      this.impact = this.speed; this.vel = [0, 0, 0]; this.state = 'crashed';
      this.fail = this.fail || { code: 'ground', text: onRw ? '활주로에 너무 세게 내려앉았어요 (초속 ' + vs.toFixed(1) + ' m)' : '활주로를 벗어나 땅에 닿았어요 (활주로까지 ' + Math.round(Math.hypot(Math.max(0, Math.abs(rw.along) - RUNWAY.len / 2), Math.max(0, Math.abs(rw.cross) - RUNWAY.width / 2))) + ' m)', fact: '우주왕복선은 날개로 활공해 활주로에만 내릴 수 있어요. 귀환 도우미를 쓰면 역추진 시점과 비행 경로를 계산해 줘요.' };
      this.log(this.fail.text, 'bad');
      return;
    }
    if (this.lifted && nalt <= this.floor) {
      this.pos = V.mul(V.norm(this.pos), PLANET.R + this.floor);
      this.impact = this.speed; this.vel = [0, 0, 0];
      if (this.impact <= SAFE_LANDING) { this.state = 'landed'; this.log('무사히 착륙했어요! (' + this.impact.toFixed(1) + ' m/s)', 'good'); }
      else { this.state = 'crashed'; this.fail = this.fail || { code: 'ground', text: '지면에 ' + Math.round(this.impact) + ' m/s로 부딪혔어요.' }; this.log('지면에 부딪혔어요… (' + this.impact.toFixed(0) + ' m/s)', 'bad'); }
    }
  }

  // 달 중력권 안: 공기가 없으니 궤도에 들었는지, 표면에 닿았는지만 봄
  moonStep(nalt) {
    if (this.soft || this.kit) {   // 착륙선: 땅의 높낮이까지 따짐
      const M = moonState(this.clock), rel = V.sub(this.pos, M.pos), g = this.terrain ? this.terrain(rel) : nalt;
      if (g <= 0 && this.soft) { const w = [-MOON.W * rel[1], MOON.W * rel[0], 0]; if (this.soft(V.len(V.sub(V.sub(this.vel, M.vel), w)))) return; }
      if (g > 0 && nalt > -200) nalt = Math.max(nalt, 0.01);
    }
    const ob = this.orbit(), L = this.lunar;
    if (!ob.escape) { L.pe = ob.pe; L.ap = ob.ap; }
    if (!L.orbit && !ob.escape && ob.pe > 2000 && ob.ap < MOON.SOI * 0.5) { L.orbit = true; this.log('달 궤도 진입 성공!', 'good', { fact: '달을 처음 돈 사람은 1968년 아폴로 8호의 세 우주비행사예요.' }); }
    if (nalt <= 0) {
      this.impact = this.speed; const M = moonState(this.clock); this.pos = V.add(M.pos, V.mul(V.norm(this.relPos), MOON.R)); this.vel = M.vel.slice();
      this.destroy('moon', '달 표면에 초속 ' + fmtImpact(this.impact) + ' m로 부딪혔어요.', '달에는 공기가 없어서 낙하산이 소용없어요. 오직 엔진으로만 속도를 줄여 내려야 해요.');
    }
  }

  science_() {
    if (!this.hasPart('lab')) return;
    for (const e of EXPERIMENTS) {
      if (this.science.done.has(e.id) || !e.test(this)) continue;
      this.science.done.add(e.id); this.science.points += e.pts;
      this.log('🔬 ' + e.name + ' +' + e.pts + '점', 'science', { fact: e.fact });
    }
  }

  lightning() {
    this.strikeAt = this.t;
    const jolt = V.norm([Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5]);
    this.fwd = V.norm(V.add(this.fwd, V.mul(jolt, 0.18)));
    this.lockSasUntil = this.t + 5;
    const cut = Math.random() < 0.25;
    if (cut) this.lockThrottleUntil = this.t + 4;
    this.log('⚡ 번개에 맞았어요! ' + (cut ? '엔진이 잠시 꺼졌어요.' : '자동 자세 장치가 잠시 멈췄어요.'), 'bad', { fact: '1969년 아폴로 12호도 발사 직후 번개를 두 번 맞았어요. 그래서 뇌우 근처에서는 발사하지 않아요.', flash: true });
  }

  stepDebris(d, dt) {
    if (d.rel) return;
    if (d.moon) {   // 달 가까이에서 떼어 낸 것: 달 기준으로 떨어짐
      if (!d.mr) { const M0 = moonState(this.clock - dt * 1000); d.mr = V.sub(d.pos, M0.pos); d.mv = V.sub(d.vel, M0.vel); }
      const n = Math.max(1, Math.ceil(dt / 0.1)), h = dt / n; for (let i = 0; i < n; i++) { d.mv = V.add(d.mv, V.mul(d.mr, -MOON.mu / V.len(d.mr) ** 3 * h)); d.mr = V.add(d.mr, V.mul(d.mv, h)); }
      const M = moonState(this.clock); d.pos = V.add(M.pos, d.mr); d.vel = V.add(M.vel, d.mv); d.fwd = V.norm(V.rot(d.fwd, [0, 0, 1], d.spin * dt)); d.life -= dt; if (V.len(d.mr) < MOON.R) d.life = 0; return;
    }
    const steps = Math.max(1, Math.round(dt / 0.05)), h = dt / steps;
    if (d.lander) {
      for (let i = 0; i < steps && !d.lander.result; i++) landerStep(d, h);
      if (d.lander.result && !d.lander.logged) { d.lander.logged = true; const R = d.lander.result; this.landings.push({ name: d.name, ...R }); this.log(R.ok ? d.name + ' 착륙 성공! (' + R.where + ', ' + R.speed.toFixed(1) + ' m/s)' : d.name + ' 착륙 실패: ' + R.reason, R.ok ? 'good' : 'bad', R.ok ? { fact: '로켓을 다시 쓰면 발사 비용이 크게 줄어요. 팰컨 9 1단은 2015년에 처음 착륙했어요.' } : { boomAt: d.pos.slice() }); }
      if (d.lander.result && d.lander.result.ok) d.life -= dt;
      return;
    }
    for (let i = 0; i < steps; i++) {
      const r = V.len(d.pos), alt = r - PLANET.R;
      if (alt <= 0) { d.life = 0; return; }
      const g = PLANET.mu / (r * r), v = V.len(d.vel), k = v > 0 ? 0.5 * density(alt) * v * 0.9 * AREA / 1000 * (d.kind === 'balloon' ? 40 : 1) : 0;
      d.vel = V.add(d.vel, V.mul(V.add(V.mul(d.pos, -g / r), V.mul(d.vel, -k)), h));
      d.pos = V.add(d.pos, V.mul(d.vel, h));
    }
    d.fwd = V.norm(V.rot(d.fwd, horizon(d.pos).north, d.spin * dt));
    d.life -= dt;
  }

  // 비행이 끝났을 때 결과 설명
  diagnose() {
    const lines = [];
    if (this.lunar.home && this.state === 'landed') return { title: '임무 성공: 달에 다녀왔어요!', lines: [(this.lunar.site || '달') + '에 내렸다가 ' + (this.floor ? '바다에 무사히 착수했어요.' : '무사히 돌아왔어요.') + ' 지구를 떠난 지 ' + Math.round(this.t / 3600) + '시간 만이에요(게임 시간).', (this.lunar.samples ? '월석을 가지고 왔어요. ' : '') + '내려앉는 속도 초속 ' + (this.impact || 0).toFixed(1) + ' m'], fact: '아폴로 11호의 비행은 8일 3시간이 걸렸어요. 1972년까지 여섯 번 착륙해 열두 명이 달을 걸었어요.' };
    if (this.fail && this.fail.code !== 'ground') return { title: '비행 실패', lines: [this.fail.text], fact: this.fail.fact };
    if (this.deployedSat && this.deployedSat.ok) return { title: '임무 성공: 위성 배치!', lines: ['위성이 궤도를 돌고 있어요.'] };
    if (this.state === 'landed' && this.touchdown) return { title: this.orbited ? '임무 성공: 궤도 비행 후 활주로 착륙!' : '활주로 착륙 성공', lines: ['내려앉는 속도 초속 ' + this.touchdown.vs.toFixed(1) + ' m · 활주로 중심선에서 ' + Math.abs(this.touchdown.cross).toFixed(0) + ' m'] };
    if (this.orbited) {
      if (this.state === 'landed') return { title: '임무 성공: 궤도 비행 후 귀환!', lines: ['우주를 돌고 무사히 돌아왔어요.'] };
      lines.push('궤도에는 올랐어요.');
    }
    if (this.state === 'landed') return { title: '무사 착륙', lines: lines.concat(this.orbited ? [] : ['궤도까지는 가지 못했지만 안전하게 돌아왔어요.']) };
    const need = Math.sqrt(PLANET.mu / (PLANET.R + Math.max(this.max.alt, PLANET.atm)));
    if (!this.orbited) {
      lines.push('궤도에 오르려면 수평 속도가 약 ' + Math.round(need) + ' m/s 필요한데, 최고 ' + Math.round(this.max.hvel) + ' m/s였어요.');
      if (this.max.alt > 120000 && this.max.hvel < need * 0.6) lines.push('너무 똑바로 위로만 올라갔어요. 더 일찍 동쪽(옆)으로 기울여 속도를 옆으로 써야 해요.');
      else if (this.max.alt < 40000 && this.max.q > 30000) lines.push('너무 일찍 눕혀서 짙은 공기 속에서 속도를 많이 잃었어요. 10 km까지는 좀 더 세워서 올라가요.');
      if (this.fuelOut) lines.push('연료(Δv)가 부족했어요. 탱크를 늘리거나 단을 하나 더 쌓아 보세요.');
      else if (this.anyFuel) lines.push('아직 연료가 남아 있었어요. 단 분리와 엔진을 끝까지 써 보세요.');
    }
    return { title: this.fail ? '추락' : '궤도 진입 실패', lines: this.fail ? [this.fail.text].concat(lines) : lines };
  }
}

// 자동 비행: 중력 선회로 궤도까지. 공기가 짙을 땐 받음각을 작게 유지
export class Autopilot {
  // opts.planeN: 맞출 궤도면의 법선(예: ISS 궤도면), opts.pe: 원형화를 끝낼 근지점
  constructor(rk, targetAp = 65000, opts = {}) { this.rk = rk; this.phase = 'asc'; this.targetAp = targetAp; this.keep = !!opts.keep; this.planeN = opts.planeN || null; this.peTarget = opts.pe || 50000; }
  get label() { return { balloon: '풍선 상승 중', asc: '상승·중력 선회', coast: '원지점까지 관성 비행', circ: '궤도 원형화 가속', guide: '궤도로 가속 중', done: '궤도 진입 완료' }[this.phase] || ''; }
  update() {
    const rk = this.rk;
    if (rk.nextAction === 'balloon') { rk.stage(); this.phase = 'balloon'; return; }
    if (rk.balloon === 'rising') { this.phase = 'balloon'; return; }
    if (this.phase === 'balloon') this.phase = 'asc';
    if (rk.nextAction === 'launch') { rk.throttle = 1; rk.stage(); return; }
    if (rk.state !== 'flying' || rk.hold) return;
    const hz = horizon(rk.pos), alt = rk.alt, ob = rk.lifted ? rk.orbit() : null;
    rk.sas = 'off'; rk.tiltDir = [0, 0, 0];
    // 수평 방향: 보통은 동쪽, 궤도면이 정해지면 그 면 안의 진행 방향 (옆으로 벗어난 속도는 조금씩 되돌림)
    let D = hz.east;
    if (this.planeN) { const d0 = V.norm(V.cross(this.planeN, hz.up)), vn = V.dot(rk.vel, this.planeN), vh = Math.max(60, V.len(rk.vel)); D = V.norm(V.sub(d0, V.mul(this.planeN, Math.max(-0.35, Math.min(0.35, vn / vh * 1.5))))); }
    const aim = p => V.norm(V.add(V.mul(hz.up, Math.cos(p)), V.mul(D, Math.sin(p))));
    const rel = V.sub(rk.vel, rk.wind), va = V.len(rel);
    const limitAoa = d => { if (va < 30 || rk.q < 1500) return d; const allow = Math.min(rk.q > 5000 ? 0.2 : 1, 0.35 - 0.25 * Math.min(1, rk.q / 25000)); return V.toward(V.mul(rel, 1 / va), d, allow); };
    // 최대 동압 근처에서는 실제 로켓처럼 추력을 줄임 (액체 엔진만)
    const maxQThrottle = rk.q > 35000 ? Math.max(0.35, 1 - (rk.q - 35000) / 15000) : 1;
    if (rk.seq && this.phase === 'asc' && (alt > 12000 || rk.stageNo > 0)) this.phase = 'guide';
    if (this.phase === 'guide') this.guide(rk, hz, alt, ob, aim, limitAoa, maxQThrottle);
    else if (this.phase === 'asc') {
      const base = rk.balloon === 'released' ? BALLOON_TOP + 300 : 800;
      rk.fwd = limitAoa(aim(alt < base ? 0 : Math.min(1.45, Math.sqrt((alt - base) / (rk.seq && rk.seq.turn || 27000)) * 1.45))); rk.throttle = maxQThrottle;
      if (ob && ob.ap > this.targetAp) {
        rk.throttle = 0; this.phase = 'coast';
        // 윗단만으로 궤도에 갈 수 있으면 아랫단은 여기서 떼어 냄 (실제처럼 1단 분리 → 페어링 분리 순서)
        const left = Math.sqrt(PLANET.mu / (PLANET.R + this.targetAp)) - rk.horizSpeed * 0.95;
        if (rk.nextAction === 'stage' && rk.upperPowered && rk.dvAbove > left * 1.15 + 150) { rk.stage(); this.phase = 'guide'; }
      }
    } else if (this.phase === 'coast') {
      rk.fwd = limitAoa(aim(Math.PI / 2)); rk.throttle = 0;
      if (rk.vertSpeed < (alt > PLANET.atm ? 150 : 10)) this.phase = 'circ';
    } else if (this.phase === 'circ') {
      // 내려가기 시작하면 살짝 위로 들어 고도를 지키며 가속
      // 원지점이 목표보다 높아지면 위로 들지 않고 살짝 아래로 (힘센 단이 궤도를 너무 높이지 않게)
      const lift = ob && ob.ap > this.targetAp + 3000 ? -0.12 : Math.max(-0.15, Math.min(0.5, -rk.vertSpeed / 300));
      rk.fwd = limitAoa(aim(Math.PI / 2 - lift));
      // 목표 근지점에 가까워지면 추력을 줄여 원지점이 너무 높아지지 않게
      rk.throttle = maxQThrottle * (ob ? Math.max(0.12, Math.min(1, (this.peTarget + 8000 - ob.pe) / 25000)) : 1);
      // 목표 근지점에 닿거나, 이미 충분히 안전한 궤도인데 원지점만 높아지고 있으면 멈춤
      if (ob && (ob.pe > this.peTarget || (ob.pe > PLANET.atm + 10000 && ob.ap > this.targetAp * 1.15))) { rk.throttle = 0; this.phase = 'done'; }
    }
    if (rk.seq && rk.seq.coreLow && alt > 1000 && rk.active && rk.active.boosters.some(b => b.attached)) rk.throttle = Math.min(rk.throttle, rk.seq.coreLow);   // 가운데 코어는 힘을 줄여 연료를 아낌
    const act = rk.nextAction;
    if (act === 'boosters' && rk.active.boosters.every(b => !b.attached || b.fuel <= (b.reserve || 0))) rk.stage();
    else if (act === 'stage' && this.phase === 'guide') this.sequence(rk, ob);
    else if (act === 'stage' && (rk.stageFuelFrac === 0 || (this.phase === 'done' && !this.keep))) rk.stage();
    else if (act === 'deploy' && this.phase === 'done') rk.stage();
  }
  // 실제 로켓처럼 단을 이어 가며 쉬지 않고 가속: 남은 시간 동안 목표 고도에서 수직 속도가 0이 되도록 기울기와 추력을 정함
  guide(rk, hz, alt, ob, aim, limitAoa, maxQ) {
    const hT = (this.targetAp + this.peTarget) / 2, vh = rk.horizSpeed, vs = rk.vertSpeed, dh = hT - alt;
    const left = Math.sqrt(PLANET.mu / (PLANET.R + hT)) - vh, F = rk.active ? rk.active.ids.reduce((x, id) => x + (PARTS[id].kind === 'engine' ? PARTS[id].thrust : 0), 0) : 0, aMax = Math.max(0.5, F / rk.mass);
    const want = dh > 1500 ? Math.max(25, Math.min(170, 1.7 * dh / Math.max(60, vs))) : 25;
    const tgo = Math.max(4, left / (0.85 * aMax), want), r = rk.r, g = PLANET.mu / (r * r) - vh * vh / r;
    const av = Math.max(-0.5 * aMax, Math.min(aMax * 0.9, 6 * dh / (tgo * tgo) - 4 * vs / tgo + g)), ah = Math.min(Math.sqrt(Math.max(0, aMax * aMax - av * av)), Math.max(0.3, left / tgo));
    rk.fwd = limitAoa(V.toward(rk.fwd, aim(Math.atan2(ah, av)), 0.06));
    rk.throttle = this.cut ? 0 : Math.min(maxQ, Math.max(0.12, Math.min(1, Math.hypot(ah, av) / aMax)));
    if (ob && (ob.pe > this.peTarget || (ob.pe > PLANET.atm + 3000 && ob.ap > this.targetAp * 1.15))) { rk.throttle = 0; this.phase = 'done'; }
  }
  // 정해진 속도에 이르면 아랫단 엔진을 끄고(연소 종료) 1초 뒤 분리
  sequence(rk, ob) {
    if (rk.hot) return;
    const seq = rk.seq || { v: [] };
    if (this.cut) { if (rk.t - this.cut >= 1) { this.cut = 0; rk.stage(); } return; }
    if (rk.active.boosters.some(b => b.attached)) return;
    const hT = (this.targetAp + this.peTarget) / 2, left = Math.sqrt(PLANET.mu / (PLANET.R + hT)) - rk.horizSpeed, v = seq.v[rk.stageNo], et = seq.left && rk.stageNo === 0 && left < seq.left;
    const enough = rk.dvAbove > left * 1.2 + 60, late = rk.fairing === 'on' && rk.stageNo > 0;   // 2단은 페어링을 벗긴 뒤에 분리
    if (rk.stageFuelFrac === 0 || et || (v && rk.speed > v && enough && !late)) {
      if (seq.hot) { rk.stage(); return; }
      this.cut = rk.t; rk.throttle = 0; if (!rk.active.meco) rk.log(et ? '주 엔진 정지(MECO)' : (rk.stageNo + 1 + (seq.no || 0)) + (rk.active.reserve ? '단 엔진 정지(MECO)' : '단 연소 종료'));
    }
  }
}

// 예제 설계 (3D)
// 실제 로켓을 닮은 예제 (1/16 크기 지구에 맞춰 크기·힘은 줄이고, 단 구성·엔진 수·모양은 실제처럼)
const LIQUID_BOOSTER = id => ['cone', 'core'].includes(PARTS[id].look);
// 실제 발사 순서. lead: 이륙 몇 초 전에 점화하는지, v: 단을 떼는 속도(1/16 지구에 맞춰 줄인 값), hot: 핫 스테이징 설명, no: 단 번호 더하기(소유즈는 부스터가 1단)
// 누리호: 「누리호 2차 발사 프레스킷」 15~16쪽 / 새턴 5: NASA SP-4029 아폴로 11호 / 소유즈·팰컨 헤비·왕복선: Spaceflight Now 발사 시간표
export const SEQUENCES = {
  nuri: { lead: 4, gap: 2, fairAlt: 50000, v: [1120, 1500], fair: 'stage',
    ign: '1단 엔진 4기 점화! 지상고정장치가 붙잡은 채 추력을 키워요.', full: '1단 추력 300톤 도달! 지상고정장치 해제 명령',
    sep: ['실제 누리호는 이륙 127초 뒤, 고도 59 km에서 1단을 분리해요.', '실제 누리호는 이륙 274초 뒤, 고도 258 km에서 2단을 분리해요.'],
    fairFact: '실제 누리호는 1단 분리 다음, 이륙 233초 뒤 고도 191 km에서 페어링을 벗겨요.',
    list: [['약 4초 전', '1단 엔진 점화, 추력 300톤이 되면 고정장치 해제'], ['0초', '이륙, 엄빌리칼 분리'], ['127초', '1단 분리 (59 km)'], ['233초', '페어링 분리 (191 km)'], ['274초', '2단 분리 (258 km), 3단으로 가속'], ['897초', '위성 분리 (700 km)']] },
  soyuz: { lead: 5, no: 1, v: [1450], fair: 'boosters',
    ign: '부스터 4개와 가운데 단을 땅에서 함께 점화!', full: '추력 충분! 곧 받침 팔이 벌어져요.', craft: true,
    boost: '실제 소유즈는 이륙 약 1분 57초 뒤 부스터 4개를 한꺼번에 분리해요.', sep: ['실제 소유즈는 이륙 약 4분 47초 뒤에 가운데 단을 떼어요.'],
    hot: '윗단 엔진을 먼저 켜면 연료가 뜨지 않고 바닥에 모여 있어 안정하게 이어서 날 수 있어요.',
    list: [['이륙 전', '부스터 4개와 가운데 단 동시 점화'], ['약 1분 57초', '부스터 4개 분리'], ['약 2분 40초', '탈출 타워·덮개 분리'], ['약 4분 46초', '3단 점화 직후 가운데 단 분리'], ['약 8분 45초', '3단에서 우주선 분리']] },
  saturn: { lead: 9, gap: 1, v: [0, 1600], fair: 'stage',
    ign: '점화 순서 시작! F-1 엔진 5개가 차례로 켜져요.', full: '엔진 5개 모두 추력 정상!', craft: true,
    sep: ['아폴로 11호는 이륙 2분 42초 뒤 1단을 분리했어요.', '아폴로 11호는 이륙 9분 9초 뒤 2단을 분리하고 3단을 켰어요.'],
    list: [['8.9초 전', '점화 순서 시작'], ['0초', '이륙'], ['2분 42초', '1단 분리, 2단 점화'], ['3분 12초', '비상 탈출 타워 분리'], ['9분 9초', '2단 분리, 3단 점화'], ['11분 39초', '3단 정지, 지구 궤도 진입']] },
  shuttle: { lead: 6.6, gap: 3, left: 70, v: [],
    ign: '주 엔진 3개 점화! 고체 부스터는 한 번 켜면 끌 수 없어서 이륙 순간에 켜요.', rel: '고체 부스터 점화! 고정 볼트 해제',
    boost: '실제 우주왕복선은 이륙 약 2분 4초 뒤 고체 부스터를 분리했어요.', sep: ['실제 우주왕복선은 이륙 약 8분 24초 뒤 주 엔진을 끄고 곧바로 외부 탱크를 떼었어요.'],
    list: [['약 6.6초 전', '주 엔진 3개 점화'], ['0초', '고체 부스터 점화, 이륙'], ['약 2분 4초', '고체 부스터 분리'], ['약 8분 24초', '주 엔진 정지'], ['바로 뒤', '외부 탱크 분리'], ['그 뒤', 'OMS 엔진으로 궤도 완성']] },
  n1: { lead: 5, v: [900, 1450], fair: 'stage',
    craft: true, turn: 20000,
    ign: '1단 엔진 30개 점화!',
    hot: 'N1은 단 사이가 뚫린 뼈대라서 윗단 불꽃이 옆으로 빠져나갈 수 있었어요.',
    list: [['이륙 전', '1단 엔진 30개 점화'], ['계획', '1단 연소(약 125초) 뒤 2단 점화·1단 분리 (핫 스테이징)'], ['계획', '2단 연소(약 120초) 뒤 3단 점화·2단 분리'], ['실제', '4번 모두 1단에서 실패해 그다음 순서는 해 보지 못했어요']] },
  f9: { lead: 3, gap: 3, v: [780], fair: 'stage',
    ign: '멀린 엔진 9개 점화!', full: '추력 정상! 고정장치 해제 준비',
    sep: ['실제 팰컨 9은 1단 엔진을 끄고 약 3초 뒤에 단을 분리해요.'], fairFact: '페어링은 2단이 타기 시작한 뒤, 공기가 옅어지면 벗겨요.',
    list: [['약 3초 전', '1단 엔진 9개 점화'], ['0초', '이륙'], ['약 2분 40초', '1단 엔진 정지(MECO)'], ['약 3초 뒤', '1단 분리, 이어서 2단 점화'], ['그 뒤', '페어링 분리, 1단은 돌아와 착륙'], ['약 9분 35초', '2단 정지, 궤도 진입']] },
  fh: { lead: 5, gap: 3, coreLow: 0.5, v: [1150], fair: 'stage',
    ign: '측면 부스터 먼저, 이어서 가운데 코어까지 엔진 27개 점화!', full: '추력 정상! 고정장치 해제 준비',
    boost: '실제 팰컨 헤비는 이륙 약 2분 28초 뒤 측면 부스터를 분리해요.', sep: ['실제 팰컨 헤비는 이륙 약 3분 59초 뒤 가운데 코어를 분리해요.'], fairFact: '실제로는 이륙 약 4분 22초 뒤에 벗겨요.',
    list: [['5초 전', '측면 부스터 점화'], ['3초 전', '가운데 코어 점화'], ['약 2분 28초', '측면 부스터 분리, 돌아와 착륙'], ['약 3분 59초', '가운데 코어 분리, 2단 점화'], ['약 4분 22초', '페어링 분리']] },
  starship: { lead: 3, v: [780],
    turn: 18000,
    ign: '랩터 엔진 33개 점화!',
    hot: '슈퍼 헤비는 엔진을 3개만 남기고 끈 뒤, 붙어 있는 채로 스타십 엔진 6개를 켜요.', sep: ['실제 스타십은 이륙 약 2분 30초 뒤에 분리해요. 슈퍼 헤비는 방향을 돌려 돌아와요.'],
    list: [['이륙 직전', '랩터 33개 점화'], ['약 2분 30초', '슈퍼 헤비 엔진 3개만 남김'], ['바로 뒤', '스타십 6개 점화 후 분리 (핫 스테이징)'], ['그 뒤', '슈퍼 헤비는 돌아오고 스타십은 계속 가속']] },
};
export const REAL_ROCKETS = [
  { key: "nuri", name: "누리호", design: {"stack": ["nuFair","satObs","nuD4","nuS3","nuE3","nuD3","nuS2","nuE2","nuD2","nuS1","nuE1"], "radial": [{"at":10,"id":"gimbal","n":4}], "livery": {"body": "#f3f4f6", "accent": "#1b1d22", "flag": "KR"}, "flame": "kerosene"}, facts: {"country": "대한민국", "first": "2021년 (2022년 첫 성공)", "height": "47.2 m (최대 지름 3.5 m, 200톤)", "stages": "1단 21.6 m · 2단 13.6 m · 3단 3.5 m · 페어링 7.0 m", "engines": "1단 75톤급 4기 묶음(300톤) · 2단 75톤급 1기 · 3단 7톤급 1기, 모두 액체산소·케로신"}, story: "우리 기술로 만든 첫 우주발사체예요. 1단은 75톤급 엔진 4개를 한 몸처럼 움직이게 묶었어요(클러스터링). 무게 1.5톤의 실용위성을 고도 600~800 km 궤도에 올릴 수 있어요. 나로우주센터 제2발사대에서 발사해요." },
  { key: "soyuz", name: "소유즈", design: {"stack": ["soLes","chute","pod","shield","tankS","engV","soD3","soS3","soE3","soD2","soS2","soE2"], "radial": [{"at":11,"id":"soB","n":4},{"at":11,"id":"gimbal","n":4}], "livery": {"body": "#c3c8bb", "accent": "#e06a2c", "flag": "NONE"}, "flame": "kerosene"}, facts: {"country": "소련·러시아", "first": "1966년", "height": "약 46 m", "stages": "부스터 4개 + 2단 + 3단", "engines": "부스터·중심 단 모두 4개 노즐"}, story: "역사상 가장 많이 발사된 로켓 계열(R-7)이에요. 지금도 우주비행사를 실어 날라요. 부스터 4개가 떨어지며 십자가처럼 퍼지는 모습을 '코롤료프 십자가'라고 불러요." },
  { key: "saturn", name: "새턴 5", design: {"stack": ["saLes","saChute","saPod","saShield","saSM","saEsm","saSLA","saS3","saE3","saD2","saS2","saE2","saD1","saS1","saE1"], "radial": [{"at":14,"id":"saFin","n":4}], "livery": {"body": "#f4f4f2", "accent": "#151515", "flag": "US"}, "flame": "kerosene"}, facts: {"country": "미국 (NASA)", "first": "1967년", "height": "110.6 m", "stages": "3단", "engines": "1단 F-1 엔진 5개 · 2단 J-2 5개 · 3단 J-2 1개"}, story: "아폴로 11호(1969)를 달로 보낸 로켓이에요. 13번 발사되는 동안 우주비행사를 한 번도 잃지 않았어요. 맨 위의 뾰족한 탑은 비상 탈출 타워예요." },
  { key: "shuttle", name: "우주왕복선", design: {"stack": ["orbiter","omsTank","oms","decET","stsET","stsME"], "radial": [{"at":4,"id":"stsSRB","n":2,"rot":-0.785}], "livery": {"body": "#f4f4f2", "accent": "#151515", "flag": "US"}, "flame": "hydrogen"}, facts: {"country": "미국 (NASA)", "first": "1981년 (컬럼비아호)", "height": "56 m", "stages": "고체 부스터 2개 + 외부 탱크 + 궤도선", "engines": "궤도선 주 엔진 3개 · 궤도 조종 엔진 2개"}, story: "날개 달린 우주선이 비행기처럼 활주로에 내려와 다시 쓰는 최초의 재사용 우주선이에요. 1981~2011년 135번 날았고, 국제우주정거장을 짓는 부품을 30번 넘게 실어 날랐어요. 고체 부스터는 낙하산으로 바다에 내려 건져서 다시 썼어요." },
  { key: "n1", name: "N1", design: {"stack": ["n1Les","chute","pod","shield","n1Tank","engS","n1D4","n1S3","n1E3","n1D3","n1S2","n1E2","n1D2","n1S1","n1E1"], "radial": [{"at":14,"id":"n1Fin","n":4}], "livery": {"body": "#e6e3da", "accent": "#2b2b2b", "flag": "NONE"}, "flame": "kerosene"}, facts: {"country": "소련", "first": "1969년 (시험 4번)", "height": "105 m", "stages": "4단 + 달 착륙선", "engines": "1단 NK-15 엔진 30개"}, story: "소련이 달에 가려고 만든 거대한 로켓이에요. 1단 엔진 30개를 함께 맞추기가 너무 어려워 4번 모두 실패했어요. 엔진을 많이 묶을수록 제어가 어렵다는 교훈을 남겼어요." },
  { key: "f9", name: "팰컨 9", design: {"stack": ["f9Fair","satCom","f9Pay","f9S2","f9E2","f9D","f9S1","f9E1"], "radial": [{"at":5,"id":"f9Grid","n":4},{"at":7,"id":"f9Leg","n":4}], "livery": {"body": "#f5f6f7", "accent": "#141518", "flag": "US"}, "flame": "kerosene"}, facts: {"country": "미국 (스페이스X)", "first": "2010년", "height": "약 70 m", "stages": "2단", "engines": "1단 멀린 엔진 9개 · 2단 1개"}, story: "1단이 다시 돌아와 착륙해서 수십 번이나 다시 써요(2015년 첫 착륙). 격자 날개로 방향을 잡고 착륙 다리를 펴고 내려와요." },
  { key: "fh", name: "팰컨 헤비", design: {"stack": ["f9Fair","satCom","f9Pay","f9S2","f9E2","f9D","f9S1","f9E1"], "radial": [{"at":7,"id":"fhB","n":2,"rot":0.785},{"at":5,"id":"f9Grid","n":4},{"at":7,"id":"f9Leg","n":4}], "livery": {"body": "#f5f6f7", "accent": "#141518", "flag": "US"}, "flame": "kerosene"}, facts: {"country": "미국 (스페이스X)", "first": "2018년", "height": "약 70 m", "stages": "1단 코어 3개 + 2단", "engines": "코어마다 멀린 9개, 모두 27개"}, story: "팰컨 9 1단 세 개를 나란히 묶은 로켓이에요. 양옆 부스터 2개가 동시에 돌아와 나란히 착륙하는 장면으로 유명해요. 가운데 코어는 더 빠르고 멀리 날아가서 착륙이 훨씬 어려워요." },
  { key: "starship", name: "스타십", design: {"stack": ["ssTop","ssS2","ssE2","ssD","ssS1","ssE1"], "radial": [{"at":1,"id":"ssFlap","n":2},{"at":4,"id":"ssGrid","n":4}], "livery": {"body": "#b8bdc4", "accent": "#18191b", "flag": "NONE", "finish": "steel"}, "flame": "methane"}, facts: {"country": "미국 (스페이스X)", "first": "2023년 (시험 비행)", "height": "약 120 m", "stages": "2단 (슈퍼 헤비 + 스타십)", "engines": "슈퍼 헤비 랩터 33개 · 스타십 6개"}, story: "지금까지 만든 로켓 중 가장 크고 힘이 세요. 스테인리스강으로 만들고 두 단 모두 다시 쓰는 것이 목표예요. 2024년에는 돌아오는 슈퍼 헤비를 발사탑의 '젓가락' 팔로 붙잡았어요." },
];
const L = (body, accent, flag) => ({ body, accent, flag });
export const EXAMPLES3D = [
  { name: '통신위성 발사체', design: { stack: ['fairing', 'satCom', 'dec', 'tankM', 'engV', 'dec', 'tankL', 'tankM', 'engL'], radial: [{ at: 6, id: 'srbS', n: 2 }, { at: 8, id: 'fin', n: 4 }], livery: L('#f1f2f4', '#141518', 'KR'), flame: 'kerosene' } },
  { name: '유인 궤도선', design: { stack: ['chute', 'pod', 'shield', 'tankL', 'engS', 'dec', 'tankL', 'tankM', 'engL'], radial: [{ at: 6, id: 'srbS', n: 2 }, { at: 8, id: 'fin', n: 4 }], livery: L('#e9eef5', '#1f4fa8', 'KR'), flame: 'hydrogen' } },
  { name: '대형 관측위성 발사체', design: { stack: ['fairing', 'satObs', 'dec', 'tankM', 'engV', 'dec', 'tankXL', 'engH'], radial: [{ at: 6, id: 'srbS', n: 4 }, { at: 7, id: 'fin', n: 4 }], livery: L('#d9d4c7', '#8a2b1d', 'UN'), flame: 'methane' } },
  { name: '로쿤: 풍선 로켓', design: { stack: ['balloon', 'lab', 'chute', 'pod', 'shield', 'tankM', 'engS'], radial: [{ at: 6, id: 'fin', n: 3 }], livery: L('#ffd166', '#3d2b8f', 'KR'), flame: 'copper' } },
  { name: '냥이 우주 탐험대', design: { stack: ['chute', 'catPod', 'shield', 'tankL', 'engS', 'dec', 'tankL', 'engL'], radial: [{ at: 6, id: 'srbS', n: 3 }, { at: 7, id: 'fin', n: 3 }], livery: L('#ffb7c5', '#7a3e9d', 'CAT'), flame: 'rainbow' } },
  { name: '태양 돛 탐사선', design: { stack: ['fairing', 'sail', 'satCom', 'dec', 'tankM', 'engS', 'dec', 'tankL', 'tankM', 'engL'], radial: [{ at: 7, id: 'srbS', n: 2 }, { at: 9, id: 'fin', n: 4 }], livery: L('#1c2333', '#d4a645', 'EARTH'), flame: 'methane' } },
  { name: '이온 엔진 위성', design: { stack: ['fairing', 'satObs', 'tankS', 'ion', 'dec', 'tankM', 'engS', 'dec', 'tankL', 'tankM', 'engL'], radial: [{ at: 8, id: 'srbS', n: 4 }, { at: 10, id: 'fin', n: 4 }], livery: L('#f1f2f4', '#2a7fd6', 'KR'), flame: 'potassium' } },
  { name: '과학 관측 로켓', design: { stack: ['nose', 'lab', 'chute', 'tankM', 'srb'], radial: [{ at: 4, id: 'fin', n: 4 }], livery: L('#f4f4f4', '#d23b2e', 'KR'), flame: 'solid' } },
  { name: '실패 연습: 추력 부족', design: { stack: ['chute', 'pod', 'tankL', 'engS'], radial: [], livery: L('#9aa0aa', '#3a3d44', 'NONE'), flame: 'kerosene' } },
  { name: '연습용 1단 로켓', design: { stack: ['chute', 'pod', 'tankM', 'engS'], radial: [{ at: 3, id: 'fin', n: 3 }], livery: L('#f1f2f4', '#ff7a2e', 'KR'), flame: 'kerosene' } },
];

// 불꽃 종류 (연료·불꽃 반응)
export const FLAMES = {
  kerosene:  { name: '등유 (주황)',     hot: [1.0, 0.85, 0.55], mid: [1.0, 0.45, 0.12], smoke: [0.55, 0.52, 0.5], smokeAmt: 1.0, fact: '등유(케로신)는 탄소가 많아 그을음 때문에 주황빛으로 타고 연기가 나요.' },
  methane:   { name: '메탄 (파랑)',     hot: [0.75, 0.85, 1.0], mid: [0.25, 0.4, 1.0], smoke: [0.8, 0.82, 0.86], smokeAmt: 0.5, fact: '메탄은 그을음이 거의 없이 깨끗하게 타서 파란 불꽃이 보여요.' },
  hydrogen:  { name: '수소 (거의 투명)', hot: [0.85, 0.8, 1.0], mid: [0.55, 0.45, 0.9], smoke: [0.95, 0.95, 0.97], smokeAmt: 0.35, faint: true, fact: '수소가 타면 물(수증기)만 생겨요. 불꽃이 잘 안 보이고 하얀 수증기 구름이 생겨요.' },
  solid:     { name: '고체 연료 (눈부신 흰색)', hot: [1.0, 0.97, 0.88], mid: [1.0, 0.7, 0.35], smoke: [0.92, 0.92, 0.92], smokeAmt: 1.8, fact: '고체 연료 속 알루미늄 가루가 타면서 아주 밝게 빛나고 짙은 흰 연기가 나요.' },
  strontium: { name: '불꽃 반응: 스트론튬 (빨강)', hot: [1.0, 0.6, 0.6], mid: [1.0, 0.08, 0.12], smoke: [0.8, 0.6, 0.6], smokeAmt: 0.8, fact: '스트론튬은 불꽃 반응에서 빨간색을 내요. 불꽃놀이의 빨간 불꽃이 바로 이것!' },
  copper:    { name: '불꽃 반응: 구리 (청록)', hot: [0.7, 1.0, 0.85], mid: [0.05, 0.85, 0.45], smoke: [0.6, 0.8, 0.7], smokeAmt: 0.8, fact: '구리는 불꽃 반응에서 청록색을 내요. 원소마다 내는 빛의 색이 달라 원소를 알아낼 수 있어요.' },
  potassium: { name: '불꽃 반응: 칼륨 (보라)', hot: [0.9, 0.75, 1.0], mid: [0.55, 0.2, 0.95], smoke: [0.75, 0.65, 0.85], smokeAmt: 0.8, fact: '칼륨은 연한 보라색 불꽃을 내요.' },
  sodium:    { name: '불꽃 반응: 나트륨 (노랑)', hot: [1.0, 0.95, 0.6], mid: [1.0, 0.78, 0.05], smoke: [0.85, 0.8, 0.6], smokeAmt: 0.8, fact: '나트륨(소금 성분)은 진한 노란색 불꽃을 내요. 가로등의 노란빛도 나트륨이에요.' },
  rainbow:   { name: '무지개 (재미)', hot: [1, 1, 1], mid: [1, 0.3, 0.3], smoke: [1, 1, 1], smokeAmt: 1.2, rainbow: true, fact: '여러 금속 가루를 차례로 섞으면 불꽃 색이 바뀌어요. 진짜 로켓은 이러지 않지만 재미로!' },
};
