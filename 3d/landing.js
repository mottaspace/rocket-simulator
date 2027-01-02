// 달 궤도에서 착륙하고 지구로 돌아오기까지의 안내 (아폴로 11호의 순서를 따름. N1은 소련의 L3 계획을 따름)
// 해 뜨기 기다림 → 착륙선 분리 → 하강 궤도 → 동력 하강 → 접근 → 마지막 하강 → 탐사 → 이륙 → 랑데부·도킹 → 지구로 출발 → 재진입 → 착수
import { PLANET, V, SUN, buildSegments } from './physics3d.js';
import { MOON, moonState, moonAngle, kepler, coast, periapsis, timeToPeri } from './moon.js';
import { Site, SAFE } from './landsite.js';
const { PARTS } = window.Parts;
const part = (id, name, kind, mass, o) => { PARTS[id] = { name, short: name, mass, kind, h: 0, hidden: true, look: 'hidden', ...o }; };
// 달 착륙선(이글호): 아래쪽(하강단)으로 내리고 위쪽(상승단)만 타고 올라옴
part('lmDT', '하강단', 'tank', 400, { fuel: 222, h: 1.0 }); part('lmDE', '하강 엔진', 'engine', 50, { thrust: 3300, ispSL: 100, ispV: 311 });
part('lmAT', '상승단', 'tank', 230, { fuel: 85, h: 1.15 }); part('lmAE', '상승 엔진', 'engine', 20, { thrust: 1250, ispSL: 100, ispV: 311 });
// 소련의 착륙선(LK): 블록 D가 대부분 감속하고, 블록 E 하나로 마지막 착륙과 이륙을 모두 함
part('bdT', '블록 D', 'tank', 230, { fuel: 700, h: 1.9 }); part('bdE', '블록 D 엔진', 'engine', 60, { thrust: 14000, ispSL: 100, ispV: 349 });
part('lkLeg', '착륙 다리', 'dec', 130, {}); part('lkT', 'LK 선실', 'tank', 400, { fuel: 182, h: 1.65 }); part('lkE', '블록 E 엔진', 'engine', 50, { thrust: 3400, ispSL: 100, ispV: 313 });
const seg = ids => { const s = buildSegments({ stack: ids, radial: [] })[0]; return s; }, massOf = ids => ids.reduce((a, id) => a + PARTS[id].mass + (PARTS[id].fuel || 0), 0);
export const KIT = {
  lm: { name: '이글호', mother: '컬럼비아호', h: 2.15, ha: 1.15, mass: massOf(['lmDT', 'lmDE', 'lmAT', 'lmAE']) },
  lk: { name: 'LK 착륙선', mother: '달 궤도선(LOK)', h: 1.65, ha: 1.35, hd: 1.9, mass: massOf(['lkLeg', 'lkT', 'lkE']), dMass: massOf(['bdT', 'bdE']) },
};
export const blockD = () => seg(['bdT', 'bdE']);

const LABEL = { bright: '착륙지에 해가 뜨기를 기다리는 중', ready: '착륙 준비 끝', walk: '우주 유영으로 옮겨 타는 중', undock: '착륙선 분리', doi: '하강 궤도로', pdi: '동력 하강 준비', brake: '동력 하강 · 감속', approach: '접근 · 착륙지가 보여요', final: '마지막 하강', landed: '착륙!', eva: '달 표면 탐사', prep: '이륙 준비', ascent: '달에서 이륙', chase: '모선을 따라잡는 중', dock: '도킹 접근', xfer: '옮겨 타는 중', tei: '지구로 떠날 준비', teiburn: '지구로 출발! (TEI 연소)', home: '지구로 돌아가는 중', entry: '대기권 재진입', chute: '낙하산으로 내려가는 중', fail: '안내를 이어갈 수 없어요' };
const G = MOON.mu, R = MOON.R, GE = PLANET.mu, clampN = (x, a, b) => Math.max(a, Math.min(b, x)), smooth = t => { t = clampN(t, 0, 1); return t * t * (3 - 2 * t); };
const km = m => m >= 10000 ? Math.round(m / 1000).toLocaleString('ko-KR') + ' km' : m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m';
const fmt = s => s >= 5400 ? (s / 3600).toFixed(1) + '시간' : s >= 90 ? Math.floor(s / 60) + '분 ' + String(Math.floor(s % 60)).padStart(2, '0') + '초' : Math.max(0, Math.ceil(s)) + '초';
const timing = w => Math.abs(w) < 0.5 ? '딱 맞췄어요!' : '예정보다 ' + Math.abs(w).toFixed(1) + '초 ' + (w > 0 ? '빨랐어요' : '늦었어요');
const PDI_ALT = 4200, GATE = { back: 1500, up: 800, vh: 52, vz: -17 }, INS_ALT = 4500;
export const ENTRY_PE = 21000;       // 지구로 돌아올 때 겨누는 가장 낮은 높이 (재진입 통로)

// 탐사 할 일. [착륙선에서 앞쪽(서), 북쪽] m — 모형 크기(실제의 약 1/3)에 맞춘 거리
const TASKS = {
  lm: [
    { id: 'step', at: [2.1, 0], btn: '첫발 내딛기', t: '“한 사람에게는 작은 한 걸음이지만, 인류에게는 위대한 도약입니다.”', f: '1969년 7월 21일(한국 시각), 닐 암스트롱이 인류 최초로 달에 발을 디뎠어요. 19분쯤 뒤 버즈 올드린도 내려왔어요.' },
    { id: 'flag', at: [4.2, 2.4], btn: '깃발 세우기', t: '깃발을 세웠어요!', f: '달에는 바람이 없어서 깃발이 처져요. 그래서 위쪽에 가로 막대를 넣어 펼친 모양을 만들었어요.' },
    { id: 'rock', at: [7.2, -0.6], btn: '월석 줍기', t: '월석을 모았어요!', f: '아폴로 11호가 가져온 월석과 흙은 약 21.5 kg이에요. 달 암석은 대부분 30억 살이 넘어요.', rock: 1 },
    { id: 'seis', at: [2.2, -5.4], btn: '지진계 놓기', t: '지진계를 설치했어요!', f: '달에도 지진(월진)이 있어요. 지진계 덕분에 달 속이 어떻게 생겼는지 알게 됐어요.' },
    { id: 'laser', at: [5.2, -4.6], btn: '반사경 놓기', t: '레이저 반사경을 설치했어요!', f: '지구에서 레이저를 쏘면 이 거울에 되돌아와요. 지금도 써요! 달이 해마다 약 3.8 cm씩 멀어지는 것도 이것으로 쟀어요.' },
  ],
  lk: [
    { id: 'step', at: [1.9, 0], btn: '첫발 내딛기', t: '혼자서 달에 첫발을 디뎠어요!', f: 'LK에는 한 명만 탈 수 있었어요. 다른 한 명은 달 궤도선에서 기다려요. 실제로는 이루어지지 못한 계획이에요.' },
    { id: 'flag', at: [4.0, 2.2], btn: '깃발 세우기', t: '깃발을 세웠어요!', f: 'LK는 1970~1971년 지구 궤도에서 사람 없이 세 번 시험했고, 모두 잘 움직였어요. 문제는 N1 로켓이었어요.' },
    { id: 'rock', at: [6.4, -0.8], btn: '월석 줍기', t: '월석을 모았어요!', f: '소련은 사람 대신 로봇 탐사선 루나 16호(1970년)로 달의 흙을 지구에 가져왔어요.', rock: 1 },
    { id: 'seis', at: [2.4, -4.8], btn: '장비 놓기', t: '과학 장비를 설치했어요!', f: '소련의 로봇 차 루노호트 1호는 1970년부터 달 위를 약 10 km 달렸어요.' },
  ],
};

