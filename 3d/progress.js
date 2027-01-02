// 발사 진행 단계: 로켓이 올라가는 방향처럼 아래에서 위로 채워지는 막대.
// 로켓 구성(단 수·부스터·페어링·실제 발사 순서)에서 단계를 만들고, 비행 상태를 보고 완료를 표시함.
import { PLANET, analyze3d } from './physics3d.js';
import { ORDER } from './landing.js';
const { PARTS } = window.Parts;

const svg = d => '<svg viewBox="0 0 20 20" aria-hidden="true">' + d + '</svg>';
const ICONS = {
  ready: svg('<path d="M12 2h5v2h-2v2h2v2h-2v2h2v2h-2v4h3v2H2v-2h2v-4c0-3 1-5 2.500-7C8 7 9 9 9 12v4h3z"/>'),
  liftoff: svg('<path d="M10 1c2.300 2 3.200 4.300 3.200 7v3l2.300 2.500V16l-3-1h-5l-3 1v-2.500L6.800 11V8c0-2.700.9-5 3.200-7zM8.500 16h3L10 19.500z"/>'),
  burn: svg('<path d="M10.500 1c.6 3.400 5 5.400 5 10.600A5.500 5.500 0 0 1 10 18a5.500 5.500 0 0 1-5.500-6.200c.2-2 1.200-3.300 2.200-4.300.1 1.500.6 2.300 1.400 2.700C7.700 6.800 8.700 3.500 10.500 1z"/>'),
  sep: svg('<path d="M12 2.500C14.500 1.500 17 1.500 18.500 1.500c0 1.500 0 4-1 6.500l-3 3-5.500-5.500zM7.600 7l5.400 5.400-1.400 1.400L6.200 8.400zM4.800 9.800l5.400 5.400-2.700 2.700-1.800-1.300L3 19l-2-2 2.400-2.700L2.100 12.500z"/>'),
  fairing: svg('<path d="M8.500 2C5.500 4.500 4 8 4 12v5l4.500-1zM11.500 2c3 2.500 4.500 6 4.500 10v5l-4.500-1z"/>'),
  orbit: svg('<path d="M10 6a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM10 2.200A7.800 7.800 0 1 0 17.800 10h-1.700A6.100 6.100 0 1 1 10 3.900zM15.300 2.700a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/>'),
  sat: svg('<path d="M8 7.500h4v5H8zM1 7h6v6H1zM13 7h6v6h-6zM9.300 13h1.400v2.500H13V17H7v-1.500h2.300z"/>'),
  dock: svg('<path d="M1 7h6v2h2v2H7v2H1zM19 7h-6v2h-2v2h2v2h6z"/>'),
  balloon: svg('<path d="M10 1a6 6 0 0 1 6 6c0 3-2.500 5.500-5 7v1.500h1.500V19h-5v-3.500H9V14C6.500 12.500 4 10 4 7a6 6 0 0 1 6-6z"/>'),
  home: svg('<path d="M10 2a8 7 0 0 1 8 7h-1.500L11 15v4H9v-4L3.500 9H2a8 7 0 0 1 8-7zM6 9l3 3.500V9zm5 0v3.500L14 9z"/>'),
  flag: svg('<path d="M4 1.500h1.800V3C8 2 10 4.500 12.500 3.800 14 3.400 15 3 17 3v8c-2 0-3 .4-4.500.8C10 12.500 8 10 5.800 11v8H4z"/>'),
};

const powered = s => !!s && ((s.liquidMax > (s.reserve || 0) && s.ids.some(id => PARTS[id].kind === 'engine' && !PARTS[id].ion)) || s.solids.length > 0);
const hasKind = (s, k) => s.ids.some(id => PARTS[id].kind === k);
const isSat = s => hasKind(s, 'sat') && !hasKind(s, 'pod') && !powered(s);
const looks = (s, l) => s.ids.some(id => PARTS[id].look === l);

