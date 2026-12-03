// Neon Coast GP — race director. Owns the state machine (countdown → racing → finished),
// lap + checkpoint tracking, live positions, sector/best-lap timing, pit stops, wrong-way
// detection, points and the three-round championship table.
import { POINTS } from './tracks.js';

export const CHECKPOINTS = 12;

export function createRace(track, opts) {
  return {
    track,
    lapsTotal: track.laps,
    mode: opts.mode,            // 'single' | 'championship'
    round: opts.round,          // 1..3 in championship
    difficulty: opts.difficulty,
    tyreKey: opts.tyreKey,
    weather: opts.weather,
    state: 'countdown',         // countdown | racing | finished | paused
    countdownT: 0,
    lightsLit: 0,
    time: 0,
    lapStart: 0,
    sector: 0,
    sectorStart: 0,
    sectorTimes: [],
    bestLap: null,
    lastLap: null,
    lapTimes: [],
    nextCheckpoint: 1,          // checkpoints are 1..11, 0 = start line
    checkpointsHit: 0,
    wrongWay: 0,                // seconds of wrong-way driving
    wrongWayWarn: false,
    finished: false,
    finishTime: 0,
    finishPosition: 0,
    pit: { active: false, t: 0, done: false, inZone: false },
    results: null,
    points: opts.points || null, // championship table carried between rounds
  };
}

export function startCountdown(race) {
  race.state = 'countdown';
  race.countdownT = 0;
  race.lightsLit = 0;
  race.time = 0;
}

// Called every frame while state === 'countdown'. Returns true when the lights go out.
export function stepCountdown(race, dt) {
  race.countdownT += dt;
  const lit = Math.min(5, Math.floor(race.countdownT / 0.7) + 1);
  const changed = lit !== race.lightsLit;
  race.lightsLit = lit;
  if (race.countdownT >= 3.85) {
    race.state = 'racing';
    race.lapStart = 0;
    race.sectorStart = 0;
    race.time = 0;
    return true;
  }
  return changed;
}

// Advance the race clock and the player's lap/checkpoint bookkeeping.
// `player` carries sampleIndex/progress/lap. Returns an event string or null.
export function stepRace(race, player, track, dt) {
  if (race.state !== 'racing') return null;
  race.time += dt;

  // Lap wrap: sample index jumped from the end of the loop back to the start.
  // Guard on the previous sample's distance so the grid placement never triggers it.
  // NOTE: _prevIdx must be refreshed BEFORE the check — the old code returned
  // early from onCrossLine without updating it, so the very next frame saw the
  // same stale high index and counted the same crossing again (three "laps"
  // in three frames, race over ~0.05 s after the first line crossing).
  const n = track.samples.length;
  const prev = player._prevIdx ?? player.sampleIndex;
  player._prevIdx = player.sampleIndex;
  if (prev > n * 0.9 && player.sampleIndex < n * 0.1 && track.samples[prev].dist > track.length * 0.6) {
    // A real lap takes far longer than 10 s; ignore wraps from resets / pit exits.
    if (race.time - race.lapStart > 10) return onCrossLine(race, player, track);
    return null;
  }

  // Checkpoints: one every 1/12 of the loop, in order — stops shortcut cutting.
  const cp = Math.floor((player.progress % track.length) / (track.length / CHECKPOINTS));
  if (cp === race.nextCheckpoint) {
    race.nextCheckpoint = (race.nextCheckpoint + 1) % CHECKPOINTS;
    race.checkpointsHit += 1;
    // Sector = 4 checkpoints.
    const sector = Math.floor(cp / 4);
    if (sector !== race.sector) {
      race.sectorTimes[race.sector] = race.time - race.sectorStart;
      race.sector = sector;
      race.sectorStart = race.time;
    }
  }

  // Wrong way: progress decreasing while moving forward fast.
  if (player.speed > 8) {
    const d = player.progress - (player._lastProgress ?? player.progress);
    if (d < -0.5) race.wrongWay += dt;
    else race.wrongWay = Math.max(0, race.wrongWay - dt * 2);
  }
  player._lastProgress = player.progress;
  race.wrongWayWarn = race.wrongWay > 1.2;

  // Pit entry zone: the 120 m before the line on the right side, press P to pit.
  const distToLine = track.length - (player.progress % track.length);
  race.pit.inZone = distToLine < 160 && distToLine > 4 && player.speed > 4;
  return null;
}

