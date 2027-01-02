// 달 착륙선·블록 D·우주비행사·탐사 장비 모형 (실제의 약 1/3 크기, 로켓 모형과 같은 비율)
import * as THREE from './vendor/three.module.min.js';
import { mat, stdMat, cyl, bell, buildRocket } from './rocketModel.js';
import { hasLM, lmParts } from './lmModel.js';
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), M = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, typeof m === 'string' ? mat(m) : m); o.position.set(x, y, z); return o; };
const once = f => { let v; return () => v || (v = f()); };
const gold = once(() => stdMat({ color: 0xd9a441, roughness: 0.38, metalness: 0.85, flatShading: true })), amber = once(() => stdMat({ color: 0x9a5f22, roughness: 0.45, metalness: 0.75, flatShading: true })), grey = once(() => stdMat({ color: 0xb9bcc2, roughness: 0.6, metalness: 0.35, flatShading: true })), dark = once(() => stdMat({ color: 0x24262b, roughness: 0.7, metalness: 0.3, flatShading: true })), suit = once(() => stdMat({ color: 0xeeeeea, roughness: 0.9 })), visor = once(() => stdMat({ color: 0xc98a1e, roughness: 0.12, metalness: 1 })), green = once(() => stdMat({ color: 0x6d7763, roughness: 0.75, metalness: 0.2 })), silver = once(() => stdMat({ color: 0xdadde2, roughness: 0.3, metalness: 0.9, flatShading: true }));
function rod(a, b, r, m) { const d = new THREE.Vector3().subVectors(b, a), o = M(new THREE.CylinderGeometry(r, r, d.length(), 6), m); o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize()); return o; }
// 구겨진 금박: 꼭짓점을 조금씩 흩뜨림
function crumple(g, k) { const p = g.attributes.position, seen = {}; for (let i = 0; i < p.count; i++) { const key = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(3)).join(); const q = seen[key] || (seen[key] = [0, 0, 0].map((_, j) => (Math.sin(i * 12.9898 + j * 78.233) * 43758.5453 % 1) * k)); p.setXYZ(i, p.getX(i) + q[0], p.getY(i) + q[1], p.getZ(i) + q[2]); } g.computeVertexNormals(); return g; }

// 하강단 앞쪽 비스듬한 면의 글자와 국기
const sticker = once(() => { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 152; const c = cv.getContext('2d'); c.fillStyle = '#f4f3ee'; c.fillRect(0, 0, 256, 152); c.fillStyle = '#15161a'; c.font = '800 54px Arial'; c.textAlign = 'center'; c.fillText('UNITED', 128, 64); c.fillText('STATES', 128, 126); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return stdMat({ map: t, roughness: 0.7 }); });
const flagMat = once(() => stdMat({ map: flagTexture('lm'), roughness: 0.7 }));
function foldedLegs(g) { for (let i = 0; i < 4; i++) { const L = new THREE.Group(); L.rotation.y = -i * Math.PI / 2; L.add(rod(V3(0.66, 0.96, 0), V3(0.56, 0.18, 0), 0.03, gold()), M(new THREE.CylinderGeometry(0.15, 0.12, 0.05, 20), gold(), 0.56, 0.16, 0)); g.add(L); } }
function lmDescentReal(folded) {
  const g = folded ? lmParts('base') : lmParts('base', 'leg'); if (folded) foldedLegs(g);
  for (const s of [-1, 1]) { const p = M(new THREE.PlaneGeometry(0.27, 0.16), s > 0 ? sticker() : flagMat(), 0.66 * Math.SQRT1_2, 0.66, s * 0.66 * Math.SQRT1_2); p.rotation.y = Math.PI / 2 - s * Math.PI / 4; g.add(p); }
  return g;
}
function lmAscentReal() { const g = lmParts('asc'); g.add(bell(0.05, 0.11, 0.14, 18, -0.02)); return g; }
const DOCK = () => hasLM() ? 0.965 : 1.15;   // 상승단 바닥에서 도킹 고리까지