// 이륙 전 로켓(rk)으로 단계 목록을 만듦. ctx(): { docked, iss }
export function makeSteps(rk, ctx) {
  const seq = rk.seq || {}, no = seq.no || 0, N = rk.segs.length, out = [];
  const add = (key, icon, label, done, extra) => out.push({ key, icon: ICONS[icon], label, done, ok: false, ...(extra || {}) });
  const empty = () => rk.thrustNow <= 0 && rk.stageFuelFrac < 0.01;
  const boosted = () => !!rk.active && rk.active.boosters.some(b => b.attached);
  // 속도 변화량이 궤도에 한참 모자란 로켓(과학 로켓·연습용)은 궤도 대신 최고 높이까지 갔다가 내려옴
  let orbit = !rk.seq && analyze3d(rk.design).totalDv < 2300;
  const hop = orbit;
  // 달 탐사: 지구 궤도 다음에 달로 출발 → (우주선 분리) → 달 중력권 → 달 궤도
  const addMoon = () => { if (ctx().moon && !hop) { add('soi', 'orbit', '달 중력권 진입', () => rk.lunar.soi); add('loi', 'burn', '달 궤도 진입', () => rk.lunar.orbit); } };
  const addTli = () => { if (ctx().moon && !hop && !out.some(s => s.key === 'tli')) add('tli', 'burn', '달로 출발', () => rk.lunar.tli); };
  const addOrbit = () => { if (!orbit) { orbit = true; add('orbit', 'orbit', '궤도 진입', () => rk.orbited); } };
  add('ready', 'ready', '발사 준비', () => rk.ignited || rk.lifted);
  if (rk.balloon === 'ready') {
    add('rise', 'balloon', '풍선 상승', () => rk.balloon !== 'ready' && rk.balloon !== 'rising');
    add('ign0', 'burn', '1단 점화', () => rk.ignited);
  } else add('liftoff', 'liftoff', '발사(이륙)', () => rk.lifted);
  let fair = rk.fairing === 'on';
  const addFair = () => { if (fair) { fair = false; add('fair', 'fairing', (rk.segs.some(s => s.ids.some(id => /Les$/.test(id))) ? '탈출탑 분리' : '페어링 분리'), () => rk.fairing !== 'on'); } };
  rk.segs.forEach((s, i) => {
    const name = looks(s, 'et') ? '주 엔진' : looks(s, 'oms') ? '궤도 엔진' : (i + 1 + no) + '단';
    const gone = () => rk.stageNo > i, boost = s.boosters.length > 0, pw = powered(s);
    if (boost) {
      add('bburn' + i, 'burn', no && !i ? '1단 연소' : '부스터 연소', () => gone() || (rk.stageNo === i && (!boosted() || empty())), { seg: i, burn: true });
      add('bsep' + i, 'sep', no && !i ? '1단 분리' : '부스터 분리', () => gone() || (rk.stageNo === i && !boosted()));
    }
    if (pw) {
      // 마지막 엔진은 궤도에 오르면 할 일을 마친 것
      const last = !rk.segs.slice(i + 1).some(powered);
      add('burn' + i, 'burn', name + ' 연소', () => gone() || (rk.stageNo === i && !boosted() && (empty() || (s.reserve && s.meco) || !!rk.hot || (last && rk.orbited))), { seg: i, burn: true });
    }
    // 페어링(탈출탑)은 윗단이 타는 동안 떨어짐. 떨어지면 막대에서 '연소' 아래로 옮겨 감
    if (pw && (i > 0 || seq.fair === 'boosters')) addFair();
    if (i === N - 1) return;
    const nx = rk.segs[i + 1], npw = powered(nx), craft = seq.craft && i === N - 2;
    if (!npw || craft) { addFair(); addOrbit(); if (craft) addTli(); }
    const sepStep = () => add('sep' + i, isSat(nx) ? 'sat' : 'sep', isSat(nx) ? '위성 분리' : craft || !npw ? '우주선 분리' : looks(s, 'et') ? '외부 탱크 분리' : name + ' 분리', gone);
    const ignStep = () => { if (npw && !craft) add('ign' + (i + 1), 'burn', (looks(nx, 'oms') ? '궤도 엔진' : (i + 2 + no) + '단') + ' 점화', () => rk.stageNo > i + 1 || (rk.stageNo === i + 1 && rk.thrustNow > 0) || (!!rk.hot && rk.stageNo === i)); };
    if (seq.hot && npw && !craft) { ignStep(); sepStep(); } else { sepStep(); ignStep(); }
  });
  addFair(); addOrbit(); addTli(); addMoon();
  if (hop) {
    add('apex', 'orbit', '최고 높이', () => rk.ignited && rk.lifted && rk.vertSpeed < 0 && rk.alt > 200);
    if (rk.hasChute) add('chute', 'home', '낙하산 펴기', () => rk.chute === 'open');
    add('land', 'flag', '착륙', () => rk.state === 'landed');
  }
  if (ctx().iss) add('dock', 'dock', 'ISS 도킹', () => ctx().docked);
  add('end', 'flag', '임무 완료', () => false);
  // 우주선을 따로 떼는 로켓은 떼어 낸 우주선의 연소 단계를 보여 주지 않음 (궤도에서 자유롭게 씀)
  return seq.craft ? out.filter(s => s.key !== 'burn' + (N - 1)) : out;
}

