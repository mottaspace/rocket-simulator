// 달 착륙지 화면: 자세한 지형, 바위, 먼지, 우주비행사와 장비. 높이는 landsite.js의 값을 그대로 씀
import * as THREE from './vendor/three.module.min.js';
import { NOISE, SPH, SUN_DIR, softTexture } from './world.js';
import { MOON } from './moon.js';
import { PATCH } from './landsite.js';
import { toFx } from './shading.js';
import { buildPiece, buildAstronaut, poseAstronaut, buildGear } from './lander.js';
const R = MOON.R;

const GROUND_V = `#include <common>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
uniform vec3 uFE, uFU, uFN; varying vec3 vL, vNn, vFix, vV;
void main(){
  vL = position; vNn = normal; vFix = normalize(uFE * position.x + uFU * (position.y + ${R.toFixed(1)}) - uFN * position.z);
  vec3 transformedNormal = normalMatrix * normal; vec4 worldPosition = modelMatrix * vec4(position, 1.0), mvPosition = viewMatrix * worldPosition;
  vV = transpose(mat3(modelMatrix)) * (cameraPosition - worldPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
  #include <shadowmap_vertex>
}`;
const GROUND_F = `#include <common>
#include <packing>
#include <bsdfs>
#include <lights_pars_begin>
#include <logdepthbuf_pars_fragment>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
${NOISE}${SPH}
uniform sampler2D uT; uniform vec3 uSun, uEarth; varying vec3 vL, vNn, vFix, vV;
vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
// 칸마다 하나씩 흩어 놓은 작은 구덩이: xy = 기울기, z = 밝은 가장자리
vec3 pits(vec2 q, float keep){ vec2 c = floor(q); vec3 o = vec3(0.0);
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { vec2 k = c + vec2(i, j), h = h22(k); if (h.x > keep) continue; vec2 w = h22(k + 31.7); float r = mix(0.10, 0.42, w.x * w.x * w.x); vec2 d = q - k - 0.2 - 0.6 * h22(k + 7.1); float l = length(d), t = l / r; if (t > 1.8) continue;
    float f = 0.3 + 0.7 * h.y, s = t < 1.0 ? 1.5 * t * (1.0 - smoothstep(0.82, 1.0, t)) : -0.8 * exp(-(t - 1.0) * 4.0) * (1.0 - smoothstep(1.4, 1.8, t)); o += vec3(d / max(l, 1e-4) * s * f, f * exp(-abs(t - 1.0) * 8.0)); }
  return o; }
float gr(vec2 q){ vec2 a = mat2(0.80, 0.60, -0.60, 0.80) * q, b = mat2(0.28, 0.96, -0.96, 0.28) * q; return 0.5 * vnoise(vec3(a * 17.0, 1.0)) + 0.3 * vnoise(vec3(b * 39.0, 4.0)) + 0.2 * vnoise(vec3((a + b) * 51.0, 9.0)); }
void main(){
  #include <logdepthbuf_fragment>
  vec3 n = normalize(vNn), V = normalize(vV); vec2 q = vL.xz; float px = max(length(fwidth(q)), 1e-4), al = sampleSph(uT, vFix, 0.0).b, edge = 1.0 - smoothstep(${(PATCH * 0.6).toFixed(0)}.0, ${(PATCH * 0.95).toFixed(0)}.0, length(q)); vec2 g = vec2(0.0); vec3 c;
  #define K(s) (1.0 - smoothstep(0.12, 0.5, px / s))
  float k = K(40.0) * edge; if (k > 0.01) { c = pits(q / 40.0, 0.55); g += c.xy * 0.34 * k; al += c.z * 0.03 * k; }
  k = K(11.0) * edge; if (k > 0.01) { c = pits(q / 11.0 + 3.7, 0.6); g += c.xy * 0.34 * k; al += c.z * 0.03 * k; }
  k = K(3.1); if (k > 0.01) { c = pits(q / 3.1 + 9.1, 0.6); g += c.xy * 0.34 * k; al += c.z * 0.03 * k; }
#ifdef FINE
  k = K(0.8); if (k > 0.01) { c = pits(q / 0.8 + 5.3, 0.5); g += c.xy * 0.30 * k; }
  k = K(0.07); if (k > 0.01) { float a = gr(q); g += vec2(gr(q + vec2(0.012, 0)) - a, gr(q + vec2(0, 0.012)) - a) * 1.5 * k; al += (a - 0.5) * 0.08 * k; }
  al += (fbm(vec3(q * 0.35, 3.0), 4) - 0.5) * 0.10;
#endif
  al += (fbm(vec3(q * 0.012, 7.0), 4) - 0.5) * 0.09 * edge;
  vec3 b = normalize(n - vec3(g.x, 0.0, g.y));
  float m0 = dot(n, uSun), mu0 = max(dot(b, uSun), 0.0) * smoothstep(-0.03, 0.04, m0) * getShadowMask(), mu = max(dot(b, V), 0.05);
  float l = mix(mu0, 2.0 * mu0 / (mu0 + mu), 0.45), opp = 1.0 + 0.5 * pow(max(dot(V, uSun), 0.0), 24.0);   // 해를 등지면 내 그림자 둘레가 밝아 보임
  vec3 col = al * al * vec3(1.0, 0.975, 0.945) * (l * 1.35 * opp);
  col += al * vec3(0.6, 0.75, 1.0) * 0.020 * (0.35 + max(dot(b, V), 0.0)) + al * al * 0.03 * max(0.0, uSun.y) + al * vec3(0.5, 0.7, 1.0) * 0.016 * max(dot(n, uEarth), 0.0);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const beaconMat = () => new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.85, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false });
export class MoonBase {
  constructor(scene, site, moonView, tier) {
    this.scene = scene; this.site = site; this.mv = moonView; const g = this.g = new THREE.Group(); scene.add(g); g.visible = false;
    const { rings, seg, H, cen } = site, N = rings * seg, pos = new Float32Array((N + 1 + seg) * 3), idx = [];
    const put = (i, e, n, h) => { const p = this.local(e, n, h, true); pos.set(p, i * 3); };
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const [e, n] = site.node(i, j); put(i * seg + j, e, n, H[i * seg + j]); if (i < rings - 1) { const a = i * seg + j, b = i * seg + (j + 1) % seg, c = a + seg, d = b + seg; idx.push(a, c, b, b, c, d); } }
    put(N, cen[0], cen[1], H[N]); for (let j = 0; j < seg; j++) { idx.push(N, j, (j + 1) % seg); const [e, n] = site.node(rings - 1, j); put(N + 1 + j, e * 1.004, n * 1.004, -60); const a = (rings - 1) * seg + j, b = (rings - 1) * seg + (j + 1) % seg, c = N + 1 + j, d = N + 1 + (j + 1) % seg; idx.push(a, c, b, b, c, d); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const f = a => new THREE.Vector3(...a);
    this.mat = new THREE.ShaderMaterial({ lights: true, defines: tier === 'low' ? {} : { FINE: 1 }, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights, { uSun: { value: new THREE.Vector3() }, uEarth: { value: new THREE.Vector3() }, uFE: { value: f(site.e) }, uFU: { value: f(site.u) }, uFN: { value: f(site.n) } }]), vertexShader: GROUND_V, fragmentShader: GROUND_F });
    this.mat.uniforms.uT = { value: null };
    this.ground = new THREE.Mesh(geo, this.mat); this.ground.receiveShadow = true; this.ground.frustumCulled = false; this.ground.renderOrder = -700; g.add(this.ground);
    // 바위
    const rg = [0, 1, 2].map(s => { const q = new THREE.IcosahedronGeometry(1, 1), p = q.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.82 + 0.3 * Math.abs(Math.sin(x * 5.1 + s * 2) * Math.cos(y * 4.3 + s) + Math.sin(z * 6.7 + s * 3) * 0.4); p.setXYZ(i, x * k * 1.1, y * k * 0.72, z * k); } q.computeVertexNormals(); return q; }), rm = new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 1, flatShading: true, envMapIntensity: 0.25 });
    rg.forEach((q, s) => { const L = site.rocks.filter((_, i) => i % 3 === s), m = new THREE.InstancedMesh(q, rm, L.length), o = new THREE.Object3D(); L.forEach((b, i) => { o.position.set(...this.local(b[0], b[1], b[2] * 0.25)); o.rotation.set(0, b[3], 0); o.scale.setScalar(b[2]); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m); });
    // 내릴 곳·할 일 표시
    this.ring = new THREE.Mesh(new THREE.RingGeometry(1.75, 2.0, 48), beaconMat()); this.ring.rotation.x = -Math.PI / 2; this.ring.visible = false; g.add(this.ring); toFx(this.ring);
    this.marks = new Map(); this.men = []; this.gear = new Map(); this.leftObj = null;
    // 발자국
    this.steps = new THREE.InstancedMesh(new THREE.CircleGeometry(0.04, 8), new THREE.MeshBasicMaterial({ color: 0x1c1b1a, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), 500); this.steps.count = 0; this.steps.frustumCulled = false; this.nStep = 0; this.lastStep = []; g.add(this.steps);
    // 먼지: 공기가 없어 피어오르지 않고 곧게 날아감
    const ND = this.nd = tier === 'high' ? 420 : 200; this.dp = new Float32Array(ND * 3).fill(-9999); this.dv = new Float32Array(ND * 3); this.dl = new Float32Array(ND); this.di = 0;
    this.dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(this.dp, 3)), new THREE.PointsMaterial({ map: softTexture('rgba(255,255,255,.55)', 'rgba(255,255,255,0)'), color: 0xb5afa6, size: 2.6, transparent: true, opacity: 0.22, depthWrite: false, fog: false })); this.dust.frustumCulled = false; g.add(this.dust); toFx(this.dust);
    const ang = PATCH * 0.985 / R; moonView.mat.uniforms.uHole.value.set(...site.u, Math.cos(ang));
  }
  // (동, 북, 높이) → 이 무리의 좌표 (x = 동, y = 위, z = 남)
  local(e, n, h, raw) { const l = Math.hypot(e / R, 1, n / R), q = (R + (raw ? h : this.site.height(e, n) + h)) / l; return [e / R * q, q - R, -n / R * q]; }
  dispose() { this.scene.remove(this.g); this.g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); this.mat.dispose(); this.mv.mat.uniforms.uHole.value.set(1, 0, 0, 2); }
  // trip: 착륙 안내(Landing), rk: 비행체, camPos: 카메라
  update(trip, rk, camera, dt, map) {
    const A = this.site.axes(rk.clock), g = this.g, c = [0, 1, 2].map(i => A.M.pos[i] + A.U[i] * R - rk.pos[i]), E = new THREE.Vector3(...A.E), U = new THREE.Vector3(...A.U), N = new THREE.Vector3(...A.N);
    g.position.set(...c); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(E, U, N.clone().negate()));
    const near = g.position.distanceTo(camera.position) < 90000 && !map; g.visible = near; this.mv.mat.uniforms.uHole.value.w = near ? Math.cos(PATCH * 0.985 / R) : 2; if (!near) return;
    const inv = g.quaternion.clone().invert(), u = this.mat.uniforms; u.uSun.value.copy(SUN_DIR).applyQuaternion(inv); u.uEarth.value.set(...A.M.pos).negate().normalize().applyQuaternion(inv); u.uT.value = this.mv.rt.texture; g.updateMatrixWorld(true);
    // 내릴 곳
    const aim = ['approach', 'final'].includes(trip.phase); this.ring.visible = aim;
    if (aim) { const s = trip.phase === 'approach' ? 3.2 : 1.2; this.ring.position.set(...this.local(trip.aim[0], trip.aim[1], 0.12)); this.ring.scale.setScalar(s); this.ring.material.color.setHex(trip.warn ? 0xff4b3a : trip.steered ? 0x7dff9b : 0xffd23a); }
    // 달에 두고 온 아래쪽
    if (trip.left && !this.leftObj) { const m = this.leftObj = buildPiece(trip.left.view, null, 'high').group; m.position.set(...this.local(trip.left.e, trip.left.n, 0)); m.rotation.y = Math.PI; g.add(m); }
    // 탐사
    const v = trip.eva;
    if (v) {
      for (const t of v.tasks) {
        let m = this.marks.get(t.id); if (!m) { m = new THREE.Group(); const r = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.37, 36), beaconMat()); r.rotation.x = -Math.PI / 2; const p = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 4), beaconMat()); p.rotation.x = Math.PI; p.position.y = 1.1; m.add(r, p); m.position.set(...this.local(t.e, t.n, 0.05)); g.add(m); toFx(m); this.marks.set(t.id, m); }
        m.visible = !t.done && !v.over && !v.ladder; const on = m.visible && trip.nextTask() === t; m.children[1].visible = on && m.getWorldPosition(new THREE.Vector3()).distanceTo(camera.position) > 3; m.children[1].position.y = 1.05 + 0.08 * Math.sin(performance.now() / 260); m.children[0].material.opacity = on ? 0.95 : 0.4;
        if (t.done && t.id !== 'step' && !this.gear.has(t.id)) { const o = buildGear(t.id, trip.kit); o.position.set(...this.local(t.e, t.n, 0)); o.rotation.y = t.id === 'flag' ? 0.5 : t.id === 'laser' ? 0 : 0.8; g.add(o); this.gear.set(t.id, o); }
      }
      while (this.men.length < v.a.length) { const m = buildAstronaut(trip.kit === 'lk' ? 'lk' : this.men.length ? 'lmp' : 'cmd'); g.add(m); this.men.push(m); }
      this.men.forEach((m, i) => { const a = v.a[i]; m.visible = !!a; if (!a) return; m.position.set(...this.local(a.e, a.n, a.up || 0)); m.rotation.y = a.yaw; poseAstronaut(m, a, i === 0 && !!v.act);
        if (a.move && !(a.up > 0)) { const L = this.lastStep[i] || [1e9, 0]; if (Math.hypot(a.e - L[0], a.n - L[1]) > 0.24) { this.lastStep[i] = [a.e, a.n]; const side = (this.nStep & 1 ? 1 : -1) * 0.05, o = new THREE.Object3D(); o.position.set(...this.local(a.e - Math.sin(a.yaw) * side, a.n + Math.cos(a.yaw) * side, 0.012)); o.rotation.set(-Math.PI / 2, 0, a.yaw); o.scale.set(1.5, 0.8, 1); o.updateMatrix(); this.steps.setMatrixAt(this.nStep % 500, o.matrix); this.nStep++; this.steps.count = Math.min(500, this.nStep); this.steps.instanceMatrix.needsUpdate = true; } } });
    }
    // 먼지
    const blow = rk.thrustNow > 0 && trip.h != null && trip.h < 26 && ['final', 'ascent', 'approach'].includes(trip.phase), lc = blow ? this.site.local(rk.relPos, A) : null, n = blow ? Math.ceil((1 - trip.h / 26) * this.nd * dt * 1.1) : 0;
    for (let q = 0; q < n; q++) { const i = this.di = (this.di + 1) % this.nd, a = Math.random() * 6.283, r = 0.5 + Math.random() * (1 + trip.h * 0.15), s = 9 + Math.random() * 16; this.dp.set(this.local(lc.e + Math.cos(a) * r, lc.n + Math.sin(a) * r, 0.1), i * 3); this.dv.set([Math.cos(a) * s, 0.2 + Math.random() * 1.1, -Math.sin(a) * s], i * 3); this.dl[i] = 1.1 + Math.random(); }
    let any = false; for (let i = 0; i < this.nd; i++) { if (this.dl[i] <= 0) continue; any = true; this.dl[i] -= dt; if (this.dl[i] <= 0) { this.dp[i * 3 + 1] = -9999; continue; } for (let k = 0; k < 3; k++) this.dp[i * 3 + k] += this.dv[i * 3 + k] * dt; this.dv[i * 3 + 1] -= MOON.g * dt; }
    this.dust.visible = any; if (any) this.dust.geometry.attributes.position.needsUpdate = true;
  }
  // 카메라가 볼 곳 (비행체 기준): 탐사 중에는 우주비행사
  focus(trip) { const a = trip.eva && trip.phase === 'eva' && trip.eva.a[0]; if (!a) return null; return new THREE.Vector3(...this.local(a.e, a.n, 0.35 + (a.up || 0))).applyMatrix4(this.g.matrixWorld); }
}