export class Landing {
  constructor(rk, opt = {}) {
    this.rk = rk; this.kit = rk.kit; this.K = KIT[rk.kit]; this.site = new Site(rk.kit); this.sun = opt.sun || (() => SUN); this.water = opt.water || (() => true);
    this.hint = ''; this.say = []; this.real = 0; this.pressed = false; this.wait = Infinity; this.mate = null; this.left = null; this.h = null; this.eva = null; this.shot = null; this.landing = true; this.aim = [0, 0]; this.steered = false;
    this.go('bright');
  }
  get label() { return (this.phase === 'dock' || this.phase === 'chase') ? this.K.mother + (this.phase === 'dock' ? '에 도킹' : ' 따라잡기') : LABEL[this.phase] || ''; }
  go(p) { this.phase = p; if (ORDER.includes(p)) this.rank = Math.max(this.rank || 0, ORDER.indexOf(p)); this.real = 0; this.pressed = false; this.wait = Infinity; this.hint = ''; this.k = {}; const s = SHOTS[p]; if (s) this.shot = { ...s }; }
  note(t, f) { this.say.push([t, f]); }
  fail(t) { this.go('fail'); this.hint = t; this.rk.throttle = 0; this.rk.rcs = null; return 1; }

  // ── 가운데 단추 ──
  get press() { const e = { pdi: 20, prep: 20, tei: 20 }[this.phase]; return e && this.wait < e ? { kind: this.phase, left: this.wait } : null; }
  get btn() {
    const p = this.press, v = this.eva;
    if (p) return { t: (this.phase === 'prep' ? '이륙!' : '점화!') + '\n' + (p.left > 0 ? Math.ceil(p.left) : '지금!'), on: true, hot: true };
    if (this.phase === 'ready') return { t: this.kit === 'lk' ? '옮겨\n타기' : '착륙선\n분리', on: true, hot: true };
    if (this.phase === 'xfer' && this.k.ready) return { t: '착륙선\n보내기', on: true, hot: true };
    if (this.phase === 'eva' && v) { const t = this.nextTask(); return v.walk || v.act || v.ladder ? { t: '활동 중', on: false } : t ? { t: t.btn.replace(' ', '\n'), on: true, hot: true } : { t: '착륙선\n타기', on: true, hot: true }; }
    return { t: this.phase === 'final' ? '착륙 중' : '안내 중', on: false };
  }
  ignite() { if (this.btn.on) this.pressed = true; }
  nextTask() { const v = this.eva; return v && (v.tasks.find(t => !t.done && !v.ladder && Math.hypot(t.e - v.a[0].e, t.n - v.a[0].n) < 0.9) || v.tasks.find(t => !t.done)); }

  // ── 비행 도우미 ──
  T() { const s = this.rk.active; return s && s.liquid > 0 ? s.ids.reduce((a, id) => a + (PARTS[id].kind === 'engine' ? PARTS[id].thrust : 0), 0) : 0; }
  aimTo(d, dt, rate = 0.7) { this.rk.fwd = V.toward(this.rk.fwd, V.norm(d), Math.min(0.6, dt * rate)); return V.dot(this.rk.fwd, V.norm(d)); }
  // 원하는 가속도(중력을 뺀 추진 가속도)를 엔진으로 냄
  push(a, dt, min = 0) { const rk = this.rk, c = this.aimTo(a, dt, 1.2), T = this.T(); rk.throttle = c > 0.8 && T ? clampN(V.len(a) * rk.mass / T, min, 1) : 0; }
  // 정해진 시간 뒤 원하는 곳·속도에 닿는 가속도 (아폴로 착륙선이 쓰던 방식과 같은 생각)
  steerTo(p, v, pt, vt, tgo, g) { return V.sub(V.add(V.mul(V.sub(V.sub(pt, p), V.mul(v, tgo)), 6 / (tgo * tgo)), V.mul(V.sub(vt, v), -2 / tgo)), g); }
  grav(p) { return V.mul(p, -G / Math.pow(V.len(p), 3)); }
  // 모선(사령선): 엔진을 쓰지 않으므로 어느 시각이든 식으로 바로 계산
  park(r, v, fwd, segs, view, cargo) { this.mate = { r, v, c: this.rk.clock, fwd, segs, view, cargo, h: segs.reduce((a, s) => a + s.ids.reduce((b, id) => b + PARTS[id].h, 0), 0) }; }
  mateAt(clock) { const m = this.mate, dt = (clock - m.c) / 1000; return Math.abs(dt) < 1e-6 ? [m.r, m.v] : dt > 0 ? kepler(m.r, m.v, dt, G) : (([a, b]) => [a, V.mul(b, -1)])(kepler(m.r, V.mul(m.v, -1), -dt, G)); }
  setRel(r, v) { const M = moonState(this.rk.clock); this.rk.pos = V.add(M.pos, r); this.rk.vel = V.add(M.vel, v); }
  // 앞으로 도는 방향으로 잰, 착륙지까지 남은 각도
  toSite(p, v) { const A = this.A, h = V.norm(V.cross(p, v)), u = V.norm(p), t = V.cross(h, u); let a = Math.atan2(V.dot(A.U, t), V.dot(A.U, u)); return a < 0 ? a + 2 * Math.PI : a; }
  spin(v) { return V.dot(V.cross(V.norm(this.rk.relPos), V.norm(v)), [0, 0, 1]) < 0 ? -1 : 1; }

  // 매 프레임. 반환 = 이번 프레임의 배속
  update(dtReal, want) {
    const rk = this.rk, clamp = w => clampN(w, 1, want), joy = rk.tiltDir; this.real += dtReal;
    rk.sas = 'off'; rk.tiltDir = [0, 0, 0]; rk.rcs = null; this.h = null;
    if (rk.state !== 'flying') return 1;
    const A = this.A = this.site.axes(rk.clock), p = rk.relPos, v = rk.relVel, pro = V.norm(v);
    return this['p_' + this.phase](dtReal, clamp, { A, p, v, pro, joy }) || 1;
  }
  p_fail() { return 1; }

  // ── 1. 착륙지에 해가 뜰 때까지 ──
  p_bright(dt, clamp, { p, v, pro }) {
    const rk = this.rk, k = this.k; rk.throttle = 0; this.aimTo(pro, dt, 0.3);
    if (k.until == null) {
      const S = this.sun(), T = 2 * Math.PI * Math.sqrt(V.len(p) ** 3 / G), ok = c => { const s = V.dot(S, this.site.axes(c).U); return s > 0.2 && s < 0.66; };
      let w = 0; const lead = T * 1.3 * 1000; while (!ok(rk.clock + lead + w) && w < 8 * 86400e3) w += 600e3;
      k.long = w > 0 && w < 8 * 86400e3; if (!k.long) w = 0;
      for (let i = 0; i < 60; i++, w += 60e3) { const q = kepler(p, v, Math.max(1, w / 1000), G)[0]; if (V.dot(S, q) > 0.45 * V.len(q)) break; }   // 우주선도 햇빛을 받는 때로
      k.until = rk.clock + w;
      if (k.long) this.note('착륙지가 아직 어두워요. 해가 뜰 때까지 달을 돌아요.', '아폴로는 그림자로 땅의 높낮이를 알아볼 수 있도록 해가 낮게 뜬 달의 아침에 내렸어요.');
    }
    const w = (k.until - rk.clock) / 1000; this.hint = w > 0 ? fmt(w) + ' 남음' : '';
    if (w <= 1) { this.go('ready'); this.note('착륙지 ' + this.site.name + '에 해가 떴어요. 이제 내려갈 수 있어요!', this.kit === 'lk' ? 'N1의 우주선에는 두 명이 타고, 한 명만 우주 유영으로 착륙선에 옮겨 타요. 두 배를 잇는 통로가 없었거든요.' : '암스트롱과 올드린은 좁은 통로를 지나 이글호로 옮겨 타고, 콜린스는 컬럼비아호에 혼자 남아요.'); return 1; }
    void v; return clamp(Math.min(20000, Math.max(1, w / (6 * dt))));
  }
  p_ready(dt, clamp, { pro }) {
    this.rk.throttle = 0; this.aimTo(pro, dt, 0.3); this.hint = '[' + this.btn.t.replace('\n', ' ') + ']를 누르세요';
    if (this.pressed || this.real > 40) this.go(this.kit === 'lk' ? 'walk' : 'undock');
    return 1;
  }
  p_walk() { this.rk.throttle = 0; this.hint = '줄을 잡고 천천히'; this.walk = Math.min(1, this.real / 9); if (this.real > 10) { this.walk = null; this.go('undock'); } return 1; }

