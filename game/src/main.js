// Neon Coast GP — main loop and game orchestration. Boots the renderer, owns the
// menu → countdown → race → results flow, steps physics + rival AI + weather every
// frame, chases the player with a speed-sensitive camera, and wires every HUD button.
// `?shot=start|race|pit|finish` renders a fixed scene for screenshots (see shots.js).
import * as THREE from 'three';
import { TRACKS, RIVALS, PLAYER, TYRES, DIFFICULTY } from './tracks.js';
import { buildTrack } from './trackbuild.js';
import { buildCar } from './cars.js';
import { createPlayerCar, stepPlayer, placeOnTrack, TOP_SPEED } from './physics.js';
import { createRival, placeGrid, stepRival, collidePlayer } from './rivals.js';
import {
  createRace, startCountdown, stepCountdown, stepRace, rankDrivers,
  playerPosition, gapToLeader, startPit, stepPit, buildResults,
  applyChampionshipPoints, formatTime, ordinal,
} from './race.js';
import { setupEnvironment, PuffPool } from './weather.js';
import { Hud } from './hud.js';
import { SoundBank } from './audio.js';
import { Input } from './input.js';
import { setupShot } from './shots.js';

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SEED = Number(params.get('seed') || 7);
const $ = (id) => document.getElementById(id);

const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.28;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 1800);

const hud = new Hud();
const sound = new SoundBank();
const input = new Input();

// ---- Game state ----
const game = {
  mode: 'menu',           // menu | countdown | racing | paused | results | shot
  trackIndex: 0,
  tyreKey: 'soft',
  diffKey: 'pro',
  championship: false,
  champRound: 1,
  champPoints: null,
  timeTrial: false,       // solo run vs the clock, no rivals, best lap saved
  trackIndex: 0,
  track: null,            // { def, samples, length, group, pit, start }
  env: null,
  player: null,
  playerMesh: null,
  rivals: [],
  rivalMeshes: [],
  race: null,
  puffs: null,
  cameraMode: 0,
  camPos: new THREE.Vector3(0, 4, -12),
  camLook: new THREE.Vector3(),
  frozen: false,          // shot mode: render but do not advance the sim
  finishShownAt: 0,
  lastCountdownBeep: -1,
  prevNitro: 3,
  _camera: camera,
};

function pickWeather(track) {
  const pool = track.weatherPool;
  return pool[Math.floor(Math.random() * pool.length)];
}

function disposeTrack() {
  if (game.track) {
    scene.remove(game.track.group);
    game.track.group.traverse((o) => {
      if (o.isMesh) { o.geometry?.dispose?.(); }
    });
  }
  if (game.env) game.env.dispose();
  if (game.playerMesh) scene.remove(game.playerMesh.group);
  if (game.puffs) scene.remove(game.puffs.points);
  if (game.confetti) scene.remove(game.confetti.points);
  for (const m of game.rivalMeshes) scene.remove(m.group);
  game.rivalMeshes = [];
  game.rivals = [];
}

