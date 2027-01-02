// 실사풍 3D 장면: 셰이더 행성·구름층·하늘·대기, 발사장 지면, 구름 덩어리, 별, 배기 연기
import * as THREE from './vendor/three.module.min.js';
import { PLANET, V } from './physics3d.js';
import { PAD_ORIGIN } from './surfaces.js';
import { toFx } from './shading.js';
import { LaunchComplex, PAD_TERRAIN_R } from './launchpad.js';
import { RANGE, LAND_GLSL, Terrain, loadLand, landUniforms, redMap, bilinear, treeGeometry, platDist } from './terrain.js';

const DPR = window.devicePixelRatio || 1;
export const TIERS = {
  high:   { key: 'high',   name: '높음', pixelRatio: Math.min(DPR, 2),    planet: [256, 128], cap: [64, 128], oct: 8, bake: 8192, shadows: true,  bloom: true,  particles: 500, puffs: 260, stars: 5000, trees: 3200 },
  medium: { key: 'medium', name: '중간', pixelRatio: Math.min(DPR, 1.25), planet: [160, 80],  cap: [40, 80],  oct: 7, bake: 2048, shadows: false, bloom: false, particles: 220, puffs: 110, stars: 2500, trees: 1100 },
  low:    { key: 'low',    name: '낮음', pixelRatio: Math.min(DPR, 1) * 0.6, planet: [96, 48], cap: [24, 48], oct: 6, bake: 1024, shadows: false, bloom: false, particles: 90, puffs: 30, stars: 1200, trees: 260 },
};
export const TIER_ORDER = ['high', 'medium', 'low'];
export const PAD = [0, PLANET.R, 0];
export const SUN_DIR = new THREE.Vector3(0.55, 0.62, 0.56).normalize();
export const CLOUD_ALT = 3200;

// ── GLSL 공통: 해시·값 잡음·fbm, 행성 표면색 ──
export const NOISE = `
float hash13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z); }
const mat3 ROT3 = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
float fbm(vec3 p, int oct){ float a = 0.0, w = 0.5; for (int i = 0; i < 10; i++){ if (i >= oct) break; a += w * vnoise(p); p = ROT3 * p * 2.03; w *= 0.5; } return a / (1.0 - pow(0.5, float(oct))); }
`;
const SURFACE = `
uniform int uOct;
vec3 surface(vec3 n, out float water){
  float pad = smoothstep(0.990, 1.0, n.y);                       // 발사장(+y) 주변은 육지
  float c = fbm(n * 1.6 + vec3(3.1, 1.7, -2.3), uOct) + pad * 0.3;
  float mtn = 1.0 - abs(fbm(n * 6.0 + 7.0, max(uOct - 2, 2)) * 2.0 - 1.0);
  float h = c - 0.53 + mtn * 0.06 * smoothstep(0.53, 0.62, c);
  float lat = abs(n.z);
  water = 1.0 - smoothstep(-0.004, 0.004, h);
  vec3 deep = vec3(0.004, 0.018, 0.06), shallow = vec3(0.01, 0.09, 0.15);
  vec3 sea = mix(deep, shallow, smoothstep(-0.09, 0.0, h));
  float moist = fbm(n * 3.2 + 11.0, 4) + pad * 0.35 - smoothstep(0.15, 0.32, lat) * (1.0 - smoothstep(0.32, 0.48, lat)) * 0.25;
  vec3 desert = vec3(0.42, 0.31, 0.18), grass = vec3(0.09, 0.17, 0.05), forest = vec3(0.025, 0.075, 0.025), tundra = vec3(0.20, 0.19, 0.15), rock = vec3(0.17, 0.15, 0.13);
  vec3 land = mix(desert, grass, smoothstep(0.42, 0.56, moist));
  land = mix(land, forest, smoothstep(0.56, 0.70, moist));
  land = mix(land, tundra, smoothstep(0.55, 0.72, lat));
  land = mix(land, rock, smoothstep(0.10, 0.20, h));
  land *= 0.78 + 0.44 * fbm(n * 48.0, 3);
  float snow = max(smoothstep(0.20, 0.26, h), smoothstep(0.84, 0.90, lat + (fbm(n * 9.0, 3) - 0.5) * 0.08));
  vec3 col = mix(sea, land, 1.0 - water);
  float seaIce = smoothstep(0.90, 0.94, lat + (fbm(n * 7.0, 3) - 0.5) * 0.06);
  col = mix(col, vec3(0.80, 0.84, 0.90), max(snow * (1.0 - water), seaIce));
  water *= 1.0 - seaIce;
  return col;
}
`;
const LOGV = ['#include <common>', '#include <logdepthbuf_pars_vertex>'].join('\n');
const LOGF = ['#include <common>', '#include <logdepthbuf_pars_fragment>'].join('\n');
const OUT = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';

// 구면 ↔ 텍스처 좌표 (행성 축 = z). 경도 이음매에서 밉맵이 튀지 않게 두 u 중 변화가 작은 쪽을 쓴다(Tarini)
export const SPH = `
vec2 dirToUv(vec3 n){ return vec2(atan(n.y, n.x) / 6.2831853 + 0.5, asin(clamp(n.z, -1.0, 1.0)) / 3.1415927 + 0.5); }
vec3 uvToDir(vec2 uv){ float lon = (uv.x - 0.5) * 6.2831853, lat = (uv.y - 0.5) * 3.1415927; return vec3(cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat)); }
vec4 sampleSph(sampler2D t, vec3 n, float du){
  vec2 uv = dirToUv(n); uv.x += du;
  vec2 a = vec2(fract(uv.x), uv.y), b = vec2(fract(uv.x + 0.5) - 0.5, uv.y);
  vec2 dxa = dFdx(a), dya = dFdy(a), dxb = dFdx(b), dyb = dFdy(b);
  return (abs(dxa.x) + abs(dya.x) <= abs(dxb.x) + abs(dyb.x)) ? textureGrad(t, a, dxa, dya) : textureGrad(t, b, dxb, dyb);
}
`;

// ── NASA 지구 사진 (NASA Earth Observatory: Blue Marble Next Generation, Earth at Night 2012) ──
// 발사장(게임 좌표 +y)이 나로우주센터(북위 34.43°, 동경 127.53°)에 오도록 지구를 돌려 붙인다
export const LAUNCH_SITE = { name: '나로우주센터', lat: 34.43243, lon: 127.53524 };
function earthBasis() {
  const f = LAUNCH_SITE.lat * Math.PI / 180, l = LAUNCH_SITE.lon * Math.PI / 180;
  const up = [Math.cos(f) * Math.cos(l), Math.cos(f) * Math.sin(l), Math.sin(f)];
  const north = [-Math.sin(f) * Math.cos(l), -Math.sin(f) * Math.sin(l), Math.cos(f)];
  const west = V.cross(up, north);            // 게임 +x = 서쪽 (게임 동쪽 = -x)
  return { up, north, west };
}
const EB = earthBasis();
// 게임 월드 방향 → 지구 방향 (열 = 게임 x, y, z 축의 지구 좌표)
export const EARTH_ROT = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(...EB.west), new THREE.Vector3(...EB.up), new THREE.Vector3(...EB.north)));
export function toEarthDir(n) {
  return [EB.west[0] * n[0] + EB.up[0] * n[1] + EB.north[0] * n[2], EB.west[1] * n[0] + EB.up[1] * n[1] + EB.north[1] * n[2], EB.west[2] * n[0] + EB.up[2] * n[1] + EB.north[2] * n[2]];
}
// CPU에서 사진 색 읽기 (발사장 주변 지면 색·바다 판정)
function sampleImg(img, d) {
  const u = Math.atan2(d[1], d[0]) / (2 * Math.PI) + 0.5, v = Math.asin(Math.max(-1, Math.min(1, d[2]))) / Math.PI + 0.5;
  const x = Math.min(img.width - 1, Math.floor(u * img.width)), y = Math.min(img.height - 1, Math.floor((1 - v) * img.height)), k = (y * img.width + x) * 4;
  return [img.data[k], img.data[k + 1], img.data[k + 2]];
}
function imageData(image) {
  const cv = document.createElement('canvas'); cv.width = image.width; cv.height = image.height;
  const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(image, 0, 0);
  return c.getImageData(0, 0, cv.width, cv.height);
}
const PHONE = Math.min(screen.width, screen.height) < 600;
export async function loadEarth(tierKey, base = 'textures/') {
  const L = new THREE.TextureLoader(), big = tierKey === 'high' && !PHONE;
  const load = (f, srgb) => L.loadAsync(base + f).then(t => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t; });
  const [day, water, night, clouds, land] = await Promise.all([
    load(big ? 'earth_day_8192.jpg' : tierKey === 'low' || (PHONE && tierKey !== 'high') ? 'earth_day_2048.jpg' : 'earth_day_4096.jpg', true), load('earth_water_4096.png', false), load('earth_night_2048.jpg', true),
    load('earth_clouds_2048.jpg', false).catch(() => null),   // 없으면 코드로 만든 구름
    loadLand(PHONE && tierKey === 'high' ? 'medium' : tierKey, base).catch(e => { console.warn('발사장 둘레 지형을 불러오지 못했어요', e); return null; }),
  ]);
  return { day, water, night, clouds, land, waterMap: redMap(water.image, 2048, 1024), dayImg: land ? null : imageData(day.image) };
}

