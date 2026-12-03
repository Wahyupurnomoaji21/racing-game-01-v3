# Neon Coast GP — Best Racing Game

[![Bounty](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/Wahyupurnomoaji21/racing-game-01-v3/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/Wahyupurnomoaji21/racing-game-01-v3/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

A real-3D arcade racing game (three.js, WebGL) built for the make.fun **Best Racing Game** bounty.
Three rounds, three coasts, one champion — night street racing, a sunset canyon climb and a
daylight snow run, with tyre wear, pit stops, nitro, damage, drifting, slipstream and seven
rivals who each drive like a different person.

## Play

```sh
node serve.ts
# open http://localhost:8080
```

**Controls:** `WASD` / arrows drive · `SPACE` drift · `SHIFT` nitro · `P` pit stop ·
`R` reset to track · `C` camera · `M` sound · `ESC` pause.

## The game

- **Real 3D** — spline tracks with elevation, banked sweepers and hairpins; chase camera
  with speed-sensitive FOV; shadows, headlights, rain, snow and fog.
- **3 tracks, 3 rounds** — Neon Coast (night city, rain), Cinder Pass (sunset canyon),
  Glacier Rush (day snow, low grip). Championship points 25-18-15-12-10-8-6-4.
- **Tyre strategy** — soft / medium / hard compounds wear at different rates and grip
  fades as they wear. Pit lane (yellow cones before the line, `P`) gives fresh tyres
  and repairs damage in ~6 seconds.
- **Nitro** — 3 charges a lap, refilled at the line. Drift exits pay a small boost.
- **Damage** — wall and rival hits cost top speed; the pits fix it.
- **Rivals with personality** — 7 AI drivers: Rook Tanaka (flat-out), Mira Vale (smooth),
  Dante Kross, Sable Ortiz, Juno Park, Ivan Kovac, Piper Sol. Rubber-banding keeps the
  field close; low-consistency drivers make mistakes.
- **Race craft** — slipstream behind a rival, brake late, checkpoints stop corner-cutting,
  wrong-way detection, sector times, best lap, live standings tower and minimap.
  Rivals defend their line when you close in and give room when you draw alongside.
- **Time trial** — solo run against the clock on any track; your best lap is saved per track.
- **Sound** — fully synthesised WebAudio: engine hum follows speed, skid noise, boost
  whoosh, countdown beeps, finish fanfare. No audio files.
- **No network, no downloads** — every texture is drawn on a canvas in code; three.js
  is vendored under `game/vendor/`.

## Layout

| File | Job |
| --- | --- |
| `game/index.html` | Page, HUD DOM, import map |
| `game/src/main.js` | Boot, game loop, camera, race flow |
| `game/src/tracks.js` | Track definitions, rivals, tyres, difficulty |
| `game/src/trackbuild.js` | Spline ribbon, curbs, walls, gantry, pit lane, scenery |
| `game/src/cars.js` | Low-poly car factory (GT / open-wheel / touring) |
| `game/src/physics.js` | Player physics: drift, nitro, tyres, damage |
| `game/src/rivals.js` | Rival AI: racing line, rubber-band, mistakes |
| `game/src/race.js` | Laps, checkpoints, timing, points, championship |
| `game/src/weather.js` | Sky, light, fog, rain/snow, smoke, confetti |
| `game/src/hud.js` | HUD, menus, standings tower, minimap, results |
| `game/src/audio.js` | Synthesised WebAudio sounds |
| `game/src/input.js` | Keyboard input |
| `game/src/shots.js` | Deterministic screenshot scenes |
| `main.ts` | Entry point: copies game + screenshots, writes dossier |
| `serve.ts` | Local static server for play-testing |

## Screenshots

`1-start.jpg` — the grid under the lights in the rain · `2-race.jpg` — drifting a sunset
hairpin · `3-pit.jpg` — pit stop under the city lights · `4-finish.jpg` — winning on the glacier.

## License

MIT — see [LICENSE](LICENSE).