  // ── 2. 분리 ──
  p_undock(dt, clamp, { p, v, pro }) {
    const rk = this.rk, k = this.k; rk.throttle = 0;
    if (!k.sep) {
      k.sep = true;
      const f = rk.fwd;
      if (this.kit === 'lm') {
        const hc = rk.height; this.park(p, v, f.slice(), rk.segs, null, 0);
        rk.segs = [seg(['lmDT', 'lmDE']), seg(['lmAT', 'lmAE'])]; rk.view = 'lm'; rk.cargo = 0;
        this.setRel(V.add(p, V.mul(f, hc + this.K.h)), V.add(v, V.mul(f, 0.7))); rk.fwd = V.mul(f, -1);
      } else {
        const craft = rk.segs[1], D = rk.segs[0]; this.park(V.add(p, V.mul(f, this.K.hd + this.K.h)), v, f.slice(), [craft], null, 0);
        const lk = seg(['lkT', 'lkE']); lk.dry += PARTS.lkLeg.mass;
        rk.segs = [D, lk]; rk.view = 'lk+d'; rk.cargo = 0; this.setRel(p, V.add(v, V.mul(f, -0.7)));
      }
      rk.version++; rk.lunar.undocked = true;
      this.note(this.K.name + ' 분리!', this.kit === 'lm' ? '암스트롱은 “이글호에 날개가 생겼다”라고 말했어요. 콜린스는 창밖으로 착륙 다리가 잘 펴졌는지 살폈어요.' : '아래에 붙은 블록 D가 대부분 감속한 뒤 버려지고, 착륙선은 마지막에만 제 엔진을 써요.');
    }
    if (this.real > 4 && this.kit === 'lm') this.aimTo(V.rot(rk.fwd, V.norm(p), 0.5), dt, 0.35);   // 한 바퀴 돌며 겉모습 보여 주기
    this.hint = '모선과 ' + km(V.len(V.sub(p, this.mateAt(rk.clock)[0])));
    if (this.real > 13) this.go('doi'); void pro; return 1;
  }

  // ── 3. 하강 궤도 진입(DOI): 착륙지 앞쪽에서 4 km까지 내려오는 타원으로 ──
  downrange() { const rk = this.rk, a = Math.min(3.0, 0.8 * this.T() / rk.mass), vp = 440; return (vp * vp / (2 * a) * 1.06 + GATE.back) / R; }
  p_doi(dt, clamp, { p, v, pro }) {
    const rk = this.rk, k = this.k, n = V.len(V.cross(p, v)) / V.dot(p, p);
    if (!k.burn) {
      this.aimTo(V.mul(pro, -1), dt); rk.throttle = 0;
      let a = this.toSite(p, v) - this.downrange() - Math.PI; while (a < 0.004) a += 2 * Math.PI;
      const w = a / n; this.hint = '감속까지 ' + fmt(w);
      if (k.last != null && w > k.last + 500) { k.burn = true; } else { k.last = w; if (w < 2) k.burn = true; else return clamp(Math.max(1, Math.min(600, (w - 2) / (4 * dt)))); }
    }
    const r = V.len(p), a = (r + R + PDI_ALT) / 2, goal = Math.sqrt(G * (2 / r - 1 / a)), up = V.mul(p, 1 / r), hv = V.sub(v, V.mul(up, V.dot(v, up))), dv = V.sub(V.mul(V.norm(hv), goal), v), l = V.len(dv);
    this.hint = '남은 감속 ' + l.toFixed(1) + ' m/s';
    const c = this.aimTo(dv, dt, 1.2), T = this.T(); rk.throttle = c > 0.97 ? clampN(l / (T / rk.mass * dt), 0, Math.min(1, 0.6 * rk.mass * 2 / T + 0.15)) : 0;
    if (l < 0.15) { rk.throttle = 0; this.go('pdi'); this.note('하강 궤도에 들어섰어요. 이제 ' + km(PDI_ALT) + ' 높이까지 미끄러져 내려가요.', '이 점화는 달 뒤편에서 해요. 지구에서는 이글호가 다시 나타날 때까지 결과를 알 수 없었어요.'); }
    return 1;
  }
  p_pdi(dt, clamp, { p, v, pro }) {
    const rk = this.rk, k = this.k, n = V.len(V.cross(p, v)) / V.dot(p, p); rk.throttle = 0; this.aimTo(V.mul(pro, -1), dt, 0.5); this.h = this.site.local(p, this.A).h;
    let a = this.toSite(p, v) - this.downrange(); if (k.near) { if (a > Math.PI) a -= 2 * Math.PI; } else if (a < 0) a += 2 * Math.PI;
    const w = this.wait = a / n; if (w < 300) k.near = true; this.hint = w > 0 ? '하강 점화까지 ' + fmt(w) : '지금 점화!';
    if (k.near && (this.pressed || w <= -4)) { rk.lunar.pdiErr = this.pressed ? Math.abs(w) : null; this.note(this.pressed ? '직접 점화! ' + timing(w) : '안내 장치가 대신 점화했어요', '여기서부터 땅까지 엔진을 끄지 않고 한 번에 내려가요. 아폴로 11호는 이 동력 하강에 약 12분 반이 걸렸어요.'); rk.lunar.pdi = true; this.go('brake'); return 1; }
    return clamp(w > 20 ? Math.max(1, Math.min(600, (w - 20) / (4 * dt))) : 1);
  }

