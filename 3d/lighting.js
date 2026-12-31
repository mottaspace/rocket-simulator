// 시간대(낮·노을·밤)와 발사장 조명, 엔진 불빛, 불똥(모션 블러)
import * as THREE from './vendor/three.module.min.js';
import { SUN } from './physics3d.js';
import { SUN_DIR } from './world.js';
import { toFx } from './shading.js';

export const TIMES = {
  day:    { key: 'day',    name: '낮',   icon: '☀️', sun: [0.55, 0.62, 0.56],  exposure: 1.0,  rim: 0.12, lamp: 1.2, flood: 0,
    fact: '해가 높이 떠서 로켓과 발사장이 잘 보여요.' },
  sunset: { key: 'sunset', name: '노을', icon: '🌇', sun: [0.95, 0.1, 0.3],    exposure: 1.05, rim: 0.45, lamp: 5, flood: 0.35,
    fact: '햇빛이 두꺼운 공기를 비스듬히 지나며 파란빛은 흩어지고 붉은빛이 남아 노을이 져요.' },
  night:  { key: 'night',  name: '밤',   icon: '🌙', sun: [0.6, -0.45, 0.66],  exposure: 1.15, rim: 1.0,  lamp: 9, flood: 1,
    fact: '밤에 쏴도 높이 올라가면 지구 그림자를 벗어나 해를 다시 만나요. 실제로도 밤 발사 로켓은 하늘 높은 곳에서 햇빛을 받아 빛나 보여요.' },
};

// 태양 방향 바꾸기: 화면(SUN_DIR)과 태양 돛 물리(SUN)가 같은 방향을 쓰게 함
export function setSunDirection(time) {
  SUN_DIR.set(...time.sun).normalize();
  SUN[0] = SUN_DIR.x; SUN[1] = SUN_DIR.y; SUN[2] = SUN_DIR.z;
}

// 금속에 비치는 주변 풍경: 밤은 어두운 하늘 + 한쪽 푸른빛·한쪽 금빛, 노을은 서쪽이 붉음
export function buildEnvs(renderer) {
  const make = (sky, ground, panels) => {
    const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer);
    const add = (geo, rgb, side, f) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(...rgb), side })); if (f) f(m); s.add(m); };
    add(new THREE.SphereGeometry(40, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), sky, THREE.BackSide);
    add(new THREE.SphereGeometry(40, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), ground, THREE.BackSide);
    for (const p of panels) add(new THREE.PlaneGeometry(p.w, p.h), p.rgb, THREE.DoubleSide, m => { m.position.set(...p.at); m.lookAt(0, 0, 0); });
    const t = pm.fromScene(s, 0.04, 0.1, 100).texture; pm.dispose(); return t;
  };
  return {
    sunset: make([0.2, 0.2, 0.32], [0.05, 0.045, 0.04], [{ at: [28, 5, 9], w: 40, h: 12, rgb: [2.6, 1.15, 0.42] }]),
    night: make([0.010, 0.016, 0.036], [0.006, 0.006, 0.007], [
      { at: [-24, 8, -12], w: 7, h: 26, rgb: [0.5, 0.9, 1.9] }, { at: [24, 6, 14], w: 7, h: 22, rgb: [1.7, 1.0, 0.42] }]),
  };
}

