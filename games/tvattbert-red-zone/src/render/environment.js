// Sky, procedural clouds, sun/moon lighting, height fog and dynamic weather
// (rain with splashes, fog banks, storms with lightning), drifting ash/dust.
import * as THREE from 'three';
import { Sky } from 'three/addons/Sky.js';
import { lerp, clamp, rand } from '../core/util.js';

export const WEATHER = {
  klart: { name: 'Klart', fog: 0.0032, turb: 2.5, rayleigh: 1.4, rain: 0, dim: 1.0, wind: 0.2, cloud: 0.3 },
  mulet: { name: 'Mulet', fog: 0.0052, turb: 8, rayleigh: 2.2, rain: 0, dim: 0.62, wind: 0.4, cloud: 0.78 },
  dimma: { name: 'Dimma', fog: 0.017, turb: 12, rayleigh: 3, rain: 0, dim: 0.5, wind: 0.1, cloud: 0.9 },
  regn: { name: 'Regn', fog: 0.0085, turb: 14, rayleigh: 3, rain: 0.7, dim: 0.42, wind: 0.6, cloud: 1 },
  storm: { name: 'Storm', fog: 0.011, turb: 18, rayleigh: 3.5, rain: 1, dim: 0.3, wind: 1, cloud: 1 },
};

// Height fog for every built-in material: THREE.Fog's near = density, far = height falloff.
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogWorldPos;\n#endif';
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vec4 fogWP = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
    fogWP = batchingMatrix * fogWP;
  #endif
  #ifdef USE_INSTANCING
    fogWP = instanceMatrix * fogWP;
  #endif
  vFogWorldPos = ( modelMatrix * fogWP ).xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWorldPos;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear; uniform float fogFar;
  #endif
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogD = length( vFogWorldPos - cameraPosition );
    float fogHF = max( vFogWorldPos.y, 0.0 ), fogHC = max( cameraPosition.y, 0.0 );
    float fogDens = fogNear * ( 0.38 + 0.62 * ( exp( - fogFar * fogHF ) + exp( - fogFar * fogHC ) ) * 0.5 );
    float fogFactor = 1.0 - exp( - fogDens * fogDens * fogD * fogD );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;

const CLOUD_VS = 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }';
const cloudFS = octaves => /* glsl */`
uniform float uTime, uCover, uNight, uDark, uFlash; uniform vec3 uSun, uFogCol; uniform vec2 uWind; varying vec3 vDir;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < ${octaves}; i++) { s += a * n(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float up = d.y;
  if (up < -0.02) discard;
  vec2 uv = d.xz / (up + 0.12) * 1.6 + uWind * uTime;
  float c = fbm(uv);
  float c2 = fbm(uv * 2.7 + 5.0 + uWind * uTime * 0.6);
  float cover = smoothstep(1.0 - uCover, 1.0 - uCover + 0.35, c * 0.75 + c2 * 0.35);
  float sunDot = max(dot(d, uSun), 0.0);
  float lit = clamp(0.55 + (c2 - 0.5) * 0.8, 0.0, 1.0);
  vec3 day = mix(vec3(0.42, 0.44, 0.48), vec3(0.96, 0.95, 0.92), lit) * (1.0 - uDark * 0.55);
  day += vec3(1.0, 0.85, 0.6) * pow(sunDot, 12.0) * (1.0 - cover * 0.5) * 0.8;
  vec3 night = vec3(0.05, 0.06, 0.09) * (0.6 + lit * 0.6);
  vec3 col = mix(day, night, uNight) + uFlash * vec3(0.9, 0.9, 1.0);
  col = mix(col, uFogCol, smoothstep(0.25, 0.0, up) * 0.85);
  float a = cover * smoothstep(-0.02, 0.12, up) * (0.92);
  // stars on clear nights
  vec3 sd = floor(d * 380.0);
  float star = step(0.9975, h(sd.xy + sd.z * 7.3)) * uNight * (1.0 - cover) * smoothstep(0.05, 0.3, up);
  gl_FragColor = vec4(col + star, max(a, star));
}`;

