// 실제 로켓 8종의 전용 겉모습. 치수 비율과 도색은 실물을 따르고, 힘·무게는 parts.js가 정한다.
// 각 함수는 부품 하나를 g에 그린다. 원점 = 부품 아래 가운데, 방향각 0 = +z
import * as THREE from './vendor/three.module.min.js';
import { drawFlag } from './flags.js';

const { PARTS } = window.Parts, PI = Math.PI;

export function makeSkins(K) {
  const { cyl, bell, ogive, mat, S, paint, strut, gridMat, realUv, frostUv } = K;
  const col = (c, kind = 'body') => paint({ body: c, accent: '#141518' })[kind];
  const steel = (kind = 'body') => paint({ body: '#c9ced4', accent: '#18191b', finish: 'steel' })[kind];
  const memo = {}, once = (k, f) => memo[k] || (memo[k] = f());
  const tile = () => once('tile', () => S({ color: 0x191a1d, roughness: 0.8, metalness: 0.05 }));
  const foam = () => once('foam', () => S({ color: 0xb9622b, map: K.hullColor(), roughness: 1, bumpMap: K.wear(), bumpScale: 1.4 }));
  const foamDark = () => once('foamDark', () => S({ color: 0x9c4f22, roughness: 1, bumpMap: K.wear(), bumpScale: 1.4 }));

  // ── 그리기 도우미 ──
  const wall = (g, rb, rt, h, y, seg, m) => { const w = cyl(rt, rb, h, seg, m, y, true); frostUv(w, h); g.add(w); return w; };   // 산소통 서리가 끼는 벽
  const ringAt = (g, r, h, y, seg, m) => g.add(cyl(r + 0.012, r + 0.012, h, seg, m, y));
  // 몸통 둘레의 일부만 칠하기 (흑백 무늬)
  const arc = (g, rb, rt, h, y, a, len, seg, m) => {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(rt + 0.012, rb + 0.012, h, Math.max(4, Math.round(seg * len / (2 * PI))), 1, true, a - len / 2, len), typeof m === 'string' ? mat(m) : m);
    o.position.y = y + h / 2; g.add(o); return o;
  };
  const checks = (g, rb, rt, h, y, n, off, seg, m) => { for (let k = 0; k < n; k++) arc(g, rb, rt, h, y, off + k / n * 2 * PI, PI / n, seg, m); };
  const lathe = (g, pts, seg, m, y = 0) => {
    const R = Math.max(...pts.map(p => p[0])), H = Math.max(...pts.map(p => p[1])) - Math.min(...pts.map(p => p[1]));
    const o = new THREE.Mesh(realUv(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(Math.max(0.0001, p[0]), p[1])), seg), R, H), typeof m === 'string' ? mat(m) : m);
    o.position.y = y; g.add(o); return o;
  };
  // 둥근 앞머리: 아래 굵기 r, 위 끝 굵기 tip, 배부른 정도 k
  const nosePts = (r, h, tip = 0, k = 0.62, n = 16) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [tip + (r - tip) * Math.pow(1 - Math.pow(t, 1.75), k), h * t]; });
  const box = (g, w, h, d, x, y, z, a, m) => {   // a 방향 바깥쪽 z 위치에 붙는 상자
    const p = new THREE.Group(); p.rotation.y = a; const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof m === 'string' ? mat(m) : m); o.position.set(x, y, z); p.add(o); g.add(p); return o;
  };
  const bells = (g, noz, rTop, rBot, h, y, seg) => { const s = Math.max(10, noz.length > 5 ? seg >> 1 : seg); for (const [x, z] of noz) { const b = bell(rTop, rBot, h, s, y); b.position.x = x; b.position.z = z; g.add(b); } };
  const dome = (g, r, y, seg, up, m) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, seg, 8, 0, 2 * PI, 0, PI / 2), typeof m === 'string' ? mat(m) : m); o.scale.y = (up ? 1 : -1) * 0.38; o.position.y = y; if (!up) { o.scale.y = 0.38; o.rotation.x = PI; } g.add(o); };
  // 단 사이 덮개: 윗단 엔진을 감싸고, 분리되면 아랫단에 남음
  const shell = (g, rb, rt, h, seg, m) => {
    g.add(cyl(rt, rb, h, seg, m, 0, true));
    const inn = cyl(rt * 0.985, rb * 0.985, h, seg, 'nozzleIn', 0, true); g.add(inn);
    dome(g, rb * 0.96, 0.01, seg, true, 'steel');
  };
  const cache = {};
  function decal(key, w, h, draw) {
    return cache[key] || (cache[key] = (() => {
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      return new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
    })());
  }
  const stick = (g, r, y, w, h, a, m) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.02, r + 0.02, h, 10, 1, true, a - w / r / 2, w / r), m); o.position.y = y; o.userData.decal = 1; g.add(o); };
  // 세로로 쌓은 글자
  const text = (g, str, r, y, h, a, color) => {
    const ch = [...str], W = 128, H = 128 * ch.length;
    stick(g, r, y, h / ch.length, h, a, decal('t' + str + color, W, H, c => { c.fillStyle = color; c.font = '800 112px "Pretendard","Malgun Gothic","Arial",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; ch.forEach((s, i) => c.fillText(s, W / 2, 128 * (i + 0.53))); }));
  };
  const flag = (g, id, r, y, w, a) => { if (id && id !== 'NONE') stick(g, r, y, w, w * 0.64, a, decal('f' + id, 256, 164, (c, W, H) => drawFlag(c, id, 0, 0, W, H))); };
  const both = f => { f(0.35); f(0.35 + PI); };   // 앞뒤 양쪽에 붙이기

  // 누리호용: 이음매 선, 세로 보강대, 가로 글자, 은회색 엔진
  const NU = 0.35, seamM = () => once('seam', () => S({ color: 0x7d828a, roughness: 0.7, metalness: 0.1 }));
  const seam = (g, R, y, seg) => g.add(cyl(R + 0.006, R + 0.006, 0.025, seg, seamM(), y));
  const ribs = (g, rb, rt, h, y, n, m) => { const t = -Math.atan((rb - rt) / h); for (let k = 0; k < n; k++) box(g, 0.03, h * 0.97, 0.035, 0, y + h / 2, (rb + rt) / 2 + 0.005, k / n * 2 * PI, m).rotation.x = t; };
  const textH = (g, str, r, y, w, h, a, color) => stick(g, r, y, w, h, a, decal('h' + str + color, 512, Math.round(512 * h / w), (c, W, H) => { c.fillStyle = color; c.font = '800 ' + Math.round(H * 0.86) + 'px "Pretendard","Malgun Gothic","Arial",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(str, W / 2, H * 0.54, W * 0.98); }));
  const nuEngine = (g, x, z, rt, rb, bh, top, seg) => {   // 노즐(끝에 보강 고리) + 연소실 + 터보펌프 + 배관
    const q = new THREE.Group(); q.position.set(x, 0, z); g.add(q);
    const pts = Array.from({ length: 11 }, (_, i) => { const t = i / 10; return [rt * 0.72 + (rb - rt * 0.72) * Math.pow(t, 0.72), bh * (1 - t)]; });
    lathe(q, pts, seg, 'nozzleGray'); lathe(q, pts.map(([r, y]) => [r * 0.97, y]), seg, 'nozzleIn');
    for (const [t, w] of [[0.8, 0.025], [0.99, 0.02]]) { const r = rt * 0.72 + (rb - rt * 0.72) * Math.pow(t, 0.72), o = new THREE.Mesh(new THREE.TorusGeometry(r, w * 0.7, 6, seg), mat('nozzleGray')); o.rotation.x = PI / 2; o.position.y = bh * (1 - t); q.add(o); }
    const L = top - bh; q.add(cyl(rt, rt * 0.75, L * 0.35, 14, 'darkMetal', bh)); q.add(cyl(rt * 0.95, rt, Math.max(0.02, L * 0.65), 14, 'nozzleGray', bh + L * 0.35));
    const tp = cyl(rt * 0.55, rt * 0.7, L * 0.9, 10, 'darkMetal', bh); tp.position.x = rt * 1.75; q.add(tp); const pipe = strut('steel', new THREE.Vector3(-rt * 1.3, bh * 0.75, 0), new THREE.Vector3(-rt * 1.2, top, 0), rt * 0.16); q.add(pipe);
  };

  const tankPlain = m => (g, c) => { wall(g, c.rb, c.rt, c.h, 0, c.seg, m(c)); };
  const engineIn = (rTop, rBot) => (g, c) => {   // 덮개 안에 숨어 있는 윗단 엔진: 탱크 바닥 + 터보펌프 + 노즐
    dome(g, c.rt * 0.97, c.h, c.seg, false, 'steel');
    const n = c.p.noz || [[0, 0]], bh = c.h * 0.62;
    for (const [x, z] of n) { const s = cyl(rTop * 1.5, rTop * 1.1, c.h * 0.24, 12, 'darkMetal', bh); s.position.x = x; s.position.z = z; g.add(s); }
    const t = new THREE.Mesh(new THREE.TorusGeometry(Math.min(rBot * 0.7, c.rt * 0.5), 0.035, 6, 18), mat('steel')); t.rotation.x = PI / 2; t.position.y = c.h * 0.74; g.add(t);
    bells(g, n, rTop, rBot, bh, 0, c.seg);
  };
  // 열린 격자 연결부
  const lattice = (g, rb, rt, h, n, m) => {
    g.add(cyl(rb, rb, 0.08, 32, m, 0, false)); const top = new THREE.Mesh(new THREE.TorusGeometry(rt * 0.985, 0.045, 6, 32), mat('darkMetal')); top.rotation.x = PI / 2; top.position.y = h - 0.04; g.add(top);
    for (let k = 0; k < n; k++) for (const s of [-1, 1]) {
      const a = k / n * 2 * PI, b = a + s * PI / n;
      g.add(strut('darkMetal', new THREE.Vector3(Math.cos(a) * rb * 0.97, 0.06, Math.sin(a) * rb * 0.97), new THREE.Vector3(Math.cos(b) * rt * 0.97, h - 0.06, Math.sin(b) * rt * 0.97), 0.035));
    }
  };
  const none = () => {};
  const sweptFin = (b, RA, pts, t, m, y = 0) => {
    const sh = new THREE.Shape(); pts.forEach(([x, yy], i) => i ? sh.lineTo(x, yy) : sh.moveTo(x, yy)); sh.closePath();
    const f = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 }), typeof m === 'string' ? mat(m) : m);
    f.position.set(-t / 2, y, RA - 0.03); f.rotation.y = -PI / 2; b.add(f);
  };
  // 비상 탈출 타워 (바닥 y, 전체 높이 h)
  const escape = (g, y, h, r, seg, m, red) => {
    const top = y + h, tw = h * 0.34;
    for (let k = 0; k < 4; k++) {
      const a = k * PI / 2 + PI / 4, a2 = a + PI / 2, p = (q, rr, yy) => new THREE.Vector3(Math.cos(q) * rr, yy, Math.sin(q) * rr);
      g.add(strut('steel', p(a, r * 1.5, y), p(a, r * 0.8, y + tw), 0.022));
      g.add(strut('steel', p(a, r * 1.5, y), p(a2, r * 1.12, y + tw * 0.55), 0.014)); g.add(strut('steel', p(a, r * 1.12, y + tw * 0.55), p(a2, r * 0.8, y + tw), 0.014));
      const nz = cyl(r * 0.18, r * 0.4, 0.2, 8, 'darkMetal', -0.1); nz.position.set(Math.cos(a) * r * 1.05, y + tw + 0.04, Math.sin(a) * r * 1.05); nz.rotation.set(Math.sin(a) * -0.5, 0, Math.cos(a) * 0.5); g.add(nz);
    }
    g.add(cyl(r, r, h * 0.42, seg, m, y + tw)); if (red) ringAt(g, r, h * 0.05, y + tw + h * 0.3, seg, red);
    lathe(g, [[r, 0], [r * 0.62, h * 0.06], [r * 0.55, h * 0.15], [r * 0.3, h * 0.2], [0, h * 0.24]], seg, m, top - h * 0.24);
  };

  // ── 팰컨 1단 공통 (코어 / 측면 코어) ──
  const falconLeg = (b, R) => {
    const pv = new THREE.Group(); pv.position.set(0, 0.62, R + 0.05); pv.userData.leg = 1; pv.userData.open = 1.76; b.add(pv);
    const L = 3.3, sh = new THREE.Shape(); sh.moveTo(-0.36, 0); sh.lineTo(0.36, 0); sh.lineTo(0.2, L * 0.72); sh.lineTo(0.1, L); sh.lineTo(-0.1, L); sh.lineTo(-0.2, L * 0.72); sh.closePath();
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.03, bevelSegments: 1 }), mat('black')); m.position.z = -0.03; pv.add(m);
    const st = strut('darkMetal', new THREE.Vector3(0, 2.7, R), new THREE.Vector3(0, 0.25, R + 2.5), 0.06); st.userData.legStrut = 1; st.visible = false; b.add(st);
  };
  const gridFin = (b, y, RA, w, h, open) => {
    const f = new THREE.Group(); f.position.set(0, y, RA + 0.05);
    for (const z of [-0.035, 0.035]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), gridMat()); p.position.set(0, 0, z); f.add(p); }
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.04, h, 0.1), mat('darkMetal')); e.position.x = s * w / 2; f.add(e); const t = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, 0.1), mat('darkMetal')); t.position.y = s * h / 2; f.add(t); }
    if (open) { f.rotation.x = PI / 2; f.position.z = RA + h / 2 + 0.12; } else f.userData.grid = RA + 0.05;
    const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.26), mat('darkMetal')); hinge.position.set(0, y, RA); b.add(hinge, f);
  };
  const octaweb = (g, R, h, noz, seg) => {
    g.add(cyl(R, R, h - 0.42, seg, 'black', 0.42)); g.add(cyl(R * 0.98, R * 0.9, 0.06, seg, 'darkMetal', 0.38));
    bells(g, noz, 0.07, 0.19, 0.5, 0, seg);
  };
  const falconTank = (g, R, h, seg, P) => {
    wall(g, R, R, h, 0, seg, P.tank);
    box(g, 0.12, h * 0.98, 0.07, 0, h * 0.5, R + 0.02, PI * 0.75, P.plain);     // 배선 덮개
    ringAt(g, R, 0.05, h * 0.42, seg, col('#c9ccd0'));
  };

  // ── 우주왕복선 궤도선 ──
  // 단면을 이어 붙인 동체. [높이, 중심 x, 반폭 z, 등쪽(+x), 배쪽(-x), 각진 정도]
  function loft(secs, n, mats, black) {
    const pos = [], uv = [], idx = [[], []];
    secs.forEach(([y, cx, hz, up, dn, e], j) => { for (let i = 0; i <= n; i++) {
      const t = i / n * 2 * PI, c = Math.cos(t), s = Math.sin(t), q = 2 / e;
      pos.push(cx + (c >= 0 ? up : dn) * Math.sign(c) * Math.abs(c) ** q, y, hz * Math.sign(s) * Math.abs(s) ** q); uv.push(i / n * 3, y / 1.2);
    } });
    for (let j = 0; j < secs.length - 1; j++) for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; idx[black(i / n * 2 * PI + PI / n, (secs[j][0] + secs[j + 1][0]) / 2) ? 1 : 0].push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex([...idx[0], ...idx[1]]); geo.addGroup(0, idx[0].length, 0); geo.addGroup(idx[0].length, idx[1].length, 1); geo.computeVertexNormals();
    // 이음매(처음과 끝)의 법선을 맞춤
    const N = geo.attributes.normal; for (let j = 0; j < secs.length; j++) { const a = j * (n + 1), b = a + n, v = new THREE.Vector3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); }
    return new THREE.Mesh(geo, mats);
  }
  function orbiter(g, h, seg, SSME, OMS) {
    const white = mat('white'), black = tile(), n = Math.max(16, seg);
    const body = loft([[0, 0, 0.01, 0.01, 0.01, 2], [0.02, 0, 0.56, 0.56, 0.5, 3.2], [0.8, 0, 0.55, 0.54, 0.52, 3.4], [h - 2.5, 0, 0.52, 0.52, 0.52, 3.4], [h - 1.9, 0, 0.51, 0.53, 0.52, 3], [h - 1.45, 0, 0.48, 0.47, 0.5, 2.6], [h - 1.1, -0.03, 0.44, 0.34, 0.46, 2.3], [h - 0.7, -0.08, 0.36, 0.26, 0.38, 2.1], [h - 0.35, -0.12, 0.25, 0.19, 0.28, 2], [h - 0.1, -0.15, 0.13, 0.11, 0.15, 2], [h, -0.16, 0.002, 0.002, 0.002, 2]],
      n, [white, black], (t, y) => Math.cos(t) < -0.34 || y > h - 0.4 || y < 0.02);
    g.add(body);
    for (const s of [-1, 1]) {
      // 이중 삼각 날개: 앞전은 회색 탄소 복합재, 아랫면은 검은 타일
      const pts = [[0.4, 0.25], [2.36, 0.4], [2.4, 1.1], [1.15, 2.55], [0.56, 5.0], [0.4, 5.0]];
      const mk = k => { const sh = new THREE.Shape(); pts.forEach(([z, y], i) => { const q = z * s; i ? sh.lineTo(q, y + k) : sh.moveTo(q, y + k); }); sh.closePath(); return sh; };
      const top = new THREE.Mesh(new THREE.ExtrudeGeometry(mk(0), { depth: 0.09, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }), white); top.rotation.y = -PI / 2; top.position.x = -0.34; g.add(top);
      const bot = new THREE.Mesh(new THREE.ExtrudeGeometry(mk(0.01), { depth: 0.04, bevelEnabled: true, bevelSize: 0.045, bevelThickness: 0.02, bevelSegments: 1 }), black); bot.rotation.y = -PI / 2; bot.position.x = -0.45; g.add(bot);
      const hingeL = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.03, 1.75), mat('darkMetal')); hingeL.position.set(-0.305, 0.82, s * 1.45); g.add(hingeL);   // 조종면 틈
      // 궤도 조종 엔진 포드
      const pod = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), white); pod.scale.set(0.24, 0.85, 0.22); pod.position.set(0.42, 0.72, s * 0.36); g.add(pod);
      // 화물칸 문 이음매와 옆구리 국기
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.27), decal('fUS', 256, 164, (c, W, H) => drawFlag(c, 'US', 0, 0, W, H))); f.position.set(0.12, h * 0.42, s * 0.552); f.rotation.set(0, s > 0 ? 0 : PI, PI / 2); g.add(f);
      const sw = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.13, 0.1), mat('glass')); sw.position.set(0.34, h - 1.28, s * 0.37); sw.rotation.y = -s * 0.75; g.add(sw);
    }
    { const sh = new THREE.Shape(); sh.moveTo(0.5, 0.42); sh.lineTo(1.62, 0.02); sh.lineTo(1.98, 0.26); sh.lineTo(1.0, 1.72); sh.lineTo(0.5, 2.35); sh.closePath();
      const t = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.03, bevelSegments: 2 }), white); t.position.z = -0.035; g.add(t);
      const r = strut('darkMetal', new THREE.Vector3(0.62, 0.78, 0), new THREE.Vector3(1.8, 0.36, 0), 0.055); g.add(r); }
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.02, h - 3.3, 0.025), mat('darkMetal')); seam.position.set(0.53, 0.95 + (h - 3.3) / 2, 0); g.add(seam);
    for (let k = 0; k <= 4; k++) { const y = 0.95 + (h - 3.3) * k / 4, r = new THREE.Mesh(new THREE.TorusGeometry(0.545, 0.008, 4, 20, PI * 0.8), mat('darkMetal')); r.rotation.set(PI / 2, 0, -PI * 0.4); r.position.y = y; r.scale.set(0.96, 0.98, 1); g.add(r); }
    for (const z of [-0.23, -0.08, 0.08, 0.23]) { const w = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.17, 0.125), mat('glass')); w.position.set(0.375 - Math.abs(z) * 0.18, h - 1.22, z); w.rotation.z = -0.36; g.add(w); }
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 1.0), black); flap.position.set(-0.46, -0.16, 0); g.add(flap);
    for (const [x, z] of SSME) { const b = bell(0.09, 0.235, 0.6, Math.max(12, seg >> 1), -0.55); b.position.x = x; b.position.z = z; g.add(b); }
    for (const [x, z] of OMS) { const b = bell(0.05, 0.11, 0.28, 10, -0.05); b.position.x = x; b.position.z = z; g.add(b); }
  }

  const SS_YAW = 1.7;   // 타일 면과 금속 면이 함께 보이는 방향
  const SAT_BLACK = 'black', GREEN = '#666b5b', GREEN2 = '#565b4c', OR = '#d9682a', LG = '#e4e6e3', DG = '#575c5c';
  const skins = {
    none,
    // ═══ 누리호 ═══ 「누리호 2차 발사 프레스킷」(과학기술정보통신부·한국항공우주연구원, 2022.6) 4~5쪽 도면을 따름
    // 실물 1 m = 0.6. 페어링 7.0 · 3단 3.5 · 2단 13.6 · 1단 21.6 · 노즐 1.5 m, 지름 3.5 → 2.6 m
    nuFair(g, c) {
      const R = c.p.fr, H = c.h + c.below, y0 = -c.below, n = H * 0.353;
      g.add(cyl(R, R, H - n, c.seg, c.P.body, y0)); lathe(g, [[1, 0], [0.96, 0.12], [0.87, 0.28], [0.74, 0.46], [0.59, 0.64], [0.44, 0.8], [0.34, 0.9], [0.27, 0.955], [0.15, 0.99], [0, 1]].map(([r, y]) => [r * R, y * n]), c.seg, c.P.plain, y0 + H - n);
      seam(g, R, y0, c.seg); for (const q of [PI / 2, -PI / 2]) arc(g, R, R, H - n, y0, NU + q, 0.018, 64, seamM());   // 두 쪽으로 갈라지는 선
      for (let k = 0; k < 8; k++) box(g, 0.05, 0.05, 0.02, 0, y0 + 0.12, R, NU + k * PI / 4 + 0.2, 'darkMetal');
    },
    nuD4(g, c) { g.add(cyl(c.rb, c.rb, c.h, c.seg, c.P.body, 0)); for (let k = 0; k < 16; k++) box(g, 0.04, 0.04, 0.02, 0, c.h * 0.4, c.rb, k * PI / 8, 'darkMetal'); },
    nuS3(g, c) {   // 산화제탱크를 감싼 흰 외피. 연료탱크와 엔진은 연결부 안에 들어 있음
      const R = c.rb; wall(g, R, R, c.h, 0, c.seg, c.P.tank); seam(g, R, 0, c.seg);
      box(g, 0.17, 0.2, 0.12, 0, c.h * 0.36, R + 0.03, NU + 0.6, c.P.plain); box(g, 0.05, c.h, 0.04, 0, c.h / 2, R + 0.01, NU - PI / 2, c.P.plain);
      for (let k = 0; k < 10; k++) box(g, 0.07, 0.035, 0.02, 0, c.h * 0.9, R, k * PI / 5, 'darkMetal');
    },
    nuE3(g, c) {
      const h = c.h; g.add(cyl(0.56, 0.56, h * 0.34, c.seg, 'steel', h * 0.6)); dome(g, 0.56, h * 0.6, c.seg, false, 'steel');
      for (let k = 0; k < 8; k++) { const q = k * PI / 4, r = q + PI / 8; g.add(strut('steel', new THREE.Vector3(Math.cos(q) * 0.55, h * 0.93, Math.sin(q) * 0.55), new THREE.Vector3(Math.cos(r) * c.rt * 0.95, h, Math.sin(r) * c.rt * 0.95), 0.02)); }
      nuEngine(g, 0, 0, 0.06, 0.3, h * 0.36, h * 0.6, c.seg);
    },
    nuD3(g, c) {
      const R = c.rb, H = c.h + c.p.shell; shell(g, R, R, H, c.seg, c.P.body); seam(g, R, 0, c.seg);
      box(g, 0.05, H, 0.04, 0, H / 2, R + 0.01, NU - PI / 2, c.P.plain); for (let k = 0; k < 8; k++) box(g, 0.04, 0.06, 0.02, 0, 0.1, R, k * PI / 4 + 0.3, 'darkMetal');
    },
    nuS2(g, c) {
      const R = c.rb, h = c.h, f = h * 0.28;   // f = 연료탱크와 산화제탱크의 경계
      wall(g, R, R, h, 0, c.seg, c.P.tank); seam(g, R, 0, c.seg); seam(g, R, f, c.seg);
      both(q => { const id = c.opt.flag; if (id && id !== 'NONE') stick(g, R, f * 0.56, 1.14, 0.78, q, decal('nuf' + id, 384, 262, (x, W, H) => { x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); drawFlag(x, id, 6, 4, W - 12, H - 8); x.strokeStyle = '#3a3d44'; x.lineWidth = 5; x.strokeRect(3, 3, W - 6, H - 6); })); if (id === 'KR') textH(g, 'KOREA', R, f * 0.115, 0.62, 0.17, q, '#1b1d22'); });
      box(g, 0.05, h, 0.04, 0, h / 2, R + 0.01, NU - PI / 2, c.P.plain);
    },
    nuE2(g, c) {   // 2단 뒤치마(아래로 넓어짐)와 75톤급 엔진
      const y = c.p.bell, H = c.h - y, r0 = c.p.skirt, r1 = c.rt, band = H * 0.2;
      g.add(cyl(r1, r1, band, c.seg, c.P.body, c.h - band)); ribs(g, r1, r1, band, c.h - band, 40, c.P.plain); seam(g, r1, c.h - band, c.seg);
      g.add(cyl(r1, r0, H - band, c.seg, c.P.body, y)); g.add(cyl(r0 * 0.96, r0 * 0.96, 0.04, c.seg, 'darkMetal', y + 0.02));
      const m = (r0 + r1) / 2; for (let k = 0; k < 4; k++) { box(g, 0.13, 0.27, 0.15, 0, y + (H - band) * 0.55, m + 0.05, NU + k * PI / 2, c.P.plain); box(g, 0.16, 0.2, 0.15, 0.22, y + (H - band) * 0.5, m + 0.05, NU + k * PI / 2, c.P.plain); box(g, 0.05, 0.12, 0.03, 0.22, y + (H - band) * 0.5, m + 0.13, NU + k * PI / 2, 'darkMetal'); }
      nuEngine(g, 0, 0, 0.13, 0.5, y * 0.62, y + 0.05, c.seg);
    },
    nuD2(g, c) {   // 세로 보강대가 있는 원통 + 원뿔 연결부
      const H = c.h + c.p.shell, z = H * 0.45, R = c.rb, r = c.rt;
      g.add(cyl(R, R, z, c.seg, c.P.body, 0)); g.add(cyl(r, R, H - z, c.seg, c.P.body, z, true)); g.add(cyl(r * 0.985, R * 0.985, H - z, c.seg, 'nozzleIn', z, true)); dome(g, R * 0.94, z, c.seg, true, 'steel');
      ribs(g, R, R, z, 0, 56, c.P.plain); ribs(g, R, r, H - z, z, 56, c.P.plain); seam(g, R, 0, c.seg); seam(g, R, z, c.seg); seam(g, r, H - 0.03, c.seg);
    },
    nuS1(g, c) {
      const R = c.rb, h = c.h, y1 = h * 0.318, y2 = h * 0.41, M = c.P.plain;   // 연료탱크 / 탱크 사이 연결부 / 산화제탱크
      wall(g, R, R, h, 0, c.seg, c.P.tank); seam(g, R, 0, c.seg); seam(g, R, y1, c.seg); seam(g, R, y2, c.seg); ribs(g, R, R, y2 - y1, y1, 56, M);
      both(q => { text(g, '대한민국', R, h * 0.705, 3.12, q, '#23262e'); textH(g, '과학기술정보통신부', R, y1 * 0.72, 1.15, 0.15, q, '#23262e'); textH(g, 'KARI', R, y1 * 0.14, 0.8, 0.27, q, '#23262e'); });
      for (const q of [0.71, -0.71, PI - 0.71, PI + 0.71]) {   // 연료탱크 옆을 지나는 산화제 배관 덮개 4줄
        const p = new THREE.Group(); p.rotation.y = NU + q; g.add(p); const L = y1 + 0.34, t = cyl(0.085, 0.085, L, 12, M, -0.02); t.position.z = R + 0.05; p.add(t);
        for (const [yy, up] of [[L - 0.02, 1], [-0.02, -1]]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 8), M); e.position.set(0, yy, R + 0.05); e.scale.y = 1.6; p.add(e); const j = strut('steel', new THREE.Vector3(0, yy, R + 0.05), new THREE.Vector3(0, yy + up * 0.02, R - 0.1), 0.07); p.add(j); }
      }
      const ym = (y1 + y2) / 2 + 0.05; for (let k = 0; k < 4; k++) { const q = NU + PI / 2 * k; for (const x of [-0.12, 0.13]) { box(g, 0.14, 0.32, 0.17, x, ym, R + 0.06, q, M); box(g, 0.08, 0.07, 0.03, x, ym - 0.1, R + 0.15, q, 'darkMetal'); } }   // 단 분리용 역추진 모터 덮개
      box(g, 0.09, h - y2, 0.07, 0, (h + y2) / 2, R + 0.02, NU - PI / 2, M);
    },
    nuE1(g, c) {   // 뒤치마(보강대), 회색 바닥판, 75톤급 엔진 4기, 터빈 배기구 4개
      const R = c.rb, y = 0.9, H = c.h - y, up = H * 0.42;
      g.add(cyl(R, R, H, c.seg, c.P.body, y)); ribs(g, R, R, H - 0.06, y + 0.06, 56, c.P.plain); seam(g, R, y + H - up, c.seg); seam(g, R, y, c.seg);
      const base = once('nuBase', () => S({ color: 0xb4b8bd, roughness: 0.7, metalness: 0.05 })); g.add(cyl(R * 0.995, R * 0.99, 0.04, c.seg, base, y - 0.03));
      for (const [x, z] of c.p.noz) { const o = cyl(0.27, 0.27, 0.02, 20, 'nozzleIn', y - 0.045); o.position.x = x; o.position.z = z; const k = cyl(0.27, 0.27, 0.02, 20, 'black', y - 0.045); k.position.x = x; k.position.z = z; g.add(k); nuEngine(g, x, z, 0.1, 0.335, 0.56, y + 0.02, Math.max(12, c.seg)); }
      for (let k = 0; k < 4; k++) { const q = NU + PI / 4 + k * PI / 2, b = cyl(0.07, 0.085, 0.2, 14, 'steel', y - 0.2); b.position.x = Math.sin(q) * 0.82; b.position.z = Math.cos(q) * 0.82; g.add(b); }
      for (let k = 0; k < 4; k++) box(g, 0.14, 0.2, 0.1, 0, y + H - up * 0.7, R + 0.03, NU + PI / 4 + k * PI / 2, c.P.plain);
    },

    // ═══ 소유즈 ═══ 원뿔 부스터 4개가 가운데 단에 기대고, 3단은 회색·흰색·주황 띠
    soLes(g, c) {
      const R = c.p.fr, y0 = -c.below, H = c.below;
      lathe(g, [[R * 0.93, 0], [R, 0.25], [R, H * 0.62], [R * 0.86, H * 0.8], [R * 0.72, H * 1.0], [R * 0.5, H + 0.42], [0.2, H + 0.7]], c.seg, col(LG), y0);
      ringAt(g, R, 0.3, y0 + H * 0.34, c.seg, col('#8d9391')); ringAt(g, R, 0.08, y0 + H * 0.6, c.seg, col(OR));
      for (let k = 0; k < 4; k++) box(g, 0.42, 0.62, 0.06, 0, y0 + H * 0.45, R + 0.02, k * PI / 2 + PI / 4, col('#aab0ad'));    // 접힌 격자 안정판
      both(a => stick(g, R, y0 + H * 0.5 + 0.03, 0.34, 0.22, a + 0.4, decal('ru', 96, 64, x => { ['#fff', '#1c3f94', '#d52b1e'].forEach((q, i) => { x.fillStyle = q; x.fillRect(0, i * 22, 96, 22); }); })));
      escape(g, 0.6, c.h - 0.6, 0.15, c.seg, col(LG), col(OR));
    },
    soD3(g, c) { g.add(cyl(c.rt, c.rb, c.h, c.seg, 'darkMetal', 0)); },
    soS3(g, c) { const R = c.rb, h = c.h; wall(g, R, R, h, 0, c.seg, col(LG, 'tank')); arc(g, R, R, h * 0.4, h * 0.6, 0, 2 * PI, c.seg, col(DG)); arc(g, R, R, h * 0.2, 0, 0, 2 * PI, c.seg, col(OR)); ringAt(g, R, 0.05, h * 0.58, c.seg, 'darkMetal'); },
    soE3(g, c) { const R = c.rb; g.add(cyl(R, R, c.h * 0.75, c.seg, col(OR), c.h * 0.25, true)); g.add(cyl(R * 0.98, R * 0.98, 0.05, c.seg, 'darkMetal', c.h * 0.55)); bells(g, c.p.noz, 0.07, 0.2, c.h * 0.55, 0, c.seg); },
    soD2(g, c) { lattice(g, c.rb, c.rt, c.h, 12, 'darkMetal'); dome(g, c.rb * 0.9, 0.05, c.seg, true, 'steel'); },
    soS2(g, c) {
      // 가운데 단: 아래는 가늘고 부스터 머리가 닿는 곳 위에서 굵어짐
      const h = c.h, a = c.rb, b = c.rt * 1.11, m = col(LG, 'tank');
      wall(g, a, a, h * 0.56, 0, c.seg, col(LG)); g.add(cyl(b, a, h * 0.16, c.seg, col(LG), h * 0.56, true)); wall(g, b, c.rt, h * 0.28, h * 0.72, c.seg, m);
      ringAt(g, b, 0.07, h * 0.72, c.seg, col('#8d9391')); arc(g, c.rt * 1.02, c.rt, h * 0.05, h * 0.95, 0, 2 * PI, c.seg, col(DG)); ringAt(g, a, 0.06, h * 0.3, c.seg, 'darkMetal');
    },
    soE2(g, c) { const R = c.rb; g.add(cyl(R, R * 1.02, c.h - 0.45, c.seg, col(DG), 0.45)); bells(g, c.p.noz, 0.08, 0.2, 0.55, 0, c.seg); for (let k = 0; k < 4; k++) { const v = bell(0.03, 0.08, 0.26, 10, 0.2); v.position.x = Math.cos(k * PI / 2) * R * 0.9; v.position.z = Math.sin(k * PI / 2) * R * 0.9; g.add(v); } },
    soB(g0, c) {
      const g = new THREE.Group(); g.rotation.x = c.p.tilt; g0.add(g);
      const R = c.p.r, h = c.h, at = t => R * (1 - 0.8 * Math.pow(t, 1.18)), band = (t0, t1, m) => { const pts = []; for (let i = 0; i <= 8; i++) { const t = t0 + (t1 - t0) * i / 8; pts.push([at(t), 0.45 + (h - 0.45) * t]); } lathe(g, pts, c.seg, m); };
      band(0, 0.07, col(OR)); band(0.07, 0.3, col(DG)); band(0.3, 0.88, col(LG)); band(0.88, 1, col('#a9aeab')); lathe(g, [[at(1), 0], [at(1) * 0.7, 0.12], [0, 0.2]], c.seg, col('#a9aeab'), h);
      for (const t of [0.3, 0.52, 0.7]) ringAt(g, at(t), 0.04, 0.45 + (h - 0.45) * t, c.seg, 'darkMetal');
      g.add(cyl(R * 0.96, R * 0.9, 0.08, c.seg, 'darkMetal', 0.4)); bells(g, c.p.noz, 0.08, 0.24, 0.6, -0.1, c.seg);
      sweptFin(g, R, [[0, 0.5], [0.42, 0.42], [0.42, 0.8], [0, 1.5]], 0.05, col(DG));
      for (const x of [-0.16, 0.16]) { const v = bell(0.03, 0.08, 0.26, 8, 0.12); v.position.x = x * 2; v.position.z = R * 0.92; g.add(v); }
    },

    // ═══ 새턴 5 ═══ 흰 바탕에 자세 확인용 검은 무늬
    saLes(g, c) {
      const R = 0.6; lathe(g, [[R, 0], [R * 0.98, 0.1], [0.2, c.below - 0.08], [0.16, c.below]], c.seg, c.P.plain, -c.below);   // 캡슐을 덮는 보호 덮개
      escape(g, -0.02, c.h, 0.125, c.seg, c.P.plain, null);
    },
    saChute(g, c) { g.add(cyl(0.13, 0.17, c.h, c.seg, 'steel', 0)); },
    saPod(g, c) { lathe(g, [[0.585, 0], [0.585, 0.06], [0.17, c.h]], c.seg, 'steel'); for (const a of [-0.35, 0.35, PI]) box(g, 0.13, 0.12, 0.03, 0, c.h * 0.5, 0.37, a, 'glass').rotation.x = -0.45; },
    saShield(g, c) { g.add(cyl(0.585, 0.56, c.h, c.seg, 'heat', 0)); },
    saSM(g, c) { const R = c.rb; g.add(cyl(R, R, c.h, c.seg, 'steel', 0)); g.add(cyl(R + 0.008, R + 0.008, c.h * 0.16, c.seg, c.P.plain, c.h * 0.84)); for (let k = 0; k < 4; k++) { const a = k * PI / 2 + PI / 4; box(g, 0.2, 0.34, 0.05, 0, c.h * 0.62, R + 0.02, a, c.P.plain); for (const [x, y] of [[0.1, 0], [-0.1, 0], [0, 0.12], [0, -0.12]]) box(g, 0.07, 0.07, 0.07, x, c.h * 0.62 + y, R + 0.08, a, 'darkMetal'); } },
    saEsm: engineIn(0.1, 0.34), saE3: engineIn(0.14, 0.34), saE2: engineIn(0.13, 0.32),
    saSLA(g, c) { const H = c.h + c.p.shell; shell(g, c.rb, c.rt, H, c.seg, c.P.body); for (let k = 0; k < 4; k++) { const a = k * PI / 2, y = H * 0.5; box(g, 0.02, H * 0.98, 0.02, 0, H / 2, (c.rb + c.rt) / 2 + 0.005, a, 'darkMetal').rotation.x = -Math.atan((c.rb - c.rt) / H); } for (let k = 0; k < 3; k++) arc(g, c.rb, c.rb - 0.03, 0.2, 0, 1.2 + k * 2.1, 0.9, c.seg, SAT_BLACK); },
    saS3(g, c) { const R = c.rb; wall(g, R, R, c.h, 0, c.seg, c.P.tank); checks(g, R, R, c.h * 0.16, c.h * 0.84, 2, 0.8, c.seg, SAT_BLACK); both(a => flag(g, c.opt.flag, R, c.h * 0.7, 0.5, a)); box(g, 0.16, c.h * 0.95, 0.1, 0, c.h / 2, R + 0.03, 2.4, c.P.plain); },
    saD2(g, c) { const H = c.h + c.p.shell; shell(g, c.rb, c.rt, H, c.seg, c.P.body); const m = c.rb + (c.rt - c.rb) * 0.5; checks(g, c.rb, m, H * 0.5, 0, 4, 0.35, c.seg, SAT_BLACK); checks(g, m, c.rt, H * 0.5, H * 0.5, 4, 0.35, c.seg, SAT_BLACK); },
    saS2(g, c) { const R = c.rb; wall(g, R, R, c.h, 0, c.seg, c.P.tank); both(a => text(g, 'USA', R, c.h * 0.62, 1.9, a, '#a81c22')); for (const a of [2.4, 5.3]) box(g, 0.18, c.h * 0.97, 0.1, 0, c.h / 2, R + 0.03, a, c.P.plain); ringAt(g, R, 0.08, 0, c.seg, 'darkMetal'); },
    saD1(g, c) { const H = c.h + c.p.shell, R = c.rb; shell(g, R, c.rt, H, c.seg, c.P.body); arc(g, R, R, H * 0.3, H * 0.7, 0, 2 * PI, c.seg, SAT_BLACK); for (let k = 0; k < 40; k++) box(g, 0.05, H * 0.62, 0.04, 0, H * 0.34, R + 0.01, k * PI / 20, c.P.plain); },
    saS1(g, c) {
      const R = c.rb, h = c.h; wall(g, R, R, h, 0, c.seg, c.P.tank);
      checks(g, R, R, h * 0.13, h * 0.87, 4, 0.35 + PI / 4, c.seg, SAT_BLACK);                 // 앞치마
      checks(g, R, R, h * 0.15, h * 0.42, 4, 0.35 + PI / 4, c.seg, SAT_BLACK);                 // 두 탱크 사이
      checks(g, R, R, h * 0.13, 0, 4, 0.35, c.seg, SAT_BLACK);
      for (let k = 0; k < 36; k++) box(g, 0.05, h * 0.15, 0.04, 0, h * 0.495, R + 0.005, k * PI / 18, Math.cos(4 * (k * PI / 18 - 0.35 - PI / 4)) > 0 ? 'black' : c.P.plain);
      both(a => { flag(g, c.opt.flag, R, h * 0.82, 0.95, a); text(g, 'UNITED STATES', R, h * 0.55, h * 0.4, a, '#a81c22'); });
      for (const a of [2.4, 5.3]) box(g, 0.2, h * 0.98, 0.12, 0, h / 2, R + 0.03, a, c.P.plain);
    },
    saE1(g, c) {
      const R = c.rb; g.add(cyl(R, R, c.h - 0.75, c.seg, c.P.body, 0.75)); g.add(cyl(R * 0.99, R * 0.96, 0.08, c.seg, 'darkMetal', 0.7)); checks(g, R, R, c.h - 0.75, 0.75, 4, 0.35, c.seg, SAT_BLACK);
      bells(g, c.p.noz, 0.2, 0.5, 1.15, 0, c.seg);
    },
    saFin(b, c) {   // 바깥 엔진을 감싸는 원뿔 덮개 + 날개
      const q = lathe(b, [[0.5, 0.5], [0.44, 1.0], [0.24, 2.0], [0.02, 2.75]], c.seg, c.P.plain); q.position.z = c.RA - 0.1;
      sweptFin(b, c.RA + 0.3, [[0, 0.55], [0.95, 0.4], [0.95, 0.75], [0, 1.75]], 0.07, c.P.plain);
    },

    // ═══ N1 ═══ 짙은 회녹색 원뿔 3단, 열린 격자 연결부, 흰 머리
    n1Les(g, c) {
      const R = c.p.fr, y0 = -c.below, H = c.below, w = col('#eceae2');
      lathe(g, [[R * 0.98, 0], [R, 0.1], [R, H * 0.48], [R * 0.86, H * 0.58], [R * 0.85, H], [R * 0.42, H + 0.8], [0.22, H + 1.15]], c.seg, w, y0);
      ringAt(g, R, 0.08, y0 + H * 0.24, c.seg, col('#8b8f84')); ringAt(g, R * 0.853, 0.06, y0 + H * 0.9, c.seg, col('#8b8f84'));
      escape(g, 1.05, c.h - 1.05, 0.17, c.seg, w, null);
    },
    n1D4(g, c) { g.add(cyl(c.rt, c.rb, c.h, c.seg, col(GREEN2), 0)); },
    n1S3(g, c) { wall(g, c.rb, c.rt, c.h, 0, c.seg, col(GREEN)); arc(g, c.rb + (c.rt - c.rb) * 0.6, c.rt, c.h * 0.4, c.h * 0.6, 0, 2 * PI, c.seg, col('#eceae2')); ringAt(g, c.rb, 0.07, 0, c.seg, col(GREEN2)); },
    n1E(g, c) { const R = c.rb; g.add(cyl(R, R, c.h * 0.42, c.seg, col(GREEN2), c.h * 0.58, true)); g.add(cyl(R * 0.97, R * 0.97, 0.05, c.seg, 'darkMetal', c.h * 0.6)); bells(g, c.p.noz, 0.07, 0.19, c.h * 0.66, 0, c.seg); },
    n1Truss(g, c) { lattice(g, c.rb, c.rt, c.h + c.p.shell * 0.6, 20, col(GREEN2)); dome(g, c.rb * 0.9, 0.06, c.seg, true, col(GREEN2)); },
    n1S2(g, c) {
      wall(g, c.rb, c.rt, c.h, 0, c.seg, col(GREEN)); const tl = -Math.atan((c.rb - c.rt) / c.h), at = t => c.rb + (c.rt - c.rb) * t;
      for (let k = 0; k < 8; k++) box(g, 0.11, c.h * 0.5, 0.1, 0, c.h * 0.36, at(0.36) + 0.02, k * PI / 4 + 0.2, col(GREEN2)).rotation.x = tl;
      arc(g, at(0.72), at(0.8), c.h * 0.08, c.h * 0.72, 0, 2 * PI, c.seg, col('#eceae2'));
    },
    n1S1(g, c) {
      wall(g, c.rb, c.rt, c.h, 0, c.seg, col(GREEN)); const tl = -Math.atan((c.rb - c.rt) / c.h), at = t => c.rb + (c.rt - c.rb) * t;
      for (let k = 0; k < 12; k++) { const L = k % 2 ? 0.62 : 0.46; const o = box(g, 0.2, c.h * L, 0.16, 0, c.h * L / 2 + 0.05, at(L / 2) + 0.05, k * PI / 6, col(k % 2 ? GREEN2 : '#73786a')); o.rotation.x = tl; box(g, 0.2, 0.24, 0.14, 0, c.h * L + 0.1, at(L) + 0.0, k * PI / 6, col(GREEN2)).rotation.x = tl - 0.35; }   // 추진제 배관 덮개
      arc(g, at(0.68), at(0.71), c.h * 0.03, c.h * 0.68, 0, 2 * PI, c.seg, col('#eceae2')); ringAt(g, c.rt, 0.1, c.h - 0.1, c.seg, col(GREEN2));
    },
    n1E1(g, c) { const R = c.rb; g.add(cyl(R, R * 1.05, c.h - 0.35, c.seg, col(GREEN), 0.35)); ringAt(g, R * 1.05, 0.1, 0.35, c.seg, col(GREEN2)); g.add(cyl(R * 1.02, R * 0.98, 0.06, c.seg, 'darkMetal', 0.3)); bells(g, c.p.noz, 0.06, 0.18, 0.55, -0.02, c.seg); },
    n1Fin(b, c) { gridFin(b, 0.75, c.RA + 0.02, 1.0, 0.8, true); },

    // ═══ 팰컨 9 · 팰컨 헤비 ═══ 흰 몸통, 검은 연결부, 몸통보다 굵은 페어링
    f9Fair(g, c) {
      const R = c.p.fr, H = c.h + c.below, y0 = -c.below;
      lathe(g, [[c.p.br, 0], [R, 0.42], [R, H * 0.56]], c.seg, c.P.body, y0); lathe(g, nosePts(R, H * 0.44, 0, 0.53), c.seg, c.P.plain, y0 + H * 0.56);
      for (const a of [PI / 2, -PI / 2]) arc(g, R, R, H * 0.56 - 0.42, y0 + 0.42, a, 0.025, 32, 'darkMetal'); both(a => flag(g, c.opt.flag, R, y0 + H * 0.38, 0.75, a));
    },
    f9S2(g, c) { falconTank(g, c.rb, c.h, c.seg, c.P); ringAt(g, c.rb, 0.1, 0, c.seg, 'black'); },
    f9E2: engineIn(0.12, 0.6),
    f9D(g, c) { shell(g, c.rb, c.rt, c.h + c.p.shell, c.seg, mat('black')); ringAt(g, c.rb, 0.05, c.h + c.p.shell - 0.08, c.seg, 'darkMetal'); },
    f9S1(g, c) { falconTank(g, c.rb, c.h, c.seg, c.P); both(a => flag(g, c.opt.flag, c.rb, c.h * 0.8, 0.62, a)); },
    f9E1(g, c) { octaweb(g, c.rb, c.h, c.p.noz, c.seg); },
    f9Leg(b, c) { falconLeg(b, c.RA); },
    f9Grid(b, c) { gridFin(b, c.hostH * 0.42, c.RA, 0.72, 0.9, false); },
    fhB(g, c) {
      const R = c.p.r, h = c.h, e = 0.9, body = new THREE.Group(); body.position.y = e; g.add(body);
      octaweb(g, R, e, c.p.noz, c.seg); const L = h - e - 2.9; falconTank(body, R, L, c.seg, c.P);
      g.add(cyl(R, R, 1.2, c.seg, 'black', e + L)); lathe(g, nosePts(R, 1.7, 0, 0.7), c.seg, c.P.plain, e + L + 1.2);
      for (let k = 0; k < 4; k++) { const b = new THREE.Group(); b.rotation.y = k * PI / 2 + PI / 4; g.add(b); falconLeg(b, R); gridFin(b, e + L + 0.55, R, 0.72, 0.9, false); }
    },

    // ═══ 스타십 ═══ 스테인리스 맨몸, 한쪽은 검은 내열 타일, 날개 4장
    ssTop(g, c) {
      g.rotation.y = SS_YAW;
      const R = c.rb, pts = nosePts(R, c.h, 0, 0.6); lathe(g, pts, c.seg, steel('plain'));
      const t = new THREE.Mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(Math.max(0.0001, p[0] + 0.014), p[1] * 1.003)), c.seg, -PI / 2, PI), tile()); g.add(t);
      for (const s of [-1, 1]) ssFlap(g, s, R * 0.97, c.h * 0.12, [[0, 0], [0.62, 0.12], [0.62, 0.8], [0.05, 1.75], [-0.25, 1.75]]);
      for (let k = 0; k < 6; k++) { const w = box(g, 0.13, 0.17, 0.03, 0, c.h * 0.6, R * 0.72, PI + (k - 2.5) * 0.3, 'glass'); w.rotation.x = -0.4; }
    },
    ssS2(g, c) {
      g.rotation.y = SS_YAW;
      const R = c.rb; wall(g, R, R, c.h, 0, c.seg, steel()); arc(g, R, R, c.h, 0, 0, PI, c.seg, tile()); for (let y = 0.5; y < c.h; y += 0.45) arc(g, R - 0.006, R - 0.006, 0.012, y, PI, PI, c.seg, 'darkMetal');
      for (const s of [-1, 1]) ssFlap(g, s, R * 0.98, -0.6, [[0, 0], [1.0, 0], [1.0, 1.25], [0.12, 2.6], [-0.1, 2.6]]);
    },
    ssE2(g, c) { g.rotation.y = SS_YAW; const R = c.rb; g.add(cyl(R, R, c.h, c.seg, steel(), 0, true)); g.add(cyl(R * 0.98, R * 0.98, c.h, c.seg, 'nozzleIn', 0, true)); arc(g, R, R, c.h, 0, 0, PI, c.seg, tile()); g.add(cyl(R * 0.97, R * 0.97, 0.05, c.seg, 'darkMetal', c.h * 0.92)); bells(g, c.p.noz.slice(0, 3), 0.08, 0.16, 0.6, 0.3, c.seg); bells(g, c.p.noz.slice(3), 0.1, 0.27, 0.86, 0.06, c.seg); },
    ssD(g, c) { const R = c.rb; g.add(cyl(R, R, 0.1, c.seg, steel(), 0)); g.add(cyl(R, R, 0.12, c.seg, steel(), c.h - 0.12)); g.add(cyl(R * 0.9, R * 0.9, c.h, c.seg, 'nozzleIn', 0, true)); for (let k = 0; k < 28; k++) box(g, 0.07, c.h - 0.2, 0.05, 0, c.h / 2, R - 0.03, k * PI / 14, 'steel'); dome(g, R * 0.95, 0.1, c.seg, true, 'steel'); },
    ssS1(g, c) {
      const R = c.rb; wall(g, R, R, c.h, 0, c.seg, steel()); for (let y = 0.5; y < c.h; y += 0.45) ringAt(g, R - 0.006, 0.012, y, c.seg, 'darkMetal');
      for (let k = 0; k < 4; k++) box(g, 0.34, c.h * 0.24, 0.24, 0, c.h * 0.12, R + 0.06, k * PI / 2, steel('plain'));    // 아래쪽 덮개(차인)
      for (const a of [0.55, PI + 0.55]) box(g, 0.13, c.h * 0.96, 0.08, 0, c.h / 2, R + 0.03, a, steel('plain'));
      for (const s of [0, PI]) box(g, 0.24, 0.16, 0.3, 0, c.h - 1.25, R + 0.1, s, 'darkMetal');                          // 발사탑이 붙잡는 돌기
    },
    ssE1(g, c) { const R = c.rb; g.add(cyl(R, R, c.h - 0.3, c.seg, steel(), 0.3)); g.add(cyl(R * 0.98, R * 0.95, 0.05, c.seg, 'darkMetal', 0.27)); bells(g, c.p.noz, 0.05, 0.13, 0.42, 0, c.seg); },
    ssGrid(b, c) { gridFin(b, c.hostH - 0.5, c.RA, 0.95, 0.85, true); },

    // ═══ 우주왕복선 ═══
    stsET(g, c) {
      const R = c.rb, h = c.h, n = 2.6, pts = [[R * 0.5, -0.32], [R * 0.86, -0.16], [R, 0]]; lathe(g, pts, c.seg, foamDark());
      wall(g, R, R, h - n, 0, c.seg, foam()); lathe(g, nosePts(R, n, 0.05, 0.68), c.seg, foam(), h - n); g.add(cyl(0.02, 0.07, 0.3, 10, 'steel', h - 0.04));
      arc(g, R, R, h * 0.13, h * 0.6, 0, 2 * PI, c.seg, foamDark()); for (let k = 0; k < 36; k++) box(g, 0.035, h * 0.13, 0.03, 0, h * 0.665, R + 0.01, k * PI / 18, foam());   // 두 탱크 사이 골판
      const pipe = cyl(0.065, 0.065, h * 0.62, 10, foamDark(), 0.05); pipe.position.x = R * 0.8; pipe.position.z = R * 0.66; g.add(pipe);
      for (const s of [-1, 1]) g.add(strut('steel', new THREE.Vector3(R * 0.9, 0.5, s * 0.35), new THREE.Vector3(R + 0.2, 0.35, s * 0.35), 0.05)); g.add(strut('steel', new THREE.Vector3(R * 0.97, h * 0.55, 0), new THREE.Vector3(R + 0.18, h * 0.55, 0), 0.05));
    },
    stsSRB(g, c) {
      const R = c.p.r, h = c.h, w = mat('white'); lathe(g, [[R * 1.42, 0.42], [R * 1.36, 0.6], [R, 1.35]], c.seg, w); g.add(cyl(R * 1.38, R * 1.3, 0.05, c.seg, 'darkMetal', 0.4));
      g.add(cyl(R, R, h - 2.35, c.seg, w, 1.35)); lathe(g, [[R, 0], [R * 0.8, 0.45], [R * 0.45, 0.8], [R * 0.2, 0.97], [0, 1.0]], c.seg, w, h - 1.0);
      for (const f of [0.3, 0.46, 0.62, 0.78]) ringAt(g, R, 0.05, h * f, c.seg, 'darkMetal'); ringAt(g, R, 0.12, h - 1.35, c.seg, 'black');
      g.add(bell(R * 0.5, R * 0.92, 0.62, c.seg, 0)); box(g, 0.1, h * 0.7, 0.05, 0, h * 0.5, R + 0.01, PI * 0.5, w);
    },
  };
  function ssFlap(g, s, R, y, pts) {
    const sh = new THREE.Shape(); pts.forEach(([x, yy], i) => { const q = s * (R + x); i ? sh.lineTo(q, yy) : sh.moveTo(q, yy); }); sh.closePath();
    const f = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 }), [tile(), tile()]); f.position.set(0, y, 0.0); g.add(f);
    const bk = new THREE.Mesh(new THREE.ShapeGeometry(sh), steel('plain')); bk.rotation.y = 0; bk.position.set(0, y, -0.026); bk.material = once('flapBack', () => S({ color: 0xb4b9bf, roughness: 0.45, metalness: 0.8, side: THREE.BackSide })); g.add(bk);
  }
  // 움직이지 않는 조각을 재질별로 한 덩어리로 합쳐 그리기 횟수를 줄임 (다리·격자 날개·서리 벽·글자는 그대로 둠)
  function merge(root) {
    root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), by = new Map();
    const visit = o => {
      const u = o.userData; if (u.leg || u.grid != null || u.legStrut || u.gear || u.decal || !o.visible) return;
      if (o.isMesh && !Array.isArray(o.material) && !o.geometry.attributes.aTank && o.geometry.attributes.uv) { if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(o); }
      o.children.forEach(visit);
    };
    visit(root);
    for (const [m, list] of by) {
      if (list.length < 2) continue;
      const pos = [], nor = [], uv = [], idx = [], v = new THREE.Vector3(), nm = new THREE.Matrix3(), mx = new THREE.Matrix4();
      for (const o of list) {
        const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, base = pos.length / 3; mx.multiplyMatrices(inv, o.matrixWorld); nm.getNormalMatrix(mx);
        for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(mx); pos.push(v.x, v.y, v.z); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z); uv.push(U.getX(i), U.getY(i)); }
        if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i)); else for (let i = 0; i < P.count; i++) idx.push(base + i);
        o.removeFromParent();
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
      root.add(new THREE.Mesh(geo, m));
    }
    const empty = o => { o.children.slice().forEach(empty); if (o !== root && !o.isMesh && !o.children.length) o.removeFromParent(); }; empty(root);
    return root;
  }
  return { skins, orbiter, merge };
}
