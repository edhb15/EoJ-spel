// Post-processing pipeline:
//   scene -> rtA (HDR, MSAA, depth texture)
//   SSAO (half res, depth-only, depth-aware blur) -> applied into rtB, then the weapon viewmodel is drawn on top
//   HDR bloom (threshold + mip chain down/up sampling)
//   final grade: tone mapping, colour grading, vignette, grain, damage + infection effects, optional FXAA
import * as THREE from 'three';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export class Post {
  constructor(renderer, Q) {
    this.r = renderer; this.Q = Q;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const W = size.x, H = size.y;
    const hf = THREE.HalfFloatType;
    if (Q.ssao) {
      this.depthTex = new THREE.DepthTexture(W, H); this.depthTex.type = THREE.UnsignedIntType;
    }
    this.rtA = new THREE.WebGLRenderTarget(W, H, { type: hf, samples: Q.msaa || 0, depthTexture: this.depthTex });
    if (Q.ssao) {
      this.rtB = new THREE.WebGLRenderTarget(W, H, { type: hf, depthBuffer: true });
      this.aoRT = new THREE.WebGLRenderTarget(W >> 1, H >> 1, { type: THREE.UnsignedByteType, depthBuffer: false });
      this.aoRT2 = this.aoRT.clone();
    }
    this.bloomRTs = [];
    if (Q.bloom) for (let i = 0; i < Q.bloomLevels; i++) {
      const s = 2 ** (i + 1);
      this.bloomRTs.push({ down: new THREE.WebGLRenderTarget(Math.max(1, W / s | 0), Math.max(1, H / s | 0), { type: hf, depthBuffer: false }),
        up: new THREE.WebGLRenderTarget(Math.max(1, W / s | 0), Math.max(1, H / s | 0), { type: hf, depthBuffer: false }) });
    }
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.qScene = new THREE.Scene(); this.qScene.add(this.quad);
    this.qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const mk = (fs, uniforms, extra = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false, ...extra });
    this.aoMat = mk(SSAO_FS, { tDepth: { value: this.depthTex }, projInv: { value: new THREE.Matrix4() }, proj: { value: new THREE.Matrix4() }, res: { value: new THREE.Vector2(W / 2, H / 2) }, radius: { value: 1.1 }, time: { value: 0 } });
    this.aoBlurMat = mk(AO_BLUR_FS, { tAO: { value: null }, tDepth: { value: this.depthTex }, dir: { value: new THREE.Vector2() }, near: { value: 0.05 }, far: { value: 1400 } });
    this.applyMat = mk(APPLY_FS, { tScene: { value: this.rtA.texture }, tAO: { value: null }, strength: { value: 0.85 } });
    this.brightMat = mk(BRIGHT_FS, { tSrc: { value: null }, threshold: { value: 1.75 }, exposure: { value: 1 }, texel: { value: new THREE.Vector2() } });
    this.downMat = mk(DOWN_FS, { tSrc: { value: null }, texel: { value: new THREE.Vector2() } });
    this.upMat = mk(UP_FS, { tSrc: { value: null }, tBase: { value: null }, texel: { value: new THREE.Vector2() }, scatter: { value: 0.7 } });
    this.uniforms = {
      tScene: { value: this.rtA.texture }, tBloom: { value: null }, uBloom: { value: Q.bloom ? 0.32 : 0 }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(W, H) },
      uInfect: { value: 0 }, uPulse: { value: 0 }, uDamage: { value: 0 }, uHealth: { value: 1 }, uAcid: { value: 0 },
      uFade: { value: 0 }, uZombie: { value: 0 }, uNight: { value: 0 }, uScope: { value: 0 }, uFxaa: { value: Q.fxaa ? 1 : 0 }, uWarm: { value: 0 },
    };
    this.finalMat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VS, fragmentShader: FINAL_FS, depthTest: false, depthWrite: false, toneMapped: true });
  }
  setSize(w, h) {
    const pr = this.r.getPixelRatio(); const W = Math.floor(w * pr), H = Math.floor(h * pr);
    this.rtA.setSize(W, H); if (this.depthTex) this.depthTex.image.width = W, this.depthTex.image.height = H;
    if (this.rtB) { this.rtB.setSize(W, H); this.aoRT.setSize(W >> 1, H >> 1); this.aoRT2.setSize(W >> 1, H >> 1); this.aoMat.uniforms.res.value.set(W / 2, H / 2); }
    this.bloomRTs.forEach((b, i) => { const s = 2 ** (i + 1); b.down.setSize(Math.max(1, W / s | 0), Math.max(1, H / s | 0)); b.up.setSize(Math.max(1, W / s | 0), Math.max(1, H / s | 0)); });
    this.uniforms.uRes.value.set(W, H);
  }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.qScene, this.qCam); }

  render(scene, camera, vmScene, vmCamera) {
    const r = this.r, Q = this.Q;
    r.autoClear = true;
    r.setRenderTarget(this.rtA);
    r.render(scene, camera);
    let src = this.rtA;
    if (Q.ssao) {
      this.aoMat.uniforms.projInv.value.copy(camera.projectionMatrixInverse);
      this.aoMat.uniforms.proj.value.copy(camera.projectionMatrix);
      this.aoMat.uniforms.time.value = this.uniforms.uTime.value;
      this.pass(this.aoMat, this.aoRT);
      this.aoBlurMat.uniforms.near.value = camera.near; this.aoBlurMat.uniforms.far.value = camera.far;
      this.aoBlurMat.uniforms.tAO.value = this.aoRT.texture; this.aoBlurMat.uniforms.dir.value.set(1 / this.aoRT.width, 0); this.pass(this.aoBlurMat, this.aoRT2);
      this.aoBlurMat.uniforms.tAO.value = this.aoRT2.texture; this.aoBlurMat.uniforms.dir.value.set(0, 1 / this.aoRT.height); this.pass(this.aoBlurMat, this.aoRT);
      this.applyMat.uniforms.tAO.value = this.aoRT.texture;
      this.pass(this.applyMat, this.rtB);
      src = this.rtB;
    }
    if (vmScene) { r.setRenderTarget(src); r.autoClear = false; r.clearDepth(); r.render(vmScene, vmCamera); r.autoClear = true; }
    // bloom
    if (Q.bloom && this.bloomRTs.length) {
      const B = this.bloomRTs;
      this.brightMat.uniforms.tSrc.value = src.texture; this.brightMat.uniforms.exposure.value = r.toneMappingExposure;
      this.brightMat.uniforms.texel.value.set(1 / src.width, 1 / src.height);
      this.pass(this.brightMat, B[0].down);
      for (let i = 1; i < B.length; i++) {
        this.downMat.uniforms.tSrc.value = B[i - 1].down.texture; this.downMat.uniforms.texel.value.set(1 / B[i - 1].down.width, 1 / B[i - 1].down.height);
        this.pass(this.downMat, B[i].down);
      }
      let up = B[B.length - 1].down;
      for (let i = B.length - 2; i >= 0; i--) {
        this.upMat.uniforms.tSrc.value = up.texture; this.upMat.uniforms.tBase.value = B[i].down.texture;
        this.upMat.uniforms.texel.value.set(1 / up.width, 1 / up.height);
        this.pass(this.upMat, B[i].up); up = B[i].up;
      }
      this.uniforms.tBloom.value = up.texture;
    }
    this.uniforms.tScene.value = src.texture;
    this.pass(this.finalMat, null);
  }
}