// ── 불똥: 셔터가 열린 1/48초(180° 셔터) 동안 움직인 만큼 길게 늘어난 줄무늬 ──
const SHUTTER = 1 / 48;
class Sparks {
  constructor(n, cold) {   // cold: 불똥 대신 떨어지는 얼음 조각
    this.n = n; this.head = 0;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n).fill(1);
    const g = new THREE.BufferGeometry(), idx = [], corner = new Float32Array(n * 8);
    for (let i = 0; i < n; i++) { corner.set([0, -1, 0, 1, 1, -1, 1, 1], i * 8); const k = i * 4; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 12), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aVel', new THREE.BufferAttribute(new Float32Array(n * 12), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aHeat', new THREE.BufferAttribute(new Float32Array(n * 4), 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uShutter: { value: SHUTTER }, uPix: { value: 0.0015 }, uCold: { value: cold ? 1 : 0 }, uLight: { value: 1 } },
      vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 aVel; attribute float aHeat; attribute vec2 aCorner; uniform float uCold; uniform float uShutter; uniform float uPix; varying float vH; varying vec2 vC;
void main(){
  vec4 a = modelViewMatrix * vec4(position, 1.0), b = modelViewMatrix * vec4(position - aVel * uShutter, 1.0);
  vec4 mv = mix(a, b, aCorner.x);
  vec2 d = a.xy - b.xy; float l = length(d); d = l > 1e-5 ? d / l : vec2(0.0, 1.0);
  mv.xy += vec2(-d.y, d.x) * aCorner.y * max(uCold > 0.5 ? 0.09 : 0.035, -mv.z * uPix) * step(0.001, aHeat);
  gl_Position = projectionMatrix * mv; vH = aHeat; vC = aCorner;
#include <logdepthbuf_vertex>
}`,
      fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
varying float vH; varying vec2 vC; uniform float uCold; uniform float uLight;
void main(){
#include <logdepthbuf_fragment>
  if (uCold > 0.5 && vH <= 0.0) discard;
  vec3 c = mix(vec3(1.0, 0.22, 0.03), vec3(1.0, 0.78, 0.38), vH) * (1.0 + 7.0 * vH);
  if (uCold > 0.5) gl_FragColor = vec4(vec3(0.82, 0.91, 1.0) * uLight, min(1.0, vH * 2.0) * 0.85); else
  gl_FragColor = vec4(c, vH * (1.0 - vC.x * 0.85) * (1.0 - vC.y * vC.y * 0.6));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      transparent: true, depthWrite: false, blending: cold ? THREE.NormalBlending : THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6; this.alive = 0;
  }
  clear() { this.life.fill(0); this.alive = 0; this.mesh.visible = false; }
  spawn(x, y, z, vx, vy, vz, life) {
    const k = this.head; this.head = (k + 1) % this.n;
    this.p.set([x, y, z], k * 3); this.v.set([vx, vy, vz], k * 3); this.life[k] = this.max[k] = life;
  }
  // 좌표는 발사장 기준 (y = 0: 패드 윗면)
  update(dt) {
    if (!this.alive && !this.life.some(l => l > 0)) { this.mesh.visible = false; return; }
    const { p, v, life, max, n } = this, A = this.mesh.geometry.attributes; this.alive = 0;
    for (let i = 0; i < n; i++) {
      if (life[i] > 0) {
        life[i] -= dt; this.alive++;
        const k = i * 3, drag = Math.exp(-0.7 * dt);
        v[k] *= drag; v[k + 1] = v[k + 1] * drag - 9.81 * dt; v[k + 2] *= drag;
        for (let a = 0; a < 3; a++) p[k + a] += v[k + a] * dt;
        const onDeck = p[k] > -11.5 && p[k] < 12 && Math.abs(p[k + 2]) < 8, floor = onDeck ? 0.05 : -3.95;
        if (p[k + 1] < floor && v[k + 1] < 0) { p[k + 1] = floor; v[k + 1] *= -0.38; v[k] *= 0.7; v[k + 2] *= 0.7; }
      }
      const h = life[i] > 0 ? Math.pow(life[i] / max[i], 0.7) : 0;
      for (let c = 0; c < 4; c++) {
        const q = i * 4 + c; A.aHeat.array[q] = h;
        for (let a = 0; a < 3; a++) { A.position.array[q * 3 + a] = p[i * 3 + a]; A.aVel.array[q * 3 + a] = v[i * 3 + a]; }
      }
    }
    A.position.needsUpdate = A.aVel.needsUpdate = A.aHeat.needsUpdate = true;
    this.mesh.visible = this.alive > 0;
  }
}

function glowTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,.42)'); gr.addColorStop(0.5, 'rgba(255,255,255,.1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(cv);
}

// ── 조명 빛줄기: 공기 속 물방울·먼지에 빛이 흩어져 보이는 원뿔. 가장자리와 끝으로 갈수록 옅어짐 ──
const BEAM = { k: { value: 0 }, t: { value: 0 } };
function buildBeam(from, to, color, wide) {
  const a = new THREE.Vector3(...from), d = new THREE.Vector3(...to).sub(a), len = d.length();
  const g = new THREE.CylinderGeometry(wide, 0.9, len, 28, 1, true); g.translate(0, len / 2, 0);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uK: BEAM.k, uT: BEAM.t, uC: { value: new THREE.Color(color) }, uLen: { value: len } },
    vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vNv; varying vec3 vPv; varying vec3 vL; uniform float uLen;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vPv = mv.xyz; vNv = normalMatrix * normal; vL = vec3(position.x, position.y / uLen, position.z); gl_Position = projectionMatrix * mv;
#include <logdepthbuf_vertex>
}`,
    fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vNv; varying vec3 vPv; varying vec3 vL; uniform float uK; uniform float uT; uniform vec3 uC; uniform float uLen;
void main(){
#include <logdepthbuf_fragment>
  float e = abs(dot(normalize(vNv), normalize(vPv)));
  float drift = 0.8 + 0.2 * sin(vL.x * 0.5 + uT * 0.35) * sin(vL.y * uLen * 0.22 - uT * 0.22 + vL.z * 0.4);     // 천천히 흐르는 안개 결
  float a = pow(e, 2.2) * pow(1.0 - vL.y, 1.5) * smoothstep(1.0, 6.0, length(vPv)) * drift * uK;
  gl_FragColor = vec4(uC * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  }));
  m.position.copy(a); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); m.renderOrder = 4.6; return m;
}