// Time-trial best lap, per track, kept in localStorage (best lap only, seconds).
function ttBestKey(trackId) { return `neon-coast-gp-best-${trackId}`; }
function loadTtBest(trackId) {
  try {
    const v = Number(localStorage.getItem(ttBestKey(trackId)));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch { return null; }
}
function saveTtBest(trackId, seconds) {
  try { localStorage.setItem(ttBestKey(trackId), String(seconds)); } catch { /* private mode */ }
}

function startRace(trackIndex, opts = {}) {
  disposeTrack();
  const def = TRACKS[trackIndex];
  const weather = opts.weather || pickWeather(def);
  const diff = DIFFICULTY[game.diffKey];
  game.trackIndex = trackIndex;
  game.timeTrial = !!opts.timeTrial;

  const built = buildTrack(scene, def, SEED + trackIndex * 13);
  game.track = { def, ...built };
  game.env = setupEnvironment(scene, renderer, def, weather);
  game.puffs = new PuffPool(scene);
  game.confetti = new PuffPool(scene, 300, 0.3);

  // Player car (yellow GT, #1) with a real headlight at night.
  game.player = createPlayerCar();
  const pm = buildCar(PLAYER.color, PLAYER.style, 1, { headlight: true });
  game.playerMesh = pm;
  scene.add(pm.group);
  if (game.env.isNight && pm.headlight) pm.headlight.intensity = 90;
  else if (pm.headlight) pm.headlight.intensity = 0;

  // Rivals, shuffled grid order (player starts last) — skipped in time trial.
  if (game.timeTrial) {
    game.rivals = [];
    game.rivalMeshes = [];
    placeGrid([], game.player, { samples: built.samples, length: built.length }, [game.player]);
  } else {
    const order = [...RIVALS].sort(() => Math.random() - 0.5);
    game.rivals = order.map((d, i) => createRival(d, i, built.length, diff));
    game.rivalMeshes = game.rivals.map((r) => {
      const m = buildCar(r.def.color, r.def.style, r.number);
      scene.add(m.group);
      return m;
    });

    // Grid: rivals ahead, player at the back.
    const gridOrder = [...game.rivals, game.player];
    // placeGrid expects driver objects with pos/heading fields; player fits the shape.
    placeGrid(game.rivals, game.player, { samples: built.samples, length: built.length }, gridOrder);
  }
  // Player progress starts just behind the line (placeGrid sets it to -back).
  game.player.lap = 1;
  game.player.tyreWear = 0;
  game.player.damage = 0;
  game.player.nitro = 3;
  game.player.crossed = false;

  game.race = createRace(def, {
    mode: game.timeTrial ? 'timetrial' : game.championship ? 'championship' : 'single',
    round: game.champRound,
    difficulty: diff,
    tyreKey: game.tyreKey,
    weather,
    points: game.champPoints,
  });
  game.race.ttBest = loadTtBest(def.id);
  game.race.ttNewBest = false;
  startCountdown(game.race);
  hud.setRaceTitle(def, game.race.mode, game.champRound);
  hud.setCompound(game.tyreKey);
  hud.hideScreens();
  hud.bigMessage('', '');
  game.mode = 'countdown';
  game.lastCountdownBeep = -1;
  game.finishShownAt = 0;
  game.prevNitro = 3;

  // Camera snaps behind the grid for the countdown.
  snapCamera();
}

function snapCamera() {
  const p = game.player;
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  game.camPos.set(p.pos.x - fx * 10, p.pos.y + 3.4, p.pos.z - fz * 10);
  game.camLook.set(p.pos.x + fx * 8, p.pos.y + 1.2, p.pos.z + fz * 8);
  camera.position.copy(game.camPos);
  camera.lookAt(game.camLook);
}

function updateCamera(dt) {
  const p = game.player;
  const speedNorm = Math.min(1, Math.abs(p.speed) / TOP_SPEED);
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  let dist = 9.5, height = 3.1, lookAhead = 9;
  if (game.cameraMode === 1) { dist = 13.5; height = 5.2; lookAhead = 10; }
  if (game.cameraMode === 2) { dist = 4; height = 16; lookAhead = 14; }
  const desired = new THREE.Vector3(p.pos.x - fx * dist, p.pos.y + height, p.pos.z - fz * dist);
  const k = Math.min(1, dt * (game.cameraMode === 2 ? 3.2 : 5.5));
  game.camPos.lerp(desired, k);
  const look = new THREE.Vector3(p.pos.x + fx * lookAhead, p.pos.y + 1.1, p.pos.z + fz * lookAhead);
  game.camLook.lerp(look, Math.min(1, dt * 7));
  camera.position.copy(game.camPos);
  camera.lookAt(game.camLook);
  // Speed shake: a whisper at full speed, a rattle off-track or mid-drift.
  const shakeAmp = speedNorm * speedNorm * 0.035 + (p.offTrack ? 0.09 : 0) + (p.drifting ? 0.045 : 0);
  if (shakeAmp > 0.004) {
    camera.position.x += (Math.random() - 0.5) * shakeAmp;
    camera.position.y += (Math.random() - 0.5) * shakeAmp * 0.7;
  }
  const targetFov = 60 + speedNorm * 15 + (p.nitroActive > 0 ? 5 : 0);
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);
  camera.updateProjectionMatrix();
}