function lmDescent(folded) {
  if (hasLM()) return lmDescentReal(folded);
  const g = new THREE.Group(), box = M(crumple(new THREE.CylinderGeometry(0.66, 0.66, 0.5, 8, 3), 0.02), gold(), 0, 0.75, 0); box.rotation.y = Math.PI / 8; g.add(box);
  const top = M(new THREE.CylinderGeometry(0.6, 0.66, 0.04, 8), dark(), 0, 1.0, 0); top.rotation.y = Math.PI / 8; g.add(top);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; const p = M(new THREE.BoxGeometry(0.34, 0.36, 0.03), i % 2 ? dark() : amber(), Math.cos(a) * 0.615, 0.76, Math.sin(a) * 0.615); p.rotation.y = Math.PI / 2 - a; g.add(p); }
  const b = bell(0.12, 0.25, 0.3, 20, 0.22); g.add(b);
  for (let i = 0; i < 4; i++) {
    const L = new THREE.Group(); L.rotation.y = -i * Math.PI / 2;
    if (folded) { L.add(rod(V3(0.62, 0.96, 0), V3(0.5, 0.18, 0), 0.03, gold()), M(new THREE.CylinderGeometry(0.15, 0.12, 0.05, 14), gold(), 0.5, 0.16, 0)); g.add(L); continue; }
    const foot = V3(1.42, 0.06, 0), knee = V3(1.18, 0.5, 0);
    L.add(rod(V3(0.66, 0.97, 0), foot, 0.032, gold()), rod(V3(0.62, 0.52, 0.34), knee, 0.018, dark()), rod(V3(0.62, 0.52, -0.34), knee, 0.018, dark()), rod(V3(0.66, 0.97, 0.26), V3(0.95, 0.72, 0), 0.016, gold()), rod(V3(0.66, 0.97, -0.26), V3(0.95, 0.72, 0), 0.016, gold()));
    L.add(M(new THREE.CylinderGeometry(0.16, 0.11, 0.07, 16), gold(), 1.42, 0.035, 0));
    if (i === 0) { for (const s of [-1, 1]) L.add(rod(V3(0.74, 0.97, s * 0.07), V3(1.36, 0.26, s * 0.07), 0.009, silver())); for (let k = 0; k < 8; k++) { const t = k / 8, x = 0.74 + 0.62 * t, y = 0.97 - 0.71 * t; L.add(rod(V3(x, y, -0.07), V3(x, y, 0.07), 0.008, silver())); } L.add(M(new THREE.BoxGeometry(0.3, 0.02, 0.24), silver(), 0.76, 1.0, 0)); }
    g.add(L);
  }
  return g;
}
function lmAscent() {   // 바닥 y = 0
  if (hasLM()) return lmAscentReal();
  const g = new THREE.Group(), cab = M(new THREE.CylinderGeometry(0.37, 0.37, 0.62, 12), grey(), 0.16, 0.5, 0); cab.rotation.z = Math.PI / 2; g.add(cab);
  g.add(M(new THREE.BoxGeometry(0.62, 0.66, 0.66), grey(), -0.12, 0.5, 0), M(new THREE.BoxGeometry(0.34, 0.52, 0.52), dark(), -0.5, 0.5, 0));
  for (const s of [-1, 1]) { g.add(M(new THREE.SphereGeometry(0.22, 14, 10), amber(), -0.08, 0.3, s * 0.44), M(new THREE.BoxGeometry(0.34, 0.4, 0.14), s > 0 ? grey() : dark(), -0.1, 0.66, s * 0.4)); }
  const face = M(new THREE.BoxGeometry(0.05, 0.42, 0.46), dark(), 0.47, 0.5, 0); g.add(face);
  for (const s of [-1, 1]) { const w = M(new THREE.CircleGeometry(0.1, 3), 'glass', 0.5, 0.63, s * 0.14); w.rotation.y = Math.PI / 2; g.add(w); }
  g.add(M(new THREE.BoxGeometry(0.02, 0.22, 0.22), silver(), 0.5, 0.26, 0), cyl(0.13, 0.15, 0.24, 16, silver(), 0.9), M(new THREE.TorusGeometry(0.13, 0.02, 8, 20), dark(), 0, 1.13, 0)); g.children[g.children.length - 1].rotation.x = Math.PI / 2;
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const q = new THREE.Group(); q.position.set(x * 0.42, 0.56, z * 0.5); q.add(M(new THREE.BoxGeometry(0.07, 0.07, 0.07), silver())); for (const d of [[0, 1, 0], [0, -1, 0], [x, 0, 0], [0, 0, z]]) { const n = M(new THREE.ConeGeometry(0.03, 0.07, 8), dark(), d[0] * 0.07, d[1] * 0.07, d[2] * 0.07); n.quaternion.setFromUnitVectors(V3(0, -1, 0), V3(...d)); q.add(n); } g.add(q); }
  const dish = M(new THREE.SphereGeometry(0.16, 14, 6, 0, Math.PI * 2, 0, 0.9), silver(), 0.1, 1.06, -0.52); dish.rotation.set(2.4, 0, 0.5); g.add(dish, rod(V3(0.05, 0.85, -0.38), V3(0.1, 1.0, -0.5), 0.012, dark()), rod(V3(-0.3, 0.9, 0.3), V3(-0.42, 1.3, 0.42), 0.005, silver()));
  const b = bell(0.05, 0.11, 0.14, 14, -0.02); g.add(b); return g;
}
function lkLegs() {
  const g = new THREE.Group(); g.add(cyl(0.34, 0.4, 0.16, 16, green(), 0.3));
  for (let i = 0; i < 4; i++) { const L = new THREE.Group(); L.rotation.y = -i * Math.PI / 2; const foot = V3(0.98, 0.05, 0); L.add(rod(V3(0.4, 0.62, 0), foot, 0.028, silver()), rod(V3(0.38, 0.34, 0.16), V3(0.78, 0.25, 0), 0.016, green()), rod(V3(0.38, 0.34, -0.16), V3(0.78, 0.25, 0), 0.016, green()), M(new THREE.CylinderGeometry(0.15, 0.11, 0.06, 14), silver(), 0.98, 0.03, 0)); if (i === 0) for (let k = 0; k < 6; k++) { const t = k / 6; L.add(rod(V3(0.44 + 0.46 * t, 0.6 - 0.46 * t, -0.06), V3(0.44 + 0.46 * t, 0.6 - 0.46 * t, 0.06), 0.008, silver())); } g.add(L); }
  return g;
}
function lkAscent() {   // 바닥 y = 0 (다리 위 0.3)
  const g = new THREE.Group(); g.add(cyl(0.36, 0.34, 0.3, 18, silver(), 0.06), bell(0.06, 0.15, 0.2, 16, -0.14));
  const cab = M(new THREE.SphereGeometry(0.44, 22, 16), green(), 0, 0.72, 0); cab.scale.set(1, 0.95, 1); g.add(cab);
  const win = M(new THREE.CylinderGeometry(0.14, 0.2, 0.14, 16), dark(), 0.34, 0.86, 0); win.rotation.z = -Math.PI / 2 + 0.3; g.add(win, M(new THREE.SphereGeometry(0.1, 12, 8), 'glass', 0.4, 0.88, 0));
  const hatch = M(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 18), silver(), 0, 0.66, 0.43); hatch.rotation.x = Math.PI / 2; g.add(hatch);
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) g.add(M(new THREE.SphereGeometry(0.11, 10, 8), silver(), x * 0.27, 0.24, z * 0.27));
  g.add(cyl(0.2, 0.24, 0.14, 16, silver(), 1.1), M(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 6), dark(), 0, 1.3, 0)); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.add(rod(V3(0, 1.33, 0), V3(Math.cos(a) * 0.28, 1.33, Math.sin(a) * 0.28), 0.012, silver())); }
  return g;
}
function blockD() {
  const g = new THREE.Group(); g.add(bell(0.1, 0.26, 0.42, 18, 0), M(new THREE.TorusGeometry(0.34, 0.17, 12, 26), silver(), 0, 0.62, 0), M(new THREE.SphereGeometry(0.44, 22, 14), green(), 0, 1.16, 0)); g.children[1].rotation.x = Math.PI / 2;
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, b = a + (i % 2 ? 1 : -1) * 0.26; g.add(rod(V3(Math.cos(a) * 0.5, 0.5, Math.sin(a) * 0.5), V3(Math.cos(b) * 0.5, 1.88, Math.sin(b) * 0.5), 0.014, silver())); }
  const r = M(new THREE.TorusGeometry(0.5, 0.025, 8, 30), silver(), 0, 1.87, 0); r.rotation.x = Math.PI / 2; g.add(r); return g;
}
const up = (o, y) => { o.position.y = y; return o; }, flip = (o, y) => { const g = new THREE.Group(); o.rotation.x = Math.PI; g.add(o); g.position.y = y; return g; };
const done = (g, height, nozzles, coreR = 0.6) => { g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return { group: g, height, nozzles, parts: [], coreR }; };
const craftOf = (ids, livery, q) => buildRocket({ stack: ids, radial: [], livery }, q);

