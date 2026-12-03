// Neon Coast GP — track mesh builder. Turns a track definition's control points into
// a drivable 3D ribbon (road, curbs, walls), a start gantry, a pit lane and scenery.
// Every texture is drawn on a canvas in code: no image files, no network.
import * as THREE from 'three';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(w, h, draw, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function asphaltTexture(night) {
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = night ? '#2e323c' : '#2b2d33';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const v = Math.random() * 26 - 13;
      g.fillStyle = `rgba(${40 + v},${42 + v},${48 + v},0.5)`;
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    // Edge lines.
    g.fillStyle = '#e8e8e8';
    g.fillRect(6, 0, 4, h); g.fillRect(w - 10, 0, 4, h);
    // Centre dashes (two lanes).
    g.fillStyle = '#ffd75e';
    g.fillRect(w / 2 - 2, 20, 4, 60);
    g.fillRect(w / 2 - 2, 148, 4, 60);
  });
}

function curbTexture() {
  return canvasTexture(128, 32, (g, w, h) => {
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? '#e11d2e' : '#f5f5f5';
      g.fillRect((i * w) / 8, 0, w / 8, h);
    }
  }, 1, 1);
}

function checkerTexture() {
  return canvasTexture(128, 32, (g, w, h) => {
    const s = 16;
    for (let y = 0; y < h / s; y++) for (let x = 0; x < w / s; x++) {
      g.fillStyle = (x + y) % 2 ? '#111' : '#fff';
      g.fillRect(x * s, y * s, s, s);
    }
  });
}

function windowsTexture(base, lit) {
  return canvasTexture(128, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let y = 8; y < h - 8; y += 18) for (let x = 8; x < w - 8; x += 16) {
      g.fillStyle = Math.random() < 0.55 ? lit : 'rgba(10,14,24,0.9)';
      g.fillRect(x, y, 10, 12);
    }
  });
}

function textTexture(text, sub, fg, bg) {
  return canvasTexture(512, 128, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.font = '900 56px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 - 14);
    g.font = '700 24px system-ui, sans-serif';
    g.fillStyle = '#ffd75e';
    g.fillText(sub, w / 2, h / 2 + 34);
  });
}