function syncMeshes() {
  const p = game.player;
  const pm = game.playerMesh;
  pm.group.position.copy(p.pos);
  pm.group.rotation.set(0, p.heading, 0);
  // Body roll + pitch: lean into corners, squat on acceleration.
  pm.group.rotation.z = THREE.MathUtils.clamp(-p.latVel * 0.02 - p.steer * 0.05, -0.12, 0.12);
  pm.group.rotation.x = THREE.MathUtils.clamp(-p.speed * 0.0004, -0.03, 0.03);
  const spin = (p.speed / 0.38) * 0.016;
  for (const w of pm.wheels) w.rotation.x += spin;
  const braking = p.braking || p.drifting;
  for (const bl of pm.brakeLights) bl.material.color.setHex(braking ? 0xff1a1a : 0x550000);
  for (let i = 0; i < game.rivals.length; i++) {
    const r = game.rivals[i], m = game.rivalMeshes[i];
    m.group.position.copy(r.pos);
    m.group.rotation.set(0, r.heading, 0);
    const rspin = (r.speed / 0.38) * 0.016;
    for (const w of m.wheels) w.rotation.x += rspin;
    for (const bl of m.brakeLights) bl.material.color.setHex(r.braking ? 0xff1a1a : 0x550000);
  }
}

function updateSunFollow() {
  if (!game.env) return;
  const p = game.player.pos;
  game.env.sun.position.set(p.x + 140, p.y + 220, p.z + 90);
  game.env.sun.target.position.set(p.x, p.y, p.z);
  game.env.sun.target.updateMatrixWorld();
}