const FLOODS = [[-34, 20, -30], [33, 20, -29], [34, 20, 27], [-33, 20, 28]];   // launchpad.js의 조명탑 4기 머리 위치
const ICE = { high: 180, medium: 90, low: 30 };
const SPARKS = { high: 260, medium: 130, low: 50 };

// 발사장 조명탑·엔진 불빛·불똥을 한 묶음으로 관리. padRoot: 발사장 좌표 그룹
export class LightRig {
  constructor(scene, padRoot) {
    this.scene = scene; this.padRoot = padRoot; this.floods = []; this.halos = []; this.beams = []; this.haze = 0; this.tex = glowTexture(); this.t = 0;
    // 엔진 불빛: 항상 하나 켜 두고 밝기만 바꿈 (조명 개수가 바뀌면 셰이더를 다시 만들어 멈칫하기 때문)
    this.engine = new THREE.PointLight(0xffa050, 0, 260, 2); scene.add(this.engine);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); this.glow.visible = false; this.glow.renderOrder = 5; scene.add(this.glow); toFx(this.glow);
    this.power = 0;
  }
  setup(time, tierKey) {
    this.time = time; this.tierKey = tierKey;
    for (const l of this.floods) { this.padRoot.remove(l, l.target); l.dispose(); }
    for (const h of this.halos) this.padRoot.remove(h);
    for (const b of this.beams) { this.padRoot.remove(b); b.geometry.dispose(); b.material.dispose(); }
    this.floods = []; this.halos = []; this.beams = [];
    if (this.sparks) { this.padRoot.remove(this.sparks.mesh); this.sparks.mesh.geometry.dispose(); this.sparks.mesh.material.dispose(); }
    this.sparks = new Sparks(SPARKS[tierKey] || 100); this.padRoot.add(this.sparks.mesh);
    if (this.ice) { this.padRoot.remove(this.ice.mesh); this.ice.mesh.geometry.dispose(); this.ice.mesh.material.dispose(); }
    this.ice = new Sparks(ICE[tierKey] || 40, true); this.padRoot.add(this.ice.mesh);
    // 안개 낀 날에는 낮에도 조명탑을 켜므로 빛줄기는 시간대와 관계없이 만들어 둠
    FLOODS.forEach((p, i) => { const b = buildBeam(p, [p[0] * 0.05, 6, p[2] * 0.05], i % 2 ? 0xffe2b8 : 0xdfeaff, 7); b.visible = false; this.padRoot.add(b); this.beams.push(b); });
    toFx(this.sparks.mesh, this.ice.mesh, ...this.beams);
    if (!time.flood) return;
    const use = tierKey === 'high' ? [0, 1, 2, 3] : [0, 2];       // 가벼운 등급은 마주 보는 2기만 실제로 비춤
    for (const i of use) {
      const l = new THREE.SpotLight(i % 2 ? 0xffe2b8 : 0xdfeaff, 0, 170, 0.55, 0.7, 2);
      l.position.set(...FLOODS[i]); l.target.position.set(0, 9, 0);
      l.userData.base = (tierKey === 'high' ? 5200 : 9000) * time.flood;
      if (i === 0 && tierKey === 'high') { l.shadow.mapSize.set(2048, 2048); l.shadow.camera.near = 10; l.shadow.camera.far = 120; l.shadow.bias = -0.0006; l.shadow.radius = -1.2; l.userData.shadow = true; }
      this.padRoot.add(l, l.target); this.floods.push(l);
    }
    for (const p of FLOODS) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, color: 0xfff0d2, transparent: true, opacity: 0.55 * time.flood, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      s.position.set(p[0] * 0.985, p[1], p[2] * 0.985); s.scale.set(11, 11, 1); toFx(s); this.padRoot.add(s); this.halos.push(s);
    }
  }
  // e: { dt, alt, map, power(0~1), color, pos(불빛 위치, 로켓 기준), ignited, padX, padZ, bloom }
  update(e) {
    this.t += e.dt;
    const near = !e.map && e.alt < 4000;
    for (const l of this.floods) { l.intensity = near ? l.userData.base : 0; l.castShadow = !!l.userData.shadow && e.alt < 300 && !e.map; }
    for (const h of this.halos) h.visible = near;
    // 엔진 불빛: 빠르게 일렁임
    this.power += (e.power - this.power) * Math.min(1, e.dt * 12);
    const fl = 0.86 + 0.1 * Math.sin(this.t * 61) + 0.08 * Math.sin(this.t * 97 + 1.3);
    this.engine.intensity = e.map ? 0 : 1500 * this.power * fl;
    this.engine.color.copy(e.color); this.engine.position.copy(e.pos);
    // 밤에 활주로·착륙장 근처에서는 같은 조명을 '착륙장 투광등'으로 씀
    if (e.landing && this.power < 0.05 && this.time.flood && !e.map) { this.engine.intensity = 5200 * this.time.flood; this.engine.color.set(0xeaf1ff); this.engine.position.copy(e.landing); }
    // 빛줄기: 공기가 맑으면 거의 안 보이고, 안개가 짙을수록 뚜렷함
    BEAM.t.value = this.t; BEAM.k.value = Math.max(0.05 * this.time.flood, e.haze * (0.22 + 0.6 * this.time.flood));
    for (const b of this.beams) b.visible = near && e.alt < 1500 && BEAM.k.value > 0.01 && (this.time.flood > 0 || e.haze > 0.3);
    // 번짐 효과가 없는 등급에서는 빛무리로 대신함
    this.glow.visible = !e.map && (!e.bloom || e.haze > 0.35) && this.power > 0.03;
    if (this.glow.visible) { this.glow.position.copy(e.pos); this.glow.material.color.copy(e.color); this.glow.material.opacity = 0.75 * this.power * fl; const k = (16 + 6 * this.power) * (1 + 1.6 * Math.max(0, e.haze - 0.3)); this.glow.scale.set(k, k, 1); }
    // 불똥: 발사대 근처에서만
    if (e.ignited && e.power > 0.05 && e.alt < 90 && e.dt > 0) {
      const n = Math.ceil(this.sparks.n * 1.1 * e.dt * (1 - e.alt / 120));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, s = 10 + Math.pow(Math.random(), 2) * 45;
        this.sparks.spawn(e.padX + Math.cos(a) * 1.8, 0.4 + Math.random() * Math.min(e.alt, 14), e.padZ + Math.sin(a) * 1.8, Math.cos(a) * s, 3 + Math.random() * 20, Math.sin(a) * s, 0.5 + Math.random() * 1.3);
      }
    }
    this.sparks.update(e.dt);
    // 점화 진동에 산소통 겉면의 얼음이 떨어짐
    if (e.ignited && e.frost > 0.1 && e.power > 0.05 && e.alt < 120 && e.dt > 0 && e.tanks.length) {
      const n = Math.ceil(this.ice.n * 0.5 * e.dt);
      for (let i = 0; i < n; i++) {
        const t = e.tanks[Math.floor(Math.random() * e.tanks.length)], a = Math.random() * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        this.ice.spawn(e.padX + c * t.r, e.alt + t.y0 + Math.random() * (t.y1 - t.y0), e.padZ + s * t.r, c * (0.6 + Math.random() * 1.6), e.climb * 0.8, s * (0.6 + Math.random() * 1.6), 1.6 + Math.random() * 1.6);
      }
    }
    this.ice.mesh.material.uniforms.uLight.value = e.light; this.ice.update(e.dt);
  }
}

// 밤에 켜지는 활주로·착륙장 유도등 (점 여러 개를 한 번에 그림). pts: [[x, y, z, '#색'], …] 월드 좌표
export function buildGuideLights(pts) {
  const g = new THREE.BufferGeometry(), c = new THREE.Color(), pos = [], col = [];
  const o = pts[0]; for (const p of pts) { pos.push(p[0] - o[0], p[1] - o[1], p[2] - o[2]); c.set(p[3]).multiplyScalar(1.5); col.push(c.r, c.g, c.b); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true }));
  m.position.set(o[0], o[1], o[2]); m.frustumCulled = false; m.visible = false; return m;
}