function onCrossLine(race, player, track) {
  const lapTime = race.time - race.lapStart;
  race.lapTimes.push(lapTime);
  race.lastLap = lapTime;
  if (!race.bestLap || lapTime < race.bestLap) race.bestLap = lapTime;
  race.lapStart = race.time;
  race.sectorStart = race.time;
  race.sector = 0;
  race.nextCheckpoint = 1;
  race.checkpointsHit = 0;
  player.lap += 1;
  player.crossed = true;
  player.nitro = 3; // fresh nitro every lap
  if (player.lap > race.lapsTotal) {
    race.state = 'finished';
    race.finished = true;
    race.finishTime = race.time;
    return 'finished';
  }
  return player.lap === race.lapsTotal ? 'final-lap' : 'lap';
}

// Rank every driver by total progress; returns ordered driver list (first = leader).
export function rankDrivers(player, rivals) {
  const all = [{ kind: 'player', progress: player.progress, ref: player },
    ...rivals.map((r) => ({ kind: 'rival', progress: r.progress, ref: r }))];
  all.sort((a, b) => b.progress - a.progress);
  return all;
}

export function playerPosition(player, rivals) {
  return rankDrivers(player, rivals).findIndex((d) => d.kind === 'player') + 1;
}

export function gapToLeader(player, rivals, track) {
  const ranked = rankDrivers(player, rivals);
  const leader = ranked[0];
  if (leader.kind === 'player') return 0;
  const gapMetres = leader.progress - player.progress;
  return gapMetres / 52; // rough seconds at ~52 m/s
}

// ---- Pit stop ----
// The car auto-drives the pit lane for ~6 s: tyres renewed, damage repaired.
export function startPit(race, player) {
  if (!race.pit.inZone || race.pit.active) return false;
  race.pit.active = true;
  race.pit.t = 0;
  race.pit.done = false;
  return true;
}

export function stepPit(race, player, track, dt) {
  if (!race.pit.active) return false;
  race.pit.t += dt;
  const PIT_TIME = 6.0;
  // Drive the pit spline at pit-lane speed.
  const u = Math.min(1, race.pit.t / PIT_TIME);
  const p = track.pit.curve.getPoint(u);
  const tan = track.pit.curve.getTangent(u);
  player.pos.set(p.x, p.y, p.z);
  player.heading = Math.atan2(tan.x, tan.z);
  player.speed = 16;
  player.sampleIndex = track.pit.exitIndex;
  if (race.pit.t >= PIT_TIME && !race.pit.done) {
    race.pit.done = true;
    race.pit.active = false;
    player.tyreWear = 0;
    player.damage = 0;
    player.speed = 16;
    return true; // pit complete
  }
  return false;
}

// ---- Results + championship ----
export function buildResults(race, player, rivals) {
  const ranked = rankDrivers(player, rivals);
  const rows = ranked.map((d, i) => {
    const isPlayer = d.kind === 'player';
    const name = isPlayer ? 'YOU' : d.ref.def.name;
    const time = isPlayer ? race.finishTime : d.ref.finishTime || race.finishTime + (i + 1) * 2.4 + Math.random() * 3;
    return { pos: i + 1, name, color: isPlayer ? 0xffd75e : d.ref.def.color, me: isPlayer, points: POINTS[i], time };
  });
  race.results = rows;
  race.finishPosition = rows.find((r) => r.me).pos;
  return rows;
}

export function applyChampionshipPoints(race, rows) {
  if (!race.points) race.points = {};
  for (const row of rows) {
    race.points[row.name] = (race.points[row.name] || 0) + row.points;
  }
  return Object.entries(race.points)
    .map(([name, pts]) => ({ name, pts }))
    .sort((a, b) => b.pts - a.pts);
}

export function formatTime(t) {
  if (t == null || !isFinite(t)) return '—';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}