  // ── 4. 동력 하강 ──
  gate(dir) { const A = this.A, g = V.add(this.site.rel(0, 0, 0, A), [0, 0, 0]), up = V.norm(g); return { pt: V.add(V.add(g, V.mul(up, GATE.up)), V.mul(dir, -GATE.back)), vt: V.add(V.add(V.mul(dir, GATE.vh), V.mul(up, GATE.vz)), this.site.ground(g)) }; }
  dirTo(p, v) { const g = this.site.rel(0, 0, 0, this.A), up = V.norm(g), d = V.sub(g, p), f = V.sub(d, V.mul(up, V.dot(d, up))), hv = V.sub(v, V.mul(up, V.dot(v, up))); return V.norm(V.len(f) > 400 ? f : hv); }
  p_brake(dt, clamp, { p, v }) {
    const rk = this.rk, k = this.k, lc = this.site.local(p, this.A), dir = this.dirTo(p, v), { pt, vt } = this.gate(dir), g = this.grav(p), lim = Math.min(3.3, 0.9 * this.T() / rk.mass); this.h = lc.far ? rk.alt : lc.h;
    if (k.tgo == null) {   // 엔진 힘 안에서 가장 빨리 닿는 시간을 고름
      let best = null; for (let t = 60; t < 420; t += 1) { const a0 = V.len(this.steerTo(p, v, pt, vt, t, g)); let m = a0; { const af = V.sub(V.add(V.mul(V.sub(V.sub(pt, p), V.mul(v, t)), -6 / (t * t)), V.mul(V.sub(vt, v), 4 / t)), this.grav(pt)); m = Math.max(m, V.len(af) * 0.85); } if (!best || m < best[1]) best = [t, m]; if (m < lim) { best = [t, m]; break; } }
      k.tgo = best[0]; k.t0 = best[0];
    }
    const w = clamp(k.tgo > 20 ? 3 : 1), d = dt * w; k.tgo -= d;
    this.push(this.steerTo(p, v, pt, vt, Math.max(3, k.tgo), g), d, 0.1);
    this.hint = '고도 ' + km(this.h) + ' · 초속 ' + Math.round(V.len(v)) + ' m';
    const f = 1 - k.tgo / k.t0;
    if (this.kit === 'lm' && f > 0.55 && !k.alarm) { k.alarm = true; this.note('⚠ 프로그램 경보 1202!', '컴퓨터가 할 일이 너무 많다는 경보였어요. 중요한 일부터 처리하도록 만들어져 있어서, 관제소는 “계속 진행”이라고 답했어요.'); this.alarm = true; }
    if (!this.T()) return this.crashNote();
    if (k.tgo < 4) {
      if (this.kit === 'lk') {
        const D = rk.segs.shift(); void D; rk.view = 'lk'; rk.debris.push({ design: { stack: [], radial: [] }, model: 'blockD', pos: rk.pos.slice(), vel: V.sub(rk.vel, V.mul(rk.fwd, 3)), fwd: rk.fwd.slice(), spin: 0.5, life: 40, moon: true });
        this.setRel(V.add(p, V.mul(rk.fwd, this.K.hd)), v); rk.version++; rk.log('블록 D 분리!', 'info');
      }
      this.go('approach'); this.note('착륙지가 보여요! 조이스틱(WASD)으로 내릴 곳을 옮길 수 있어요.', this.kit === 'lm' ? '암스트롱은 컴퓨터가 바위투성이 구덩이로 향하는 것을 보고 직접 조종해 넘어갔어요.' : '블록 D가 속도를 거의 다 줄였어요. 이제 착륙선의 엔진 하나로 내려가요.');
    }
    return w;
  }
  // 조이스틱으로 내릴 곳을 옮김 (화면 방향 → 동·북)
  moveAim(joy, d, rate) { const e = V.dot(joy, this.A.E), n = V.dot(joy, this.A.N); if (Math.hypot(e, n) < 0.15) return false; this.aim = [this.aim[0] + e * rate * d, this.aim[1] + n * rate * d]; if (!this.steered) { this.steered = true; this.note('직접 조종 중! 노란 고리가 내릴 곳이에요.'); } return true; }
  p_approach(dt, clamp, { p, v, joy }) {
    const rk = this.rk, k = this.k, s = this.site, A = this.A, lc = s.local(p, A), g = this.grav(p); this.h = lc.h;
    const w = clamp(this.steered ? 1 : 1.5), d = dt * w; this.moveAim(joy, d, 14);
    const t = s.rel(this.aim[0], this.aim[1], 45, A), vt = V.add(s.ground(t), V.mul(V.norm(t), -2.5));
    if (k.tgo == null) k.tgo = clampN(2 * Math.hypot(lc.e - this.aim[0], lc.n - this.aim[1]) / Math.max(20, V.len(V.sub(v, s.ground(p)))) * 1.12, 25, 90);
    k.tgo -= d; this.push(this.steerTo(p, v, t, vt, Math.max(4, k.tgo), g), d, 0.1);
    this.hint = '고도 ' + km(lc.h) + ' · 내릴 곳까지 ' + km(Math.hypot(lc.e - this.aim[0], lc.n - this.aim[1]));
    if (!this.T()) return this.crashNote();
    if (k.tgo < 4 || lc.h < 46) { this.go('final'); rk.soft = vRel => this.touch(vRel); }
    return w;
  }
  hover() { const rk = this.rk, e = rk.active.ids.map(id => PARTS[id]).find(q => q.kind === 'engine'); return rk.active.liquid / (rk.mass * MOON.g / (e.ispV * 9.81)) - (this.kit === 'lk' ? 265 : 0); }   // 떠 있을 수 있는 시간(초). LK는 이륙할 연료를 남겨야 함
  p_final(dt, clamp, { p, v, joy }) {
    const rk = this.rk, k = this.k, s = this.site, A = this.A, lc = s.local(p, A), up = V.norm(p), vs = V.sub(v, s.ground(p)), vz = V.dot(vs, up), left = this.hover(); this.h = lc.h;
    if (!this.steered && !k.auto && lc.h < 48) { k.auto = true; this.aim = SAFE.slice(); this.note('목표 지점이 바위투성이예요! 안내 장치가 평평한 곳으로 옮겨요.', '조이스틱을 움직이면 직접 조종할 수 있어요.'); }
    const moving = this.moveAim(joy, dt, 6), de = this.aim[0] - lc.e, dn = this.aim[1] - lc.n, dist = Math.hypot(de, dn), bad = s.danger(lc.e, lc.n), vm = Math.min(9, Math.sqrt(dist * 0.9)), low = left < 14;
    const sp = dist > 0.05 ? vm / dist : 0, vh = V.add(V.mul(A.E, de * sp), V.mul(A.N, dn * sp));
    let sink = lc.h > 25 ? 3.2 : lc.h > 9 ? 2 : 1;
    if (!low) { if (dist > 6) sink = lc.h > 24 ? 1.5 : 0; else if (bad && lc.h < 14) sink = lc.h < 9 ? -0.6 : 0; }
    this.warn = bad && lc.h < 30 && dist < 20 ? bad : null;
    const cmd = V.add(vh, V.mul(up, -sink)), a = V.mul(V.sub(cmd, vs), 0.9), az = V.dot(a, up); let ah = V.sub(a, V.mul(up, az)); const L = V.len(ah); if (L > 0.75) ah = V.mul(ah, 0.75 / L);
    this.push(V.add(ah, V.mul(up, Math.max(0.3, clampN(az, -1, 1.2) + MOON.g - V.dot(vs, vs) * 0))), dt, 0.05);
    this.hint = '높이 ' + (lc.h < 10 ? lc.h.toFixed(1) : Math.round(lc.h)) + ' m · 내려가는 속도 ' + Math.max(0, -vz).toFixed(1) + ' m/s · 남은 연료 ' + Math.max(0, Math.round(left)) + '초' + (this.warn ? ' · ⚠ ' + this.warn + '! 옆으로 옮기세요' : low ? ' · ⚠ 연료 부족! 지금 내려요' : '');
    if (lc.h < 20 && !k.dust) { k.dust = true; this.note('먼지가 일어요…', '달에는 공기가 없어서 먼지가 피어오르지 않고 사방으로 곧게 날아가요.'); }
    if (lc.h < 0.35 && -vz < 2.5) { rk.throttle = 0; if (!k.contact) { k.contact = true; this.note('접지등 켜짐. 엔진 정지!'); } }
    if (!this.T()) return this.crashNote(); void clamp; void moving; return 1;
  }
  crashNote() { if (!this.k.out) { this.k.out = true; this.note('⚠ 연료가 바닥났어요!'); this.rk.soft = v => this.touch(v); } this.rk.throttle = 0; return 1; }
  // 땅에 닿은 순간 (물리에서 부름). 너무 빠르면 false → 충돌
  touch(speed) {
    const rk = this.rk; if (speed > 4.5) return false;
    const A = this.site.axes(rk.clock), lc = this.site.local(rk.relPos, A); this.at = [lc.e, lc.n]; this.moor(0); rk.soft = null;
    rk.throttle = 0; this.left = null; const L = rk.lunar; L.landed = true; L.manual = this.steered; L.touch = speed; L.fuel = Math.max(0, this.hover()); L.off = Math.hypot(lc.e, lc.n); L.site = this.site.name; L.samples = 0; L.tasks = 0; L.total = TASKS[this.kit].length;
    this.go('landed'); rk.log('달 착륙 성공! (초속 ' + speed.toFixed(1) + ' m)', 'good');
    this.note(this.kit === 'lm' ? '“휴스턴, 여기는 고요의 기지. 이글은 착륙했다.”' : '달에 내렸어요! 여기는 ' + this.site.name + '.', this.kit === 'lm' ? '아폴로 11호는 발사한 지 102시간 45분 만에 내렸어요. 연료가 거의 바닥나기 직전이었어요.' : '연료를 남겨 둬야 같은 엔진으로 다시 올라갈 수 있어요.');
    return true;
  }
  moor(h) { const [e, n] = this.at; this.rk.moored = clock => { const A = this.site.axes(clock), r = this.site.rel(e, n, h, A); return [V.add(A.M.pos, r), V.add(A.M.vel, this.site.ground(r))]; }; this.rk.fwd = V.norm(this.site.rel(e, n, 0, this.site.axes(this.rk.clock))); }
  p_landed() { this.h = 0; this.hint = this.site.name; this.upright(); if (this.real > (this.kit === 'lm' ? 17 : 5)) this.startEva(); return 1; }
  upright() { this.rk.fwd = V.norm(this.rk.relPos); this.rk.throttle = 0; }

