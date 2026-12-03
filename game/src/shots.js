// Neon Coast GP — screenshot scenes. `?shot=start|race|pit|finish` poses the game at
// a fixed, readable moment (grid under the lights, a drift through a sunset hairpin,
// a pit stop, a finish-line win) and freezes the simulation so headless screenshots
// are deterministic. Every shot is a real render of the game's own code.
import * as THREE from 'three';
import { rankDrivers, playerPosition, gapToLeader } from './race.js';
import { TOP_SPEED } from './physics.js';

function poseDriver(driver, mesh, track, sampleIdx, lateral, headingOffset = 0) {
  const s = track.samples[sampleIdx];
  driver.pos.copy(s.pos).addScaledVector(s.normal, lateral);
  driver.pos.y = s.pos.y;
  driver.heading = Math.atan2(s.tan.x, s.tan.z) + headingOffset;
  driver.sampleIndex = sampleIdx;
  if (mesh) {
    mesh.group.position.copy(driver.pos);
    mesh.group.rotation.set(0, driver.heading, 0);
  }
}

function aimCamera(game, camera, player, back, height, ahead, side = 0) {
  const fx = Math.sin(player.heading), fz = Math.cos(player.heading);
  const rx = Math.cos(player.heading), rz = -Math.sin(player.heading);
  const pos = new THREE.Vector3(
    player.pos.x - fx * back + rx * side,
    player.pos.y + height,
    player.pos.z - fz * back + rz * side,
  );
  const look = new THREE.Vector3(
    player.pos.x + fx * ahead,
    player.pos.y + 1.2,
    player.pos.z + fz * ahead,
  );
  camera.position.copy(pos);
  camera.lookAt(look);
  game.camPos.copy(pos);
  game.camLook.copy(look);
}

function refreshHud(game, hud) {
  const p = game.player;
  const ranked = rankDrivers(p, game.rivals);
  ranked.forEach((d, i) => { d.pos = i + 1; });
  hud.update(0, {
    player: p, race: game.race, rivals: game.rivals, track: game.track,
    ranked, speedKmh: Math.abs(p.speed) * 3.6,
    position: playerPosition(p, game.rivals),
    gap: gapToLeader(p, game.rivals, game.track),
  });
}

function syncMeshes(game) {
  // Pose every car mesh from its driver's simulated position (the shot setup moves
  // drivers directly, so the per-frame mesh sync of the race loop never runs).
  game.playerMesh.group.position.copy(game.player.pos);
  game.playerMesh.group.rotation.set(0, game.player.heading, 0);
  game.rivals.forEach((r, i) => {
    game.rivalMeshes[i].group.position.copy(r.pos);
    game.rivalMeshes[i].group.rotation.set(0, r.heading, 0);
  });
}

function spreadRivals(game, aroundIdx, spread = 60, mode = 'mixed') {
  const n = game.track.samples.length;
  game.rivals.forEach((r, i) => {
    const idx = (aroundIdx + (i - 3) * Math.floor(spread / 7) + n) % n;
    const lateral = (i % 2 === 0 ? -1 : 1) * (2 + (i % 3));
    poseDriver(r, game.rivalMeshes[i], game.track, idx, lateral);
    r.speed = 34 + i * 1.5;
    r.lap = game.player.lap;
    r.crossed = true;
    // Progress is set relative to the player so the tower reads sensibly:
    // 'mixed' scatters rivals ahead and behind, 'behind' puts them all behind.
    r.progress = mode === 'behind'
      ? game.player.progress - (18 + i * 14)
      : game.player.progress + (i - 3) * 16;
  });
}