// Sample the closed spline; returns per-sample pose + cumulative distance.
// Track points are [x, z, y]: x east, z south, y elevation.
export function sampleTrack(def, count = 720) {
  const pts = def.points.map(([x, z, y]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
  const samples = [];
  let length = 0;
  let prev = null;
  for (let i = 0; i < count; i++) {
    const u = i / count;
    const pos = curve.getPointAt(u);
    const tan = curve.getTangentAt(u);
    tan.y = 0; tan.normalize();
    const normal = new THREE.Vector3(-tan.z, 0, tan.x);
    if (prev) length += pos.distanceTo(prev);
    samples.push({ pos, tan, normal, dist: length, u });
    prev = pos.clone();
  }
  // Recompute dist with wrap so the last segment closes the loop.
  let total = length + samples[0].pos.distanceTo(prev);
  for (let i = 0; i < count; i++) samples[i].dist = (i / count) * total;
  return { samples, length: total, curve };
}

export function nearestSample(samples, x, z, hint = 0) {
  const n = samples.length;
  let best = hint, bestD = Infinity;
  for (let k = -40; k <= 40; k++) {
    const i = ((hint + k) % n + n) % n;
    const dx = samples[i].pos.x - x, dz = samples[i].pos.z - z;
    const d = dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = i; }
  }
  // If the hint was stale (teleport / reset), fall back to a coarse global scan.
  if (bestD > 900) {
    for (let i = 0; i < n; i += 4) {
      const dx = samples[i].pos.x - x, dz = samples[i].pos.z - z;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  return best;
}

export function buildTrack(scene, def, seed = 7) {
  const rng = mulberry32(seed);
  const { samples, length } = sampleTrack(def);
  const n = samples.length;
  const half = def.width / 2;
  const night = def.timeOfDay === 'night';

  const group = new THREE.Group();
  group.name = `track-${def.id}`;

  // ---- Ground: one huge disc under everything, plus a water plane for the coast.
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(900, 48),
    new THREE.MeshStandardMaterial({ color: def.groundColor, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.4;
  ground.receiveShadow = true;
  group.add(ground);
  if (def.scenery === 'city') {
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(1400, 700),
      new THREE.MeshStandardMaterial({ color: def.seaColor, roughness: 0.25, metalness: 0.6 }),
    );
    sea.rotation.x = -Math.PI / 2; sea.position.set(-450, -1.2, -260);
    group.add(sea);
  }

  // ---- Road ribbon. UV v is metres/26 so the asphalt texture repeats once per 26 m.
  const roadTex = asphaltTexture(night);
  const posArr = new Float32Array(n * 2 * 3);
  const uvArr = new Float32Array(n * 2 * 2);
  const idx = [];
  for (let i = 0; i < n; i++) {
    const s = samples[i];
    const l = s.pos.clone().addScaledVector(s.normal, -half);
    const r = s.pos.clone().addScaledVector(s.normal, half);
    posArr.set([l.x, l.y + 0.02, l.z, r.x, r.y + 0.02, r.z], i * 6);
    uvArr.set([0, s.dist / 26, 1, s.dist / 26], i * 4);
    const a = i * 2, b = ((i + 1) % n) * 2;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  roadGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  roadGeo.setIndex(idx);
  roadGeo.computeVertexNormals();
  const road = new THREE.Mesh(roadGeo, new THREE.MeshStandardMaterial({
    map: roadTex, roughness: 0.92, side: THREE.DoubleSide,
    // A faint self-lit asphalt so the ribbon stays readable under street lights.
    emissive: 0xffffff, emissiveMap: roadTex, emissiveIntensity: night ? 0.08 : 0.05,
  }));
  road.receiveShadow = true;
  group.add(road);

  // ---- Curbs (red/white strips just outside the asphalt).
  const curbTex = curbTexture();
  for (const side of [-1, 1]) {
    const cp = new Float32Array(n * 2 * 3);
    const cu = new Float32Array(n * 2 * 2);
    const ci = [];
    for (let i = 0; i < n; i++) {
      const s = samples[i];
      const inner = s.pos.clone().addScaledVector(s.normal, side * half);
      const outer = s.pos.clone().addScaledVector(s.normal, side * (half + 1.1));
      cp.set([inner.x, inner.y + 0.05, inner.z, outer.x, outer.y + 0.05, outer.z], i * 6);
      cu.set([0, s.dist / 6, 1, s.dist / 6], i * 4);
      const a = i * 2, b = ((i + 1) % n) * 2;
      ci.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.BufferAttribute(cp, 3));
    cg.setAttribute('uv', new THREE.BufferAttribute(cu, 2));
    cg.setIndex(ci); cg.computeVertexNormals();
    const curb = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.85, side: THREE.DoubleSide }));
    curb.receiveShadow = true;
    group.add(curb);
  }

  // ---- Walls: instanced concrete blocks with a neon top strip at night.
  const wallGeo = new THREE.BoxGeometry(1, 1.15, 6.4);
  const wallMat = new THREE.MeshStandardMaterial({ color: night ? 0x2b3247 : 0x8a8f98, roughness: 0.8 });
  const wallCount = Math.floor(length / 6.4) * 2;
  const walls = new THREE.InstancedMesh(wallGeo, wallMat, wallCount);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const sc = new THREE.Vector3(1, 1, 1);
  let wi = 0;
  for (let side of [-1, 1]) {
    for (let d = 0; d < length; d += 6.4) {
      const i = Math.floor((d / length) * n) % n;
      const s = samples[i];
      const p = s.pos.clone().addScaledVector(s.normal, side * (half + 1.9));
      q.setFromAxisAngle(up, Math.atan2(s.tan.x, s.tan.z));
      m4.compose(new THREE.Vector3(p.x, p.y + 0.55, p.z), q, sc);
      walls.setMatrixAt(wi++, m4);
    }
  }
  walls.castShadow = false; walls.receiveShadow = true;
  walls.count = wi;
  group.add(walls);
  if (night) {
    // Glowing strip along the outer wall, like a harbour circuit's light line.
    const stripGeo = new THREE.BoxGeometry(0.18, 0.18, 6.4);
    const stripMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const strips = new THREE.InstancedMesh(stripGeo, stripMat, Math.floor(length / 6.4));
    let si = 0;
    for (let d = 0; d < length; d += 6.4) {
      const i = Math.floor((d / length) * n) % n;
      const s = samples[i];
      const p = s.pos.clone().addScaledVector(s.normal, half + 1.9);
      q.setFromAxisAngle(up, Math.atan2(s.tan.x, s.tan.z));
      m4.compose(new THREE.Vector3(p.x, p.y + 1.2, p.z), q, sc);
      strips.setMatrixAt(si++, m4);
    }
    strips.count = si;
    group.add(strips);
  }

  // ---- Start gantry with the track name.
  const s0 = samples[0];
  const gantry = new THREE.Group();
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1c2233, roughness: 0.6, metalness: 0.4 });
  for (const side of [-1, 1]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.9, 7.5, 0.9), pillarMat);
    pil.position.copy(s0.pos).addScaledVector(s0.normal, side * (half + 2.2));
    pil.position.y = s0.pos.y + 3.75;
    pil.castShadow = true;
    gantry.add(pil);
  }
  const bannerTex = textTexture(def.name, 'START · FINISH', '#ffffff', '#101736');
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry((half + 2.2) * 2, 2.4, 0.5),
    new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.6, emissive: 0xffffff, emissiveMap: bannerTex, emissiveIntensity: night ? 0.9 : 0.15 }),
  );
  banner.position.copy(s0.pos); banner.position.y = s0.pos.y + 6.6;
  banner.rotation.y = Math.atan2(s0.tan.x, s0.tan.z);
  banner.castShadow = true;
  gantry.add(banner);
  // Checkered start line on the asphalt.
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(def.width, 2.2),
    new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: 0.7 }),
  );
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = Math.atan2(s0.tan.x, s0.tan.z);
  line.position.copy(s0.pos); line.position.y = s0.pos.y + 0.06;
  gantry.add(line);
  group.add(gantry);

  // ---- Pit lane: a parallel strip on the right of the start straight.
  const pit = buildPitLane(group, samples, half, def, rng);

  // ---- Scenery per biome.
  if (def.scenery === 'city') buildCity(group, samples, half, length, rng, night);
  if (def.scenery === 'canyon') buildCanyon(group, samples, half, length, rng);
  if (def.scenery === 'snow') buildSnow(group, samples, half, length, rng);

  // ---- Grandstand near the start straight.
  const stand = new THREE.Group();
  const standMat = new THREE.MeshStandardMaterial({ color: 0x27304a, roughness: 0.85 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(46, 5, 9), standMat);
  base.position.y = 2.5; base.castShadow = true; stand.add(base);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(48, 0.5, 11),
    new THREE.MeshStandardMaterial({ color: 0xffd75e, roughness: 0.5 }));
  roof.position.y = 6.2; stand.add(roof);
  const crowdTex = canvasTexture(256, 32, (g, w, h) => {
    const cols = ['#ff5b7a', '#ffd75e', '#22d3ee', '#a78bfa', '#34d399', '#f5f5f5'];
    for (let i = 0; i < 220; i++) {
      g.fillStyle = cols[Math.floor(Math.random() * cols.length)];
      g.beginPath(); g.arc(Math.random() * w, 8 + Math.random() * (h - 12), 3.2, 0, 7); g.fill();
    }
  });
  const crowd = new THREE.Mesh(new THREE.PlaneGeometry(44, 4.4),
    new THREE.MeshBasicMaterial({ map: crowdTex, transparent: true }));
  crowd.position.set(0, 4.6, 4.55); stand.add(crowd);
  const sp = samples[Math.floor(n * 0.03)];
  stand.position.copy(sp.pos).addScaledVector(sp.normal, -(half + 14));
  stand.position.y = sp.pos.y;
  stand.rotation.y = Math.atan2(sp.tan.x, sp.tan.z) + Math.PI / 2;
  group.add(stand);

  scene.add(group);
  return { samples, length, group, pit, start: s0 };
}

