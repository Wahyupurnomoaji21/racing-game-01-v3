// Neon Coast GP — player car physics. Arcade model with real trade-offs: speed-sensitive
// steering, drift that trades grip for rotation (and pays a small boost on a clean exit),
// nitro, tyre wear that eats grip, damage that eats top speed, off-track drag, and
// slipstream behind a rival. All speeds in m/s internally, shown as km/h.
import * as THREE from 'three';

export const TOP_SPEED = 62; // m/s ≈ 223 km/h, before modifiers
export const ACCEL = 26;
export const BRAKE = 46;
export const REVERSE_TOP = 12;

export function createPlayerCar() {
  return {
    pos: new THREE.Vector3(),
    heading: 0,          // radians, 0 = +z facing along the spline tangent
    speed: 0,            // forward speed m/s
    latVel: 0,           // sideways slide (drift)
    yawVel: 0,
    steer: 0,
    sampleIndex: 0,
    progress: 0,         // metres along the track this lap
    crossed: false,      // has the car crossed the start line yet (progress is negative before)
    lap: 1,
    offTrack: false,
    drifting: false,
    driftTime: 0,
    driftBoost: 0,       // seconds of boost left from a clean drift exit
    nitro: 3,            // charges left this lap
    nitroActive: 0,
    tyreWear: 0,         // 0..1, 1 = bald
    damage: 0,           // 0..1, 1 = wrecked
    slipstream: false,
    braking: false,
    airborne: false,
  };
}

// One fixed step. `input` = {up, down, left, right, drift, nitro, dt, gripTrack,
// tyreGrip, steeringLock}. Returns events the race layer may want (usedNitro...).
export function stepPlayer(car, input, track, dt) {
  const speedAbs = Math.abs(car.speed);
  const forward = speedAbs > 0.5 ? Math.sign(car.speed) : 1;

  // --- Tyre + damage + weather grip stack.
  const tyreGrip = Math.max(0.55, 1 - car.tyreWear * 0.45) * input.tyreGrip;
  const dmgTop = 1 - car.damage * 0.28;
  let top = TOP_SPEED * dmgTop * input.playerTop;

  // --- Nitro.
  if (input.nitro && car.nitro > 0 && car.nitroActive <= 0 && car.speed > 8) {
    car.nitro -= 1;
    car.nitroActive = 2.2;
  }
  if (car.nitroActive > 0) {
    car.nitroActive -= dt;
    top *= 1.28;
  }
  if (car.driftBoost > 0) { car.driftBoost -= dt; top *= 1.08; }

  // --- Slipstream: free top speed when tucked behind a rival.
  if (car.slipstream) top *= 1.06;

  // --- Longitudinal.
  if (input.up) car.speed += ACCEL * tyreGrip * dt * (car.speed < top ? 1 : 0.15);
  if (input.down) {
    if (car.speed > 1) car.speed -= BRAKE * dt;
    else car.speed -= ACCEL * 0.55 * dt; // reverse
  }
  if (!input.up && !input.down) car.speed -= car.speed * 0.28 * dt; // coast drag
  car.speed -= car.speed * 0.06 * dt; // rolling drag
  if (car.offTrack) car.speed -= car.speed * 0.9 * dt; // gravel / grass eats speed
  if (car.speed > top) car.speed = Math.max(top, car.speed - 30 * dt);
  if (car.speed < -REVERSE_TOP) car.speed = -REVERSE_TOP;

  // --- Steering: less lock at speed, more bite with grip; drift loosens the rear.
  const steerTarget = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  car.steer += (steerTarget - car.steer) * Math.min(1, dt * 10);
  const lock = THREE.MathUtils.lerp(0.62, 0.16, Math.min(1, speedAbs / TOP_SPEED));
  const gripFactor = car.drifting ? 0.45 : tyreGrip;
  const yawRate = car.steer * lock * (2.4 + speedAbs * 0.028) * gripFactor * forward;
  car.heading += yawRate * dt * (car.drifting ? 1.5 : 1);

  // --- Drift: hold SPACE while steering; rear steps out, smoke, exit pays a boost.
  const wantDrift = input.drift && speedAbs > 14 && Math.abs(car.steer) > 0.25 && car.speed > 0;
  if (wantDrift && !car.drifting) { car.drifting = true; car.driftTime = 0; }
  if (car.drifting) {
    car.driftTime += dt;
    car.latVel += car.steer * 9 * dt;
    car.speed -= car.speed * 0.22 * dt; // scrubbing speed
    if (!wantDrift || speedAbs < 10) {
      car.drifting = false;
      if (car.driftTime > 0.9 && car.driftTime < 3.5) car.driftBoost = 0.9; // clean exit
      car.driftTime = 0;
    }
  }
  car.latVel *= Math.exp(-dt * (car.drifting ? 1.4 : 6.5));
  car.latVel = THREE.MathUtils.clamp(car.latVel, -9, 9);

  // --- Integrate.
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  const rx = Math.cos(car.heading), rz = -Math.sin(car.heading);
  car.pos.x += (fx * car.speed + rx * car.latVel) * dt;
  car.pos.z += (fz * car.speed + rz * car.latVel) * dt;

  // --- Track surface: sample the spline for elevation + off-track check.
  const idx = nearestSampleIdx(track.samples, car.pos.x, car.pos.z, car.sampleIndex);
  car.sampleIndex = idx;
  const s = track.samples[idx];
  const dx = car.pos.x - s.pos.x, dz = car.pos.z - s.pos.z;
  const lat = dx * s.normal.x + dz * s.normal.z;
  const half = track.def.width / 2;
  car.offTrack = Math.abs(lat) > half + 0.6;
  // Elevation follows the spline, smoothed.
  const targetY = s.pos.y;
  car.pos.y += (targetY - car.pos.y) * Math.min(1, dt * 6);
  // Wall clamp: never leave the corridor by more than the wall.
  if (Math.abs(lat) > half + 3.4) {
    const push = Math.abs(lat) - (half + 3.4);
    const sign = lat > 0 ? 1 : -1;
    car.pos.x -= s.normal.x * sign * push;
    car.pos.z -= s.normal.z * sign * push;
    if (speedAbs > 18) {
      car.damage = Math.min(1, car.damage + 0.05);
      car.speed *= 0.55;
      car.latVel *= -0.4;
    } else {
      car.speed *= 0.7;
    }
  }

  car.braking = input.down && car.speed > 2;
  return { lat, offTrack: car.offTrack };
}

function nearestSampleIdx(samples, x, z, hint) {
  const n = samples.length;
  let best = hint, bestD = Infinity;
  for (let k = -30; k <= 30; k++) {
    const i = ((hint + k) % n + n) % n;
    const dx = samples[i].pos.x - x, dz = samples[i].pos.z - z;
    const d = dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = i; }
  }
  if (bestD > 1200) {
    for (let i = 0; i < n; i += 3) {
      const dx = samples[i].pos.x - x, dz = samples[i].pos.z - z;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  return best;
}

// Progress (metres along the loop) from a sample index, handling the wrap.
export function progressOf(samples, idx, length) {
  return samples[idx].dist;
}

// Reset the car onto the track at a sample index (after a crash / R key).
export function placeOnTrack(car, track, sampleIdx, lateral = 0) {
  const s = track.samples[sampleIdx];
  car.pos.copy(s.pos).addScaledVector(s.normal, lateral);
  car.pos.y = s.pos.y;
  car.heading = Math.atan2(s.tan.x, s.tan.z);
  car.speed = 0; car.latVel = 0; car.yawVel = 0;
  car.sampleIndex = sampleIdx;
  car.drifting = false; car.driftTime = 0;
}