  // ── 5. 달 표면 탐사 ──
  startEva() {
    this.go('eva'); const [e, n] = this.at, T = TASKS[this.kit].map(t => ({ ...t, e: e - t.at[0], n: n + t.at[1], done: false }));
    this.eva = { tasks: T, ladder: 0.001, walk: null, act: null, a: [{ e: e - 1.45, n, up: 0.9, yaw: 0, gait: 0, move: 0 }], t: 0 };
    this.note('문을 열고 사다리를 내려가요.', '실제로 달 표면에서 활동한 시간은 2시간 31분이었어요. 조이스틱으로 직접 걸어 볼 수도 있어요.');
  }
  p_eva(dt, clamp, { joy }) {
    const v = this.eva, me = v.a[0], A = this.A; this.h = 0; this.upright(); v.t += dt;
    const walk = (m, e, n, sp) => { const de = e - m.e, dn = n - m.n, d = Math.hypot(de, dn); m.move = 1; m.yaw = Math.atan2(dn, de); const s = Math.min(d, sp * dt); if (d > 1e-6) { m.e += de / d * s; m.n += dn / d * s; } m.gait += dt * 4.6; return d - s < 0.05; };
    for (const m of v.a) m.move = 0;
    const t = this.nextTask(), nl = v.tasks.length, done = v.tasks.filter(x => x.done).length;
    if (v.ladder) { v.ladder = Math.min(1, v.ladder + dt / 4); me.up = 0.9 * (1 - v.ladder); me.yaw = 0; me.gait += dt * 3; me.move = 0.4; if (v.ladder >= 1) { v.ladder = 0; me.up = 0; } this.hint = '사다리를 내려가는 중'; }
    else if (v.act) { v.act.t += dt; this.hint = v.act.task.btn.replace('기', '는 중').replace('내딛는 중', '내딛는 중'); if (v.act.t > (v.act.task.id === 'step' && this.kit === 'lm' ? 9 : 2.2)) { const q = v.act.task; q.done = true; v.act = null; if (q.rock) this.rk.lunar.samples++; this.rk.lunar.tasks++; this.note(q.t, q.f); if (q.id === 'step') { this.rk.lunar.step = true; if (this.kit === 'lm') v.a.push({ e: this.at[0] - 1.45, n: this.at[1], up: 0.9, yaw: 0, gait: 0, move: 0, second: true }); } } }
    else {
      const je = V.dot(joy, A.E), jn = V.dot(joy, A.N), j = Math.hypot(je, jn);
      if (j > 0.15) { v.walk = null; const e = me.e + je, n = me.n + jn; walk(me, e, n, 1.7 * Math.min(1, j)); const d = Math.hypot(me.e - this.at[0], me.n - this.at[1]); if (d < 1.35) { me.e = this.at[0] + (me.e - this.at[0]) / d * 1.35; me.n = this.at[1] + (me.n - this.at[1]) / d * 1.35; } if (d > 60) { me.e = this.at[0] + (me.e - this.at[0]) / d * 60; me.n = this.at[1] + (me.n - this.at[1]) / d * 60; this.hint = '너무 멀어요!'; } }
      else if (v.walk) { const q = v.walk, ok = walk(me, q.e, q.n, 1.7); if (ok) { v.walk = null; if (q.task) v.act = { task: q.task, t: 0 }; else { this.eva = { ...v, over: true }; this.go('prep'); return 1; } } }
      else if (this.pressed) { v.walk = t ? { e: t.e + (t.id === 'step' ? 0 : 0.45), n: t.n, task: t } : { e: this.at[0] - 1.45, n: this.at[1] }; }
      this.pressed = false; this.hint = '할 일 ' + done + '/' + nl + (t ? ' · 다음: ' + t.btn : ' · 모두 끝! 이제 돌아갈 시간이에요');
    }
    const b = v.a[1]; if (b) { if (b.up > 0) { b.up = Math.max(0, b.up - dt * 0.25); b.move = 0.4; b.gait += dt * 3; } else { const k = Math.floor(v.t / 9), sp = [[3, 1.2], [4.6, -1.5], [1.6, -3.6], [5.8, 1.6], [3.3, -3.2]][k % 5]; walk(b, this.at[0] - sp[0], this.at[1] + sp[1], 1.1); if (Math.hypot(b.e - this.at[0] + sp[0], b.n - this.at[1] - sp[1]) < 0.06) b.move = 0; } }
    return 1;
  }
  leaveEva() { const v = this.eva; if (this.phase !== 'eva' || !v || !this.rk.lunar.step || v.act) return false; v.tasks = v.tasks.map(t => ({ ...t, done: t.done, skip: !t.done })); this.eva = { ...v, over: true, walk: null }; this.go('prep'); return true; }