// 달 착륙과 지구 귀환은 새 단계 목록으로 바꿔 보여 줌. L = 착륙 안내(Landing)
export function landingSteps(rk, L) {
  const after = p => () => L.rank > ORDER.indexOf(p), s = (key, icon, label, done) => ({ key, icon: ICONS[icon], label, done, ok: false }), lk = L.kit === 'lk';
  return [s('l0', 'orbit', '달 궤도', () => true), s('l1', 'ready', '착륙지 해돋이', after('bright'))].concat(lk ? [s('l2', 'dock', '우주 유영', after('walk'))] : [], [
    s('l3', 'sep', '착륙선 분리', () => rk.lunar.undocked), s('l4', 'burn', '하강 궤도', after('doi')), s('l5', 'burn', '동력 하강 점화', () => rk.lunar.pdi), s('l6', 'burn', '감속', after('brake')), s('l7', 'orbit', '착륙지 접근', after('approach')),
    s('l8', 'flag', '달 착륙', () => rk.lunar.landed), s('l9', 'ready', '첫발', () => rk.lunar.step), s('l10', 'flag', '달 표면 탐사', after('eva')), s('end', 'liftoff', '이륙', () => rk.lunar.ascended)]);
}
export function returnSteps(rk, L) {
  const after = p => () => L.rank > ORDER.indexOf(p), s = (key, icon, label, done) => ({ key, icon: ICONS[icon], label, done, ok: false });
  return [s('r0', 'liftoff', '달에서 이륙', () => rk.lunar.ascended), s('r1', 'orbit', '달 궤도', after('ascent')), s('r2', 'dock', '모선과 도킹', () => rk.lunar.redocked), s('r3', 'sep', '착륙선 보내기', after('xfer')), s('r4', 'burn', '지구로 출발', () => rk.lunar.tei),
    s('r5', 'sep', '기계선 분리', () => rk.lunar.entry), s('r6', 'burn', '대기권 재진입', after('entry')), s('r7', 'home', '낙하산 펴기', () => rk.chute === 'open'), s('r8', 'flag', '지구 도착', () => rk.state === 'landed'), s('end', 'flag', '임무 완료', () => false)];
}