// ---- One fixed simulation step (dt seconds) ----
function stepSim(dt) {
  const race = game.race;
  const p = game.player;
  const track = game.track;
  const diff = DIFFICULTY[game.diffKey];
  const tyre = TYRES[game.tyreKey];

  if (race.state === 'countdown') {
    const prevLit = race.lightsLit;
    const go = stepCountdown(race, dt);
    if (race.lightsLit !== prevLit) {
      sound.countdownBeep(false);
      hud.showLights(race.lightsLit, false);
    }
    if (race.state === 'racing') {
      sound.countdownBeep(true);
      game.mode = 'racing';
      hud.showLights(5, true);
      setTimeout(() => hud.hideLights(), 700);
      hud.bigMessage('GO!', '', 1.1);
    }
    return;
  }
  if (race.state !== 'racing') return;

  // Pit stop overrides driving.
  if (race.pit.active) {
    const done = stepPit(race, p, track, dt);
    if (done) {
      hud.toast('PIT DONE — fresh tyres, damage repaired');
      sound.beep(660, 0.2, 'triangle', 0.2);
    }
  } else {
    const snap = input.snapshot();
    // Slipstream: a rival directly ahead within 14 m, roughly same lane.
    p.slipstream = false;
    for (const r of game.rivals) {
      const dx = r.pos.x - p.pos.x, dz = r.pos.z - p.pos.z;
      const ahead = dx * Math.sin(p.heading) + dz * Math.cos(p.heading);
      const side = Math.abs(dx * Math.cos(p.heading) - dz * Math.sin(p.heading));
      if (ahead > 2 && ahead < 14 && side < 3.2) { p.slipstream = true; break; }
    }
    const beforeNitro = p.nitro;
    stepPlayer(p, {
      ...snap, dt,
      gripTrack: track.def.grip * game.env.gripWeather,
      tyreGrip: tyre.grip,
      playerTop: diff.playerTop,
    }, { samples: track.samples, length: track.length, def: track.def }, dt);
    if (p.nitro < beforeNitro) sound.boost();

    // Tyre wear: faster at speed, much faster while drifting; softs wear ~2x mediums.
    // Standing still wears nothing.
    const speedNorm = Math.min(1, Math.abs(p.speed) / TOP_SPEED);
    if (Math.abs(p.speed) > 3) {
      p.tyreWear = Math.min(1, p.tyreWear + dt * 0.006 * tyre.wearRate * (0.35 + speedNorm) * (p.drifting ? 2.4 : 1));
    }

    // Drift smoke + spray in the wet.
    if (p.drifting && Math.random() < 0.85) {
      game.puffs.spawn(p.pos.x, p.pos.y + 0.3, p.pos.z, 0xcfd4de, 2.2, 1.4, 0.8);
    }
    if (game.env && race.weather === 'rain' && p.speed > 25 && Math.random() < 0.4) {
      game.puffs.spawn(p.pos.x, p.pos.y + 0.2, p.pos.z, 0x9db8d6, 2.6, 0.8, 0.5);
    }

    // Contact with rivals.
    if (collidePlayer(p, game.rivals)) {
      sound.thud();
      if (p.damage > 0.5) hud.toast('Heavy damage — pit for repairs (P at pit entry)');
    }
  }

  // Rivals.
  for (const r of game.rivals) {
    if (r.finished) continue;
    stepRival(r, { samples: track.samples, length: track.length, def: track.def }, p, diff, dt, race.time);
    if (r.lap > race.lapsTotal && !r.finished) {
      r.finished = true;
      r.finishTime = race.time + Math.random() * 2;
    }
  }

  // Race bookkeeping (laps, checkpoints, wrong way, pit zone).
  const prevLap = p.lap;
  const event = stepRace(race, p, { samples: track.samples, length: track.length, def: track.def }, dt);
  if (event === 'lap') {
    hud.bigMessage(`LAP ${p.lap}`, `best ${formatTime(race.bestLap)}`, 1.6);
    sound.beep(520, 0.12, 'sine', 0.15);
  } else if (event === 'final-lap') {
    hud.bigMessage('FINAL LAP', 'make it count', 2);
    sound.beep(660, 0.2, 'triangle', 0.2);
  } else if (event === 'finished') {
    onFinish();
  }
  if (race.wrongWayWarn && prevLap === p.lap) sound.setSkid(0);

  // Progress for positions: lap * length + distance along the loop, negative
  // before the first crossing of the line (drivers start behind it).
  p.progress = (p.lap - 1) * track.length + track.samples[p.sampleIndex].dist - (p.crossed ? 0 : track.length);
}

function onFinish() {
  const race = game.race;
  const rows = buildResults(race, game.player, game.rivals);
  const isChamp = race.mode === 'championship';
  const champRows = isChamp ? applyChampionshipPoints(race, rows) : null;
  if (isChamp) game.champPoints = race.points;
  // Time trial: a faster best lap becomes the new saved track best.
  if (race.mode === 'timetrial' && race.bestLap) {
    if (!race.ttBest || race.bestLap < race.ttBest) {
      saveTtBest(game.track.def.id, race.bestLap);
      race.ttBest = race.bestLap;
      race.ttNewBest = true;
    }
  }
  const me = rows.find((r) => r.me);
  sound.fanfare();
  hud.bigMessage(me.pos === 1 ? 'YOU WIN!' : `P${me.pos} — FINISH`, `time ${formatTime(race.finishTime)}`, 3);
  // Confetti burst over the line.
  for (let i = 0; i < 90; i++) {
    const colors = [0xffd75e, 0x22d3ee, 0xf472b6, 0x34d399, 0xa78bfa];
    game.confetti.spawn(
      game.player.pos.x + (Math.random() - 0.5) * 14,
      game.player.pos.y + 4 + Math.random() * 6,
      game.player.pos.z + (Math.random() - 0.5) * 14,
      colors[i % colors.length], 1, 0.4, 2.6,
    );
  }
  game.finishShownAt = race.time;
  game.mode = 'results-wait';
  game._pendingResults = { rows, champRows, isChamp };
}