function buildPitLane(group, samples, half, def, rng) {
  const n = samples.length;
  // Pit lane runs beside the road from just before the line to ~140 m after it.
  const entry = Math.floor(n * 0.985);
  const exit = Math.floor(n * 0.055);
  const lane = [];
  const count = 60;
  for (let k = 0; k <= count; k++) {
    const i = (entry + Math.floor(((exit - entry + n) % n) * (k / count))) % n;
    const s = samples[i];
    lane.push(s.pos.clone().addScaledVector(s.normal, half + 6));
  }
  const pitGeo = new THREE.BufferGeometry().setFromPoints(lane);
  const pitCurve = new THREE.CatmullRomCurve3(lane, false, 'centripetal', 0.5);
  // Ribbon for the pit lane.
  const segs = 80;
  const pp = new Float32Array((segs + 1) * 2 * 3);
  const pu = new Float32Array((segs + 1) * 2 * 2);
  const pi = [];
  for (let k = 0; k <= segs; k++) {
    const u = k / segs;
    const p = pitCurve.getPoint(u);
    const t = pitCurve.getTangent(u); t.y = 0; t.normalize();
    const nor = new THREE.Vector3(-t.z, 0, t.x);
    const l = p.clone().addScaledVector(nor, -3.4);
    const r = p.clone().addScaledVector(nor, 3.4);
    pp.set([l.x, l.y + 0.03, l.z, r.x, r.y + 0.03, r.z], k * 6);
    pu.set([0, u * 8, 1, u * 8], k * 4);
    if (k < segs) { const a = k * 2; pi.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); }
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  pg.setAttribute('uv', new THREE.BufferAttribute(pu, 2));
  pg.setIndex(pi); pg.computeVertexNormals();
  const pitMesh = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({
    color: def.timeOfDay === 'night' ? 0x2a2d38 : 0x3f434c, roughness: 0.95, side: THREE.DoubleSide,
  }));
  pitMesh.receiveShadow = true;
  group.add(pitMesh);
  // Entry cones (orange) + a PIT board.
  const coneGeo = new THREE.ConeGeometry(0.55, 1.1, 10);
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xff6b1a, roughness: 0.6 });
  for (let k = 0; k < 5; k++) {
    const p = pitCurve.getPoint(k / 24);
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(p.x, p.y + 0.55, p.z);
    group.add(cone);
  }
  const boardTex = textTexture('PIT', 'TYRES · REPAIR', '#111111', '#ffd75e');
  const board = new THREE.Mesh(new THREE.BoxGeometry(7, 1.8, 0.4),
    new THREE.MeshStandardMaterial({ map: boardTex, emissive: 0xffffff, emissiveMap: boardTex, emissiveIntensity: 0.7 }));
  const bp = pitCurve.getPoint(0.5);
  board.position.set(bp.x, bp.y + 4.4, bp.z);
  const bt = pitCurve.getTangent(0.5);
  board.rotation.y = Math.atan2(bt.x, bt.z) + Math.PI / 2;
  group.add(board);
  return { curve: pitCurve, entryIndex: entry, exitIndex: exit, length: pitCurve.getLength() };
}