// 화면의 진행 막대. onLog: 기록 단추를 눌렀을 때
export class ProgressBar {
  constructor(el, onLog) {
    this.el = el; this.steps = [];
    el.innerHTML = '<button class="pg-head" type="button" title="지금까지의 발사 기록과 과학 설명 보기"><b>🚀 <span class="pg-t">발사 진행 단계</span></b><em class="pg-mini"></em><i>기록</i></button><ol class="pg-list"></ol><p class="pg-note" aria-live="polite"></p>';
    this.head = el.querySelector('.pg-head'); this.list = el.querySelector('.pg-list'); this.noteEl = el.querySelector('.pg-note'); this.mini = el.querySelector('.pg-mini');
    this.head.onclick = onLog;
    const left = document.querySelector('.left-ctrl'); if (left && window.ResizeObserver) new ResizeObserver(() => this.layout()).observe(left);   // ISS·귀환 단추가 나타나면 다시 맞춤
  }
  reset(rk, ctx) { this.rk = rk; this.ctx = ctx; this.iss = ctx().iss; this.home = this.ch = false; this.title('발사 진행 단계'); this.steps = makeSteps(rk, ctx); this.note(''); this.sig = ''; this.update(); this.layout(); }
  note(text) { clearTimeout(this.timer); this.noteEl.textContent = text; this.noteEl.classList.toggle('show', !!text); if (text) this.timer = setTimeout(() => this.noteEl.classList.remove('show'), 7000); }
  title(t) { this.el.querySelector('.pg-t').textContent = t; }
  chapter(t, steps) { this.ch = true; this.title(t); this.steps = steps; this.sig = ''; this.update(); this.layout(); }
  insert(key, icon, label, done) { this.steps.splice(this.steps.length - 1, 0, { key, icon: ICONS[icon], label, done, ok: false }); this.sig = ''; }
  update() {
    const rk = this.rk; if (!rk) return;
    const c = this.ctx(), S = this.steps, end = S[S.length - 1];
    // 비행 중에 ISS를 목표로 바꾼 경우
    if (this.ch) { /* 달 착륙·귀환 */ }
    else if (c.iss && !S.some(s => s.key === 'dock')) { this.insert('dock', 'dock', 'ISS 도킹', () => this.ctx().docked); end.ok = false; this.layout(); }
    else if (!c.iss && !c.docked) { const k = S.findIndex(s => s.key === 'dock' && !s.ok); if (k >= 0) { S.splice(k, 1); this.sig = ''; this.layout(); } }
    // 궤도에서 내려오기 시작하면 귀환 단계를 덧붙임
    if (!this.ch && !this.home && !rk.onMoon && !rk.lunar.tli && rk.orbited && !rk.isSatellite && rk.state === 'flying' && (rk.gliding || rk.hasChute)) {
      const o = rk.orbit();
      if (!o.escape && o.pe < PLANET.atm * 0.9) {
        this.home = true; end.ok = false;
        const k = S.findIndex(s => s.key === 'dock' && !s.ok); if (k >= 0) S.splice(k, 1);
        this.insert('re', 'burn', '대기권 재진입', () => rk.alt < PLANET.atm * 0.5);
        if (rk.gliding) this.insert('land', 'home', '활주로 착륙', () => rk.state === 'landed');
        else { this.insert('chute', 'home', '낙하산 펴기', () => rk.chute === 'open'); this.insert('land', 'flag', '착륙', () => rk.state === 'landed'); }
        this.layout();
      }
    }
    // 끝난 단계는 차례대로 아래쪽에 쌓음 (로켓마다 순서가 달라도 막대가 끊기지 않음)
    for (let i = 0; i < S.length - 1; i++) {
      const s = S[i]; if (s.ok || !s.done()) continue;
      s.ok = true;
      const k = S.findIndex(x => !x.ok); if (k >= 0 && k < i) { S.splice(i, 1); S.splice(k, 0, s); }
    }
    if (S.slice(0, -1).every(s => s.ok)) end.ok = true;
    const cur = S.findIndex(s => !s.ok), bad = rk.state === 'crashed' || !!(rk.deployedSat && !rk.deployedSat.ok), at = cur < 0 ? null : S[cur];
    const coast = at && at.burn && rk.stageNo === at.seg && rk.lifted && !bad && rk.thrustNow <= 0;
    const sig = S.map(s => s.key + (s.ok ? 1 : 0)).join() + bad + coast;
    if (sig === this.sig) return;
    this.sig = sig;
    const text = s => s === at && coast ? '관성 비행' : s.label;
    this.list.innerHTML = S.map((s, i) => '<li class="' + (s.ok ? 'ok' : i === cur ? (bad ? 'cur bad' : 'cur') : '') + '"' + (i === cur ? ' aria-current="step"' : '') + '><span class="pg-dot">' + (s.ok ? '✓' : i === cur && bad ? '✕' : '') + '</span>' + s.icon + '<span class="pg-l">' + text(s) + '</span></li>').reverse().join('');
    this.mini.textContent = (at ? text(at) : '임무 완료') + ' ' + S.filter(s => s.ok).length + '/' + S.length;
  }
  // 위 표시줄과 왼쪽 조종 장치 사이의 빈 높이에 맞춤. 너무 낮으면 지금 단계만 한 줄로
  layout() {
    const left = document.querySelector('.left-ctrl'); if (!left || !this.steps.length) return;
    const room = left.getBoundingClientRect().top - this.el.getBoundingClientRect().top - 8; if (!left.offsetHeight) return;
    const row = Math.min(30, Math.floor((room - 40) / this.steps.length)), mini = row < 17;
    this.el.classList.toggle('mini', mini); this.el.classList.toggle('tight', !mini && row < 23);
    this.el.style.setProperty('--row', Math.max(17, row) + 'px');
  }
}
