// 높음 등급 전용 그늘: 틈새·모서리 그늘(AO)과, 물체에서 멀어질수록 흐려지는 그림자
import * as THREE from './vendor/three.module.min.js';
import { Pass, FullScreenQuad } from './vendor/addons/postprocessing/Pass.js';

// 불꽃·연기·구름·비처럼 스스로 빛나거나 비치는 것은 1번 층에 두고, 그늘을 입힌 뒤에 그림
export const FX_LAYER = 1;
export function toFx(...objs) { for (const o of objs) if (o) o.traverse(c => c.layers.set(FX_LAYER)); }

// ── 부드러운 그림자: 가리는 물체까지의 거리를 먼저 재고, 멀수록 넓게 번지게 함 ──
// shadow.radius의 뜻을 바꿔 씀. 양수: 해(깊이 범위 ÷ 그림자 상자 너비), 음수: 조명탑(-전구 크기 m, near 10 / far 120 / 각도 0.55 기준)
export function installSoftShadows() {
  // 사방에서 고르게 들어오는 주변광을 줄이고 하늘빛(푸른빛)을 띠게 해 그림자가 또렷해지게 함
  const E = THREE.ShaderChunk, ibl = 'return PI * envMapColor.rgb * envMapIntensity;';
  E.envmap_physical_pars_fragment = E.envmap_physical_pars_fragment.replace(ibl, 'return PI * envMapColor.rgb * envMapIntensity * vec3(0.46, 0.52, 0.64);');
  const src = THREE.ShaderChunk.shadowmap_pars_fragment;
  const a = src.indexOf('float getShadow('), b = src.indexOf('vec2 cubeToUV(');
  if (a < 0 || b < 0) return;
  THREE.ShaderChunk.shadowmap_pars_fragment = src.slice(0, a) + `
	float shadowM( float d, float k ) { return k > 0.0 ? d * k : 1200.0 / ( 120.0 - 110.0 * d ); }
	vec2 vogel( int i, float n, float rot ) { float r = sqrt( ( float( i ) + 0.5 ) / n ), t = float( i ) * 2.39996323 + rot; return r * vec2( cos( t ), sin( t ) ); }
	float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
		shadowCoord.xyz /= shadowCoord.w;
		shadowCoord.z += shadowBias;
		if ( shadowCoord.x < 0.0 || shadowCoord.x > 1.0 || shadowCoord.y < 0.0 || shadowCoord.y > 1.0 || shadowCoord.z > 1.0 ) return 1.0;
		float k = shadowRadius, zr = shadowM( shadowCoord.z, k ), perUv = k > 0.0 ? 1.0 : 1.226 * zr;
		float rot = 6.2831853 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
		float find = k > 0.0 ? 0.009 : 0.02, sum = 0.0, cnt = 0.0;
		for ( int i = 0; i < 8; i ++ ) {
			vec2 o = vogel( i, 8.0, rot ) * find;
			float zb = shadowM( unpackRGBAToDepth( textureLod( shadowMap, shadowCoord.xy + o, 0.0 ) ), k );
			if ( zb < zr - length( o ) * perUv * 1.3 ) { sum += zb; cnt += 1.0; }
		}
		float texel = 1.0 / shadowMapSize.x, wide = texel * 1.3;
		if ( cnt > 0.0 ) { float zb = sum / cnt; wide = clamp( k > 0.0 ? ( zr - zb ) * 0.018 : ( zr - zb ) / zb * -k / perUv, texel * 1.3, find * 1.4 ); }
		float lit = 0.0;
		for ( int i = 0; i < 18; i ++ ) {
			vec2 o = vogel( i, 18.0, rot ) * wide;
			float zb = shadowM( unpackRGBAToDepth( textureLod( shadowMap, shadowCoord.xy + o, 0.0 ) ), k );
			lit += step( zr - max( 0.0, length( o ) - texel * 1.3 ) * perUv * 1.3, zb );
		}
		return smoothstep( 0.0, 1.0, lit / 18.0 );
	}
	` + src.slice(b);
}

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DEPTH = `uniform sampler2D tDepth; uniform float uFC;
float dist(vec2 uv){ return exp2(textureLod(tDepth, uv, 0.0).r * uFC) - 1.0; }      // 로그 깊이 → 카메라 앞 거리(m)
`;
const quadMat = (uniforms, fragmentShader, extra) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...extra });

