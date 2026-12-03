// Neon Coast GP — HUD and screens. Updates the DOM overlay every frame (speed, lap,
// position, tower, timer, tyres, nitro, minimap) and owns the menu / results / pause
// screens. The minimap is a 2D canvas tracing the track spline with driver dots.
import { formatTime, ordinal } from './race.js';
import { TYRES } from './tracks.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.el = {
      hud: $('hud'), menu: $('menu'), howto: $('howto'), results: $('results'), pause: $('pause'),
      raceTitle: $('raceTitle'), lapBox: document.querySelector('#lapBox .lap'),
      lapSub: $('lapSub'), posBox: document.querySelector('#posBox .pos'), posSub: $('posSub'),
      towerRows: $('towerRows'), speedNum: $('speedNum'), gearLabel: $('gearLabel'),
      nitroFill: $('nitroFill'), tirePct: $('tirePct'), tireFill: $('tireFill'),
      dmgPct: $('dmgPct'), dmgFill: $('dmgFill'), pitHint: $('pitHint'),
      compoundLabel: $('compoundLabel'), timer: document.querySelector('#timer .t'),
      bestLap: $('bestLap'), msgBig: document.querySelector('#msg .big'),
      msgSmall: document.querySelector('#msg .small'), lights: $('lights'),
      toast: $('toast'), minimap: $('minimap'),
    };
    this.mm = this.el.minimap.getContext('2d');
    this.toastTimer = 0;
    this.msgTimer = 0;
  }

  showScreen(name) {
    for (const s of ['menu', 'howto', 'results', 'pause']) this.el[s].classList.toggle('hidden', s !== name);
    this.el.hud.classList.toggle('hidden', name !== null);
    if (name === null) this.el.hud.classList.remove('hidden');
  }

  hideScreens() {
    for (const s of ['menu', 'howto', 'results', 'pause']) this.el[s].classList.add('hidden');
    this.el.hud.classList.remove('hidden');
  }

  setRaceTitle(track, mode, round) {
    const tag = mode === 'championship' ? `CHAMPIONSHIP · ROUND ${round}/3`
      : mode === 'timetrial' ? 'TIME TRIAL · SOLO VS THE CLOCK' : 'SINGLE RACE';
    this.el.raceTitle.innerHTML = `${track.name} GP<small>${tag} · ${track.subtitle.toUpperCase()}</small>`;
  }

  setCompound(tyreKey) {
    const t = TYRES[tyreKey];
    this.el.compoundLabel.textContent = `TYRES · ${t.label}`;
    this.el.compoundLabel.style.color = t.color;
  }

  showLights(n, go) {
    this.el.lights.classList.remove('hidden');
    const lamps = this.el.lights.children;
    for (let i = 0; i < lamps.length; i++) {
      lamps[i].className = 'lamp' + (go ? ' go' : i < n ? ' on' : '');
    }
  }

  hideLights() { this.el.lights.classList.add('hidden'); }

  bigMessage(text, sub = '', seconds = 2.2) {
    this.el.msgBig.textContent = text;
    this.el.msgSmall.textContent = sub;
    this.msgTimer = seconds;
  }

  toast(text, seconds = 2.5) {
    this.el.toast.textContent = text;
    this.el.toast.classList.remove('hidden');
    this.toastTimer = seconds;
  }

  update(dt, g) {
    // g: { player, race, rivals, track, cameraMode, speedKmh, position, gap }
    if (this.msgTimer > 0) {
      this.msgTimer -= dt;
      if (this.msgTimer <= 0) { this.el.msgBig.textContent = ''; this.el.msgSmall.textContent = ''; }
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.el.toast.classList.add('hidden');
    }
    const p = g.player, race = g.race;
    this.el.speedNum.textContent = String(Math.round(g.speedKmh));
    this.el.lapBox.textContent = `LAP ${Math.min(p.lap, race.lapsTotal)}/${race.lapsTotal}`;
    const rel = ((p.progress % g.track.length) + g.track.length) % g.track.length;
    const cp = p.crossed ? Math.floor(rel / (g.track.length / 12)) : 0;
    this.el.lapSub.textContent = race.pit.active
      ? `PIT STOP · ${Math.max(0, 6 - race.pit.t).toFixed(1)}s`
      : `SECTOR ${race.sector + 1} · CHECKPOINT ${cp}/12`;
    this.el.posBox.textContent = race.mode === 'timetrial' ? 'TT' : ordinal(g.position);
    this.el.posBox.style.color = g.position === 1 ? '#34d399' : '#ffd75e';
    this.el.posSub.textContent = race.state === 'finished'
      ? 'FINISHED'
      : race.mode === 'timetrial' ? 'TIME TRIAL · SOLO RUN'
      : g.position === 1 ? 'LEADING THE RACE' : `+${g.gap.toFixed(1)}s BEHIND LEADER`;
    this.el.timer.textContent = formatTime(race.time);
    this.el.bestLap.textContent = race.mode === 'timetrial'
      ? `TRACK BEST ${formatTime(g.timeTrialBest)} · LAP ${formatTime(race.time - race.lapStart)}`
      : `BEST ${formatTime(race.bestLap)} · LAST ${formatTime(race.lastLap)}`;

    // Nitro: three charges as a bar; label changes while boosting.
    this.el.nitroFill.style.width = `${(p.nitro / 3) * 100}%`;
    this.el.gearLabel.textContent = p.nitroActive > 0 ? 'NITRO!' : p.driftBoost > 0 ? 'DRIFT BOOST!' : p.drifting ? 'DRIFTING…' : p.nitro > 0 ? `NITRO ×${p.nitro} READY` : 'NITRO EMPTY';
    this.el.gearLabel.style.color = p.nitroActive > 0 || p.driftBoost > 0 ? '#22d3ee' : '#ffd75e';

    // Tyres + damage.
    const tyreLeft = Math.max(0, 1 - p.tyreWear);
    this.el.tirePct.textContent = `${Math.round(tyreLeft * 100)}%`;
    this.el.tireFill.style.width = `${tyreLeft * 100}%`;
    this.el.dmgPct.textContent = `${Math.round(p.damage * 100)}%`;
    this.el.dmgFill.style.width = `${p.damage * 100}%`;
    this.el.pitHint.textContent = race.pit.active ? 'in the pits…' : race.pit.inZone ? 'PIT ENTRY — press P!' : 'press P at pit entry';
    this.el.pitHint.style.color = race.pit.inZone ? '#34d399' : '';

    // Wrong-way warning rides the big message area.
    if (race.wrongWayWarn && race.state === 'racing') {
      this.el.msgBig.textContent = 'WRONG WAY!';
      this.el.msgSmall.textContent = 'turn around — checkpoints only count forward';
    } else if (race.wrongWayWarn === false && this.msgTimer <= 0) {
      this.el.msgBig.textContent = '';
      this.el.msgSmall.textContent = '';
    }

    this.updateTower(g);
    this.drawMinimap(g);
  }

  updateTower(g) {
    const rows = g.ranked.slice(0, 8);
    let html = '';
    for (const d of rows) {
      const isMe = d.kind === 'player';
      const name = isMe ? 'YOU' : d.ref.def.short;
      const color = isMe ? '#ffd75e' : `#${d.ref.def.color.toString(16).padStart(6, '0')}`;
      const gap = d.kind === 'player' ? '' : `+${((rows[0].progress - d.progress) / 52).toFixed(1)}s`;
      html += `<div class="row${isMe ? ' me' : ''}"><span><span class="dot" style="background:${color}"></span>${d.pos ?? ''}${name}</span><span class="gap">${isMe ? 'YOU' : gap}</span></div>`;
    }
    this.el.towerRows.innerHTML = html;
  }

  drawMinimap(g) {
    const ctx = this.mm;
    const W = 150, H = 150;
    ctx.clearRect(0, 0, W, H);
    const pts = g.track.samples;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const s of pts) {
      minX = Math.min(minX, s.pos.x); maxX = Math.max(maxX, s.pos.x);
      minZ = Math.min(minZ, s.pos.z); maxZ = Math.max(maxZ, s.pos.z);
    }
    const sx = (W - 16) / (maxX - minX), sz = (H - 16) / (maxZ - minZ);
    const sc = Math.min(sx, sz);
    const ox = 8 - minX * sc, oz = 8 - minZ * sc;
    const X = (x) => ox + x * sc, Z = (z) => oz + z * sc;
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((s, i) => { if (i === 0) ctx.moveTo(X(s.pos.x), Z(s.pos.z)); else ctx.lineTo(X(s.pos.x), Z(s.pos.z)); });
    ctx.closePath(); ctx.stroke();
    ctx.lineWidth = 2.5; ctx.strokeStyle = '#e8ecff';
    ctx.stroke();
    // Start line.
    const s0 = pts[0];
    ctx.fillStyle = '#ffd75e';
    ctx.fillRect(X(s0.pos.x) - 3, Z(s0.pos.z) - 3, 6, 6);
    // Driver dots.
    const dot = (x, z, color, r) => {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(X(x), Z(z), r, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1; ctx.stroke();
    };
    for (const r of g.rivals) dot(r.pos.x, r.pos.z, `#${r.def.color.toString(16).padStart(6, '0')}`, 3);
    dot(g.player.pos.x, g.player.pos.z, '#ffd75e', 4.5);
  }

  showResults(race, rows, champRows, isChamp, isFinalRound) {
    const me = rows.find((r) => r.me);
    const isTT = race.mode === 'timetrial';
    $('resTag').textContent = isTT
      ? `TIME TRIAL — ${race.track.name} GP`
      : isChamp
      ? `CHAMPIONSHIP · ROUND ${race.round}/3 — ${race.track.name} GP`
      : `SINGLE RACE — ${race.track.name} GP`;
    $('resTitle').textContent = isTT
      ? (race.ttNewBest ? 'New track best!' : 'Time trial complete!')
      : me.pos === 1
      ? 'You win the race!'
      : `You finished ${ordinal(me.pos)}`;
    $('resLine').textContent = isTT
      ? `Best lap ${formatTime(race.bestLap)} · total ${formatTime(race.finishTime)}.` +
        (race.ttNewBest ? ' That is the fastest lap ever recorded on this track here.'
          : ` Track best stands at ${formatTime(race.ttBest)} — beat it next run.`)
      : `Best lap ${formatTime(race.bestLap)} · total ${formatTime(race.finishTime)} · ${me.points} points. ` +
      (isChamp
        ? (isFinalRound ? 'That is the final round — championship decided below.' : 'Championship standings after this round:')
        : 'Tyre wear, pit timing and nitro use decided this one.');
    let html = '<tr><th>POS</th><th>DRIVER</th><th>TIME</th><th>PTS</th></tr>';
    for (const r of rows) {
      html += `<tr class="${r.me ? 'me' : ''}"><td>${r.pos}</td><td><span class="dot" style="background:#${r.color.toString(16).padStart(6, '0')}"></span>${r.name}</td><td>${formatTime(r.time)}</td><td>${r.points}</td></tr>`;
    }
    if (isChamp && champRows) {
      html += '<tr><th colspan="4" style="padding-top:12px">CHAMPIONSHIP</th></tr>';
      for (const [i, c] of champRows.entries()) {
        html += `<tr class="${c.name === 'YOU' ? 'me' : ''}"><td>${i + 1}</td><td>${c.name}</td><td></td><td>${c.pts}</td></tr>`;
      }
    }
    $('resTable').innerHTML = html;
    $('btnNext').textContent = isChamp && !isFinalRound ? 'NEXT RACE' : 'RACE AGAIN';
    this.showScreen('results');
  }

  buildTrackPick(tracks, onPick) {
    const wrap = $('trackPick');
    wrap.innerHTML = '';
    tracks.forEach((t, i) => {
      const b = document.createElement('button');
      b.className = 'track' + (i === 0 ? ' sel' : '');
      b.innerHTML = `<b>${t.name}</b><span>${t.subtitle}</span><span class="len">${t.description}</span>`;
      b.addEventListener('click', () => {
        wrap.querySelectorAll('.track').forEach((el) => el.classList.remove('sel'));
        b.classList.add('sel');
        onPick(i);
      });
      wrap.appendChild(b);
    });
  }
}