function scatterOutside(samples, half, length, rng, minD, maxD, count, avoidStart = 0.06) {
  const spots = [];
  const n = samples.length;
  let guard = 0;
  while (spots.length < count && guard++ < count * 30) {
    const i = Math.floor(rng() * n);
    const s = samples[i];
    if (s.dist < length * avoidStart || s.dist > length * (1 - avoidStart * 0.5)) continue;
    const side = rng() < 0.5 ? -1 : 1;
    const d = minD + rng() * (maxD - minD);
    spots.push({ pos: s.pos.clone().addScaledVector(s.normal, side * d), yaw: rng() * Math.PI * 2, scale: 0.7 + rng() * 0.9 });
  }
  return spots;
}

function buildCity(group, samples, half, length, rng, night) {
  const texA = windowsTexture('#1a2238', '#ffd75e');
  const texB = windowsTexture('#232a3d', '#7dd3fc');
  const texC = windowsTexture('#141a2c', '#f472b6');
  const texs = [texA, texB, texC];
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const spots = scatterOutside(samples, half, length, rng, half + 16, half + 90, 90);
  for (const sp of spots) {
    const h = 14 + rng() * 46;
    const mat = new THREE.MeshStandardMaterial({
      map: texs[Math.floor(rng() * texs.length)],
      emissive: 0xffffff, emissiveMap: texs[Math.floor(rng() * texs.length)],
      emissiveIntensity: night ? 0.85 : 0.08, roughness: 0.9,
    });
    const b = new THREE.Mesh(geo, mat);
    b.scale.set(10 + rng() * 10, h, 10 + rng() * 10);
    b.position.set(sp.pos.x, sp.pos.y + h / 2 - 0.4, sp.pos.z);
    b.rotation.y = sp.yaw;
    group.add(b);
  }
  // Lamp posts with warm bulbs along both edges; at night a few of them near the
  // start straight are real lights so the grid and the road read in the dark.
  const poleGeo = new THREE.CylinderGeometry(0.09, 0.12, 6, 6);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x222633, roughness: 0.7 });
  const bulbGeo = new THREE.SphereGeometry(0.28, 8, 8);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
  const n = samples.length;
  const step = Math.floor(n / 46);
  for (let i = 0; i < n; i += step) {
    const s = samples[i];
    for (const side of [-1, 1]) {
      const p = s.pos.clone().addScaledVector(s.normal, side * (half + 3.4));
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(p.x, p.y + 3, p.z);
      group.add(pole);
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(p.x, p.y + 6.1, p.z);
      group.add(bulb);
    }
  }
  if (night) {
    for (const frac of [0.0, 0.04, 0.09, 0.93, 0.95, 0.97]) {
      const s = samples[Math.floor(frac * n)];
      const lamp = new THREE.PointLight(0xcfe0ff, 130, 70, 1.7);
      lamp.position.set(s.pos.x, s.pos.y + 6.5, s.pos.z);
      group.add(lamp);
    }
  }
}

