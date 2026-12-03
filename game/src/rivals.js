// Neon Coast GP — rival AI. Each rival drives the spline's racing line with its own
// lane offset, top speed and cornering skill, brakes for corners by curvature, makes
// occasional mistakes (consistency), fights back when the player is close (aggression),
// and gets a gentle rubber-band so the field stays close for a whole race.
import * as THREE from 'three';

export function createRival(def, index, trackLength, difficulty) {
  return {
    def, index,
    number: index + 2,
    pos: new THREE.Vector3(),
    heading: 0,
    speed: 0,
    sampleIndex: 0,
    lap: 1,
    progress: 0,          // total race progress (lap * length + dist)
    lane: def.lane,       // lateral offset in metres, wanders a little
    laneTarget: def.lane,
    mistake: 0,           // seconds of "off-line wobble" left
    mistakeTimer: 4 + Math.random() * 8,
    topScale: def.top * difficulty.rivalTop,
    skill: def.skill,
    finished: false,
    finishTime: 0,
    crossed: false,
    gapToPlayer: 0,
    braking: false,
    driftVisual: 0,
  };
}

// Place the whole grid behind the start line, player last (8th) like a real back-row start.
export function placeGrid(rivals, player, track, order) {
  // order: array of drivers, front to back. Player starts last.
  const n = track.samples.length;
  const startIdx = 0;
  order.forEach((driver, slot) => {
    const back = 12 + slot * 9; // metres behind the line
    const idx = (startIdx - Math.round((back / track.length) * n) + n) % n;
    const side = slot % 2 === 0 ? -3.4 : 3.4;
    const s = track.samples[idx];
    driver.pos.copy(s.pos).addScaledVector(s.normal, side);
    driver.pos.y = s.pos.y;
    driver.heading = Math.atan2(s.tan.x, s.tan.z);
    driver.speed = 0;
    driver.sampleIndex = idx;
    driver.lap = 1;
    driver.crossed = false;
    driver.progress = -back;
  });
}

// Curvature ahead of a sample: 0 = straight, 1 = hairpin. Used to brake early.
function curvatureAhead(samples, idx, look) {
  const n = samples.length;
  const a = samples[idx].tan;
  const b = samples[(idx + look) % n].tan;
  const dot = THREE.MathUtils.clamp(a.x * b.x + a.z * b.z, -1, 1);
  return Math.acos(dot); // radians of direction change over `look` samples
}