function showPendingResults() {
  const { rows, champRows, isChamp } = game._pendingResults;
  const race = game.race;
  const isFinalRound = isChamp && game.champRound >= 3;
  hud.showResults(race, rows, champRows, isChamp, isFinalRound);
  game.mode = 'results';
}

// ---- Frame loop ----
let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (game.frozen) dt = 0;

  if (game.mode === 'countdown' || game.mode === 'racing' || game.mode === 'results-wait') {
    if (dt > 0) stepSim(dt);
    if (game.mode === 'results-wait' && game.race.time - game.finishShownAt > 2.6) showPendingResults();
    syncMeshes();
    updateCamera(dt);
    updateSunFollow();
    if (game.env?.particles) game.env.particles.update(dt, game.player.pos.x, game.player.pos.z, game.player.speed);
    if (game.puffs) game.puffs.update(dt);
    if (game.confetti) game.confetti.update(dt);
    const p = game.player;
    const ranked = rankDrivers(p, game.rivals);
    ranked.forEach((d, i) => { d.pos = i + 1; });
    hud.update(dt, {
      player: p, race: game.race, rivals: game.rivals, track: game.track,
      ranked, speedKmh: Math.abs(p.speed) * 3.6,
      position: playerPosition(p, game.rivals),
      gap: gapToLeader(p, game.rivals, game.track),
      timeTrialBest: game.race.ttBest ?? null,
    });
    sound.setEngine(Math.min(1, Math.abs(p.speed) / TOP_SPEED), input.snapshot().up, game.mode !== 'menu');
    sound.setSkid(p.drifting ? 0.9 : p.offTrack && Math.abs(p.speed) > 10 ? 0.5 : 0);
  } else if (game.mode === 'menu') {
    // Menu backdrop: slow orbit around the start line if a track is loaded.
    if (game.track && game.player) {
      const t = now * 0.00008;
      const s = game.track.samples[0];
      camera.position.set(s.pos.x + Math.sin(t) * 26, s.pos.y + 9, s.pos.z + Math.cos(t) * 26);
      camera.lookAt(s.pos.x, s.pos.y + 1, s.pos.z);
      syncMeshes();
      if (game.env?.particles) game.env.particles.update(dt, s.pos.x, s.pos.z, 0);
      if (game.puffs) game.puffs.update(dt);
    }
  }
  renderer.render(scene, camera);
  if (params.get('debug') === '1' && game.player) {
    const dbg = document.getElementById('debug');
    if (dbg) {
      dbg.classList.remove('hidden');
      const p = game.player;
      let s = `player si=${p.sampleIndex} prog=${p.progress.toFixed(0)} lap=${p.lap} crossed=${p.crossed} spd=${p.speed.toFixed(1)} pos=(${p.pos.x.toFixed(0)},${p.pos.z.toFixed(0)})\n`;
      for (const r of game.rivals) {
        s += `${r.def.short} si=${r.sampleIndex} prog=${r.progress.toFixed(0)} lap=${r.lap} x=${r.crossed} spd=${r.speed.toFixed(1)} pos=(${r.pos.x.toFixed(0)},${r.pos.z.toFixed(0)})\n`;
      }
      dbg.textContent = s;
    }
  }
}