function buildCanyon(group, samples, half, length, rng) {
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8a4a2a, roughness: 1, flatShading: true });
  const rockMat2 = new THREE.MeshStandardMaterial({ color: 0x6e3a22, roughness: 1, flatShading: true });
  const spots = scatterOutside(samples, half, length, rng, half + 22, half + 160, 60);
  for (const sp of spots) {
    const h = 18 + rng() * 42;
    const rock = new THREE.Mesh(new THREE.ConeGeometry(10 + rng() * 16, h, 7), rng() < 0.5 ? rockMat : rockMat2);
    rock.position.set(sp.pos.x, sp.pos.y + h / 2 - 2, sp.pos.z);
    rock.rotation.y = sp.yaw;
    rock.scale.x = sp.scale;
    group.add(rock);
  }
  // Mesas: flat-topped cylinders far out.
  const mesaMat = new THREE.MeshStandardMaterial({ color: 0x7a3f24, roughness: 1, flatShading: true });
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + rng() * 0.5;
    const r = 380 + rng() * 220;
    const mesa = new THREE.Mesh(new THREE.CylinderGeometry(34 + rng() * 26, 52 + rng() * 30, 40 + rng() * 30, 8), mesaMat);
    mesa.position.set(Math.cos(a) * r, 12, Math.sin(a) * r);
    group.add(mesa);
  }
}

function buildSnow(group, samples, half, length, rng) {
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 1 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xdfeaf2, roughness: 0.9, flatShading: true });
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x1d4a2e, roughness: 1, flatShading: true });
  const spots = scatterOutside(samples, half, length, rng, half + 10, half + 120, 130);
  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.5, 2.4, 6);
  const coneGeo = new THREE.ConeGeometry(2.6, 6, 8);
  const snowGeo = new THREE.ConeGeometry(2.0, 2.2, 8);
  for (const sp of spots) {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 1.2; tree.add(trunk);
    const c1 = new THREE.Mesh(coneGeo, pineMat); c1.position.y = 4.6; tree.add(c1);
    const c2 = new THREE.Mesh(snowGeo, snowMat); c2.position.y = 6.4; tree.add(c2);
    tree.position.copy(sp.pos); tree.position.y = sp.pos.y - 0.3;
    tree.scale.setScalar(sp.scale);
    group.add(tree);
  }
  // Frozen lake: a pale blue disc off the long straight.
  const lake = new THREE.Mesh(new THREE.CircleGeometry(150, 32),
    new THREE.MeshStandardMaterial({ color: 0xa8cbe8, roughness: 0.15, metalness: 0.35 }));
  lake.rotation.x = -Math.PI / 2; lake.position.set(-260, -0.6, -180);
  group.add(lake);
}