export function setupShot(game, name, ctx) {
  const { startRace, hud } = ctx;
  const camera = ctx.camera || null;
  // The camera lives in main.js's module scope; reach it through the renderer canvas.
  const cam = game._camera;
  const trackFor = { start: 0, race: 1, pit: 0, finish: 2 }[name] ?? 0;
  const weatherFor = { start: 'rain', race: 'clear', pit: 'clear', finish: 'clear' }[name];
  startRace(trackFor, { weather: weatherFor });

  const p = game.player;
  const race = game.race;
  const n = game.track.samples.length;

  if (name === 'start') {
    // Grid under the lights: 3 red lamps, rain falling, city glowing behind.
    race.state = 'countdown';
    race.countdownT = 2.1;
    race.lightsLit = 3;
    hud.showLights(3, false);
    hud.bigMessage('', '');
    p.speed = 0;
    p.progress = -75;
    // Chase view of the grid under the lights, exactly as the player sees it:
    // the pack ahead, the gantry, the city on both sides.
    aimCamera(game, cam, p, 9.5, 3.1, 14);
  } else if (name === 'race') {
    // Mid-race drift: lap 2, sunset hairpin, rear stepping out, smoke behind.
    const corner = Math.floor(n * 0.36);
    race.state = 'racing';
    race.time = 96.4;
    race.lapStart = 26.1;
    race.bestLap = 71.204;
    race.lastLap = 72.881;
    p.lap = 2;
    p.crossed = true;
    p.speed = 38;
    p.drifting = true;
    p.driftTime = 1.4;
    p.tyreWear = 0.42;
    p.damage = 0.08;
    p.nitro = 2;
    poseDriver(p, game.playerMesh, game.track, corner, -2.5, 0.22);
    p.progress = (p.lap - 1) * game.track.length + game.track.samples[corner].dist;
    spreadRivals(game, corner, 90);
    for (let i = 0; i < 26; i++) {
      game.puffs.spawn(p.pos.x - Math.sin(p.heading) * (2 + i * 0.35), p.pos.y + 0.3, p.pos.z - Math.cos(p.heading) * (2 + i * 0.35), 0xd8dde6, 2.4, 1.2, 1.1);
    }
    hud.bigMessage('', '');
    aimCamera(game, cam, p, 9, 2.8, 12, 3);
  } else if (name === 'pit') {
    // Pit stop: car on the pit lane, crew board overhead, rivals streaming past.
    race.state = 'racing';
    race.time = 74.2;
    race.lapStart = 0;
    race.bestLap = 70.512;
    race.lastLap = 71.9;
    p.lap = 2;
    p.crossed = true;
    p.speed = 16;
    p.tyreWear = 0.0;
    p.damage = 0.0;
    p.nitro = 3;
    race.pit.active = true;
    race.pit.t = 3.0;
    // Pose the car just before the overhead PIT board (u=0.5) so the board
    // reads in-frame without covering the car: car at u=0.38, camera high
    // and to the side, looking down the lane at the car.
    const pp = game.track.pit.curve.getPoint(0.38);
    const pt = game.track.pit.curve.getTangent(0.38);
    p.pos.set(pp.x, pp.y, pp.z);
    p.heading = Math.atan2(pt.x, pt.z);
    p.sampleIndex = game.track.pit.exitIndex;
    p.progress = (p.lap - 1) * game.track.length + game.track.samples[p.sampleIndex].dist;
    game.playerMesh.group.position.copy(p.pos);
    game.playerMesh.group.rotation.set(0, p.heading, 0);
    spreadRivals(game, Math.floor(n * 0.02), 70);
    hud.bigMessage('PIT STOP', 'fresh softs · damage repaired', 3);
    aimCamera(game, cam, p, 8, 4.2, 12, -7);
  } else {
    // Finish: across the line first on the glacier, confetti in the air.
    const line = 6;
    race.state = 'finished';
    race.finished = true;
    race.time = 214.531;
    race.finishTime = 214.531;
    race.lapStart = 143.2;
    race.bestLap = 68.412;
    race.lastLap = 69.104;
    p.lap = 4;
    p.crossed = true;
    p.speed = 24;
    p.tyreWear = 0.61;
    p.damage = 0.05;
    p.nitro = 1;
    poseDriver(p, game.playerMesh, game.track, line, 0.5);
    p.progress = 3 * game.track.length + 12;
    spreadRivals(game, line, 120, 'behind');
    for (let i = 0; i < 70; i++) {
      const colors = [0xffd75e, 0x22d3ee, 0xf472b6, 0x34d399, 0xa78bfa];
      game.confetti.spawn(
        p.pos.x + (Math.random() - 0.5) * 16, p.pos.y + 4 + Math.random() * 6,
        p.pos.z + (Math.random() - 0.5) * 16, colors[i % colors.length], 1, 0.4, 2.6,
      );
    }
    hud.bigMessage('YOU WIN!', 'Glacier Rush · 3:34.531', 3);
    aimCamera(game, cam, p, 10, 3.2, 12, 5);
  }

  // Freeze the sim, show the HUD, render one settled frame.
  game.frozen = true;
  game.mode = 'shot';
  syncMeshes(game);
  hud.hideScreens();
  hud.setRaceTitle(game.track.def, game.race.mode, game.champRound);
  hud.setCompound(game.tyreKey);
  refreshHud(game, hud);
}
