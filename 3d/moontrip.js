// 달까지 가는 길 안내: 지구 대기 궤도 → 달로 출발(TLI) → 우주선 분리 → 중간 궤도 수정 → 달 중력권 → 달 궤도 진입(LOI)
// 점화 두 번은 학생이 직접 누를 수 있고, 때를 놓치면 잠시 뒤 저절로 점화됨
import { PLANET, V } from './physics3d.js';
import { MOON, MOON_NORMAL, moonState, moonAngle, encounter, missVector, timeToPeri } from './moon.js';
import { KIT, blockD } from './landing.js';
const { PARTS } = window.Parts;

export const LUNAR_ALT = 12000;            // 목표 달 궤도 높이 (실제 약 110 km의 1/16보다 조금 높게)
const AP = MOON.D * 1.0, LEAD = 0.05;      // 전이 궤도의 가장 먼 곳, 달보다 얼마나 앞을 겨눌지(rad)
const EARLY = { tli: 30, loi: 20 }, LATE = { tli: 8, loi: 8 };
export const TRIP_LABEL = { park: '출발 준비', tli: '달로 출발! (TLI 연소)', sep: '우주선 분리 준비', td: '돌아서 착륙선 꺼내기', mcc: '중간 궤도 수정', coast: '달로 날아가는 중', near: '달에 다가가는 중', loi: '달 궤도 진입 연소 (LOI)', done: '달 궤도를 도는 중', fail: '달에 갈 수 없어요' };

export class MoonTrip {
  constructor(rk) { this.rk = rk; this.phase = rk.onMoon ? 'near' : rk.lunar.tli ? 'mcc' : 'park'; this.hint = ''; this.wait = Infinity; this.pressed = false; this.say = []; this.mile = 0; this.trims = 0; this.used = 0; }
  get label() { return TRIP_LABEL[this.phase] || ''; }
  // 지금 직접 점화할 수 있는지 (남은 시간, 늦으면 음수)
  get press() { const k = this.phase === 'park' ? 'tli' : this.phase === 'near' ? 'loi' : null; return k && !this.fixing && this.wait < EARLY[k] ? { kind: k, left: this.wait } : null; }
  ignite() { if (this.press) this.pressed = true; }
  note(text, fact) { this.say.push([text, fact]); }
  accel() { const s = this.rk.active; return s && s.liquid > s.reserve ? s.ids.reduce((a, id) => a + (PARTS[id].kind === 'engine' ? PARTS[id].thrust : 0), 0) / this.rk.mass : 0; }
  stageDv() { const rk = this.rk, s = rk.active, e = s ? s.ids.map(id => PARTS[id]).filter(p => p.kind === 'engine') : []; if (!e.length || s.liquid <= s.reserve) return 0; const m = rk.mass; return e[0].ispV * 9.81 * Math.log(m / (m - s.liquid + s.reserve)); }
  dv() { return this.stageDv() + this.rk.dvAbove; }
  state() { const r = this.rk; return { pos: r.pos, vel: r.vel, body: r.body, clock: r.clock }; }