// 비행체 모습: rk.view
export function buildView(rk, q) {
  const g = new THREE.Group(), v = rk.view, lv = rk.design.livery, N = (y, s) => [[0, y, 0, s, 'core']];
  if (v === 'csm+lm' || v === 'csm+asc' || v === 'csm+lk') { const ids = rk.parts.stack, c = craftOf(ids, lv, q), h = c.height; g.add(c.group, v === 'csm+lm' ? flip(new THREE.Group().add(lmDescent(false), up(lmAscent(), 1)), h + 1 + DOCK()) : v === 'csm+asc' ? flip(lmAscent(), h + DOCK()) : flip(lkAscent(), h + 1.35)); return done(g, h + (v === 'csm+lm' ? 2.15 : 1.2), c.nozzles, c.coreR); }
  if (v === 'lok+lk') { const c = craftOf(rk.segs[1].ids, lv, q); g.add(blockD(), up(new THREE.Group().add(lkLegs(), up(lkAscent(), 0.3)), 1.9), up(c.group, 3.55)); return done(g, 3.55 + c.height, N(0.03, 0.6)); }
  if (v === 'lm') { g.add(lmDescent(false), up(lmAscent(), 1)); return done(g, 2.15, N(0.24, 0.5)); }
  if (v === 'lmAsc') { g.add(lmAscent()); return done(g, 1.15, N(0, 0.26)); }
  if (v === 'lk+d') { g.add(blockD(), up(new THREE.Group().add(lkLegs(), up(lkAscent(), 0.3)), 1.9)); return done(g, 3.55, N(0.03, 0.6)); }
  if (v === 'lk') { g.add(lkLegs(), up(lkAscent(), 0.3)); return done(g, 1.65, N(0.18, 0.32)); }
  if (v === 'lkAsc') { g.add(lkAscent()); return done(g, 1.35, N(-0.12, 0.32)); }
  return null;
}
// 떼어 낸 것·두고 온 것: debris.model
export function buildPiece(name, design, q) {
  const g = new THREE.Group();
  if (name.startsWith('sivb')) { const c = buildRocket(design, q); g.add(c.group); if (name === 'sivb+lm') g.add(up(new THREE.Group().add(lmDescent(true), up(lmAscent(), 1)), c.height)); return done(g, c.height, []); }
  if (name.startsWith('panel')) { const k = +name[5], m = mat('white').clone(); m.side = THREE.DoubleSide; g.add(M(new THREE.CylinderGeometry(0.585, 0.99, 1.4, 10, 1, true, k * Math.PI / 2, Math.PI / 2 - 0.03), m, 0, 0.7, 0)); return done(g, 1.4, []); }
  g.add(name === 'blockD' ? blockD() : name === 'lmAsc' ? lmAscent() : name === 'lkAsc' ? lkAscent() : name === 'lmDesc' ? lmDescent(false) : lkLegs()); return done(g, 1, []);
}

