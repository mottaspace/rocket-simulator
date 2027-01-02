// 달의 모습: 바다(어두운 평원)·운석구덩이를 시작할 때 한 번 텍스처로 굽고, 가까이 가면 작은 구덩이를 더함
// 앞면(경도 0)은 언제나 지구를 향함. 바다와 큰 구덩이의 위치는 실제 달을 따름
import * as THREE from './vendor/three.module.min.js';
import { NOISE, SPH, SUN_DIR } from './world.js';
import { MOON } from './moon.js';

// [위도, 경도(동쪽 +), 반지름(°), 짙기]
const MARIA = [[33, -16, 18, 1], [28, 18, 10.5, 1], [8, 31, 13, 1], [17, 59, 7.5, 1], [-8, 51, 11, 0.9], [-15, 35, 5.5, 0.9], [-21, -17, 11, 0.9], [-24, -39, 6.5, 1], [18, -57, 19, 1], [-2, -52, 14, 0.9], [-10, -23, 7, 0.9], [13, 3, 4.5, 0.8], [7, -31, 9, 0.8], [57, -10, 7, 0.7], [57, 12, 7, 0.7], [56, 30, 5, 0.6], [38, 30, 5, 0.5], [-2, 87, 6, 0.6], [13, 87, 5, 0.6], [56, 81, 4, 0.6], [-19, -93, 5, 0.8], [27, 147, 4.5, 0.9], [-34, 163, 4, 0.8], [-20, 129, 3, 1], [-53, -169, 26, 0.28]];
// 밝은 빛줄기(광조)를 가진 젊은 구덩이: [위도, 경도, 반지름(°), 빛줄기 길이(°)]
const RAYS = [[-43.3, -11.4, 1.5, 34], [9.6, -20.1, 1.6, 13], [8.1, -38, 0.7, 9], [23.7, -47.5, 0.8, 7], [-8.9, 61, 2.1, 9], [36, 103, 0.7, 22], [-4, 156, 1.2, 12], [16, 46, 0.5, 7]];
const D2R = Math.PI / 180, dir = (la, lo) => new THREE.Vector3(Math.cos(la * D2R) * Math.cos(lo * D2R), Math.cos(la * D2R) * Math.sin(lo * D2R), Math.sin(la * D2R));

// 운석구덩이 무늬: 칸마다 하나씩 흩어 놓음. 반환 = 높이의 기울기(xyz), w = 밝은 가장자리
const CRATER = `
vec3 h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
vec4 craters(vec3 q, float keep, float soft){
  vec3 c = floor(q); vec3 g = vec3(0.0); float rim = 0.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) for (int k = -1; k <= 1; k++) {
    vec3 o = c + vec3(i, j, k), h = h33(o); if (h.x + h.y * 0.7 > keep) continue;
    vec3 w = h33(o + 17.3); float r = mix(0.16, 0.48, w.x * w.x);
    vec3 d = q - (o + 0.15 + 0.7 * w.yzx); float l = length(d), t = l / r; if (t > 1.9) continue;
    float fresh = 0.35 + 0.65 * h.z;
    float s = t < 1.0 ? 2.2 * t * smoothstep(soft * 0.3, soft * 0.3 + 0.35, t) * (1.0 - smoothstep(0.90, 1.0, t)) : -1.5 * exp(-(t - 1.0) * 3.5) * smoothstep(1.0, 1.06, t) * (1.0 - smoothstep(1.5, 1.9, t));
    g += d / max(l, 1e-4) * s * fresh; rim += fresh * exp(-abs(t - 1.02) * 9.0) * 0.5;
  }
  return vec4(g, rim);
}
`;