// 행성 표면·구름 무늬를 시작할 때 한 번만 텍스처로 구워 둔다 (매 프레임 잡음 계산을 피해 휴대폰에서도 가볍게)
function bakePlanet(renderer, size, oct, earth) {
  const mk = () => new THREE.WebGLRenderTarget(size, size / 2, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, depthBuffer: false });
  const surf = mk(), cloud = mk();
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMode: { value: 0 }, uOct: { value: oct }, uNasa: { value: earth ? 1 : 0 }, uRot: { value: EARTH_ROT }, uDay: { value: earth ? earth.day : null }, uWater: { value: earth ? earth.water : null }, uNight: { value: earth ? earth.night : null }, uClouds: { value: earth ? earth.clouds : null }, uReal: { value: earth && earth.clouds ? 1 : 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `${NOISE}${SURFACE}${SPH}
uniform int uMode; uniform int uNasa; uniform mat3 uRot; uniform sampler2D uDay; uniform sampler2D uWater; uniform sampler2D uNight; uniform sampler2D uClouds; uniform int uReal; varying vec2 vUv;
void main(){
  vec3 n = uvToDir(vUv);
  vec2 e = dirToUv(uRot * n);
  if (uMode == 0) {
    float water; vec3 c;
    if (uNasa == 1) { c = texture2D(uDay, e).rgb; water = texture2D(uWater, e).r; c *= mix(1.0, 0.85, water); }
    else c = surface(n, water);
    gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)), water);
  } else {
    float big = fbm(n * 1.9 + 2.0, 3);
    float cov = fbm(n * 6.0, uOct) + (big - 0.5) * 0.55 + smoothstep(0.997, 1.0, n.y) * 0.14;
    float city = smoothstep(0.70, 0.82, vnoise(n * 220.0)) * smoothstep(0.45, 0.65, fbm(n * 9.0, 3));
    if (uNasa == 1) { vec3 nl = texture2D(uNight, e).rgb; city = smoothstep(0.18, 0.6, dot(nl, vec3(0.5, 0.4, 0.1))) * (1.0 - texture2D(uWater, e).r * 0.8); }
    float cl = smoothstep(0.62, 0.80, cov);
    if (uReal == 1) { float k = texture2D(uClouds, e).r; cl = clamp(smoothstep(0.10, 0.92, k + (fbm(n * 60.0, 3) - 0.5) * 0.16 * smoothstep(0.1, 0.4, k)), 0.0, 1.0); }   // 실제 구름 사진 + 잔무늬
    gl_FragColor = vec4(cl, city, 0.0, 1.0);
  }
}`,
    depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
  const sc = new THREE.Scene(); sc.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prevTarget = renderer.getRenderTarget(), prevTM = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setRenderTarget(surf); renderer.render(sc, cam);
  mat.uniforms.uMode.value = 1;
  renderer.setRenderTarget(cloud); renderer.render(sc, cam);
  renderer.setRenderTarget(prevTarget); renderer.toneMapping = prevTM;
  mat.dispose(); quad.geometry.dispose();
  if (earth) for (const t of [earth.day, earth.night, earth.water, earth.clouds]) if (t) t.dispose();   // 구운 뒤에는 원본을 그래픽 메모리에서 내림
  return { surf, cloud };
}

// 지구를 비추는 햇빛 방향. 달로 오가는 먼 우주에서는 지구의 밤 쪽만 보이는 날에도
// 아폴로 11호 때처럼 반 넘게 밝은 지구가 보이도록 카메라 쪽으로 조금 돌림 (가까이서는 실제 방향)
const EARTH_SUN = new THREE.Vector3().copy(SUN_DIR), PHASE_MAX = 1.15, eV = new THREE.Vector3(), eQ = new THREE.Vector3();
// 멀리서 본 지표의 빛 (지구와 발사장 둘레 지형이 함께 씀)
const SHADE = `
uniform sampler2D uCloud; uniform vec3 uSun; uniform float uRim; uniform float uHaze; uniform float uHazeDist; uniform vec3 uHazeColor;
vec3 shadePlanet(vec3 alb, float water, vec3 n, vec3 pw){
  float dist = length(cameraPosition - pw);
  alb *= mix(1.0, 0.82 + 0.36 * vnoise(n * 2600.0), (1.0 - water) * (1.0 - smoothstep(20000.0, 120000.0, dist)));
  vec3 Vd = normalize(cameraPosition - pw);
  float far = uRim * smoothstep(40000.0, 160000.0, dist);                          // 우주에서 본 바다는 짙은 남색, 땅은 옅은 공기에 조금 바램
  alb = mix(alb, mix(mix(alb, vec3(dot(alb, vec3(0.3, 0.6, 0.1))), 0.18) * 1.15, vec3(0.004, 0.014, 0.036) + alb * 0.55, water), far);
  float ndl = dot(n, uSun);
  vec3 sunCol = vec3(1.0, 0.96, 0.90) * 3.2;
  vec3 tint = mix(vec3(1.0, 0.45, 0.25), vec3(1.0), smoothstep(0.0, 0.35, ndl));
  vec3 col = alb * (sunCol * tint * max(ndl, 0.0) + vec3(0.015, 0.02, 0.035));
  vec3 H = normalize(uSun + Vd);
  col += water * sunCol * tint * pow(max(dot(n, H), 0.0), mix(90.0, 45.0, far)) * mix(0.5, 0.07, far) * step(0.0, ndl);
  float day = smoothstep(-0.08, 0.15, ndl);
  float city = (1.0 - water) * sampleSph(uCloud, n, 0.0).g;
  col += vec3(1.0, 0.62, 0.28) * city * 0.35 * (1.0 - day);
  float fres = pow(1.0 - max(dot(n, Vd), 0.0), 3.0);
  col = mix(col, vec3(0.22, 0.45, 1.0) * (0.04 + 1.6 * max(ndl + 0.15, 0.0)), fres * 0.62 * uRim);
  col = mix(col, uHazeColor, (1.0 - exp(-dist / uHazeDist)) * uHaze);
  return col;
}
`;
function planetMaterial(baked, earth) {
  return new THREE.ShaderMaterial({
    uniforms: { uSun: { value: EARTH_SUN }, uSurf: { value: baked.surf.texture }, uCloud: { value: baked.cloud.texture }, uRim: { value: 1 }, uHaze: { value: 0 }, uHazeDist: { value: 60000 }, uHazeColor: { value: new THREE.Color() }, uCut: { value: 0 }, ...landUniforms(earth, EARTH_ROT) },
    vertexShader: `${LOGV}
varying vec3 vN; varying vec3 vW;
void main(){ vN = normalize(position); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
#include <logdepthbuf_vertex>
}`,
    fragmentShader: `${LOGF}
${NOISE}${SPH}${LAND_GLSL}
uniform float uCut; uniform sampler2D uSurf;${SHADE}
varying vec3 vN; varying vec3 vW;
void main(){
#include <logdepthbuf_fragment>
  vec3 n = normalize(vN);
  vec2 P = localOf(n); float gd = length(P);
  if (gd < uCut) discard;                                                          // 가까이서는 지형(terrain.js)이 대신 그림
  vec3 nw = uLand > 0.5 && gd < RANGE ? warpDir(P, gd) : n;
  vec4 s = sampleSph(uSurf, nw, 0.0); s = landTex(P, gd, nw, vec4(pow(s.rgb, vec3(2.2)), s.a));
  vec3 alb = s.rgb; float water = s.a;
  vec3 col = shadePlanet(alb, water, n, vW);
  float dist = length(cameraPosition - vW), sea = water * (1.0 - smoothstep(6000.0, 20000.0, dist));       // 바다 가까이에서는 물결과 하늘빛 (발사장 둘레 바다와 같은 느낌)
  if (sea > 0.001) {
    vec3 q = n * 400000.0; float k1 = 1.0 - smoothstep(200.0, 1600.0, dist), k2 = 1.0 - smoothstep(1500.0, 9000.0, dist);
    vec3 w = (vec3(vnoise(q * 0.16), vnoise(q * 0.16 + 19.0), vnoise(q * 0.16 + 41.0)) - 0.5) * 0.34 * k1 + (vec3(vnoise(q * 0.035 + 7.0), vnoise(q * 0.035 + 53.0), vnoise(q * 0.035 + 87.0)) - 0.5) * 0.24 * k2;
    vec3 nw2 = normalize(n + w), Vd = normalize(cameraPosition - vW); float day = smoothstep(-0.1, 0.35, dot(n, uSun)), fr = pow(1.0 - clamp(dot(nw2, Vd), 0.0, 1.0), 4.0);
    vec3 c = (vec3(0.012, 0.05, 0.10) + alb * 1.5) * (0.55 + 0.6 * max(dot(nw2, uSun), 0.0)) + vec3(0.27, 0.42, 0.70) * (0.03 + 0.55 * fr) + vec3(1.0, 0.95, 0.88) * pow(max(dot(nw2, normalize(uSun + Vd)), 0.0), 180.0) * 0.8;
    col = mix(col, mix(c * (0.03 + 0.97 * day), uHazeColor, (1.0 - exp(-dist / uHazeDist)) * uHaze), sea);
  }
  gl_FragColor = vec4(col, 1.0);
  ${OUT}
}`,
  });
}