// ── 우주비행사 ── 키 약 0.6 m (모형 비율)
export function buildAstronaut(kind) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body); const s = suit(), lim = (r, h) => new THREE.CapsuleGeometry(r, h, 4, 10);
  const torso = M(lim(0.085, 0.1), s, 0, 0.36, 0); torso.scale.set(0.95, 1, 1.15); body.add(torso, M(new THREE.BoxGeometry(0.1, 0.2, 0.17), s, -0.115, 0.39, 0), M(new THREE.SphereGeometry(0.075, 18, 14), s, 0, 0.535, 0));
  const v = M(new THREE.SphereGeometry(0.068, 18, 14), visor(), 0.018, 0.535, 0); v.scale.set(1, 0.86, 0.92); body.add(v, M(new THREE.BoxGeometry(0.03, 0.05, 0.08), dark(), 0.09, 0.38, 0));
  if (kind === 'lk' || kind === 'cmd') { const r = M(new THREE.TorusGeometry(0.076, 0.008, 6, 20), stdMat({ color: 0xc8281e, roughness: 0.7 }), 0, 0.535, 0); body.add(r); }
  const arms = [], legs = [];
  for (const z of [-1, 1]) { const A = new THREE.Group(); A.position.set(0, 0.45, z * 0.115); A.add(M(lim(0.034, 0.13), s, 0, -0.08, 0), M(new THREE.SphereGeometry(0.034, 10, 8), dark(), 0, -0.18, 0)); arms.push(A); const L = new THREE.Group(); L.position.set(0, 0.27, z * 0.05); L.add(M(lim(0.045, 0.14), s, 0, -0.11, 0), M(new THREE.BoxGeometry(0.11, 0.045, 0.065), dark(), 0.012, -0.245, 0)); legs.push(L); body.add(A, L); }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; } }); g.userData = { arms, legs, body }; return g;
}
// 걷는 모양: 달에서는 통통 뛰듯이
export function poseAstronaut(g, a, work) {
  const { arms, legs, body } = g.userData, s = Math.sin(a.gait) * a.move, hop = Math.abs(Math.sin(a.gait)) * 0.07 * a.move;
  legs[0].rotation.z = s * 0.6; legs[1].rotation.z = -s * 0.6; arms[0].rotation.z = 0.35 - s * 0.4 + (work ? 0.8 + 0.25 * Math.sin(performance.now() / 160) : 0); arms[1].rotation.z = 0.35 + s * 0.4 + (work ? 0.8 - 0.25 * Math.sin(performance.now() / 160) : 0);
  arms[0].rotation.x = -0.12; arms[1].rotation.x = 0.12; body.position.y = hop; body.rotation.z = -(a.move ? 0.12 : 0.04) - (work ? 0.25 : 0);
}