export function stepRival(r, track, player, difficulty, dt, raceTime) {
  const samples = track.samples;
  const n = samples.length;
  const length = track.length;

  // --- Player's lateral position on the road (-1 = left edge, +1 = right edge).
  // The player object never carried this, so the old defence code read a
  // missing `player.laneHint` and poisoned the rival's lane with NaN the
  // moment anyone trailed an aggressive driver. Compute it from the spline.
  const halfLane = track.def.width / 2 - 2.5;
  const ps = samples[player.sampleIndex];
  const pLat = ((player.pos.x - ps.pos.x) * ps.normal.x + (player.pos.z - ps.pos.z) * ps.normal.z) / halfLane;
  const pLatClamped = Number.isFinite(pLat) ? THREE.MathUtils.clamp(pLat, -1, 1) : 0;

  // --- Rubber band: rivals behind the player get a small push, leaders ease off.
  let rubber = 1;
  const gap = player.progress - r.progress;
  if (gap > 60) rubber = 1 + Math.min(0.09, (gap - 60) * 0.0006) * difficulty.rubber * 4;
  else if (gap < -120) rubber = 1 - Math.min(0.05, (-gap - 120) * 0.0003) * difficulty.rubber * 4;

  // --- Corner speed: brake early for what's ahead, faster on straights.
  const look = Math.max(6, Math.floor(r.speed * 0.55));
  const curve = curvatureAhead(samples, r.sampleIndex, look);
  const cornerTop = THREE.MathUtils.lerp(58, 17, Math.min(1, curve * 2.4)) * r.skill;
  let target = Math.min(58 * r.topScale * rubber, cornerTop);
  if (r.mistake > 0) target *= 0.82;

  // --- Aggression: if the player is right behind, defend by covering the
  // player's line (mirror their lateral offset); if the player is alongside,
  // give racing room instead of driving through them.
  const playerBehind = player.progress > r.progress - 25 && player.progress < r.progress;
  const playerAlongside = Math.abs(gap) < 9 && Math.abs(pLatClamped - r.lane) < 0.55;
  if (playerAlongside) {
    // Yield a touch and open a gap on the player's side: clean side-by-side.
    target *= 0.97;
    r.laneTarget = THREE.MathUtils.clamp(r.lane + (r.lane < pLatClamped ? -0.35 : 0.35), -0.85, 0.85);
  } else if (playerBehind && r.def.aggro > 0.6) {
    r.laneTarget = THREE.MathUtils.clamp(-pLatClamped * 0.6, -0.6, 0.6);
    target *= 1.02;
  } else {
    r.laneTarget = r.def.lane + Math.sin(raceTime * 0.23 + r.index * 2.1) * 0.35;
  }
  if (!Number.isFinite(r.laneTarget)) r.laneTarget = r.def.lane;

  // --- Mistakes: low-consistency drivers occasionally run wide for a couple of seconds.
  r.mistakeTimer -= dt;
  if (r.mistakeTimer <= 0) {
    r.mistakeTimer = 6 + Math.random() * 14;
    if (Math.random() > r.def.consist) {
      r.mistake = 1.6 + Math.random() * 1.4;
      r.laneTarget = (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * 0.5);
    }
  }
  if (r.mistake > 0) r.mistake -= dt;

  // --- Longitudinal: accelerate toward target, brake harder than accelerate.
  if (r.speed < target) r.speed += 24 * dt;
  else r.speed -= 38 * dt;
  r.speed = Math.max(0, r.speed);
  r.braking = r.speed > target + 3;

  // --- Follow the racing line: steer toward a point ahead on the spline at our lane.
  r.lane += (r.laneTarget - r.lane) * Math.min(1, dt * 0.8);
  const aheadIdx = (r.sampleIndex + Math.max(4, Math.floor(r.speed * 0.35))) % n;
  const ahead = samples[aheadIdx];
  const targetPos = ahead.pos.clone().addScaledVector(ahead.normal, r.lane * (track.def.width / 2 - 2.5));
  const dx = targetPos.x - r.pos.x, dz = targetPos.z - r.pos.z;
  const wantHeading = Math.atan2(dx, dz);
  let dh = wantHeading - r.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  const maxTurn = (1.6 + r.speed * 0.02) * dt;
  r.heading += THREE.MathUtils.clamp(dh, -maxTurn, maxTurn);

  // --- Integrate + track elevation.
  r.pos.x += Math.sin(r.heading) * r.speed * dt;
  r.pos.z += Math.cos(r.heading) * r.speed * dt;
  // Re-anchor to nearest sample (keeps rivals glued to the ribbon through elevation).
  let best = r.sampleIndex, bestD = Infinity;
  for (let k = -6; k <= 14; k++) {
    const i = ((r.sampleIndex + k) % n + n) % n;
    const ddx = samples[i].pos.x - r.pos.x, ddz = samples[i].pos.z - r.pos.z;
    const d = ddx * ddx + ddz * ddz;
    if (d < bestD) { bestD = d; best = i; }
  }
  r.sampleIndex = best;
  r.pos.y += (samples[best].pos.y - r.pos.y) * Math.min(1, dt * 8);

  // --- Lap counting via sample wrap.
  const prev = r._prevIdx ?? best;
  if (prev > n * 0.9 && best < n * 0.1) { r.lap += 1; r.crossed = true; }
  r._prevIdx = best;
  r.progress = (r.lap - 1) * length + samples[best].dist - (r.crossed ? 0 : length);

  // --- Simple car-to-car bump: rivals slow a touch if the player is right ahead.
  const pdx = player.pos.x - r.pos.x, pdz = player.pos.z - r.pos.z;
  const pd = Math.hypot(pdx, pdz);
  if (pd < 5.5 && pd > 0.01) {
    const closing = (r.speed - player.speed);
    if (closing > 2) r.speed = Math.max(player.speed * 0.94, r.speed - 14 * dt);
  }
}

// Player vs rival contact: push the player sideways and cost a little speed + damage.
export function collidePlayer(player, rivals) {
  let hit = null;
  for (const r of rivals) {
    const dx = player.pos.x - r.pos.x, dz = player.pos.z - r.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 3.4 && d > 0.001) {
      hit = { r, d, dx: dx / d, dz: dz / d };
      break;
    }
  }
  if (!hit) return false;
  player.pos.x += hit.dx * 0.6;
  player.pos.z += hit.dz * 0.6;
  player.speed *= 0.86;
  player.latVel += (hit.dx * Math.cos(player.heading) - hit.dz * Math.sin(player.heading)) * 4;
  player.damage = Math.min(1, player.damage + 0.02);
  return true;
}