const SSAO_FS = /* glsl */`
uniform sampler2D tDepth; uniform mat4 projInv, proj; uniform vec2 res; uniform float radius, time; varying vec2 vUv;
vec3 vpos(vec2 uv){ float d = texture2D(tDepth, uv).x; vec4 c = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); vec4 v = projInv * c; return v.xyz / v.w; }
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  float d = texture2D(tDepth, vUv).x;
  if (d >= 0.99999) { gl_FragColor = vec4(1.0); return; }
  vec3 p = vpos(vUv);
  vec3 px = vpos(vUv + vec2(1.0 / res.x, 0.0)) - p, py = vpos(vUv + vec2(0.0, 1.0 / res.y)) - p;
  vec3 n = normalize(cross(px, py));
  if (dot(n, p) > 0.0) n = -n;
  vec3 t = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0))); vec3 b = cross(n, t);
  float ang = h(vUv * res) * 6.2831;
  float rad = radius * clamp(-p.z * 0.06, 0.6, 2.5);
  float occ = 0.0; const int N = 12;
  for (int i = 0; i < N; i++) {
    float fi = float(i) + 0.5; float rr = sqrt(fi / float(N)); float a = ang + fi * 2.39996;
    vec3 dir = t * cos(a) * rr + b * sin(a) * rr + n * (0.15 + 0.85 * fract(fi * 0.618 + 0.3));
    vec3 s = p + dir * rad * (0.25 + 0.75 * rr);
    vec4 c = proj * vec4(s, 1.0); vec2 suv = c.xy / c.w * 0.5 + 0.5;
    if (suv.x < 0.0 || suv.y < 0.0 || suv.x > 1.0 || suv.y > 1.0) continue;
    float sz = vpos(suv).z;
    float range = smoothstep(0.0, 1.0, rad / abs(p.z - sz));
    occ += (sz >= s.z + 0.03 * rad ? 1.0 : 0.0) * range;
  }
  float ao = 1.0 - occ / float(N);
  ao = mix(1.0, ao, smoothstep(140.0, 30.0, -p.z));
  gl_FragColor = vec4(vec3(ao), 1.0);
}`;
const AO_BLUR_FS = /* glsl */`
uniform sampler2D tAO, tDepth; uniform vec2 dir; uniform float near, far; varying vec2 vUv;
float lin(float d){ float z = d * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
void main(){
  float d0 = lin(texture2D(tDepth, vUv).x); float sum = 0.0, wsum = 0.0;
  for (int i = -3; i <= 3; i++) {
    vec2 uv = vUv + dir * float(i) * 1.5;
    float w = exp(-abs(lin(texture2D(tDepth, uv).x) - d0) / max(0.05, d0 * 0.03)) * (1.0 - abs(float(i)) / 4.5);
    sum += texture2D(tAO, uv).r * w; wsum += w;
  }
  gl_FragColor = vec4(vec3(sum / max(wsum, 1e-4)), 1.0);
}`;
const APPLY_FS = /* glsl */`
uniform sampler2D tScene, tAO; uniform float strength; varying vec2 vUv;
void main(){ vec4 c = texture2D(tScene, vUv); float ao = texture2D(tAO, vUv).r; gl_FragColor = vec4(c.rgb * mix(1.0, pow(ao, 1.4), strength), 1.0); }`;
const BRIGHT_FS = /* glsl */`
uniform sampler2D tSrc; uniform float threshold, exposure; uniform vec2 texel; varying vec2 vUv;
void main(){
  vec3 c = (texture2D(tSrc, vUv + texel * vec2(-0.5, -0.5)).rgb + texture2D(tSrc, vUv + texel * vec2(0.5, -0.5)).rgb +
            texture2D(tSrc, vUv + texel * vec2(-0.5, 0.5)).rgb + texture2D(tSrc, vUv + texel * vec2(0.5, 0.5)).rgb) * 0.25;
  c = min(c, vec3(40.0));
  float l = max(c.r, max(c.g, c.b)) * exposure;
  float knee = threshold * 0.5; float soft = clamp(l - threshold + knee, 0.0, 2.0 * knee); soft = soft * soft / (4.0 * knee + 1e-4);
  float w = max(soft, l - threshold) / max(l, 1e-4);
  gl_FragColor = vec4(c * w, 1.0);
}`;
const DOWN_FS = /* glsl */`
uniform sampler2D tSrc; uniform vec2 texel; varying vec2 vUv;
void main(){
  vec3 a = texture2D(tSrc, vUv + texel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + texel * vec2(1.0, -1.0)).rgb +
           texture2D(tSrc, vUv + texel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + texel * vec2(1.0, 1.0)).rgb;
  vec3 b = texture2D(tSrc, vUv).rgb;
  gl_FragColor = vec4(a * 0.125 + b * 0.5, 1.0);
}`;
const UP_FS = /* glsl */`
uniform sampler2D tSrc, tBase; uniform vec2 texel; uniform float scatter; varying vec2 vUv;
void main(){
  vec3 s = texture2D(tSrc, vUv).rgb * 4.0;
  s += (texture2D(tSrc, vUv + vec2(texel.x, 0.0)).rgb + texture2D(tSrc, vUv - vec2(texel.x, 0.0)).rgb + texture2D(tSrc, vUv + vec2(0.0, texel.y)).rgb + texture2D(tSrc, vUv - vec2(0.0, texel.y)).rgb) * 2.0;
  s += texture2D(tSrc, vUv + texel).rgb + texture2D(tSrc, vUv - texel).rgb + texture2D(tSrc, vUv + vec2(texel.x, -texel.y)).rgb + texture2D(tSrc, vUv + vec2(-texel.x, texel.y)).rgb;
  gl_FragColor = vec4(texture2D(tBase, vUv).rgb + s / 16.0 * scatter, 1.0);
}`;