// ── 탐사 장비 ──
function flagTexture(kit) {
  const cv = document.createElement('canvas'); cv.width = 192; cv.height = 120; const c = cv.getContext('2d');
  const star = (x, y, r) => { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.4 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); c.fill(); };
  if (kit === 'lk') { c.fillStyle = '#c9181e'; c.fillRect(0, 0, 192, 120); c.fillStyle = '#ffd21f'; star(38, 20, 9); c.strokeStyle = '#ffd21f'; c.lineWidth = 5; c.beginPath(); c.arc(36, 46, 13, -1.2, 2.3); c.stroke(); c.lineWidth = 4; c.beginPath(); c.moveTo(27, 40); c.lineTo(50, 62); c.moveTo(24, 43); c.lineTo(33, 34); c.stroke(); }
  else { for (let i = 0; i < 13; i++) { c.fillStyle = i % 2 ? '#fff' : '#b22234'; c.fillRect(0, i * 120 / 13, 192, 120 / 13 + 1); } c.fillStyle = '#3c3b6e'; c.fillRect(0, 0, 78, 65); c.fillStyle = '#fff'; for (let j = 0; j < 9; j++) for (let i = 0; i < (j % 2 ? 5 : 6); i++) star((i + (j % 2 ? 1 : 0.5)) * 13, (j + 0.5) * 7.2, 3.1); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export function buildGear(id, kit) {
  const g = new THREE.Group();
  if (id === 'flag') { const w = 0.5, geo = new THREE.PlaneGeometry(w, 0.31, 16, 4), p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) + w / 2) * 22) * 0.018 * (1 - p.getY(i) * 1.5)); geo.computeVertexNormals(); g.add(rod(V3(0, 0, 0), V3(0, 0.85, 0), 0.009, silver()), rod(V3(0, 0.845, 0), V3(w, 0.845, 0), 0.006, silver()), M(geo, new THREE.MeshStandardMaterial({ map: flagTexture(kit), roughness: 0.85, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0.16 }), w / 2, 0.685, 0)); }
  else if (id === 'seis') { g.add(M(new THREE.CylinderGeometry(0.1, 0.12, 0.14, 16), silver(), 0, 0.1, 0), M(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 20), gold(), 0, 0.02, 0)); for (const s of [-1, 1]) { const q = M(new THREE.BoxGeometry(0.3, 0.012, 0.2), 'solar', 0, 0.16, s * 0.2); q.rotation.x = s * 0.5; g.add(q); } g.add(rod(V3(0, 0.17, 0), V3(0.05, 0.42, 0), 0.006, silver())); }
  else if (id === 'laser') { const b = new THREE.Group(); b.add(M(new THREE.BoxGeometry(0.24, 0.03, 0.24), silver())); for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) b.add(M(new THREE.CylinderGeometry(0.014, 0.014, 0.01, 8), 'glass', -0.09 + i * 0.036, 0.02, -0.09 + j * 0.036)); b.position.y = 0.09; b.rotation.z = -0.5; g.add(b, rod(V3(-0.08, 0, 0.08), V3(-0.08, 0.1, 0.08), 0.008, silver()), rod(V3(-0.08, 0, -0.08), V3(-0.08, 0.1, -0.08), 0.008, silver())); }
  else if (id === 'rock') g.add(M(new THREE.BoxGeometry(0.16, 0.1, 0.1), silver(), 0, 0.05, 0));
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (o.material.emissiveIntensity === 0.16) o.material.emissiveMap = o.material.map; } }); return g;
}
