// Neon Coast GP — sky, light and weather. One call sets the scene's mood from the
// track's time of day (night / sunset / day) plus the race's weather roll (clear, rain,
// fog, snow): sky gradient, sun/moon, fog, headlight intensity and falling particles.
import * as THREE from 'three';

export function makeSkyDome(top, bottom) {
  const geo = new THREE.SphereGeometry(850, 24, 14);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(top) },
      bottom: { value: new THREE.Color(bottom) },
    },
    vertexShader: `
      varying vec3 vP;
      void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 bottom; varying vec3 vP;
      void main() {
        float h = clamp(normalize(vP).y * 1.6 + 0.25, 0.0, 1.0);
        gl_FragColor = vec4(mix(bottom, top, h), 1.0);
      }`,
  });
  return new THREE.Mesh(geo, mat);
}

function makeStars(count = 500, seed = 3) {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const e = 0.12 + rnd() * 1.2;
    const r = 820;
    pos[i * 3] = Math.cos(a) * Math.cos(e) * r;
    pos[i * 3 + 1] = Math.sin(e) * r;
    pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 2.4, sizeAttenuation: false, fog: false }));
}

function makeMoon() {
  const moon = new THREE.Mesh(
    new THREE.CircleGeometry(26, 24),
    new THREE.MeshBasicMaterial({ color: 0xf4f1de, fog: false }),
  );
  moon.position.set(-420, 380, -620);
  moon.lookAt(0, 0, 0);
  return moon;
}

// Particle field that falls around the camera: rain streaks or snowflakes.
export class WeatherParticles {
  constructor(scene, kind, count = 1600) {
    this.kind = kind;
    this.count = count;
    const pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 90;
      pos[i * 3 + 1] = Math.random() * 45;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
      this.vel[i] = kind === 'rain' ? 42 + Math.random() * 14 : 3 + Math.random() * 3;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: kind === 'rain' ? 0x9db8d6 : 0xffffff,
      size: kind === 'rain' ? 0.35 : 0.55,
      transparent: true, opacity: kind === 'rain' ? 0.55 : 0.9,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.pos = pos;
  }

  update(dt, cx, cz, speed) {
    const wind = this.kind === 'rain' ? speed * 0.35 : 1.5;
    for (let i = 0; i < this.count; i++) {
      let y = this.pos[i * 3 + 1] - this.vel[i] * dt;
      let x = this.pos[i * 3] - wind * dt;
      if (y < 0) {
        y = 38 + Math.random() * 8;
        x = cx + (Math.random() - 0.5) * 90;
        this.pos[i * 3 + 2] = cz + (Math.random() - 0.5) * 90;
      }
      // Keep the field centred on the camera.
      if (x < cx - 45) x += 90;
      if (x > cx + 45) x -= 90;
      let z = this.pos[i * 3 + 2];
      if (z < cz - 45) z += 90;
      if (z > cz + 45) z -= 90;
      this.pos[i * 3] = x;
      this.pos[i * 3 + 1] = y;
      this.pos[i * 3 + 2] = z;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }

  dispose(scene) { scene.remove(this.points); this.points.geometry.dispose(); }
}

// Smoke / spray / confetti puffs: one Points cloud, recycled. `size` is in world
// units (1 unit ≈ 60 px at 10 m), so smoke wants ~1 and confetti ~0.3.
export class PuffPool {
  constructor(scene, count = 420, size = 1.0) {
    this.count = count;
    this.size = size;
    this.pos = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);
    this.size = new Float32Array(count);
    this.col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { this.pos[i * 3 + 1] = -100; this.life[i] = 0; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.mat = new THREE.PointsMaterial({
      size: this.size, vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.cursor = 0;
  }

  spawn(x, y, z, color, spread = 1.6, up = 1.2, life = 0.9) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    this.pos[i * 3] = x + (Math.random() - 0.5) * spread;
    this.pos[i * 3 + 1] = y + Math.random() * 0.4;
    this.pos[i * 3 + 2] = z + (Math.random() - 0.5) * spread;
    const c = new THREE.Color(color);
    this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
    this.life[i] = life; this.maxLife[i] = life;
    this._up = this._up || new Float32Array(this.count);
    this._up[i] = up;
    // Upload at once: frozen scenes (screenshots) never call update().
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  update(dt) {
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      this.pos[i * 3 + 1] += (this._up ? this._up[i] : 1) * dt;
      if (this.life[i] <= 0) this.pos[i * 3 + 1] = -100;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

export function setupEnvironment(scene, renderer, track, weather) {
  // Sky dome + stars/moon for night.
  const sky = makeSkyDome(track.skyTop, track.skyBottom);
  scene.add(sky);
  let stars = null, moon = null;
  if (track.timeOfDay === 'night') {
    stars = makeStars();
    scene.add(stars);
    moon = makeMoon();
    scene.add(moon);
  }

  // Fog: denser in fog weather, lighter when clear.
  const density = track.fogDensity * (weather === 'fog' ? 3.2 : weather === 'rain' ? 1.4 : 1);
  scene.fog = new THREE.FogExp2(track.fogColor, density);
  scene.background = new THREE.Color(track.skyBottom);

  // Sun / moon directional light (shadows follow the player via the main loop).
  const sun = new THREE.DirectionalLight(track.sunColor, track.sunIntensity);
  const elev = track.timeOfDay === 'sunset' ? 0.32 : track.timeOfDay === 'night' ? 0.7 : 0.9;
  sun.position.set(180 * elev, 260 * elev, 120);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -70; sun.shadow.camera.right = 70;
  sun.shadow.camera.top = 70; sun.shadow.camera.bottom = -70;
  sun.shadow.camera.far = 700;
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  scene.add(sun.target);

  const amb = new THREE.AmbientLight(track.ambient, track.ambientIntensity);
  scene.add(amb);

  // Hemisphere light so the underside of cars isn't pitch black.
  const hemi = new THREE.HemisphereLight(track.skyTop, track.groundColor, 0.5);
  scene.add(hemi);

  // Weather particles.
  let particles = null;
  if (weather === 'rain') particles = new WeatherParticles(scene, 'rain', 1800);
  if (weather === 'snow') particles = new WeatherParticles(scene, 'snow', 1400);

  // Grip multiplier for the weather.
  const gripWeather = weather === 'rain' ? 0.86 : weather === 'snow' ? 0.8 : weather === 'fog' ? 0.97 : 1.0;

  return {
    sky, stars, moon, sun, amb, hemi, particles, gripWeather,
    isNight: track.timeOfDay === 'night',
    dispose() {
      scene.remove(sky); scene.remove(sun); scene.remove(amb); scene.remove(hemi);
      if (stars) scene.remove(stars);
      if (moon) scene.remove(moon);
      if (particles) particles.dispose(scene);
      scene.fog = null;
    },
  };
}