  // 달 앞쪽으로 지나가며 목표 높이에 맞도록 필요한 속도 수정량 (뉴턴법, 가장 작은 수정)
  solve() {
    const s0 = this.state(), eye = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; let dv = [0, 0, 0];
    const err = d => {
      const c = encounter({ ...s0, vel: V.add(s0.vel, d) }); if (!c) return null;
      const m = missVector(c.r, c.v); if (!m) return null;
      const rp = MOON.R + LUNAR_ALT, B = rp * Math.sqrt(1 + 2 * MOON.mu / (rp * m.vi * m.vi)), T = V.norm(V.cross(m.s, V.mul(MOON_NORMAL, -1)));
      return [V.dot(m.b, T) - B, V.dot(m.b, MOON_NORMAL)];
    };
    let e = err(dv);
    // 그대로 가면 달 중력권에 닿지 않을 때: 속도를 조금씩 바꿔 닿는 길을 찾음
    for (let k = 1; !e && k <= 40; k++) for (const g of [k, -k]) { const d = V.mul(V.norm(s0.vel), g * 1.5); e = err(d); if (e) { dv = d; break; } }
    if (!e) return null;
    for (let it = 0; it < 12 && Math.hypot(e[0], e[1]) > 60; it++) {
      const q = Math.max(0.02, Math.min(0.3, 2e4 / Math.max(1e5, V.len(V.sub(s0.pos, moonState(s0.clock).pos))) * 2)), J = eye.map(u => { const a = err(V.add(dv, V.mul(u, q))); return a ? [(a[0] - e[0]) / q, (a[1] - e[1]) / q] : [0, 0]; });
      const a = J.reduce((x, j) => x + j[0] * j[0], 0), b = J.reduce((x, j) => x + j[0] * j[1], 0), c = J.reduce((x, j) => x + j[1] * j[1], 0), D = a * c - b * b; if (Math.abs(D) < 1e-9) break;
      const l0 = (c * e[0] - b * e[1]) / D, l1 = (a * e[1] - b * e[0]) / D, step = J.map(j => -(j[0] * l0 + j[1] * l1));
      let k = 1, n = null; for (; k > 0.02; k /= 2) { n = err(V.add(dv, V.mul(step, k))); if (n && Math.hypot(...n) < Math.hypot(...e)) break; n = null; }
      if (!n) break;
      dv = V.add(dv, V.mul(step, k)); e = n;
    }
    return { dv, miss: Math.hypot(e[0], e[1]) };
  }
  trim(limit) { const q = this.solve(); this.trims++; if (!q) return false; if (V.len(q.dv) > limit) { this.tooBig = V.len(q.dv); return false; } this.fix = q.dv; this.fixing = true; this.used += V.len(q.dv); return true; }
  fail(t) { this.phase = 'fail'; this.hint = t; this.rk.throttle = 0; this.rk.rcs = null; return 50; }

  startTd(ax) {
    const rk = this.rk, d = rk.debris[rk.debris.length - 1], ids = d.design.stack.filter(id => PARTS[id].kind !== 'dec'), hs = ids.reduce((a, id) => a + PARTS[id].h, 0), had = d.design.stack.reduce((a, id) => a + PARTS[id].h, 0);
    d.design = { ...d.design, stack: ids }; d.model = 'sivb+lm'; d.spin = 0; d.life = 1e9; rk.cargo = 0;
    const hz = V.norm(V.cross(ax, V.norm(rk.pos))); this.td = { t: 0, ax, side: hz, d, hs, g0: had - hs - KIT.lm.h }; this.phase = 'td'; this.hint = '';
    for (let k = 0; k < 4; k++) { const a = V.rot(hz, ax, k * Math.PI / 2 + 0.78); rk.debris.push({ design: { stack: [], radial: [] }, model: 'panel' + k, pos: V.add(rk.pos, V.mul(ax, -had + hs)), vel: V.add(rk.vel, V.add(V.mul(a, 2.2), V.mul(ax, -0.6))), fwd: ax.slice(), spin: 0.5 * (k % 2 ? 1 : -1), life: 16 }); }
    this.note('우주선 분리! 착륙선 덮개가 꽃잎처럼 열려요.', '덮개 안에 달 착륙선이 접힌 채로 들어 있어요.');
  }