const FINAL_FS = /* glsl */`
uniform sampler2D tScene, tBloom; uniform float uBloom, uTime, uInfect, uPulse, uDamage, uHealth, uAcid, uFade, uZombie, uNight, uScope, uFxaa, uWarm;
uniform vec2 uRes; varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 sampleScene(vec2 uv){
  vec3 c = texture2D(tScene, uv).rgb;
  if (uFxaa > 0.5) { // light FXAA-style edge blend for presets without MSAA
    vec2 px = 1.0 / uRes;
    float lC = dot(c, vec3(0.299, 0.587, 0.114));
    vec3 n = texture2D(tScene, uv + vec2(0.0, px.y)).rgb, s = texture2D(tScene, uv - vec2(0.0, px.y)).rgb;
    vec3 e = texture2D(tScene, uv + vec2(px.x, 0.0)).rgb, w = texture2D(tScene, uv - vec2(px.x, 0.0)).rgb;
    float lN = dot(n, vec3(0.299, 0.587, 0.114)), lS = dot(s, vec3(0.299, 0.587, 0.114)), lE = dot(e, vec3(0.299, 0.587, 0.114)), lW = dot(w, vec3(0.299, 0.587, 0.114));
    float range = max(max(max(lN, lS), max(lE, lW)), lC) - min(min(min(lN, lS), min(lE, lW)), lC);
    if (range > 0.08) c = mix(c, (n + s + e + w + c) * 0.2, clamp(range * 2.0, 0.0, 0.6));
  }
  return c;
}
void main(){
  vec2 uv = vUv; vec2 c = uv - 0.5;
  float inf = uInfect;
  float wob = inf * inf * 0.012 + uZombie * 0.02 + uAcid * 0.01;
  uv += vec2(sin(uv.y * 18.0 + uTime * 2.1), cos(uv.x * 14.0 + uTime * 1.7)) * wob;
  float ca = (0.0012 + inf * 0.012 + uDamage * 0.006 + uAcid * 0.01 + uZombie * 0.02) * length(c) * 2.0;
  vec3 col;
  col.r = sampleScene(uv + c * ca).r; col.g = sampleScene(uv).g; col.b = sampleScene(uv - c * ca).b;
  float bl = uAcid * 0.006 + inf * inf * 0.004;
  if (bl > 0.0001) {
    vec3 b = texture2D(tScene, uv + vec2(bl, 0.0)).rgb + texture2D(tScene, uv - vec2(bl, 0.0)).rgb + texture2D(tScene, uv + vec2(0.0, bl)).rgb + texture2D(tScene, uv - vec2(0.0, bl)).rgb;
    col = mix(col, b * 0.25, clamp(uAcid + inf * 0.6, 0.0, 0.8));
  }
  col += texture2D(tBloom, uv).rgb * uBloom;
  #ifdef TONE_MAPPING
  col = toneMapping(col);
  #endif
  // cinematic grade: lifted cool shadows, warm highlights, mild desaturation, S-curve
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  float desat = 0.12 + (1.0 - uHealth) * 0.5 + inf * 0.5;
  col = mix(col, vec3(l), clamp(desat, 0.0, 0.95));
  vec3 shadowTint = vec3(0.88, 0.96, 1.08), highTint = vec3(1.06, 1.0, 0.9) + vec3(0.04, 0.0, -0.04) * uWarm;
  col = mix(col * shadowTint, col * highTint, smoothstep(0.15, 0.85, l));
  col = col + vec3(0.012, 0.016, 0.022) * (1.0 - l); // lifted blacks
  col = clamp(col, 0.0, 1.0); col = col * col * (3.0 - 2.0 * col) * 0.35 + col * 0.65; // gentle S-curve
  float r = length(c);
  vec3 sick = vec3(0.55, 0.65, 0.25);
  col = mix(col, col * sick * 1.4, inf * 0.55);
  float veins = smoothstep(0.35, 0.75, r) * (0.6 + 0.4 * sin(atan(c.y, c.x) * 13.0 + uTime * 0.5));
  col = mix(col, vec3(0.35, 0.0, 0.0), clamp(veins * inf * (0.5 + 0.5 * uPulse), 0.0, 0.85));
  col *= 1.0 - inf * uPulse * 0.35;
  float lowH = 1.0 - uHealth;
  col = mix(col, vec3(0.4, 0.0, 0.0), smoothstep(0.3, 0.8, r) * (uDamage * 0.8 + lowH * lowH * 0.6));
  col = mix(col, col * vec3(0.5, 1.0, 0.3), uAcid * 0.6);
  col = mix(col, vec3(dot(col, vec3(0.6, 0.3, 0.1))) * vec3(1.3, 0.35, 0.25), uZombie);
  col *= 1.0 - smoothstep(0.5, 1.0, r) * (0.5 + uNight * 0.2 + inf * 0.3);
  float aspect = uRes.x / uRes.y;
  float sr = length(vec2(c.x * aspect, c.y));
  col *= mix(1.0, 1.0 - smoothstep(0.40, 0.42, sr), uScope);
  col += (hash(uv * uRes + fract(uTime) * 100.0) - 0.5) * (0.022 + uNight * 0.012 + inf * 0.05);
  col *= 1.0 - uFade;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;