function cloudMaterial(baked) {
  return new THREE.ShaderMaterial({
    uniforms: { uSun: { value: EARTH_SUN }, uCloud: { value: baked.cloud.texture }, uTime: { value: 0 }, uHaze: { value: 0 }, uHazeDist: { value: 60000 }, uHazeColor: { value: new THREE.Color() }, uShell: { value: 1 }, uCover: { value: 1 } },
    vertexShader: `${LOGV}
varying vec3 vN; varying vec3 vW;
void main(){ vN = normalize(position); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
#include <logdepthbuf_vertex>
}`,
    fragmentShader: `${LOGF}
${NOISE}${SPH}
uniform sampler2D uCloud; uniform vec3 uSun; uniform float uTime; uniform float uHaze; uniform float uHazeDist; uniform vec3 uHazeColor; uniform float uShell; uniform float uCover;
varying vec3 vN; varying vec3 vW;
void main(){
#include <logdepthbuf_fragment>
  vec3 n = normalize(vN);
  float c = clamp(sampleSph(uCloud, n, uTime * 0.000004).r * uCover, 0.0, 1.0) * uShell;
  float dist = length(cameraPosition - vW);
  c = clamp(c * mix(1.0, 0.7 + 0.6 * vnoise(n * 1500.0), (1.0 - smoothstep(15000.0, 150000.0, dist))), 0.0, 1.0);
  if (c < 0.01) discard;
  float ndl = dot(n, uSun);
  vec3 tint = mix(vec3(1.0, 0.55, 0.35), vec3(1.0), smoothstep(0.0, 0.35, ndl));
  vec3 Vd = normalize(cameraPosition - vW);
  float under = step(dot(n, Vd), 0.0);
  float shade = mix(1.0, 0.55 + 0.25 * (1.0 - c), under);
  vec3 col = vec3(0.92) * (2.3 * tint * smoothstep(-0.12, 0.45, ndl) * shade + 0.03);
  col = mix(col, uHazeColor, (1.0 - exp(-dist / uHazeDist)) * uHaze);
  gl_FragColor = vec4(col, c * 0.96);
  ${OUT}
}`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
}

function skyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uSun: { value: SUN_DIR }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uAlt: { value: 0 }, uDip: { value: 0 }, uFlash: { value: 0 }, uGloom: { value: 0 }, uFog: { value: 0 }, uFogC: { value: new THREE.Color() } },
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `uniform vec3 uSun; uniform vec3 uUp; uniform float uAlt; uniform float uDip; uniform float uFlash; uniform float uGloom; uniform float uFog; uniform vec3 uFogC; varying vec3 vD;
void main(){
  vec3 d = normalize(vD);
  float e = dot(d, uUp) + uDip;                         // 고도가 높을수록 지평선이 내려감
  float dens = exp(-uAlt / 9000.0);
  float sunUp = dot(uSun, uUp);
  float mu = max(dot(d, uSun), 0.0);
  vec3 zenith = vec3(0.02, 0.09, 0.36), horizonC = vec3(0.30, 0.47, 0.78);
  vec3 col = mix(zenith, horizonC, pow(1.0 - clamp(e, 0.0, 1.0), 5.0));
  col = mix(col, vec3(0.30, 0.36, 0.42), (1.0 - smoothstep(-0.12, 0.0, e)));
  col += vec3(1.0, 0.78, 0.5) * pow(mu, 10.0) * 0.45;      // 해 주변 산란
  float daylight = smoothstep(-0.25, 0.2, sunUp);
  // 노을: 해가 낮을수록 해 쪽 지평선이 붉어짐
  float dusk = (1.0 - smoothstep(0.08, 0.38, sunUp)) * smoothstep(-0.28, -0.02, sunUp);
  float low = pow(1.0 - clamp(e, 0.0, 1.0), 4.0), side = 0.5 + 0.5 * dot(d, normalize(uSun - uUp * sunUp + 1e-5));
  col = mix(col, vec3(1.15, 0.42, 0.13), dusk * low * side * side * 0.85);
  col = mix(col, vec3(0.42, 0.24, 0.36), dusk * low * (1.0 - side) * 0.5);
  col *= daylight;
  col += vec3(0.0035, 0.006, 0.014) * (1.0 + 1.6 * low) * (1.0 - daylight);     // 달 없는 밤하늘의 희미한 빛
  vec3 space = vec3(0.0);
  col = mix(space, col, pow(dens, 0.55));
  float glow = (1.0 - smoothstep(0.0, 0.012, abs(e))) * (1.0 - dens) * smoothstep(0.0, 0.3, 1.0 - dens) * 0.9;
  col += vec3(0.25, 0.5, 1.0) * glow * max(sunUp + 0.3, 0.0);   // 우주에서 본 대기 띠
  col = mix(col, vec3(0.32, 0.34, 0.38) * 0.6 * max(daylight, 0.025), uGloom);                   // 흐린 날·뇌우
  col += vec3(1.0, 0.95, 0.88) * smoothstep(0.99955, 0.99985, mu) * 40.0 * (1.0 - uGloom); // 태양 원반
  col = mix(col, uFogC * (1.0 + 0.5 * pow(mu, 6.0) * daylight), uFog * (1.0 - 0.25 * smoothstep(0.2, 1.0, e)));   // 안개
  col += vec3(0.8, 0.85, 1.0) * uFlash;
  gl_FragColor = vec4(col, 1.0);
  ${OUT}
}`,
    side: THREE.BackSide, depthWrite: false, depthTest: false,
  });
}