// 장면을 그리는 패스 (RenderPass 대신): 불투명한 것 → 틈새 그늘 → 불꽃·연기 순서
export class ScenePass extends Pass {
  constructor(scene, camera) {
    super(); this.scene = scene; this.camera = camera; this.needsSwap = false; this.ao = true; this.strength = 1;
    const opt = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.rtA = new THREE.WebGLRenderTarget(2, 2, opt); this.rtB = new THREE.WebGLRenderTarget(2, 2, opt);
    const D = this.D = { tDepth: { value: null }, uFC: { value: 1 } };
    this.calc = quadMat({ ...D, uP: { value: new THREE.Vector2() }, uPx: { value: new THREE.Vector2() } }, `${DEPTH}
varying vec2 vUv; uniform vec2 uP; uniform vec2 uPx;
vec3 at(vec2 uv){ float w = dist(uv); return vec3((uv * 2.0 - 1.0) / uP * w, -w); }
vec3 near(vec3 a, vec3 b){ return abs(a.z) < abs(b.z) ? a : b; }
void main(){
  vec3 p = at(vUv); float w = -p.z;
  if (w > 600.0) { gl_FragColor = vec4(1.0, min(w, 60000.0), 0.0, 1.0); return; }
  vec3 dx = near(at(vUv + vec2(uPx.x, 0.0)) - p, p - at(vUv - vec2(uPx.x, 0.0))), dy = near(at(vUv + vec2(0.0, uPx.y)) - p, p - at(vUv - vec2(0.0, uPx.y)));
  vec3 n = normalize(cross(dx, dy));
  float R = max(2.2, w * 0.022), ruv = min(0.14, R * uP.y * 0.5 / w), rot = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), occ = 0.0;
  for (int i = 0; i < 14; i++) {
    float t = (float(i) + 0.5) / 14.0, a = float(i) * 2.39996323 + rot;
    vec2 s = vUv + vec2(cos(a) * uP.x / uP.y, sin(a)) * t * ruv;
    if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0) continue;
    vec3 v = at(s) - p; float l = length(v);
    occ += max(0.0, dot(v, n) / max(l, 1e-4) - 0.12 - 0.0006 * w / max(l, 0.02)) * max(0.0, 1.0 - l * l / (R * R));
  }
  gl_FragColor = vec4(clamp(1.0 - occ * 4.6 / 14.0, 0.0, 1.0), w, 0.0, 1.0);
}`);
    this.blur = quadMat({ ...D, tAo: { value: null }, uHalf: { value: new THREE.Vector2() } }, `${DEPTH}
varying vec2 vUv; uniform sampler2D tAo; uniform vec2 uHalf;
void main(){                                                      // 같은 거리에 있는 이웃끼리만 섞어 윤곽이 번지지 않게
  float w = dist(vUv), sum = 0.0, k = 1e-4;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec4 s = texture2D(tAo, vUv + vec2(float(i), float(j)) * uHalf);
    float q = max(0.0, 1.0 - abs(s.g - w) / (0.02 * w + 0.12)) * (1.0 - 0.11 * float(abs(i) + abs(j))); sum += s.r * q; k += q;
  }
  gl_FragColor = vec4(k > 0.01 ? sum / k : 1.0, w, 0.0, 1.0);
}`);
    this.mul = quadMat({ tAo: { value: null }, uK: { value: 1 }, uFog: { value: new THREE.Vector2() } }, `varying vec2 vUv; uniform sampler2D tAo; uniform float uK; uniform vec2 uFog;
void main(){
  vec4 s = texture2D(tAo, vUv); float k = uK * (1.0 - smoothstep(250.0, 600.0, s.g)) * (1.0 - smoothstep(uFog.x, uFog.y, s.g));   // 멀거나 안개에 묻힌 곳은 약하게
  gl_FragColor = vec4(mix(vec3(1.0), pow(vec3(s.r), vec3(1.0, 0.97, 0.92)), k), 1.0);
}`, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    this.quad = new FullScreenQuad(this.calc);
  }
  setSize(w, h) { this.w = w; this.h = h; this.rtA.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); this.rtB.setSize(Math.max(1, w), Math.max(1, h)); }
  draw(renderer, mat, target) { this.quad.material = mat; renderer.setRenderTarget(target); this.quad.render(renderer); }
  render(renderer, writeBuffer, readBuffer) {
    const { scene, camera: c } = this, was = renderer.autoClear, sh = renderer.shadowMap.autoUpdate, bg = scene.background, mask = c.layers.mask;
    renderer.autoClear = false; renderer.setRenderTarget(readBuffer); renderer.clear();
    if (!this.ao || !readBuffer.depthTexture) { c.layers.enable(FX_LAYER); renderer.render(scene, c); }
    else {
      c.layers.set(0); renderer.render(scene, c);
      const P = c.projectionMatrix.elements;
      this.D.tDepth.value = readBuffer.depthTexture; this.D.uFC.value = Math.log2(c.far + 1);
      this.calc.uniforms.uP.value.set(P[0], P[5]); this.calc.uniforms.uPx.value.set(1 / this.w, 1 / this.h);
      this.blur.uniforms.uHalf.value.set(1 / this.rtA.width, 1 / this.rtA.height); this.blur.uniforms.tAo.value = this.rtA.texture;
      this.mul.uniforms.tAo.value = this.rtB.texture; this.mul.uniforms.uK.value = this.strength;
      if (scene.fog) this.mul.uniforms.uFog.value.set(scene.fog.near, scene.fog.far); else this.mul.uniforms.uFog.value.set(1e9, 2e9);
      this.draw(renderer, this.calc, this.rtA); this.draw(renderer, this.blur, this.rtB); this.draw(renderer, this.mul, readBuffer);
      this.D.tDepth.value = null;
      // 불꽃·연기·구름: 방금 그린 장면의 깊이를 그대로 써서 앞뒤 관계를 지킴
      c.layers.set(FX_LAYER); scene.background = null; renderer.shadowMap.autoUpdate = false; renderer.render(scene, c);
      scene.background = bg; renderer.shadowMap.autoUpdate = sh;
    }
    c.layers.mask = mask; renderer.autoClear = was;
  }
}

// 깊이를 읽을 수 있는 후처리 버퍼
export function depthTargets(composer) {
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) { rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height, THREE.FloatType); rt.dispose(); }
}