  // ── 6. 이륙과 랑데부 ──
  ascentPlan() { const a = this.kit === 'lm' ? 3.5 : 3.6, ta = 430 / a + 14; return { ta, arc: 0.5 * 430 * ta * 0.93 / R }; }
  p_prep(dt, clamp) {
    const rk = this.rk, k = this.k; this.h = 0; this.upright(); if (this.eva) this.eva.a.length = 0;
    if (k.at == null) {
      // 모선이 알맞은 자리에 오는 때를 찾음: 이륙 + 반 바퀴 뒤에 만나도록
      const { ta, arc } = this.ascentPlan(), r1 = R + INS_ALT; let t = 40, best = null;
      for (; t < 6000; t += 2) {
        const c = rk.clock + t * 1000, A = this.site.axes(c), [p, v] = this.mateAt(c), h = V.norm(V.cross(p, v)), u = V.norm(p), q = V.cross(h, u), ahead = -Math.atan2(V.dot(A.U, q), V.dot(A.U, u)), r2 = V.len(p), half = Math.PI * Math.sqrt(((r1 + r2) / 2) ** 3 / G), n = V.len(V.cross(p, v)) / (r2 * r2);
        let e = ahead + n * (ta + half) - arc - Math.PI; e = Math.atan2(Math.sin(e), Math.cos(e)); if (best != null && best < 0 && e >= 0 && e - best < 1) break; best = e;
      }
      k.at = rk.clock + t * 1000; this.note('착륙선 안에서 이륙을 준비해요.', '이글호는 달에 21시간 반쯤 머물렀어요. 모선이 머리 위를 지날 때에 맞춰 이륙해야 만날 수 있어요.');
    }
    const w = this.wait = (k.at - rk.clock) / 1000; this.hint = w > 0 ? '모선이 올 때까지 ' + fmt(w) : '지금 이륙!';
    if (this.pressed || w <= -6) { rk.lunar.ascErr = this.pressed ? Math.abs(w) : null; this.liftoff(w); return 1; }
    return clamp(w > 20 ? Math.max(1, Math.min(400, (w - 20) / (3 * dt))) : 1);
  }
  liftoff() {
    const rk = this.rk, [e, n] = this.at, up = V.norm(rk.relPos); this.left = { view: this.kit === 'lm' ? 'lmDesc' : 'lkLegs', e, n };
    if (this.kit === 'lm') { rk.segs.shift(); rk.view = 'lmAsc'; rk.pos = V.add(rk.pos, V.mul(up, this.K.h - this.K.ha)); } else { rk.segs[0].dry -= PARTS.lkLeg.mass; rk.view = 'lkAsc'; rk.pos = V.add(rk.pos, V.mul(up, this.K.h - this.K.ha)); }
    rk.cargo = 20; rk.moored = null; rk.version++; rk.fwd = up; rk.lunar.ascended = true; this.go('ascent');
    rk.log('달에서 이륙!', 'good'); this.note('이륙! 아래쪽은 발사대로 쓰고 달에 두고 가요.', this.kit === 'lm' ? '올드린은 이륙할 때 엔진 바람에 깃발이 쓰러지는 것을 보았어요.' : '착륙 다리는 달에 남고, 내려올 때 쓴 엔진을 다시 켜서 올라가요.');
  }
  p_ascent(dt, clamp, { p, v }) {
    const rk = this.rk, k = this.k, r = V.len(p), up = V.mul(p, 1 / r), [mp, mv] = this.mateAt(rk.clock), hN = V.norm(V.cross(mp, mv)), fw = V.norm(V.cross(hN, up)), T = this.T(), acc = T / rk.mass;
    this.h = this.site.local(p, this.A).h; if (!T) return this.fail('⚠ 연료가 모자라 궤도에 오르지 못해요');
    const vz = V.dot(v, up), vf = V.dot(v, fw), vc = V.dot(v, hN), yc = V.dot(p, hN), r1 = R + INS_ALT, r2 = V.len(mp), goal = Math.sqrt(2 * G * (1 / r1 - 1 / (r1 + r2))), need = goal - vf;
    this.hint = '높이 ' + km(this.h) + ' · 초속 ' + Math.round(vf) + ' / ' + Math.round(goal) + ' m'; k.t = (k.t || 0) + 0;
    if (this.h < 60 && !k.tip) { this.aimTo(up, dt); rk.throttle = 1; return 1; }
    k.tip = true; const w = clamp(need > 40 ? 3 : 1), d = dt * w, tg = Math.max(2.5, need / (acc * 0.95));
    const geff = G / (r * r) - vf * vf / r, az = tg > 5 ? 6 * (r1 - r - vz * tg) / (tg * tg) + 2 * vz / tg + geff : -vz / 2.5 + geff, ac = tg > 5 ? 6 * (-yc - vc * tg) / (tg * tg) + 2 * vc / tg : -vc / 2.5;
    const A = clampN(az, -0.8 * acc, 0.8 * acc), C = clampN(ac, -0.25 * acc, 0.25 * acc), F = Math.sqrt(Math.max(0.04 * acc * acc, acc * acc - A * A - C * C));
    const c = this.aimTo(V.add(V.add(V.mul(up, A), V.mul(hN, C)), V.mul(fw, F)), d, 0.5); rk.throttle = need < acc * d ? clampN(need / (acc * d), 0, 1) : 1; void c;
    if (need <= 0.3) { rk.throttle = 0; this.go('chase'); this.note('달 궤도에 다시 올랐어요! 이제 모선을 따라가요.', '모선보다 낮은 궤도에서는 더 빨리 돌기 때문에 점점 따라잡아요.'); }
    return w;
  }
  // 정해진 시간 뒤 모선의 자리에 닿는 속도 (뉴턴법)
  lambert(p, v, t) { const [q, qv] = this.mateAt(this.rk.clock + t * 1000); let u = v.slice(); for (let i = 0; i < 12; i++) { const [a] = kepler(p, u, t, G), e = V.sub(q, a); if (V.len(e) < 0.5) break; const h = 0.05, J = [0, 1, 2].map(j => { const w = u.slice(); w[j] += h; return V.mul(V.sub(kepler(p, w, t, G)[0], a), 1 / h); }); const D = V.dot(J[0], V.cross(J[1], J[2])); if (Math.abs(D) < 1e-6) return null; let s = [V.dot(e, V.cross(J[1], J[2])) / D, V.dot(J[0], V.cross(e, J[2])) / D, V.dot(J[0], V.cross(J[1], e)) / D]; const l = V.len(s); if (l > 40) s = V.mul(s, 40 / l); u = V.add(u, s); } const [a, av] = kepler(p, u, t, G); return V.len(V.sub(a, q)) < 50 && periapsis(p, u, G) > R + 1500 ? { u, dv: V.len(V.sub(u, v)), arr: V.len(V.sub(av, qv)) } : null; }
  p_chase(dt, clamp, { p, v, pro }) {
    const rk = this.rk, k = this.k, [q, qv] = this.mateAt(rk.clock), d = V.len(V.sub(q, p)); rk.throttle = 0;
    if (k.left) {   // 작은 추진기로 길 맞추기
      const l = V.len(k.left), w = clamp(3), s = dt * w, a = Math.min(2.5, l / s); rk.rcs = l > 1e-5 ? V.mul(k.left, a / l) : null; k.left = V.mul(k.left, Math.max(0, 1 - a * s / Math.max(l, 1e-9))); this.hint = '길 맞추기 · 남은 수정 ' + l.toFixed(1) + ' m/s'; if (l < 1e-3) { k.left = null; rk.rcs = null; } return w;
    }
    if (k.meet == null || (k.fix && (k.meet - rk.clock) / 1000 < k.fix)) {
      const rest = k.meet == null ? null : (k.meet - rk.clock) / 1000; let b = null;
      if (rest == null) { for (let t = 420; t < 3600; t += 30) { const c = this.lambert(p, v, t); if (c && (!b || c.dv + c.arr < b.s)) b = { s: c.dv + c.arr, t, c }; } } else { const c = this.lambert(p, v, rest); if (c && c.dv < 30) b = { t: rest, c }; }
      if (!b && rest == null) { k.try = (k.try || 0) + 1; if (k.try > 400) return this.fail('⚠ 모선을 만날 길을 찾지 못했어요'); return clamp(60); }
      if (b) { k.meet = rk.clock + b.t * 1000; k.fix = rest == null ? b.t * 0.45 : rest > 200 ? 110 : 0; k.left = V.sub(b.c.u, v); } else k.fix = 0;
      return 1;
    }
    this.aimTo(V.sub(q, p), dt, 0.4); void pro; void qv; const w = (k.meet - rk.clock) / 1000; this.hint = '모선까지 ' + km(d) + ' · 만날 때까지 ' + fmt(w);
    if (d < 420 || w < 12) { this.go('dock'); return 1; }
    return clamp(Math.max(1, Math.min(200, Math.min(k.fix ? Math.max(1, w - k.fix) : w - 14, d / 30) / (2.5 * dt))));
  }
  p_dock(dt, clamp, { p, v }) {
    const rk = this.rk, k = this.k, [q, qv] = this.mateAt(rk.clock), m = this.mate; rk.throttle = 0;
    if (!k.ax) { const u = V.norm(V.sub(p, q)); k.ax = u; }
    m.fwd = V.toward(m.fwd, k.ax, dt * 0.5);
    const a = k.ax, nose = V.add(q, V.mul(a, m.h + this.K.ha)), turned = V.dot(m.fwd, a) > 0.9995 && V.dot(rk.fwd, a) < -0.999;   // 서로 앞머리를 맞댐 (내 아래쪽 = 모선 앞 + 내 길이)
    const e0 = V.sub(p, nose), along = V.dot(e0, a), side = V.sub(e0, V.mul(a, along)), sl = V.len(side), rv = V.sub(v, qv), hold = !turned || sl > 0.25 || k.calm == null ? 9 : 0;
    if (along < 11 && V.len(rv) < 0.4 && turned && sl < 0.3) k.calm = 1;
    const go = along - hold, sp = Math.sign(go) * Math.min(Math.abs(go) > 300 ? 16 : Math.sqrt(Math.abs(go) * 1.1), hold ? 16 : 0.28 + Math.abs(go) * 0.16), want = V.add(V.mul(a, -sp), V.mul(side, -Math.min(1, 1.2 * Math.sqrt(1 / Math.max(sl, 0.5))) * 0.8));
    const dv = V.sub(want, rv), l = V.len(dv), lim = 2.2; rk.rcs = V.add(V.mul(dv, Math.min(lim / Math.max(l, 1e-9), 1 / Math.max(dt, 0.25))), V.sub(this.grav(q), this.grav(p)));
    this.aimTo(V.mul(a, -1), dt, 0.5); this.hint = km(Math.max(0, along)) + (along < 100 ? ' · 다가가는 속도 ' + Math.max(0, -V.dot(rv, a)).toFixed(2) + ' m/s' : '');
    if (along < 60 && !k.say) { k.say = true; this.note('모선이 코앞이에요. 아주 천천히 다가가요.', this.kit === 'lk' ? '이 설계에서는 통로 없이 고리로 단단히 붙잡기만 해요.' : '콜린스는 다가오는 이글호 뒤로 떠오르는 지구를 함께 사진에 담았어요.'); }
    if (along < 0.06 && sl < 0.3 && turned) { rk.rcs = null; this.rejoin(q, qv); }
    return this.real > 25 && along > 40 ? clamp(2) : 1;
  }
  rejoin(q, qv) {
    const rk = this.rk, m = this.mate; rk.segs = m.segs; rk.fwd = m.fwd.slice(); this.setRel(q, qv); rk.cargo = this.K.ha * 200; rk.view = this.kit === 'lm' ? 'csm+asc' : 'csm+lk'; rk.version++; this.mate = null; rk.lunar.redocked = true;
    this.go('xfer'); rk.log('도킹 성공!', 'good'); this.note('도킹 성공! 세 사람이 다시 모였어요.'.replace('세', this.kit === 'lk' ? '두' : '세'), this.kit === 'lk' ? '우주복을 입고 밖으로 나와 월석을 들고 궤도선으로 건너가요.' : '월석 상자와 필름을 먼저 옮기고, 우주비행사들이 통로로 건너와요.');
  }
  p_xfer(dt, clamp, { pro }) {
    const rk = this.rk, k = this.k; rk.throttle = 0; this.aimTo(pro, dt, 0.15);
    if (!k.ready) { this.hint = '월석과 우주비행사를 옮기는 중'; if (this.kit === 'lk') this.walk = clampN(1 - this.real / 9, 0, 1); if (this.real > 9.5) { this.walk = null; k.ready = true; } return 1; }
    this.hint = '이제 착륙선은 필요 없어요. [착륙선 보내기]를 누르세요';
    if (this.pressed || this.real > 35) {
      const hc = rk.height, f = rk.fwd; rk.debris.push({ design: { stack: [], radial: [] }, model: this.kit === 'lm' ? 'lmAsc' : 'lkAsc', pos: V.add(rk.pos, V.mul(f, hc + this.K.ha)), vel: V.add(rk.vel, V.mul(f, 1.6)), fwd: V.mul(f, -1), spin: 0.1, life: 40, moon: true });
      rk.cargo = 0; rk.view = null; rk.version++; rk.log('착륙선 분리. 안녕, ' + this.K.name + '!', 'info'); this.go('tei');
    }
    return 1;
  }