// ---- Input actions ----
input.onAction = (action) => {
  if (action === 'pause') {
    if (game.mode === 'racing' || game.mode === 'countdown') {
      game.mode = 'paused';
      game.race.state = 'paused';
      hud.showScreen('pause');
    } else if (game.mode === 'paused') {
      game.mode = game.race.state === 'countdown' ? 'countdown' : 'racing';
      game.race.state = game.mode === 'countdown' ? 'countdown' : 'racing';
      hud.hideScreens();
    }
    return;
  }
  if (game.mode !== 'racing') return;
  if (action === 'pit') {
    if (startPit(game.race, game.player)) {
      hud.toast('PIT STOP — tyres + repairs, 6s');
      sound.beep(440, 0.15, 'triangle', 0.18);
    } else if (game.race.pit.inZone) {
      hud.toast('Already pitting…');
    } else {
      hud.toast('Pit entry is the yellow cones before the start line');
    }
  }
  if (action === 'camera') {
    game.cameraMode = (game.cameraMode + 1) % 3;
    hud.toast(['Camera: chase', 'Camera: far', 'Camera: high'][game.cameraMode]);
  }
  if (action === 'reset') {
    placeOnTrack(game.player, game.track, game.player.sampleIndex, 0);
    game.player.damage = Math.min(1, game.player.damage + 0.03);
    hud.toast('Reset to track');
  }
  if (action === 'mute') {
    const muted = sound.toggleMute();
    hud.toast(muted ? 'Sound off' : 'Sound on');
  }
};

// ---- Menu wiring ----
let selectedTrack = 0;
hud.buildTrackPick(TRACKS, (i) => { selectedTrack = i; });
document.querySelectorAll('#tyrePick button').forEach((b) => {
  b.addEventListener('click', () => {
    document.querySelectorAll('#tyrePick button').forEach((x) => x.classList.remove('sel'));
    b.classList.add('sel');
    game.tyreKey = b.dataset.tyre;
  });
});
document.querySelectorAll('#diffPick button').forEach((b) => {
  b.addEventListener('click', () => {
    document.querySelectorAll('#diffPick button').forEach((x) => x.classList.remove('sel'));
    b.classList.add('sel');
    game.diffKey = b.dataset.diff;
  });
});
$('btnHow').addEventListener('click', () => hud.showScreen('howto'));
$('btnBack').addEventListener('click', () => hud.showScreen('menu'));
$('btnChamp').addEventListener('click', () => {
  sound.ensure();
  game.championship = true;
  game.champRound = 1;
  game.champPoints = {};
  game.trackIndex = 0;
  startRace(0);
});
$('btnSingle').addEventListener('click', () => {
  sound.ensure();
  game.championship = false;
  game.champPoints = null;
  startRace(selectedTrack);
});
$('btnTimeTrial').addEventListener('click', () => {
  sound.ensure();
  game.championship = false;
  game.champPoints = null;
  startRace(selectedTrack, { timeTrial: true });
});
$('btnNext').addEventListener('click', () => {
  sound.ensure();
  if (game.championship && game.champRound < 3) {
    game.champRound += 1;
    startRace(game.champRound - 1);
  } else {
    game.championship = false;
    game.champPoints = null;
    startRace(game.trackIndex, game.timeTrial ? { timeTrial: true } : {});
  }
});
$('btnMenu').addEventListener('click', () => {
  game.mode = 'menu';
  hud.showScreen('menu');
});
$('btnResume').addEventListener('click', () => {
  game.mode = game.race.state === 'countdown' ? 'countdown' : 'racing';
  game.race.state = game.mode === 'countdown' ? 'countdown' : 'racing';
  hud.hideScreens();
});
$('btnQuit').addEventListener('click', () => {
  game.mode = 'menu';
  hud.showScreen('menu');
});

// ---- Boot ----
// Load the first track behind the menu so the backdrop is a live 3D scene.
startRace(0, { weather: 'clear' });
game.mode = 'menu';
game.race.state = 'paused';
hud.showScreen('menu');

// Screenshot mode: fixed scene, frozen sim, no menu.
if (SHOT) {
  setupShot(game, SHOT, { startRace, hud, sound });
}

// Test hook: ?autostart=1 starts a single race right away (used for headless
// play-testing the real chase camera and countdown).
if (params.get('autostart') === '1' && !SHOT) {
  setTimeout(() => {
    sound.ensure();
    game.championship = false;
    game.champPoints = null;
    startRace(selectedTrack);
  }, 600);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

requestAnimationFrame(frame);