function bake(renderer, size, photo) {
  const rt = new THREE.WebGLRenderTarget(size, size / 2, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, depthBuffer: false, anisotropy: 8 });
  const mat = new THREE.ShaderMaterial({
    uniforms: { uM: { value: MARIA.map(m => new THREE.Vector4(...dir(m[0], m[1]).toArray(), m[2] * D2R)) }, uK: { value: MARIA.map(m => m[3]) }, uR: { value: RAYS.map(m => new THREE.Vector4(...dir(m[0], m[1]).toArray(), m[2] * D2R)) }, uL: { value: RAYS.map(m => m[3] * D2R) }, uP: { value: photo || null }, uHas: { value: photo ? 1 : 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `${NOISE}${SPH}${CRATER}
uniform vec4 uM[${MARIA.length}]; uniform float uK[${MARIA.length}]; uniform vec4 uR[${RAYS.length}]; uniform float uL[${RAYS.length}]; uniform sampler2D uP; uniform float uHas; varying vec2 vUv;
void main(){
  vec3 n = uvToDir(vUv);
  vec3 wob = vec3(fbm(n * 5.0 + 3.0, 5), fbm(n * 5.0 + 19.0, 5), fbm(n * 5.0 + 41.0, 5)) - 0.5;
  vec3 m = normalize(n + wob * 0.42);
  float sea = 0.0;
  for (int i = 0; i < ${MARIA.length}; i++) { float a = acos(clamp(dot(m, uM[i].xyz), -1.0, 1.0)) / uM[i].w; sea = max(sea, uK[i] * (1.0 - smoothstep(0.60, 1.14, a + (fbm(n * 22.0 + 7.0, 4) - 0.5) * 0.35))); }
  vec3 ph = vec3(0.0);
  if (uHas > 0.5) { ph = textureLod(uP, vUv, 0.0).rgb; sea = 1.0 - smoothstep(0.36, 0.56, dot(ph, vec3(0.3, 0.6, 0.1))); }   // 사진의 밝기로 바다를 구분
  float hi = 1.0 - sea * 0.85;
  vec3 g = vec3(0.0); float rim = 0.0; vec4 c;
  c = craters(n * 7.0, 0.55, 1.0);          g += c.xyz * 0.55 * hi * (1.0 - uHas);  rim += c.w * 0.3 * hi;
  c = craters(ROT3 * n * 17.0 + 5.0, 0.8, 0.8);  g += c.xyz * 0.75 * hi * (1.0 - 0.75 * uHas);  rim += c.w * 0.4 * hi;
  c = craters(n.zxy * 43.0 + 9.0, 0.85, 0.4);    g += c.xyz * mix(0.25, 0.85, hi); rim += c.w * 0.4 * hi;
  c = craters(ROT3 * n.yzx * 105.0, 0.8, 0.2);   g += c.xyz * mix(0.3, 0.8, hi);   rim += c.w * 0.35;
  c = craters(ROT3 * n.zxy * 240.0, 0.75, 0.1);  g += c.xyz * 0.6;
  float e = 0.004; vec3 q = n * 26.0;
  float f0 = fbm(q, 5); g += vec3(fbm(q + vec3(e * 26.0, 0, 0), 5) - f0, fbm(q + vec3(0, e * 26.0, 0), 5) - f0, fbm(q + vec3(0, 0, e * 26.0), 5) - f0) / e * 0.03 * mix(0.25, 1.0, hi);
  float ray = 0.0;
  for (int i = 0; i < ${RAYS.length}; i++) {
    vec3 C = uR[i].xyz; float a = acos(clamp(dot(n, C), -1.0, 1.0)), t = a / uR[i].w;
    vec3 X = normalize(cross(C, vec3(0.0, 0.0, 1.0))), Y = cross(C, X); float th = atan(dot(n, Y), dot(n, X));
    float st = pow(vnoise(vec3(cos(th), sin(th), float(i)) * 7.0), 2.0) * 1.7 + 0.35 * vnoise(vec3(cos(th), sin(th), float(i) + 9.0) * 23.0);
    ray += (1.0 - smoothstep(0.0, uL[i], a)) * st * smoothstep(1.0, 2.0, t) * 0.55 + (1.0 - smoothstep(1.0, 3.5, t)) * 0.6;
    vec3 u = normalize(n - C * dot(n, C) + 1e-6); g += u * (t < 1.0 ? 2.0 * t * smoothstep(0.35, 0.6, t) : -1.1 * exp(-(t - 1.0) * 3.0)) * (1.0 - smoothstep(2.0, 2.6, t));
  }
  float al = mix(0.62, 0.27, sea) * (0.80 + 0.40 * fbm(n * 14.0 + 2.0, 6)) + rim * 0.07 + ray * mix(0.24, 0.20, sea);
  if (uHas > 0.5) al = clamp(dot(ph, vec3(0.3, 0.6, 0.1)) * 1.02 + 0.10 * (fbm(n * 60.0, 4) - 0.5) * 0.5, 0.0, 1.0);
  // 기울기를 그 자리의 동쪽·북쪽 성분으로 저장
  vec3 E = normalize(vec3(-n.y, n.x, 1e-5)), N = cross(n, E);
  gl_FragColor = vec4(clamp(dot(g, E) * 0.25 + 0.5, 0.0, 1.0), clamp(dot(g, N) * 0.25 + 0.5, 0.0, 1.0), clamp(al, 0.0, 1.0), sea);
}`, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
  const sc = new THREE.Scene(); sc.add(quad); const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pt = renderer.getRenderTarget(), tm = renderer.toneMapping, ac = renderer.autoClear; renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = false;
  // 약한 기기가 멈추지 않도록 여러 띠로 나눠 그림
  const N = 16, H = size / 2; rt.scissorTest = true; rt.texture.generateMipmaps = false;
  for (let i = 0; i < N; i++) { rt.scissor.set(0, i * H / N, size, H / N); if (i === N - 1) rt.texture.generateMipmaps = true; renderer.setRenderTarget(rt); renderer.render(sc, cam); }
  rt.scissorTest = false; renderer.setRenderTarget(pt); renderer.toneMapping = tm; renderer.autoClear = ac;
  mat.dispose(); quad.geometry.dispose();
  return rt;
}

export class MoonView {
  constructor(scene, renderer) {
    this.renderer = renderer; this.size = 0; this.photo = null;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: null }, uSun: { value: new THREE.Vector3() }, uEarth: { value: new THREE.Vector3(1, 0, 0) }, uNear: { value: 0 }, uSky: { value: 0 }, uHole: { value: new THREE.Vector4(1, 0, 0, 2) }, uMap: { value: 0 } },
      vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec3 vN; varying vec3 vV;\nvoid main(){ vN = normalize(position); vec4 w = modelMatrix * vec4(position, 1.0); vV = transpose(mat3(modelMatrix)) * (cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w;\n#include <logdepthbuf_vertex>\n}',
      fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
${NOISE}${SPH}${CRATER}
uniform sampler2D uT; uniform vec3 uSun; uniform vec3 uEarth; uniform float uNear, uSky, uMap; uniform vec4 uHole; varying vec3 vN; varying vec3 vV;
void main(){
  #include <logdepthbuf_fragment>
  if (dot(normalize(vN), uHole.xyz) > uHole.w) discard;      // 착륙지 둘레는 자세한 지형이 대신 그림
  vec3 n = normalize(vN), E = normalize(vec3(-n.y, n.x, 1e-5)), N = cross(n, E), V = normalize(vV); float dist = length(vV);
  vec4 t = sampleSph(uT, n, 0.0); vec2 s = (t.rg - 0.5) * 4.0; float al = t.b;
  vec3 g = E * s.x + N * s.y;
#ifdef DETAIL
  if (uNear > 0.01) {          // 가까이: 작은 구덩이 (한 픽셀보다 작아지면 사라지게)
    float px = length(fwidth(n)); vec4 c;
    float k1 = uNear * (1.0 - smoothstep(0.15, 0.5, px * 620.0)), k2 = uNear * (1.0 - smoothstep(0.15, 0.5, px * 2100.0));
    if (k1 > 0.01) { c = craters(ROT3 * n * 620.0, 0.72, 0.3); g += c.xyz * 0.55 * k1; al += c.w * 0.05 * k1; }
    if (k2 > 0.01) { c = craters(n.yzx * 2100.0, 0.7, 0.3); g += c.xyz * 0.45 * k2; al += (fbm(n * 5200.0, 3) - 0.5) * 0.12 * k2; }
  }
#endif
  g -= n * dot(g, n);
  vec3 b = normalize(n - g * 0.42);
  float m0 = dot(n, uSun), mu0 = max(dot(b, uSun), 0.0) * smoothstep(-0.03, 0.05, m0), mu = max(dot(b, V), 0.05);
  // 달 먼지는 가장자리도 어두워지지 않고 고르게 밝음 (롬멜-젤리거 반사)
  float l = mix(mu0, 2.0 * mu0 / (mu0 + mu), 0.45);
  vec3 col = al * al * mix(vec3(1.0, 0.97, 0.93), vec3(0.95, 0.97, 1.0), t.a) * (l * 1.35 + uMap * 0.06);
  col += al * vec3(0.6, 0.75, 1.0) * 0.020 * (0.35 + max(dot(b, V), 0.0));       // 어두운 쪽도 윤곽은 보이게 (별빛, 실제보다 밝게)
  col += al * vec3(0.5, 0.7, 1.0) * 0.016 * max(dot(n, uEarth), 0.0);       // 지구에서 반사된 푸른 빛
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(MOON.R, 192, 96), this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = -800; scene.add(this.mesh);
  }
  // NASA 달 사진 (LRO 탐사선이 찍은 색 지도). 늦게 도착하면 그때 다시 구움
  loadPhoto(big, base = 'textures/') {
    if (this.asked && (this.asked === 'big' || !big)) return; this.asked = big ? 'big' : 'small';
    new THREE.TextureLoader().load(base + (big ? 'moon_4096.jpg' : 'moon_2048.jpg'), t => { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; if (this.photo) this.photo.dispose(); this.photo = t; if (this.size) { const s = this.size; this.size = 0; this.ensure(s, (this.mat.defines || {}).DETAIL !== undefined); } }, undefined, () => { this.asked = null; console.warn('달 사진을 불러오지 못해 그린 달을 써요'); });
  }
  ensure(size, detail) {
    if ((this.mat.defines || {}).DETAIL !== undefined !== detail) { this.mat.defines = detail ? { DETAIL: 1 } : {}; this.mat.needsUpdate = true; }
    if (size === this.size) return;
    if (this.rt) this.rt.dispose(); this.size = size; this.rt = bake(this.renderer, size, this.photo); this.mat.uniforms.uT.value = this.rt.texture;
  }
  // pos: 지구 기준 달 위치, origin: 화면 원점(로켓)
  update(pos, origin, camera, geoCamAlt, map) {
    const M = this.mesh, u = this.mat.uniforms, x = new THREE.Vector3(-pos[0], -pos[1], -pos[2]).normalize(), z = new THREE.Vector3(0, 0, 1), y = new THREE.Vector3().crossVectors(z, x);
    M.position.set(pos[0] - origin[0], pos[1] - origin[1], pos[2] - origin[2]);
    M.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); M.updateMatrixWorld(true);
    u.uSun.value.copy(SUN_DIR).applyQuaternion(M.quaternion.clone().invert());
    const d = M.position.distanceTo(camera.position) - MOON.R; u.uNear.value = map ? 0 : Math.max(0, Math.min(1, (150000 - d) / 90000)); u.uMap.value = map ? 1 : 0;
    // 지구 대기 속에서 볼 때: 하늘빛 위에 밝은 부분만 더해 낮달처럼
    const sky = !map && geoCamAlt < 60000, bl = sky ? THREE.AdditiveBlending : THREE.NoBlending;
    if (this.mat.blending !== bl) { this.mat.blending = bl; this.mat.transparent = sky; this.mat.depthWrite = !sky; this.mat.needsUpdate = true; }
  }
}