  // ── 7. 지구로 ──
  // 달 궤도의 시각 t에 dv만큼 앞으로 가속했을 때 지구 둘레를 도는 세기(각운동량)와 도착 정보
  outcome(r0, v0, c0, t, dv) {
    const [r, v] = kepler(r0, v0, t, G), c = c0 + t * 1000, M = moonState(c); let out = null;
    coast({ pos: V.add(M.pos, r), vel: V.add(M.vel, V.add(v, V.mul(V.norm(v), dv))), body: 'moon', clock: c }, 120000, (pos, vel, body, clock) => { if (body === 'earth') { out = { pos, vel, clock }; return false; } });
    if (!out) return null; const h = V.cross(out.pos, out.vel), E = V.dot(out.vel, out.vel) / 2 - GE / V.len(out.pos); return { ...out, h: h[2], E, fall: V.dot(out.pos, out.vel) < 0 };
  }
  hGoal(E) { const rp = PLANET.R + ENTRY_PE; return rp * Math.sqrt(2 * (E + GE / rp)); }
  planTei(p, v) {
    const c0 = this.rk.clock, T = 2 * Math.PI * Math.sqrt(V.len(p) ** 3 / G), N = 72; let best = null;
    for (const dv of [225, 250, 205, 280]) {
      let a = null; for (let i = 0; i <= N; i++) {
        const t = T * (0.06 + i / N), o = this.outcome(p, v, c0, t, dv), f = o && o.fall ? o.h - this.hGoal(o.E) : null;
        if (a && f != null && a.f * f < 0 && Math.abs(a.f - f) < 3e9) { let lo = a.t, hi = t, fl = a.f, m, om; for (let j = 0; j < 26; j++) { m = (lo + hi) / 2; om = this.outcome(p, v, c0, m, dv); if (!om) break; const fm = om.h - this.hGoal(om.E); if (fm * fl > 0) { lo = m; fl = fm; } else hi = m; } if (om) { const tp = timeToPeri(om.pos, om.vel, GE), s = tp + (om.clock - c0) / 1000; if (!best || s < best.s) best = { s, t: m, dv, o: om, T }; } }
        a = f == null ? null : { t, f };
      }
      if (best) break;
    }
    if (!best) return null;
    // 내려올 곳이 바다가 되도록, 달이 조금 더 돌 때까지 몇 바퀴 기다림 (달을 떠나는 모양은 그대로이고 지구에 닿는 자리만 옮겨 감)
    const q = kepler(best.o.pos, best.o.vel, Math.max(1, timeToPeri(best.o.pos, best.o.vel, GE)), GE)[0], a0 = Math.atan2(q[1], q[0]) + SPLASH;
    for (let n = 0; n < 130; n++) { const a = a0 + MOON.W * n * best.T; if (this.openSea(a)) { best.n = n; break; } }
    best.n = best.n || 0; this.splashAt = a0 + MOON.W * best.n * best.T; this.splashN = best.n; return best;
  }
  // 내려올 곳 둘레가 모두 바다인지 (앞뒤로 0.12, 옆으로 0.06 라디안까지 촘촘히)
  openSea(a) { for (let d = -0.12; d < 0.121; d += 0.012) for (let z = -0.06; z < 0.061; z += 0.012) if (!this.water([Math.cos(a + d), Math.sin(a + d), z])) return false; return true; }
  p_tei(dt, clamp, { p, v, pro }) {
    const rk = this.rk, k = this.k; rk.throttle = 0; this.aimTo(pro, dt, 0.5);
    if (this.real < 2.5) { this.hint = '지구로 가는 길을 계산하는 중'; return 1; }
    if (k.at == null || (k.re && (k.at - rk.clock) / 1000 < k.re)) {
      const q = this.planTei(p, v); if (!q) { k.bad = (k.bad || 0) + 1; if (k.bad > 20) return this.fail('⚠ 지구로 돌아가는 길을 찾지 못했어요'); return clamp(200); }
      const first = k.at == null; k.dv = q.dv; k.at = rk.clock + (q.t + (first ? q.n : 0) * q.T) * 1000; k.re = first && q.n ? q.T * 0.9 : 0; if (first && q.n) this.note('바다에 내리도록 달을 ' + q.n + '바퀴 더 돌며 때를 기다려요.', '아폴로 우주선은 바다에 내려앉도록 만들어졌어요. 태평양에는 항공모함이 미리 나가 기다렸어요.');
      if (V.len(v) && this.dvLeft() < q.dv * 1.02) this.note('⚠ 연료가 빠듯해요');
    }
    const acc = this.T() / rk.mass, w = this.wait = (k.at - rk.clock) / 1000 - k.dv / acc / 2; this.hint = w > 0 ? '출발 점화까지 ' + fmt(w) : '지금 점화!'; if (k.re) this.wait = Infinity;
    if (!k.re && (this.pressed || w <= -6)) { rk.lunar.teiErr = this.pressed ? Math.abs(w) : null; this.dvGo = k.dv; this.note(this.pressed ? '직접 점화! ' + timing(w) : '안내 장치가 대신 점화했어요', '이 엔진이 켜지지 않으면 집에 돌아올 수 없어요. 그래서 고장 날 부품이 가장 적은, 아주 단순한 엔진을 썼어요.'); this.go('teiburn'); return 1; }
    return clamp(w > 20 ? Math.max(1, Math.min(8000, Math.min((w - 20) / (4 * dt), k.re ? Math.max(1, ((k.at - rk.clock) / 1000 - k.re) / (2 * dt)) : Infinity))) : 1);
  }
  dvLeft() { const rk = this.rk, e = rk.active.ids.map(id => PARTS[id]).find(q => q.kind === 'engine'); return e ? e.ispV * 9.81 * Math.log(rk.mass / (rk.mass - rk.active.liquid)) : 0; }
  p_teiburn(dt, clamp, { p, v, pro }) {
    const rk = this.rk, k = this.k, r = V.len(p), E = V.dot(v, v) / 2 - G / r; if (k.E == null) { const vp = V.len(v) + this.dvGo; k.E = vp * vp / 2 - G / r; }
    const goal = Math.sqrt(2 * (k.E + G / r)), l = goal - V.len(v), T = this.T(); void E; this.aimTo(pro, dt, 1); this.hint = '남은 가속 ' + Math.max(0, Math.round(l)) + ' m/s';
    rk.throttle = T ? clampN(l / (T / rk.mass * dt), 0, 1) : 0;
    if (l < 0.1) { rk.throttle = 0; rk.lunar.tei = true; this.go('home'); this.note('달이여, 안녕! 이제 집으로 가요.', '돌아오는 길은 거의 떨어지기만 하면 돼요. 아폴로 11호는 약 60시간이 걸렸어요.'); }
    else if (!T) return this.fail('⚠ 달을 떠나는 도중 연료가 바닥났어요');
    void clamp; return 1;
  }
  // 재진입 통로를 겨눔: 움직이는 방향의 옆으로 살짝 밀어 가장 낮은 높이를 맞춤
  trimHome() { const rk = this.rk, r = rk.pos, v = rk.vel, side = V.norm(V.sub([-r[1], r[0], 0], V.mul(V.norm(r), 0))), E = V.dot(v, v) / 2 - GE / V.len(r), h = V.cross(r, v)[2]; let d = (this.hGoal(E) - h) / V.len(r); for (let i = 0; i < 6; i++) { const u = V.add(v, V.mul(side, d)), E1 = V.dot(u, u) / 2 - GE / V.len(r); d += (this.hGoal(E1) - V.cross(r, u)[2]) / V.len(r); } return V.add(V.mul(side, d), [0, 0, -v[2] - r[2] / Math.max(600, timeToPeri(r, v, GE))]); }
  p_home(dt, clamp, { pro }) {
    const rk = this.rk, k = this.k; rk.throttle = 0;
    if (k.left) { const l = V.len(k.left), w = clamp(4), s = dt * w, a = Math.min(2, l / s); rk.rcs = l > 1e-6 ? V.mul(k.left, a / l) : null; k.left = V.mul(k.left, Math.max(0, 1 - a * s / Math.max(l, 1e-9))); this.hint = '재진입 통로 맞추기 · ' + l.toFixed(1) + ' m/s'; if (l < 1e-4) { k.left = null; rk.rcs = null; } return w; }
    const g = rk.geoAlt; this.hint = (rk.onMoon ? '달에서 ' + km(rk.alt) : '지구까지 ' + km(g)) + ' · 초속 ' + Math.round(V.len(rk.onMoon ? rk.relVel : rk.vel)) + ' m'; this.aimTo(pro, dt, 0.3);
    if (rk.onMoon) { const d = V.len(rk.relPos); return clamp(Math.min(4000, Math.max(2, (MOON.SOI * 1.012 - d) / Math.max(120, V.len(rk.relVel)) / (4 * dt)))); }
    k.n = k.n || 0; if ((k.n === 0) || (k.n === 1 && g < 6e6) || (k.n === 2 && g < 1.2e6)) { k.n++; const q = this.trimHome(); if (V.len(q) > 120) return this.fail('⚠ 지구로 가는 길에서 크게 벗어났어요'); if (V.len(q) > 0.02) { k.left = q; if (k.n === 1) this.note('재진입 통로를 겨눠요.', '너무 가파르면 타 버리고, 너무 얕으면 물수제비처럼 튕겨 나가요. 들어가는 각도의 폭은 겨우 2도쯤이에요.'); } return 1; }
    const sp = V.len(rk.vel); if (g < 420000) { this.go('entry'); return 1; }
    return clamp(Math.min(3000, Math.max(1, (g - 400000) / sp / (3 * dt))));
  }
  p_entry(dt, clamp) {
    const rk = this.rk, k = this.k, g = rk.geoAlt, sp = V.len(rk.vel); rk.throttle = 0; this.h = null;
    if (!k.cut) {
      this.aimTo(V.norm(rk.vel), dt); this.hint = '기계선을 떼어 낼 준비'; if (this.real < 3) return 1;
      k.cut = true; rk.lunar.entry = true; const s = rk.segs[0], i = s.ids.findIndex(id => PARTS[id].kind === 'shield');
      if (i >= 0 && i < s.ids.length - 1) {
        const top = s.ids.slice(0, i + 1), bot = s.ids.slice(i + 1), hb = bot.reduce((a, id) => a + PARTS[id].h, 0); rk.segs = [seg(top)];
        rk.debris.push({ design: { stack: bot, radial: [], livery: rk.design.livery }, pos: rk.pos.slice(), vel: V.sub(rk.vel, V.mul(rk.fwd, 2.5)), fwd: rk.fwd.slice(), spin: 0.2, life: 90 }); rk.pos = V.add(rk.pos, V.mul(rk.fwd, hb)); rk.version++; rk.log('기계선 분리!', 'info', { fact: '이제 남은 건 작은 사령선뿐이에요. 높이 110 m였던 로켓에서 원뿔 모양 캡슐만 지구로 돌아와요.' });
      }
      rk.lunarShield = true; k.t = this.real; if (rk.hasChute) rk.chute = 'armed';
    }
    if (rk.chute === 'open') { this.go('chute'); this.note('낙하산이 펴졌어요!', '아폴로는 커다란 낙하산 세 개로 내려왔어요. 하나가 안 펴져도 안전했어요.'); return 1; }
    this.aimTo(V.mul(rk.vel, -1), dt, 1.2); this.hint = '고도 ' + km(g) + ' · 초속 ' + Math.round(sp) + ' m · ' + Math.round(rk.heat).toLocaleString('ko-KR') + ' °C';
    if (rk.heat > 900 && !k.hot) { k.hot = true; this.note('불덩이가 되어 떨어져요! 열 방패가 타면서 열을 막아요.', '둘레의 공기가 너무 뜨거워져 전기를 띠면 몇 분 동안 통신도 끊겨요.'); }
    if (rk.vertSpeed > 30 && g > 60000 && k.hot) this.hint += ' · 한 번 튀어 올랐어요';
    return clamp(g > 70000 ? Math.max(1, Math.min(60, (g - 60000) / sp / (1.5 * dt))) : g > 15000 && k.cut ? 2 : 1);
  }
  p_chute(dt, clamp) { const rk = this.rk; rk.throttle = 0; this.hint = '고도 ' + km(Math.max(0, rk.alt - rk.floor)) + ' · 초속 ' + rk.speed.toFixed(1) + ' m'; rk.lunar.home = true; return clamp(rk.alt > 2500 ? 40 : rk.alt > 900 ? 16 : rk.alt > 250 ? 7 : rk.alt > 60 ? 2 : 1); }
}
export const ORDER = ['bright', 'ready', 'walk', 'undock', 'doi', 'pdi', 'brake', 'approach', 'final', 'landed', 'eva', 'prep', 'ascent', 'chase', 'dock', 'xfer', 'tei', 'teiburn', 'home', 'entry', 'chute'];
const SPLASH = -0.095;   // 가장 낮은 점에서 실제로 내려앉는 곳까지의 각도 (시험 비행 15번의 평균)
// 장면마다 어울리는 시점 (직접 화면을 끌면 그 장면 동안 멈춤)
const SHOTS = { ready: { dist: 16, el: 0.3 }, walk: { dist: 6, el: 0.25, az: 3.9 }, undock: { dist: 13, el: 0.25, az: 3.9 }, doi: { dist: 14, el: 0.42 }, pdi: { dist: 14, el: 0.35 }, brake: { dist: 13, el: 0.3 }, approach: { dist: 16, el: 0.42 }, final: { dist: 13, el: 0.5, az: 3.7 }, landed: { dist: 9, el: 0.22, az: 3.7 }, eva: { dist: 5.2, el: 0.3, az: 3.9 }, prep: { dist: 9, el: 0.25, az: 3.7 }, ascent: { dist: 12, el: 0.3 }, chase: { dist: 11, el: 0.35 }, dock: { dist: 13, el: 0.25 }, xfer: { dist: 13, el: 0.3 }, tei: { dist: 13, el: 0.4 }, teiburn: { dist: 14, el: 0.4 }, home: { dist: 14, el: 1.3 }, entry: { dist: 12, el: 0.6 }, chute: { dist: 26, el: 0.2 } };
void moonAngle;