  // 매 프레임. dtReal(초)·want(원하는 배속) → 이번 프레임의 배속
  update(dtReal, want) {
    const rk = this.rk, clamp = w => Math.max(1, Math.min(want, w));
    rk.sas = 'off'; rk.tiltDir = [0, 0, 0]; rk.rcs = null;
    if (rk.state !== 'flying') return 1;
    // 다 쓴 단은 버림
    if (rk.nextAction === 'stage' && rk.stageFuelFrac === 0 && !rk.view) rk.stage();
    // 작은 추진기로 궤도 수정
    if (this.fixing) {
      const w = clamp(4), d = dtReal * w, left = V.len(this.fix), a = Math.min(2, left / d);
      rk.throttle = 0; rk.rcs = left > 1e-6 ? V.mul(this.fix, a / left) : null; this.fix = V.mul(this.fix, Math.max(0, 1 - a * d / Math.max(left, 1e-9)));
      this.hint = '작은 추진기로 길 다듬기 · 남은 수정 ' + left.toFixed(1) + ' m/s';
      if (left <= 1e-4) { this.fixing = false; rk.rcs = null; }
      return w;
    }
    const v = rk.relVel, p = rk.relPos, pro = V.norm(v), ob = rk.orbit(), acc = this.accel();
    const aim = (d, rate) => { rk.fwd = V.toward(rk.fwd, d, Math.min(0.5, dtReal * rate)); return V.dot(rk.fwd, d) > 0.985; };
    switch (this.phase) {
      case 'park': {
        rk.throttle = 0; aim(pro, 0.6);
        if (this.dv() < 900) return this.fail('⚠ 연료가 모자라요. 궤도에 오른 뒤 초속 900 m 이상 더 낼 수 있어야 해요 (새턴 5·N1 추천)');
        const h = V.norm(V.cross(p, v)), tilt = Math.acos(Math.min(1, V.dot(h, MOON_NORMAL))) * 57.3;
        if (tilt > 12) return this.fail('⚠ 궤도가 달의 길과 ' + Math.round(tilt) + '° 어긋났어요. 정동쪽으로 쏘아야 달에 갈 수 있어요');
        if (ob.pe < PLANET.atm) return this.fail('⚠ 먼저 안전한 궤도에 올라야 해요');
        const n = Math.sqrt(PLANET.mu / ob.a ** 3), a = (rk.r + AP) / 2, half = Math.PI * Math.sqrt(a ** 3 / PLANET.mu), th = Math.atan2(p[1], p[0]);
        let gap = moonAngle(rk.clock) + MOON.W * half - Math.PI - th + LEAD; gap = ((gap % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        const all = Math.sqrt(PLANET.mu * (2 / rk.r - 1 / a)) - V.len(v), burn = all / Math.max(0.5, acc);
        let w = gap / (n - MOON.W) - burn / 2; const T = 2 * Math.PI / (n - MOON.W); if (w < -60) w += T;
        this.wait = w;
        this.hint = w > 0 ? '점화까지 ' + fmt(w) : '지금 점화!';
        if (this.pressed || w <= -LATE.tli) {
          rk.lunar.tliErr = this.pressed ? Math.abs(w) : null;
          this.note(this.pressed ? timing(w) : '안내 장치가 대신 점화했어요', '아폴로 11호는 이륙 2시간 44분 뒤, 지구를 한 바퀴 반 돌고 나서 3단 엔진을 다시 켜 달로 떠났어요.');
          this.pressed = false; this.wait = Infinity; this.phase = 'tli'; return 1;
        }
        return clamp(w > EARLY.tli ? (w - EARLY.tli) / (3 * dtReal) : 1);
      }
      case 'tli': {
        const ok = aim(pro, 0.9), goal = Math.sqrt(2 * PLANET.mu * (1 / V.len(p) - 1 / (V.len(p) + AP))), left = goal - V.len(v), w = clamp(8);
        this.hint = '초속 ' + Math.round(V.len(v)) + ' / ' + Math.round(goal) + ' m';
        rk.throttle = ok && acc ? Math.min(1, Math.max(0.01, left / (acc * dtReal * w))) : 0;
        if (left <= 0.05) { rk.throttle = 0; rk.lunar.tli = true; this.phase = 'sep'; this.hint = ''; this.t0 = rk.t; this.note('3단 엔진 정지. 이제 지구를 벗어나 달로 가요!', '이때 속도는 지구 탈출 속도에 거의 가까워요. 엔진을 꺼도 달까지 그냥 날아가요(관성).'); }
        else if (!acc && rk.nextAction !== 'stage') return this.fail('⚠ 달로 가는 도중 연료가 바닥났어요');
        return w;
      }
      case 'sep': {
        rk.throttle = 0; aim(pro, 0.6); this.hint = '';
        const craft = rk.craftNext || (rk.nextAction === 'stage' && this.stageDv() < 450 && rk.upperPowered);
        if (craft && rk.t - this.t0 > 6) {
          const f = rk.fwd.slice(); rk.stage(); this.t0 = rk.t;
          if (rk.kit === 'lm' && rk.seq && rk.seq.craft) { this.startTd(f); return 1; }
          if (rk.kit === 'lk') {   // N1: 달 궤도선 아래에 착륙선과 블록 D가 그대로 붙어 있음
            rk.segs = [blockD(), rk.segs[0]]; rk.cargo = KIT.lk.mass; rk.view = 'lok+lk'; rk.pos = V.add(rk.pos, V.mul(f, -KIT.lk.h - KIT.lk.hd)); rk.version++;
            this.note('N1 3단 분리! 달 궤도선(LOK)과 착륙선, 블록 D가 한 줄로 날아가요.', '새턴 5와 달리 돌아서 도킹하지 않아요. 블록 D가 달 궤도 진입과 하강 감속까지 맡아요.');
          }
        }
        if (!craft && rk.t - this.t0 > 20) { if (rk.kit && !rk.view) { rk.view = 'csm+lm'; rk.version++; } this.phase = 'mcc'; this.trims = 0; }
        return 1;
      }
      case 'td': {   // 전이·도킹·추출: 떨어졌다가 180° 돌아 착륙선 머리에 도킹하고 3단에서 꺼냄
        const q = this.td, t = (q.t += dtReal), s = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, hc = rk.height; rk.throttle = 0;
        const gap = t < 5 ? q.g0 + (11 - q.g0) * s(t / 5) : t < 11.5 ? 11 : t < 19 ? 11 * (1 - s((t - 11.5) / 7.5)) : 0, back = t > 22 ? 34 * s((t - 22) / 12) : 0;
        rk.fwd = V.norm(V.rot(q.ax, q.side, Math.PI * s((t - 5) / 6)));
        const d = q.d; if (d) { d.rel = V.sub(V.mul(rk.fwd, hc / 2), V.mul(q.ax, gap + back + hc / 2 + KIT.lm.h + q.hs)); d.fwd = q.ax; }
        this.hint = t < 5 ? '3단에서 떨어지는 중' : t < 11.5 ? '180° 돌기' : t < 19 ? '착륙선까지 ' + gap.toFixed(1) + ' m' : t < 22 ? '도킹!' : '착륙선을 꺼내는 중';
        if (t > 5 && !q.a) { q.a = true; this.note('우주선이 180° 돌아요.', '발사할 때 착륙선은 우주선 아래 덮개 속에 있었어요. 돌아서 머리끼리 붙여야 우주비행사가 건너갈 수 있어요.'); }
        if (t > 19 && !q.b) { q.b = true; if (d) d.model = 'sivb'; rk.view = 'csm+lm'; rk.cargo = KIT.lm.mass; rk.version++; this.note('착륙선과 도킹 성공!', '이 까다로운 기동은 지구에서 멀어지는 도중, 시속 2만 km가 넘는 속도로 날면서 했어요.'); }
        if (t > 34) { if (d) { d.rel = null; d.life = 20; d.vel = V.sub(rk.vel, V.mul(q.ax, 3)); } this.td = null; this.phase = 'mcc'; this.trims = 0; }
        return 1;
      }
      case 'mcc': {   // 지구에서 충분히 멀어진 뒤 겨눔을 다듬음
        rk.throttle = 0; aim(pro, 0.4); this.hint = '지구에서 ' + km(rk.geoAlt);
        if (rk.geoAlt < 1500e3) return clamp(Math.max(1, (1600e3 - rk.geoAlt) / Math.max(200, V.len(v)) / (2 * dtReal)));
        if (!this.trim(150)) return this.fail('⚠ 달을 크게 빗나가고 있어요 (수정량 ' + (this.tooBig ? Math.round(this.tooBig) + ' m/s' : '너무 큼') + ')');
        this.note('중간 궤도 수정 ' + V.len(this.fix).toFixed(1) + ' m/s', '아주 작은 방향 차이도 달에 닿을 때는 수백 km 차이가 돼요. 아폴로 11호는 가는 길에 한 번만 수정했어요.');
        this.phase = 'coast'; return 1;
      }
      case 'coast': {
        rk.throttle = 0; aim(pro, 0.4);
        const d = V.len(V.sub(rk.pos, moonState(rk.clock).pos)); this.hint = '달까지 ' + km(d - MOON.R) + ' · 초속 ' + Math.round(V.len(v)) + ' m';
        const go = rk.geoAlt / MOON.D, M = MILES[this.mile]; if (M && go > M[0]) { this.mile++; this.note(M[1], M[2]); }
        if (rk.onMoon) { this.phase = 'near'; this.trims = 0; return 1; }
        const gap = d - MOON.SOI, vr = Math.max(150, V.len(V.sub(rk.vel, moonState(rk.clock).vel)));
        return clamp(Math.min(4000, Math.max(2, gap / vr / (4 * dtReal))));
      }
      case 'near': {
        rk.throttle = 0;
        if (!rk.onMoon) return this.fail('⚠ 달을 지나쳐 버렸어요');
        if (rk.lunar.orbit || (!ob.escape && ob.pe > 2000)) { this.phase = 'done'; return 1; }
        const tp = timeToPeri(p, v, MOON.mu); if (!this.trims && tp > 600) { if (this.trim(60)) return 1; }
        const rp = MOON.R + ob.pe, vp = Math.sqrt(v2(v) + 2 * MOON.mu * (1 / rp - 1 / V.len(p))), need = vp - Math.sqrt(MOON.mu / rp), dur = need / Math.max(0.3, acc);
        this.wait = tp - dur / 2; this.hint = '달 표면까지 ' + km(rk.alt) + ' · ' + (this.wait > 0 ? '진입 점화까지 ' + fmt(this.wait) : '지금 점화!');
        if (this.wait < 400) aim(V.mul(pro, -1), 0.5); else aim(pro, 0.4);
        if (!acc || this.stageDv() < need * 0.9) { if (this.wait < 300 && rk.nextAction !== 'stage') this.hint += ' ⚠ 연료 부족'; }
        if (this.pressed || this.wait <= -LATE.loi) {
          rk.lunar.loiErr = this.pressed ? Math.abs(this.wait) : null;
          this.note(this.pressed ? timing(this.wait) : '안내 장치가 대신 점화했어요', '여기서 속도를 줄이지 않으면 달을 스쳐 지나가요. 아폴로 우주선은 이 점화를 지구에서 보이지 않는 달 뒤편에서 해야 했어요.');
          this.pressed = false; this.wait = Infinity; this.phase = 'loi'; return 1;
        }
        return clamp(this.wait > 40 ? (this.wait - EARLY.loi) / (4 * dtReal) : this.wait > EARLY.loi ? 4 : 1);
      }
      case 'loi': {
        // 수평 역방향으로 감속. 오르내리는 속도도 함께 줄여 둥근 궤도로
        const up = V.norm(p), vs = V.dot(v, up), hv = V.sub(v, V.mul(up, vs)), vc = Math.sqrt(MOON.mu / V.len(p)), dvv = V.sub(V.mul(V.norm(hv), vc), v), left = V.len(dvv), w = clamp(2);
        const ok = aim(V.norm(dvv), 1.2); this.hint = '남은 감속 ' + Math.round(left) + ' m/s';
        rk.throttle = ok && acc ? Math.min(1, left / (acc * dtReal * w)) : 0;
        if (left < 0.6) { rk.throttle = 0; this.phase = 'done'; }
        else if (!acc && rk.nextAction !== 'stage') return this.fail('⚠ 달 궤도에 들어가기 전에 연료가 바닥났어요');
        return w;
      }
      case 'done': rk.throttle = 0; aim(pro, 0.3); this.hint = '고도 ' + km(ob.pe) + ' ~ ' + km(ob.ap); return Math.min(want, 30);
    }
    return Math.min(want, 50);
  }
}
const timing = w => Math.abs(w) < 0.5 ? '직접 점화! 딱 맞췄어요!' : '직접 점화! 예정보다 ' + Math.abs(w).toFixed(1) + '초 ' + (w > 0 ? '빨랐어요' : '늦었어요');
const v2 = a => V.dot(a, a);
const km = m => Math.round(m / 1000).toLocaleString('ko-KR') + ' km';
const fmt = s => s >= 90 ? Math.floor(s / 60) + '분 ' + String(Math.floor(s % 60)).padStart(2, '0') + '초' : Math.max(0, Math.ceil(s)) + '초';
const MILES = [
  [0.25, '달까지 거리의 4분의 1을 왔어요', '지구가 점점 작아져요. 진짜 지구와 달 사이에는 지구가 30개나 들어가요.'],
  [0.5, '절반을 왔어요', '아폴로 우주선은 햇볕에 한쪽만 타지 않도록 통닭구이처럼 천천히 돌면서 날아갔어요.'],
  [0.75, '4분의 3을 왔어요', '아폴로 11호는 이륙부터 달 궤도까지 약 76시간, 사흘이 조금 넘게 걸렸어요.'],
];