// 우주에서 본 대기 띠: 눈길이 지표 위 몇 m를 스치는지 재서, 땅에 붙은 얇은 층이 가장 밝고 위로 갈수록 사라지게
function atmosMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uSun: { value: EARTH_SUN }, uAlpha: { value: 1 }, uR: { value: PLANET.R } },
    vertexShader: `${LOGV}
varying vec3 vW; varying vec3 vC;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vC = modelMatrix[3].xyz; gl_Position = projectionMatrix * viewMatrix * w;
#include <logdepthbuf_vertex>
}`,
    fragmentShader: `${LOGF}
uniform vec3 uSun; uniform float uAlpha; uniform float uR; varying vec3 vW; varying vec3 vC;
void main(){
#include <logdepthbuf_fragment>
  vec3 rd = normalize(vW - cameraPosition), oc = vC - cameraPosition;
  vec3 q = rd * dot(oc, rd) - oc;                       // 지구 중심에서 눈길까지 가장 가까운 점
  float h = max(0.0, length(q) - uR), px = fwidth(h);
  float hs = max(5200.0, px * 0.9);                     // 아주 멀리서는 한 화소보다 얇아지지 않게
  float a = exp(-h / hs) * min(1.0, 5200.0 / hs * 1.6) * (1.0 - smoothstep(45000.0, 65000.0, h));
  float ndl = dot(normalize(q), uSun);
  float day = smoothstep(-0.18, 0.25, ndl), dusk = smoothstep(-0.22, -0.02, ndl) * (1.0 - smoothstep(0.0, 0.28, ndl));
  vec3 col = mix(vec3(0.16, 0.42, 1.0), vec3(0.55, 0.78, 1.0), exp(-h / (hs * 0.5)));
  col = mix(col, vec3(1.0, 0.45, 0.16), dusk * 0.75 * exp(-h / (hs * 0.8)));
  gl_FragColor = vec4(col * a * max(day, dusk * 0.6) * 1.5 * uAlpha, 1.0);
  ${OUT}
}`,
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

// ── 입체 구름: 인스턴스 빌보드(한 번에 그림). 카메라에 너무 가까우면 흐려져 구름 속을 지나는 느낌 ──
const cloudPuffShader = {
  uniforms: { uTex: { value: null }, uBase: { value: new THREE.Color(0.55, 0.58, 0.64) }, uTop: { value: new THREE.Color(1, 1, 1) }, uLight: { value: 1 }, uOpacity: { value: 1 }, uFar: { value: 60000 }, uHazeColor: { value: new THREE.Color() }, uHaze: { value: 0 } },
  vertexShader: `${LOGV}
attribute vec3 iOffset; attribute float iSize; attribute float iShade; attribute float iSeed; attribute float iAlpha;
varying vec2 vUv; varying float vShade; varying float vDist; varying float vSize; varying float vAlpha;
void main(){
  vec4 mv = modelViewMatrix * vec4(iOffset, 1.0);
  float a = iSeed * 6.2831; vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy;
  mv.xy += p * iSize;
  vUv = uv; vShade = iShade; vDist = -mv.z; vSize = iSize; vAlpha = iAlpha;
  gl_Position = projectionMatrix * mv;
#include <logdepthbuf_vertex>
}`,
  fragmentShader: `${LOGF}
uniform sampler2D uTex; uniform vec3 uBase; uniform vec3 uTop; uniform float uLight; uniform float uOpacity; uniform float uFar; uniform vec3 uHazeColor; uniform float uHaze;
varying vec2 vUv; varying float vShade; varying float vDist; varying float vSize; varying float vAlpha;
void main(){
#include <logdepthbuf_fragment>
  vec4 t = texture2D(uTex, vUv);
  float a = t.a * vAlpha * uOpacity;
  a *= smoothstep(0.08, 0.55, vDist / vSize);            // 카메라가 구름 속에 들어가면 투명하게
  a *= 1.0 - smoothstep(uFar * 0.6, uFar, vDist);
  if (a < 0.01) discard;
  vec3 col = mix(uBase, uTop, clamp(vShade * 0.8 + t.r * 0.35, 0.0, 1.0)) * uLight;
  col = mix(col, uHazeColor, (1.0 - exp(-vDist / 40000.0)) * uHaze);
  gl_FragColor = vec4(col, a);
  ${OUT}
}`,
};
// 뭉게구름 조각 텍스처: 여러 겹의 둥근 덩어리, 위쪽이 밝음 (r = 밝기, a = 투명도)
function cloudPuffTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  for (let i = 0; i < 34; i++) {
    const ang = hash(i, 1, 1) * Math.PI * 2, r = Math.sqrt(hash(i, 2, 2)) * 34, x = 64 + Math.cos(ang) * r, y = 66 + Math.sin(ang) * r * 0.75, s = 14 + hash(i, 3, 3) * 26;
    const g = c.createRadialGradient(x, y, 0, x, y, s);
    const sh = Math.round(255 - (y - 30) * 1.1);
    g.addColorStop(0, `rgba(${sh},${sh},${sh},0.5)`); g.addColorStop(1, `rgba(${sh},${sh},${sh},0)`);
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; return t;
}

const particleShader = {
  uniforms: { uScale: { value: 500 }, uMax: { value: 64 }, uColor: { value: new THREE.Color(0.85, 0.85, 0.88) }, uLight: { value: 1 }, uFire: { value: new THREE.Color(0, 0, 0) }, uFireP: { value: new THREE.Vector3() } },
  vertexShader: `${LOGV}
attribute float aSize; attribute float aAlpha; attribute vec3 aVel; varying float vA; varying vec3 vFire; varying vec3 vStreak;
uniform float uScale; uniform float uMax; uniform vec3 uFire; uniform vec3 uFireP;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec2 mo = (mv - modelViewMatrix * vec4(position - aVel / 48.0, 1.0)).xy; float ml = length(mo);   // 셔터(1/48초) 동안 움직인 거리
  float st = 1.0 + min(1.4, ml / max(0.5, aSize * 0.5)); vStreak = vec3(ml > 1e-4 ? mo / ml : vec2(1.0, 0.0), st);
  vec3 fd = position - uFireP; vFire = uFire * (1.0 / (1.0 + dot(fd, fd) / 260.0));
  gl_PointSize = min(uMax * st, aSize * st * uScale / max(0.1, -mv.z)); gl_Position = projectionMatrix * mv; vA = aAlpha / sqrt(st);
#include <logdepthbuf_vertex>
}`,
  fragmentShader: `${LOGF}
uniform vec3 uColor; uniform float uLight; varying float vA; varying vec3 vFire; varying vec3 vStreak;
void main(){
#include <logdepthbuf_fragment>
  vec2 q = gl_PointCoord - 0.5, dir = vec2(vStreak.x, -vStreak.y);
  float d = length(vec2(dot(q, dir), dot(q, vec2(-dir.y, dir.x)) * vStreak.z)); if (d > 0.5) discard;
  float s = 0.75 + 0.25 * (0.5 - q.y);
  gl_FragColor = vec4(uColor * (uLight * s + vFire), vA * (1.0 - smoothstep(0.15, 0.5, d)));
  ${OUT}
}`,
};

// ── CPU 쪽 잡음 (지면 색·배치용) ──
function hash(x, y, z) { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, 0), b = hash(xi + 1, yi, 0), c = hash(xi, yi + 1, 0), d = hash(xi + 1, yi + 1, 0);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm2(x, y, o) { let a = 0, f = 1, w = 0.5; for (let i = 0; i < o; i++) { a += w * noise2(x * f, y * f); f *= 2.03; w *= 0.5; } return a; }