export class Environment {
  constructor(renderer, scene, camera, Q) {
    this.renderer = renderer; this.scene = scene; this.camera = camera; this.Q = Q;
    this.sky = new Sky(); this.sky.scale.setScalar(900); scene.add(this.sky);
    // clouds
    this.cloudMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uCover: { value: 0.6 }, uNight: { value: 0 }, uDark: { value: 0 }, uFlash: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uFogCol: { value: new THREE.Color() }, uWind: { value: new THREE.Vector2(0.004, 0.0015) } },
      vertexShader: CLOUD_VS, fragmentShader: cloudFS(Q.clouds), transparent: true, depthWrite: false, depthTest: true, side: THREE.BackSide, fog: false,
    });
    this.clouds = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16), this.cloudMat); this.clouds.renderOrder = -1; this.clouds.frustumCulled = false;
    scene.add(this.clouds);
    this.sun = new THREE.DirectionalLight(0xfff1dd, 2.4);
    this.sun.castShadow = !!Q.shadows;
    this.sun.shadow.mapSize.set(Q.shadowMap, Q.shadowMap);
    const sc = this.sun.shadow.camera, A = Q.shadowArea; sc.left = -A; sc.right = A; sc.top = A; sc.bottom = -A; sc.near = 1; sc.far = 500;
    this.sun.shadow.bias = -0.0003; this.sun.shadow.normalBias = 0.035; this.sun.shadow.radius = 2;
    scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfd0e0, 0x3a3428, 0.8); scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0x404858, 0.15); scene.add(this.ambient);
    scene.fog = new THREE.Fog(0x8a9098, 0.005, 0.012);
    this.current = { ...WEATHER.mulet }; this.target = WEATHER.mulet; this.weatherKey = 'mulet';
    this.nextChange = 60 * 6;
    this.lightning = 0; this.indoor = 0;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene(); this.envSky = new Sky(); this.envSky.scale.setScalar(100); this.envScene.add(this.envSky);
    const envClouds = new THREE.Mesh(new THREE.SphereGeometry(90, 24, 12), this.cloudMat); this.envScene.add(envClouds);
    this.envTimer = 0; this.envTarget = null;
    this.onThunder = null; this.groundFn = null;
    // rain streaks
    const N = Q.rain;
    const pos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) { const x = rand(-30, 30), y = rand(-2, 22), z = rand(-30, 30); pos.set([x, y, z, x + 0.02, y - 0.6, z], i * 6); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xa8b4c0, transparent: true, opacity: 0.35, depthWrite: false }));
    this.rain.frustumCulled = false; this.rainN = N; scene.add(this.rain);
    // splashes + ash/dust motes (soft round points)
    const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
    const mkPts = (n, size, color, opacity) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      const p = new THREE.Points(g, new THREE.PointsMaterial({ size, map: dot, color, transparent: true, opacity, depthWrite: false, sizeAttenuation: true }));
      p.frustumCulled = false; scene.add(p); return p;
    };
    this.splash = mkPts(240, 0.12, 0xcfd8e0, 0.55); this.splashLife = new Float32Array(240);
    this.motes = mkPts(Q.rain > 3000 ? 500 : 220, 0.05, 0xd8d0c4, 0.45);
    const mp = this.motes.geometry.attributes.position.array; for (let i = 0; i < mp.length; i += 3) { mp[i] = rand(-20, 20); mp[i + 1] = rand(-1, 12); mp[i + 2] = rand(-20, 20); }
    this.sunDir = new THREE.Vector3();
    this.nightAmount = 0;
  }

  setWeather(key, instant = false) {
    this.weatherKey = key; this.target = WEATHER[key];
    if (instant) this.current = { ...this.target };
  }

  update(dt, time, playerPos, indoorTarget) {
    this.nextChange -= dt * time.rate;
    if (this.nextChange <= 0) {
      const r = Math.random();
      this.setWeather(r < 0.24 ? 'klart' : r < 0.56 ? 'mulet' : r < 0.68 ? 'dimma' : r < 0.9 ? 'regn' : 'storm');
      this.nextChange = rand(4, 10) * 60;
    }
    const k = clamp(dt * 0.04, 0, 1);
    for (const p of ['fog', 'turb', 'rayleigh', 'rain', 'dim', 'wind', 'cloud']) this.current[p] = lerp(this.current[p], this.target[p], k);
    this.indoor = lerp(this.indoor, indoorTarget ? 1 : 0, clamp(dt * 3, 0, 1));
    const w = this.current;
    const h = time.hour;
    const dayT = (h - 6) / 14;
    const elev = Math.sin(Math.PI * clamp(dayT, -0.2, 1.2)) * 48;
    const az = lerp(-90, 90, clamp(dayT, 0, 1));
    const phi = THREE.MathUtils.degToRad(90 - elev), theta = THREE.MathUtils.degToRad(-az);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    const night = time.night; this.nightAmount = night;
    for (const s of [this.sky, this.envSky]) {
      const u = s.material.uniforms;
      u.sunPosition.value.copy(this.sunDir);
      u.turbidity.value = w.turb; u.rayleigh.value = w.rayleigh * (1 - night * 0.6);
      u.mieCoefficient.value = 0.004 + w.cloud * 0.015; u.mieDirectionalG.value = 0.82;
    }
    this.sky.position.copy(this.camera.position); this.clouds.position.copy(this.camera.position);
    const sunUp = clamp(elev / 12, 0, 1);
    const flash = this.lightning;
    const dayLight = sunUp * w.dim;
    const warm = clamp(1 - elev / 25, 0, 1);
    // clouds
    const cu = this.cloudMat.uniforms;
    cu.uTime.value += dt * (0.4 + w.wind); cu.uCover.value = 0.25 + w.cloud * 0.7; cu.uNight.value = night; cu.uDark.value = clamp((w.cloud - 0.6) * 1.6, 0, 1);
    cu.uFlash.value = flash; cu.uSun.value.copy(this.sunDir);
    // lighting (physical units)
    this.sun.intensity = 7.5 * dayLight * (1 - w.cloud * 0.45) + flash * 8;
    this.sun.color.setRGB(1, lerp(0.96, 0.66, warm), lerp(0.9, 0.42, warm));
    if (elev < 2) {
      this.sun.intensity = 0.8 * (1 - w.cloud * 0.5) + flash * 8;
      this.sun.color.setRGB(0.6, 0.7, 1.0);
      this.sunDir.set(0.3, 0.8, 0.5).normalize();
    }
    const out = 1 - this.indoor * 0.85;
    this.hemi.intensity = (0.5 + 2.6 * dayLight + flash * 4) * out + 0.08;
    this.hemi.color.setRGB(lerp(0.32, 0.78, sunUp), lerp(0.36, 0.82, sunUp), lerp(0.48, 0.9, sunUp));
    this.hemi.groundColor.setRGB(lerp(0.05, 0.24, dayLight), lerp(0.05, 0.21, dayLight), lerp(0.05, 0.17, dayLight));
    this.ambient.intensity = 0.12 + 0.3 * (1 - night);
    this.sun.position.copy(playerPos).addScaledVector(this.sunDir, 200);
    this.sun.target.position.copy(playerPos);
    const fc = new THREE.Color().setRGB(lerp(0.035, 0.6, dayLight * 0.9 + 0.1 * sunUp), lerp(0.04, 0.63, dayLight * 0.9 + 0.1 * sunUp), lerp(0.055, 0.68, dayLight * 0.9 + 0.1 * sunUp));
    if (warm > 0.4 && sunUp > 0) fc.lerp(new THREE.Color(0.72, 0.48, 0.34), (warm - 0.4) * 0.6 * sunUp);
    this.scene.fog.color.copy(fc); cu.uFogCol.value.copy(fc);
    this.scene.fog.near = w.fog * (1 + night * 0.5) * (1 - this.indoor * 0.7);   // density
    this.scene.fog.far = 0.012 + w.fog * 0.8;                                     // height falloff
    this.renderer.toneMappingExposure = lerp(0.55, 0.85, sunUp) + flash * 0.6;
    this.warmth = warm * sunUp;
    // rain
    const rainVis = w.rain * (1 - this.indoor);
    this.rain.visible = rainVis > 0.02; this.splash.visible = this.rain.visible;
    const cx = this.camera.position.x, cy = this.camera.position.y, cz = this.camera.position.z;
    if (this.rain.visible) {
      this.rain.material.opacity = 0.12 + rainVis * 0.35;
      const p = this.rain.geometry.attributes.position.array;
      const fall = (14 + w.wind * 6) * dt, drift = w.wind * 3 * dt;
      for (let i = 0; i < this.rainN; i++) {
        const o = i * 6;
        p[o + 1] -= fall; p[o + 4] -= fall; p[o] += drift; p[o + 3] += drift;
        if (p[o + 1] < cy - 3 || Math.abs(p[o] - cx) > 30 || Math.abs(p[o + 2] - cz) > 30) {
          const x = cx + rand(-30, 30), y = cy + rand(8, 22), z = cz + rand(-30, 30);
          p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = x + 0.02 + w.wind * 0.1; p[o + 4] = y - 0.7; p[o + 5] = z;
        }
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
      const sp = this.splash.geometry.attributes.position.array;
      for (let i = 0; i < this.splashLife.length; i++) {
        this.splashLife[i] -= dt;
        if (this.splashLife[i] <= 0 && Math.random() < rainVis * 0.5) {
          const x = cx + rand(-12, 12), z = cz + rand(-12, 12);
          sp[i * 3] = x; sp[i * 3 + 1] = (this.groundFn ? this.groundFn(x, z) : cy - 1.6) + 0.04; sp[i * 3 + 2] = z; this.splashLife[i] = rand(0.08, 0.18);
        } else if (this.splashLife[i] <= 0) sp[i * 3 + 1] = -1000;
      }
      this.splash.geometry.attributes.position.needsUpdate = true;
    }
    // drifting ash / dust in the air
    this.motes.visible = this.indoor < 0.5;
    if (this.motes.visible) {
      const mp = this.motes.geometry.attributes.position.array, t = performance.now() / 1000;
      for (let i = 0; i < mp.length; i += 3) {
        mp[i] += (Math.sin(t * 0.3 + i) * 0.15 + w.wind * 0.6) * dt; mp[i + 1] += (Math.sin(t * 0.5 + i * 0.7) * 0.08 - 0.05) * dt; mp[i + 2] += Math.cos(t * 0.25 + i) * 0.15 * dt;
        if (Math.abs(mp[i] - cx) > 20) mp[i] = cx + rand(-20, 20);
        if (Math.abs(mp[i + 2] - cz) > 20) mp[i + 2] = cz + rand(-20, 20);
        if (mp[i + 1] < cy - 3 || mp[i + 1] > cy + 12) mp[i + 1] = cy + rand(-1, 10);
      }
      this.motes.geometry.attributes.position.needsUpdate = true;
      this.motes.material.opacity = 0.18 + 0.3 * (1 - w.rain) * (0.4 + dayLight * 0.6);
    }
    this.lightning = Math.max(0, this.lightning - dt * 4);
    if (this.weatherKey === 'storm' && Math.random() < dt * 0.05) {
      this.lightning = 1;
      const delay = rand(0.5, 4);
      this.onThunder && setTimeout(() => this.onThunder(delay), delay * 1000);
    }
    this.envTimer -= dt;
    if (this.envTimer <= 0) {
      this.envTimer = 8;
      const old = this.envTarget;
      this.envTarget = this.pmrem.fromScene(this.envScene, 0, 0.1, 200);
      this.scene.environment = this.envTarget.texture;
      this.scene.environmentIntensity = 0.45 * (0.12 + 0.88 * dayLight) * out;
      if (old) old.dispose();
    }
    return w;
  }
  get wetness() { return clamp(this.current.rain * 1.3, 0, 1); }
}