function canvasTexture(size, draw) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  draw(cv.getContext('2d'), size);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function softTexture(inner, outer) {
  return canvasTexture(64, (ctx) => { const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 32); g.addColorStop(0, inner); g.addColorStop(1, outer); ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64); });
}
// 뭉게구름 한 덩어리 텍스처 (여러 원을 겹쳐 가장자리가 불규칙하게)
function puffTexture() {
  return canvasTexture(128, (ctx) => {
    for (let i = 0; i < 26; i++) {
      const a = hash(i, 1, 1) * Math.PI * 2, r = Math.sqrt(hash(i, 2, 2)) * 36, x = 64 + Math.cos(a) * r, y = 70 + Math.sin(a) * r * 0.6, s = 18 + hash(i, 3, 3) * 26;
      const g = ctx.createRadialGradient(x, y, 0, x, y, s);
      const sh = 255 - Math.round((y - 40) * 0.9);
      g.addColorStop(0, `rgba(${sh},${sh},${Math.min(255, sh + 6)},0.55)`); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    }
  });
}
function groundTexture() {
  const t = canvasTexture(256, (ctx, s) => {
    const img = ctx.createImageData(s, s), d = img.data;
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
      const n = fbm2(i / 24, j / 24, 4), m = noise2(i / 3, j / 3);
      const v = 205 + (n - 0.5) * 100 + (m - 0.5) * 40, k = (j * s + i) * 4;
      d[k] = v * 0.97; d[k + 1] = v; d[k + 2] = v * 0.9; d[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });
  t.colorSpace = THREE.NoColorSpace; // 밝기 변화만 곱하는 디테일 텍스처
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

// 발사장에서 동쪽 e, 북쪽 n(m) 떨어진 지표점 (발사장 기준 좌표, 고도 h)
export function surfaceOffset(e, n, h = 0) {
  const d = Math.hypot(e, n), th = d / PLANET.R, R = PLANET.R + h;
  const ux = d > 0 ? e / d : 0, uz = d > 0 ? n / d : 0;
  return [R * Math.sin(th) * ux, R * Math.cos(th) - PLANET.R, R * Math.sin(th) * uz];
}

export class World {
  constructor(scene, tier, renderer, earth) {
    this.scene = scene; this.renderer = renderer; this.earth = earth || null;
    this.root = new THREE.Group();
    this.padRoot = new THREE.Group();
    this.padRoot.position.set(PAD[0], PAD[1], PAD[2]);
    this.root.add(this.padRoot);
    scene.add(this.root);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), skyMaterial());
    this.sky.renderOrder = -1000; this.sky.frustumCulled = false;
    scene.add(this.sky);
    this.time = 0;
    this.build(tier);
  }

  dispose() {
    const kill = o => o.traverse(c => { if (c.geometry) c.geometry.dispose(); if (c.material) [].concat(c.material).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); });
    [this.planet, this.cloudShell, this.atmos, this.ground, this.pad, this.trees, this.stars, this.particles].forEach(o => { if (o) { if (o.parent) o.parent.remove(o); kill(o); } });
  }

  build(tier) {
    this.dispose();
    if (this.clouds) { this.padRoot.remove(this.clouds); this.clouds = null; }
    this.tier = tier;
    const T = tier;
    if (this.baked) { this.baked.surf.dispose(); this.baked.cloud.dispose(); }
    const maxTex = this.renderer.capabilities.maxTextureSize || 4096;
    this.baked = bakePlanet(this.renderer, Math.min(T.key === 'medium' && !PHONE ? 4096 : T.bake, maxTex, PHONE ? 4096 : 8192), T.oct, this.earth);
    this.planet = new THREE.Mesh(new THREE.SphereGeometry(PLANET.R - 30, T.planet[0], T.planet[1]), planetMaterial(this.baked, this.earth));
    this.root.add(this.planet);
    this.cloudShell = new THREE.Mesh(new THREE.SphereGeometry(PLANET.R + CLOUD_ALT, T.planet[0], T.planet[1]), cloudMaterial(this.baked));
    this.cloudShell.renderOrder = 2;
    this.root.add(this.cloudShell);
    this.atmos = new THREE.Mesh(new THREE.SphereGeometry(PLANET.R + PLANET.atm * 1.5, 128, 64), atmosMaterial());
    this.atmos.renderOrder = 3;
    this.root.add(this.atmos);

    // 발사장 주변 지면 (반경 40 km, 가장자리는 투명하게 행성과 섞임)
    const [rings, segs] = T.cap, DMAX = 40000, R0 = PAD_TERRAIN_R - 0.5;
    const pos = [], col = [], uv = [], idx = [], c = new THREE.Color(), real = this.earth && this.earth.land;
    const colorAt = (e, n, out) => {
      const p = surfaceOffset(e, n), f = fbm2(e / 1400 + 50, n / 1400 + 50, 4), g = fbm2(e / 230, n / 230, 3);
      const dir = this.earth && toEarthDir(V.norm([p[0], p[1] + PLANET.R, p[2]]));
      if (real) { out.setRGB(0.075 + 0.07 * f + 0.03 * g, 0.12 + 0.05 * f, 0.042 + 0.02 * g); return out; }
      if (this.earth && !(Math.hypot(e, n) < 4500 && this.waterDir(dir))) {
        const [r, gg2, b] = sampleImg(this.earth.dayImg, dir);
        out.setRGB(r / 255, gg2 / 255, b / 255, THREE.SRGBColorSpace); out.multiplyScalar(0.85 + 0.25 * f + 0.1 * g);
      } else out.setRGB(0.10 + 0.12 * f + 0.05 * g, 0.16 + 0.09 * f, 0.055 + 0.03 * g);
      return out;
    };
    const gtex = groundTexture(); this.terrain = null;
    if (real) {
      this.terrain = new Terrain(this.earth, T.key, EARTH_ROT, toEarthDir);
      this.ground = this.terrain.build(R0, colorAt, { ...landUniforms(this.earth, EARTH_ROT), uSurf: { value: this.baked.surf.texture }, ...Object.fromEntries(['uCloud', 'uSun', 'uRim', 'uHaze', 'uHazeDist', 'uHazeColor'].map(k => [k, this.planet.material.uniforms[k]])) }, gtex, T.shadows, NOISE + SPH + SHADE); this.padRoot.add(this.ground);
    } else {
    for (let i = 0; i <= rings; i++) {
      const d = R0 + (DMAX - R0) * Math.pow(i / rings, 2.3);
      for (let j = 0; j < segs; j++) {
        const a = j / segs * Math.PI * 2, e = Math.cos(a) * d, n = Math.sin(a) * d, p = surfaceOffset(e, n);
        pos.push(p[0], p[1], p[2]); uv.push(e / 30, n / 30);
        let alpha = Math.min(1, (1 - d / DMAX) * 4);
        if (Math.abs(n) < 5 && e < 0 && e > -1500) c.setRGB(0.33, 0.33, 0.34);   // 진입로
        else {
          // NASA 사진 색 + 잔무늬, 바다면 투명 (발사장 1.5 km 안은 늘 땅: 들판·숲 색)
          colorAt(e, n, c);
          if (this.earth && d > 4500 && this.isWater(V.norm([p[0], p[1] + PLANET.R, p[2]]))) alpha = 0;
        }
        col.push(c.r, c.g, c.b, alpha);
      }
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
      const a = i * segs + j, b = i * segs + (j + 1) % segs, cc = (i + 1) * segs + j, dd = (i + 1) * segs + (j + 1) % segs;
      idx.push(a, b, cc, b, dd, cc);
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    gg.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    gg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    gg.setIndex(idx); gg.computeVertexNormals();
    this.ground = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ vertexColors: true, map: gtex, roughness: 1, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.ground.receiveShadow = T.shadows;
    this.ground.renderOrder = 1;
    this.padRoot.add(this.ground);
    }

    // 발사장 (나로우주센터 제2발사대 형식, launchpad.js)
    this.complex = new LaunchComplex(T, (x, z, out) => colorAt(x, z, out), gtex);
    this.complex.fit(...(this.fitArgs || [20, 0.625, 0.625]));
    this.pad = this.complex.group;
    this.padRoot.add(this.pad);

    // 숲 (속도감·크기 비교용)
    const treeGeo = treeGeometry(T.key === 'high' ? 1 : 0);
    this.trees = new THREE.InstancedMesh(treeGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, vertexColors: true }), T.trees);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), yaw = new THREE.Quaternion(), s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
    let made = 0;
    for (let i = 0; i < T.trees * 6 && made < T.trees; i++) {
      const r = 92 + Math.pow(hash(i, 3, 9), 1.7) * 2600, a = hash(i, 7, 1) * Math.PI * 2, e = Math.cos(a) * r, n = Math.sin(a) * r;
      if (Math.abs(n) < 20 && e < 0 && e > -1500 && !real) continue;   // 진입로
      const p0 = surfaceOffset(e, n), dir = V.norm([p0[0], p0[1] + PLANET.R, p0[2]]);
      if (platDist(e, n) < 22 || fbm2(e / 90, n / 90, 3) < 0.42 || (this.earth && r > 200 && this.isWater(dir))) continue;
      if (real && r > 300) { const [R, G, B] = real.photo(e, n); if (G < R + 2 || G < B + 6) continue; }   // 사진에서 숲인 곳에만
      const p = surfaceOffset(e, n, this.terrain ? this.terrain.meshY(e, n) - 0.3 : 0);
      q.setFromUnitVectors(UP, new THREE.Vector3(...dir)).multiply(yaw.setFromAxisAngle(UP, hash(i, 2, 8) * 6.28));
      const k = 0.65 + hash(i, 5, 5) * 0.75; s.set(k, k * (0.8 + hash(i, 9, 2) * 0.55), k);
      m4.compose(new THREE.Vector3(p[0], p[1], p[2]), q, s); this.trees.setMatrixAt(made, m4);
      const t = hash(i, 1, 4); this.trees.setColorAt(made++, c.setRGB(0.07 + t * 0.07, 0.125 + hash(i, 2, 4) * 0.06, 0.035 + t * 0.02, THREE.LinearSRGBColorSpace));
    }
    this.trees.count = made;
    this.trees.castShadow = T.shadows;
    this.padRoot.add(this.trees);

    this.buildClouds();

    // 별
    const sp = [], sc = [];
    for (let i = 0; i < T.stars; i++) {
      const u = hash(i, 1, 2) * 2 - 1, th = hash(i, 3, 4) * Math.PI * 2, r = Math.sqrt(1 - u * u);
      sp.push(r * Math.cos(th) * 4e7, u * 4e7, r * Math.sin(th) * 4e7);
      const b = Math.pow(hash(i, 5, 6), 3) * 0.9 + 0.1, t = hash(i, 7, 8);
      sc.push(b * (0.8 + 0.2 * t), b * 0.9, b * (1.0 - 0.2 * t));
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: T.key === 'high' ? 1.8 : 1.4, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.renderOrder = -900;
    this.scene.add(this.stars);

    // 배기 연기
    const N = T.particles;
    this.pWorld = new Float64Array(N * 3); this.pVel = new Float64Array(N * 3); this.pLife = new Float32Array(N); this.pMax = new Float32Array(N); this.pScale = new Float32Array(N).fill(1); this.pHead = 0;
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage));
    pg.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage));
    pg.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage));
    pg.setAttribute('aVel', new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.particles = new THREE.Points(pg, new THREE.ShaderMaterial({ ...particleShader, uniforms: THREE.UniformsUtils.clone(particleShader.uniforms), transparent: true, depthWrite: false }));
    this.particles.frustumCulled = false; this.particles.renderOrder = 4.5;   // 지면·구름 다음, 불꽃 앞
    toFx(this.particles); this.scene.add(this.particles);
  }

  setWeather(w) { this.weather = w; this.buildClouds(); }

  // 지표 방향(단위 벡터)이 바다인지 (NASA 바다 지도)
  waterDir(d) { return bilinear(this.earth.waterMap, Math.atan2(d[1], d[0]) / (2 * Math.PI) + 0.5, Math.asin(Math.max(-1, Math.min(1, d[2]))) / Math.PI + 0.5) > 128; }
  isWater(dir) { return !!this.earth && (this.terrain ? this.terrain.water(dir) > 0.5 : this.waterDir(toEarthDir(dir))); }
  // 발사장 둘레의 땅 높이 (행성 반지름 기준 m, 먼 곳은 null)
  floorAt(pos) { return this.terrain ? this.terrain.floorAt(pos) : null; }

  // 로켓 크기에 맞춰 발사탑·이렉터 조정 (h: 높이, rCore: 몸통 반지름, rMax: 최대 반지름)
  fitPad(h, rCore, rMax) { this.fitArgs = [h, rCore, rMax]; this.complex.fit(h, rCore, rMax); }

  // 발사장 좌표의 수증기 입자 추가 ([위치, 속도, 수명] 목록)
  steam(list) {
    const N = this.tier.particles;
    for (const [p, v, life, scale] of list) {
      const k = this.pHead; this.pHead = (this.pHead + 1) % N;
      for (let a = 0; a < 3; a++) { this.pWorld[k * 3 + a] = p[a] + PAD[a]; this.pVel[k * 3 + a] = v[a]; }
      this.pMax[k] = this.pLife[k] = life; this.pScale[k] = scale || 1;
    }
  }

  // 날씨에 따라 뭉게구름·층운·권운·적란운을 배치 (발사장 기준 좌표)
  buildClouds() {
    if (this.clouds) { this.padRoot.remove(this.clouds); this.clouds.geometry.dispose(); this.clouds.material.dispose(); }
    if (this.rain) { this.scene.remove(this.rain); this.rain.geometry.dispose(); this.rain.material.dispose(); this.rain = null; }
    const w = this.weather || { key: 'clear', clouds: 0.25 }, T = this.tier, cov = w.clouds;
    const rnd = (() => { let k = 12345 + Math.floor(cov * 1000) + (w.key || '').length * 77; return () => { k = (k * 16807) % 2147483647; return k / 2147483647; }; })();
    const puffs = [];
    const per = T.key === 'high' ? 16 : T.key === 'medium' ? 11 : 7;
    const nClusters = Math.round((T.key === 'high' ? 110 : T.key === 'medium' ? 55 : 18) * cov);
    const storm = w.key === 'storm';
    for (let c = 0; c < nClusters; c++) {
      // 일부는 로켓이 지나가는 길(발사장 위·동쪽) 가까이에 둠
      const nearPath = c < nClusters * 0.25;
      const r = nearPath ? rnd() * 2500 : 2000 + Math.pow(rnd(), 0.8) * 26000, a = rnd() * Math.PI * 2;
      const ce = Math.cos(a) * r - (nearPath ? rnd() * 3000 : 0), cn = Math.sin(a) * r;
      const base = 1400 + rnd() * 900, tower = storm && rnd() < 0.5;
      const H = tower ? 5000 + rnd() * 5000 : 600 + rnd() * 1600, W = tower ? 2500 + rnd() * 2000 : 900 + rnd() * 1600;
      const n = Math.round(per * (tower ? 1.8 : 1));
      for (let i = 0; i < n; i++) {
        const t = Math.pow(rnd(), tower ? 0.8 : 1.3), wid = W * (tower ? (0.55 + 0.45 * (t > 0.85 ? 1.8 : 1 - t * 0.3)) : (1 - t * 0.55));
        const ang = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * wid * 0.5;
        const p = surfaceOffset(ce + Math.cos(ang) * rr, cn + Math.sin(ang) * rr, base + t * H);
        puffs.push([p[0], p[1], p[2], (0.45 + rnd() * 0.5) * W * (tower ? 0.6 : 0.75), t, rnd(), 0.75 + rnd() * 0.25]);
      }
    }
    // 층운(넓고 납작한 구름층): 구름 많음·뇌우
    if (cov > 0.6) for (let i = 0; i < (T.key === 'low' ? 40 : 120); i++) {
      const r = Math.sqrt(rnd()) * 24000, a = rnd() * Math.PI * 2, p = surfaceOffset(Math.cos(a) * r, Math.sin(a) * r, 2600 + rnd() * 700);
      puffs.push([p[0], p[1], p[2], 2200 + rnd() * 1800, 0.4, rnd(), 0.35 + rnd() * 0.25]);
    }
    // 권운(높고 얇은 새털구름)
    if (w.key !== 'storm') for (let i = 0; i < 26; i++) {
      const r = Math.sqrt(rnd()) * 30000, a = rnd() * Math.PI * 2, p = surfaceOffset(Math.cos(a) * r, Math.sin(a) * r, 8000 + rnd() * 1500);
      puffs.push([p[0], p[1], p[2], 3500 + rnd() * 3000, 1, rnd(), 0.16 + rnd() * 0.12]);
    }
    const N = Math.max(1, puffs.length);
    const geo = new THREE.InstancedBufferGeometry();
    geo.copy(new THREE.PlaneGeometry(1, 1));
    geo.instanceCount = puffs.length;
    const off = new Float32Array(N * 3), size = new Float32Array(N), shade = new Float32Array(N), seed = new Float32Array(N), alpha = new Float32Array(N);
    puffs.forEach((q, i) => { off.set([q[0], q[1], q[2]], i * 3); size[i] = q[3]; shade[i] = q[4]; seed[i] = q[5]; alpha[i] = q[6]; });
    geo.setAttribute('iOffset', new THREE.InstancedBufferAttribute(off, 3));
    geo.setAttribute('iSize', new THREE.InstancedBufferAttribute(size, 1));
    geo.setAttribute('iShade', new THREE.InstancedBufferAttribute(shade, 1));
    geo.setAttribute('iSeed', new THREE.InstancedBufferAttribute(seed, 1));
    geo.setAttribute('iAlpha', new THREE.InstancedBufferAttribute(alpha, 1));
    this.puffData = puffs;
    const m = new THREE.ShaderMaterial({ ...cloudPuffShader, uniforms: THREE.UniformsUtils.clone(cloudPuffShader.uniforms), transparent: true, depthWrite: false });
    m.uniforms.uTex.value = this.puffTex || (this.puffTex = cloudPuffTexture());
    if (storm) { m.uniforms.uBase.value.setRGB(0.16, 0.17, 0.2); m.uniforms.uTop.value.setRGB(0.75, 0.77, 0.8); }
    else if (cov > 0.6) { m.uniforms.uBase.value.setRGB(0.42, 0.45, 0.5); m.uniforms.uTop.value.setRGB(0.97, 0.97, 0.98); }
    this.clouds = new THREE.Mesh(geo, m);
    this.clouds.frustumCulled = false; this.clouds.renderOrder = 4;
    toFx(this.clouds); this.padRoot.add(this.clouds);
    this.sortTimer = 0;
    // 비
    if (w.rain) {
      const R = T.key === 'high' ? 900 : T.key === 'medium' ? 450 : 150;
      const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(R * 6), 3).setUsage(THREE.DynamicDrawUsage));
      this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaab4c4, transparent: true, opacity: 0.45, fog: false }));
      this.rain.frustumCulled = false; this.rainPts = new Float32Array(R * 3).map(() => (Math.random() - 0.5) * 80);
      toFx(this.rain); this.scene.add(this.rain);
    }
    this.coverBase = 0.35 + cov * 0.75; if (this.cloudShell) this.cloudShell.material.uniforms.uCover.value = this.coverBase;
  }

  // 번개 줄기 (배경 효과·로켓 낙뢰)
  bolt(originRel, up) {
    if (this.boltLine) { this.scene.remove(this.boltLine); this.boltLine.geometry.dispose(); }
    const pts = [], side = V.norm(V.cross(up, [0.3, 0.5, 0.8]));
    let p = V.add(originRel, V.mul(up, 2200));
    const end = V.sub(originRel, V.mul(up, Math.min(2000, 1e9)));
    for (let i = 0; i < 14; i++) {
      const q = V.add(V.add(p, V.mul(V.sub(end, p), 1 / (14 - i))), V.add(V.mul(side, (Math.random() - 0.5) * 220), V.mul(V.cross(up, side), (Math.random() - 0.5) * 220)));
      pts.push(...p, ...q); p = q;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.boltLine = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xeef4ff, fog: false, transparent: true, opacity: 1 }));
    this.boltLine.frustumCulled = false; this.scene.add(this.boltLine);
    this.boltT = 0.25; this.flash = 1;
  }

  emit(pos, vel, fwd, up, alt, count) {
    const N = this.tier.particles;
    for (let i = 0; i < count; i++) {
      const k = this.pHead; this.pHead = (this.pHead + 1) % N; this.pScale[k] = 1;
      const rnd = () => Math.random() - 0.5;
      if (alt < 25) {
        let d = [rnd(), rnd(), rnd()];
        const du = V.dot(d, up); d = V.norm(V.sub(d, V.mul(up, du)));
        const sp = 16 + Math.random() * 24;
        for (let a = 0; a < 3; a++) { this.pWorld[k * 3 + a] = pos[a] - up[a] * (alt - 1.5); this.pVel[k * 3 + a] = d[a] * sp + up[a] * (2 + Math.random() * 5); }
        this.pMax[k] = this.pLife[k] = 3 + Math.random() * 4;
      } else {
        const sp = 25 + Math.random() * 20;
        // 이번 프레임 사이 아무 때나 뿜어진 것으로 계산 (프레임이 길어도 로켓 앞에 생기거나 띄엄띄엄 끊기지 않게)
        const fd = this.frameDt || 0, u = Math.random();
        for (let a = 0; a < 3; a++) { const pv = vel[a] * 0.9 - fwd[a] * sp + rnd() * 0.5 * sp; this.pVel[k * 3 + a] = pv; this.pWorld[k * 3 + a] = pos[a] - fwd[a] * 1.5 - vel[a] * u * fd + pv * (u - 1) * fd; }
        this.pMax[k] = this.pLife[k] = 2.5 + Math.random() * 3;
      }
    }
  }

  // 매 프레임 갱신. origin = 64비트 월드 좌표의 기준점(로켓)
  update(origin, dt, alt, camera, viewportH, mapMode) {
    this.time += dt;
    this.root.position.set(-origin[0], -origin[1], -origin[2]);
    PAD_ORIGIN.value.set(PAD[0] - origin[0], PAD[1] - origin[1], PAD[2] - origin[2]);
    const camWorld = V.add(origin, [camera.position.x, camera.position.y, camera.position.z]);
    const camAlt = V.len(camWorld) - PLANET.R, up = V.norm(camWorld);
    // 하늘 돔 (카메라 위치)
    this.sky.position.copy(camera.position);
    const su = this.sky.material.uniforms;
    su.uUp.value.set(up[0], up[1], up[2]);
    su.uAlt.value = mapMode ? 1e7 : Math.max(0, camAlt);
    su.uDip.value = mapMode ? 0 : Math.acos(Math.min(1, PLANET.R / (PLANET.R + Math.max(0, camAlt))));
    this.stars.position.copy(camera.position);
    const sunUp = SUN_DIR.dot(new THREE.Vector3(up[0], up[1], up[2]));
    const nightK = Math.max(0, Math.min(1, (-0.06 - sunUp) / 0.2)) * (1 - Math.min(0.92, ((this.weather || {}).clouds || 0) * 0.9) * Math.max(0, 1 - camAlt / 9000));
    this.stars.material.opacity = mapMode ? 1 : Math.max(nightK * 0.9, Math.max(0, Math.min(1, (camAlt - 12000) / 22000)));

    // 공기 원근(멀리 있는 땅·구름이 하늘색으로 흐려짐)
    const dens = Math.exp(-Math.max(0, camAlt) / 9000);
    const haze = hazeColor(camAlt, sunUp, this.hazeC || (this.hazeC = new THREE.Color()));
    for (const m of [this.planet.material, this.cloudShell.material]) {
      m.uniforms.uHaze.value = mapMode ? 0 : Math.min(0.95, dens * 1.1);
      m.uniforms.uHazeDist.value = 35000 + camAlt * 2;
      m.uniforms.uHazeColor.value.copy(haze);
    }
    this.planet.material.uniforms.uRim.value = Math.min(1, Math.max(0, (camAlt - 8000) / 30000));
    this.cloudShell.material.uniforms.uTime.value = this.time;
    EARTH_SUN.copy(SUN_DIR);
    if (!mapMode && camAlt > 400000) {
      const c = eV.copy(camera.position).sub(this.planet.getWorldPosition(eQ)).normalize(), ang = c.angleTo(SUN_DIR);
      if (ang > PHASE_MAX) { const ax = eQ.crossVectors(SUN_DIR, c); if (ax.lengthSq() > 1e-8) EARTH_SUN.applyAxisAngle(ax.normalize(), (ang - PHASE_MAX) * Math.min(1, (camAlt - 400000) / 900000)); }
    }
    if (this.coverBase != null) this.cloudShell.material.uniforms.uCover.value = this.coverBase + (Math.max(1, this.coverBase) - this.coverBase) * (mapMode ? 1 : Math.max(0, Math.min(1, (camAlt - 60000) / 200000)));   // 멀리서는 지구 전체의 구름
    this.atmos.material.uniforms.uAlpha.value = mapMode ? 1 : Math.max(0, Math.min(1, (camAlt - 25000) / 50000));

    // 땅에 깔린 안개: 고도 약 150 m부터 옅어져 500 m 위에서는 맑음
    const fw = this.weather || {}, fogK = this.fogK = mapMode ? 0 : (fw.fog || 0) * (1 - Math.max(0, Math.min(1, (camAlt - 150) / 350)));
    if (fogK > 0) {
      const day = Math.max(0.02, Math.min(1, (sunUp + 0.25) / 0.45)), f = 0.02 * (this.floodK || 0);
      (this.fogC || (this.fogC = new THREE.Color())).setRGB(0.42 * day + f, 0.45 * day + f, 0.50 * day + f * 1.1); haze.lerp(this.fogC, fogK);
      this.stars.material.opacity *= 1 - fogK;
      for (const m of [this.planet.material, this.cloudShell.material]) { m.uniforms.uHaze.value = Math.max(m.uniforms.uHaze.value, fogK); m.uniforms.uHazeDist.value *= 1 - 0.99 * fogK; m.uniforms.uHazeColor.value.copy(haze); }
    }
    su.uFog.value = fogK; su.uFogC.value.copy(haze);

    const near = !mapMode && alt < 60000;
    this.ground.visible = this.pad.visible = this.trees.visible = near; this.planet.material.uniforms.uCut.value = near && this.terrain ? RANGE - 300 : 0;
    if (near && this.terrain) { const u = this.terrain.mesh.material.userData.u; u.uSky.value.copy(haze); u.uT.value = this.time; }
    // 우주에서는 행성 구름층(셸), 가까이서는 입체 구름
    const w = this.weather || { clouds: 0.25 };
    this.cloudShell.material.uniforms.uShell.value = mapMode ? 1 : Math.max(0, Math.min(1, (camAlt - 9000) / 16000));
    let inCloud = 0;
    if (this.clouds) {
      this.clouds.visible = !mapMode && camAlt < 40000;
      const cu = this.clouds.material.uniforms; cu.uOpacity.value = 1 - fogK;
      cu.uLight.value = (0.035 + 1.565 * Math.max(0, Math.min(1, (sunUp + 0.1) / 0.5))) * (w.key === 'storm' ? 0.55 : w.clouds > 0.6 ? 0.85 : 1) * (1 + (this.flash || 0) * 2);
      const dk = Math.max(0, Math.min(1, (0.35 - sunUp) / 0.25)) * Math.max(0, Math.min(1, (sunUp + 0.25) / 0.2)); cu.uTop.value.setRGB(1, 1 - 0.3 * dk, 1 - 0.46 * dk);   // 노을에 물든 구름
      cu.uHazeColor.value.copy(haze); cu.uHaze.value = Math.min(0.9, dens);
      // 카메라·로켓이 구름 조각 안에 있는지 (하얗게 흐려지는 정도)
      const cam = V.sub(V.add(camWorld, [0, 0, 0]), PAD), rk = V.sub(origin, PAD);
      for (const q of this.puffData) {
        const dx = q[0] - rk[0], dy = q[1] - rk[1], dz = q[2] - rk[2], rr = q[3] * 0.42;
        if (Math.abs(dx) > rr || Math.abs(dy) > rr || Math.abs(dz) > rr) continue;
        const f = 1 - Math.hypot(dx, dy, dz) / rr; if (f > inCloud) inCloud = f * q[6];
      }
      // 뒤에서 앞으로 그리도록 가끔 정렬 (투명 겹침)
      if ((this.sortTimer -= 1) <= 0 && this.clouds.visible) {
        this.sortTimer = 20;
        const n = this.puffData.length, idx = this.puffData.map((q, i) => [i, (q[0] - cam[0]) ** 2 + (q[1] - cam[1]) ** 2 + (q[2] - cam[2]) ** 2]).sort((a, b) => b[1] - a[1]);
        const A = this.clouds.geometry.attributes, sorted = idx.map(([i]) => this.puffData[i]);
        sorted.forEach((q, i) => { A.iOffset.array[i * 3] = q[0]; A.iOffset.array[i * 3 + 1] = q[1]; A.iOffset.array[i * 3 + 2] = q[2]; A.iSize.array[i] = q[3]; A.iShade.array[i] = q[4]; A.iSeed.array[i] = q[5]; A.iAlpha.array[i] = q[6]; });
        this.puffData = sorted;
        for (const k of ['iOffset', 'iSize', 'iShade', 'iSeed', 'iAlpha']) A[k].needsUpdate = true;
        void n;
      }
    }
    // 비: 카메라 주변 상자 안에서 떨어지는 빗줄기
    if (this.rain) {
      this.rain.visible = !mapMode && camAlt < 2600;
      if (this.rain.visible) {
        const arr = this.rain.geometry.attributes.position.array, P = this.rainPts, n = P.length / 3;
        const fall = V.mul(up, -14 * dt), streak = V.mul(up, 1.6);
        for (let i = 0; i < n; i++) {
          for (let a = 0; a < 3; a++) { P[i * 3 + a] += fall[a]; if (P[i * 3 + a] < -40) P[i * 3 + a] += 80; else if (P[i * 3 + a] > 40) P[i * 3 + a] -= 80; }
          for (let a = 0; a < 3; a++) { const c = camera.position.getComponent(a) + P[i * 3 + a]; arr[i * 6 + a] = c; arr[i * 6 + 3 + a] = c + streak[a]; }
        }
        this.rain.geometry.attributes.position.needsUpdate = true;
      }
    }
    // 번개 효과 서서히 꺼짐 + 뇌우 배경 번개
    if (this.flash) this.flash = Math.max(0, this.flash - dt * 4);
    if (this.boltLine) { this.boltT -= dt; this.boltLine.material.opacity = Math.max(0, this.boltT * 4); if (this.boltT <= 0) { this.scene.remove(this.boltLine); this.boltLine.geometry.dispose(); this.boltLine = null; } }
    if (w.lightning && !mapMode && camAlt < 12000 && Math.random() < dt * 0.15) {
      const hz = up, side = V.norm(V.cross(hz, [0.2, 0.7, 0.4])), d = 3000 + Math.random() * 6000, ang = Math.random() * Math.PI * 2;
      const pos = V.add(V.mul(side, Math.cos(ang) * d), V.mul(V.cross(hz, side), Math.sin(ang) * d));
      this.bolt(V.sub(V.add(pos, [camera.position.x, camera.position.y, camera.position.z]), V.mul(hz, camAlt - 400)), hz);
      this.flash = 0.6;
    }
    su.uFlash.value = this.flash || 0;
    su.uGloom.value = mapMode ? 0 : (w.key === 'storm' ? 0.65 : w.clouds > 0.6 ? 0.3 : 0) * Math.max(0, 1 - camAlt / 6000);

    // 연기
    const N = this.tier.particles, P = this.particles.geometry.attributes;
    const pa = P.position.array, sa = P.aSize.array, aa = P.aAlpha.array, va = P.aVel.array, vv = this.viewVel || [0, 0, 0], drag = Math.exp(-dt * 1.1);
    for (let k = 0; k < N; k++) {
      if (this.pLife[k] <= 0) { aa[k] = 0; continue; }
      this.pLife[k] -= dt;
      for (let a = 0; a < 3; a++) { this.pVel[k * 3 + a] *= drag; this.pWorld[k * 3 + a] += this.pVel[k * 3 + a] * dt; pa[k * 3 + a] = this.pWorld[k * 3 + a] - origin[a]; va[k * 3 + a] = this.pVel[k * 3 + a] - vv[a]; }
      const age = 1 - this.pLife[k] / this.pMax[k];
      sa[k] = (3 + age * 10) * this.pScale[k]; aa[k] = Math.max(0, 0.5 * (1 - age) * Math.min(1, age * 6));
    }
    P.aVel.needsUpdate = P.position.needsUpdate = P.aSize.needsUpdate = P.aAlpha.needsUpdate = true;
    const pu = this.particles.material.uniforms;
    pu.uScale.value = viewportH / (2 * Math.tan(camera.fov * Math.PI / 360));
    pu.uMax.value = Math.max(24, viewportH * (this.tier.key === 'high' ? 0.09 : 0.07));
    pu.uLight.value = 0.05 + 1.92 * Math.max(0, sunUp) + (this.floodK || 0) * 0.16;
    if (this.fireLight) { pu.uFire.value.copy(this.fireLight.color); pu.uFireP.value.copy(this.fireLight.pos); }
    return { camAlt, dens, haze, inCloud };
  }
}

// 지평선 근처 하늘색 (안개·공기 원근용, 선형 색)
export function hazeColor(alt, sunUp, out) {
  const d = Math.pow(Math.exp(-Math.max(0, alt) / 9000), 0.55), day = 1.0 * Math.max(0, Math.min(1, (sunUp + 0.25) / 0.45));
  const dusk = Math.max(0, Math.min(1, (0.35 - sunUp) / 0.25)) * Math.max(0, Math.min(1, (sunUp + 0.25) / 0.25));   // 노을빛 안개
  const m = (a, b) => (a + (b - a) * dusk * 0.6) * d * day, n = (1 - day) * d;
  return out.setRGB(m(0.30, 0.62) + 0.007 * n, m(0.47, 0.36) + 0.011 * n, m(0.78, 0.38) + 0.024 * n);
}
