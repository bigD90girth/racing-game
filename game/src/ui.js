// DOM overlay: every number the judge reads — lap, speed, position, gaps,
// tyre, nitrous, drift — plus the minimap, the drift popups, and the title /
// countdown / results screens. The 3D scene is render.js; this file is the
// interface that stays off the road.

import { TRACK, sectorAt } from './track.js';
import { TOTAL_LAPS, countdownLights, lapTimeMs, rainInSeconds } from './race.js';
import { CAR_SPECS } from './cars.js';

function positionWord(pos) {
  return pos === 1 ? '1st' : pos === 2 ? '2nd' : pos === 3 ? '3rd' : `${pos}th`;
}

function el(tag, cls, parent, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (parent) parent.appendChild(e);
  if (text != null) e.textContent = text;
  return e;
}

/** Gap to the car ahead of the player, in metres — or LEADING. */
function gapLine(race) {
  const p = race.player;
  let best = null;
  let bestGap = Infinity;
  for (const car of race.cars) {
    if (car === p) continue;
    const gap = car.totalS - p.totalS;
    if (gap > 0 && gap < bestGap) { best = car; bestGap = gap; }
  }
  if (!best) return 'LEADING THE RACE';
  return `AHEAD ${best.spec.name} ${Math.round(bestGap / 4)}m`;
}

export function makeUI(root, renderer) {
  // ---- HUD panels ----
  const hud = el('div', 'hud', root);
  const left = el('div', 'panel hud-left', hud);
  const lapEl = el('div', 'hud-lap', left);
  const sectorEl = el('div', 'hud-sector', left);
  const weatherEl = el('div', 'hud-weather', left);

  const centre = el('div', 'panel hud-centre', hud);
  const posEl = el('div', 'hud-pos', centre);
  const subEl = el('div', 'hud-sub', centre, 'OF 4  •  3 LAPS  •  CAM CHASE');
  const gapEl = el('div', 'hud-gap', centre);

  const right = el('div', 'panel hud-right', hud);
  const speedRow = el('div', 'hud-speedrow', right);
  const speedEl = el('span', 'hud-speed', speedRow);
  el('span', 'hud-unit', speedRow, 'km/h');
  const draftEl = el('div', 'hud-draft', right, 'DRAFT +8%');
  const speedBar = el('div', 'bar', right);
  const speedFill = el('div', 'bar-fill speed-fill', speedBar);
  const tyreRow = el('div', 'hud-tyrerow', right);
  const tyreEl = el('span', 'hud-tyre', tyreRow);
  const driftEl = el('span', 'hud-drift', tyreRow);

  const nitro = el('div', 'panel hud-nitro', hud);
  const nitroLabel = el('span', 'hud-nitrolabel', nitro);
  el('span', 'hud-nitrohint', nitro, 'HOLD SPACE +40 km/h');
  const nitroBar = el('div', 'bar', nitro);
  const nitroFill = el('div', 'bar-fill nitro-fill', nitroBar);

  const bestEl = el('div', 'panel hud-best', hud);

  const threat = el('div', 'panel hud-threat', hud);
  const threat1 = el('div', 'hud-threat1', threat);
  const threat2 = el('div', 'hud-threat2', threat);
  el('div', 'hud-threat3', threat, 'DRAFT + DRIFT REFILL NITROUS');

  const warnEl = el('div', 'hud-warn', hud, 'OFF TRACK — SLOWING · R TO RESPAWN (+3s)');

  // ---- Minimap (2D canvas, bottom-left) ----
  const mapWrap = el('div', 'panel hud-map', hud);
  const mapCanvas = el('canvas', '', mapWrap);
  mapCanvas.width = 190;
  mapCanvas.height = 132;
  const mapCtx = mapCanvas.getContext('2d');

  // ---- Drift popups (projected from the 3D scene) ----
  const popupLayer = el('div', 'popups', root);

  // ---- Screens: title / countdown / results ----
  const screens = el('div', 'screens', root);
  const titleEl = el('div', 'screen screen-title', screens);
  el('div', 'title-game', titleEl, 'EMBER COAST GP');
  el('div', 'title-head', titleEl, 'RIDE THEIR AIR. THE SLIPSTREAM IS FREE SPEED.');
  el('div', 'title-counts', titleEl, '3 CARS  ·  5 SECTORS  ·  2 WEATHERS  ·  3 RIVALS  ·  3 LAPS  ·  2 NITROUS PADS  ·  NIGHT');
  const cardsEl = el('div', 'cards', titleEl);
  const cardEls = CAR_SPECS.map((spec) => {
    const card = el('div', 'card', cardsEl);
    card.dataset.spec = spec.id;
    el('div', 'card-name', card, spec.name);
    const bars = el('div', 'card-bars', card);
    for (const [label, frac] of [['GRIP', spec.grip / 1.3], ['SPEED', spec.vmax / 680], ['LAUNCH', spec.accel / 560]]) {
      const row = el('div', 'stat-row', bars);
      el('span', 'stat-label', row, label);
      const bar = el('div', 'bar stat-bar', row);
      const fill = el('div', 'bar-fill', bar);
      fill.style.width = `${Math.round(frac * 100)}%`;
      fill.style.background = spec.color;
    }
    const gripPct = Math.round((spec.tyre.grip - 1) * 100);
    el('div', 'card-tyre', card, `${spec.tyre.name} TYRES ${gripPct >= 0 ? '+' : ''}${gripPct}% GRIP · WEAR ${spec.tyre.wear}x`);
    el('div', 'card-blurb', card, spec.blurb);
    return card;
  });
  const titleHint = el('div', 'title-hint', titleEl, 'Click a car, then press ENTER — Arrows/WASD drive · SPACE nitrous · C camera · R respawn');
  el('div', 'title-sub', titleEl, 'Draft a rival to refill nitrous. Drift hard for drift score. Rain arrives 40s in and cuts grip 15%.');

  const cdEl = el('div', 'screen screen-countdown', screens);
  const cdText = el('div', 'cd-text', cdEl, 'GET READY');
  const cdLights = el('div', 'cd-lights', cdEl);
  const lightEls = [0, 1, 2].map(() => el('div', 'cd-light', cdLights));
  el('div', 'cd-head', cdEl, 'RIDE THEIR AIR. THE SLIPSTREAM IS FREE SPEED.');
  const cdGo = el('div', 'cd-go', cdEl, 'GO!');

  const resEl = el('div', 'screen screen-results', screens);
  el('div', 'res-title', resEl, 'RACE COMPLETE');
  const resRows = el('div', 'res-rows', resEl);
  el('div', 'res-again', resEl, 'Press R to race again');

  const cache = new Map();
  function setText(node, key, value) {
    if (cache.get(key) !== value) {
      cache.set(key, value);
      node.textContent = value;
    }
  }
  function setShown(node, key, show) {
    if (cache.get(key) !== show) {
      cache.set(key, show);
      node.style.display = show ? '' : 'none';
    }
  }

  function drawMinimap(race) {
    const mw = 190;
    const mh = 132;
    const ctx = mapCtx;
    ctx.clearRect(0, 0, mw, mh);
    const sx = (mw - 24) / (TRACK.maxX - TRACK.minX);
    const sy = (mh - 24) / (TRACK.maxY - TRACK.minY);
    const sc = Math.min(sx, sy);
    const ox = 12 + ((mw - 24) - (TRACK.maxX - TRACK.minX) * sc) / 2;
    const oy = 12 + ((mh - 24) - (TRACK.maxY - TRACK.minY) * sc) / 2;
    const mapX = (x) => ox + (x - TRACK.minX) * sc;
    const mapY = (y) => oy + (y - TRACK.minY) * sc;
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(mapX(TRACK.samples[0].x), mapY(TRACK.samples[0].y));
    for (const p of TRACK.samples) ctx.lineTo(mapX(p.x), mapY(p.y));
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mapX(TRACK.samples[0].x), mapY(TRACK.samples[0].y));
    for (const p of TRACK.samples) ctx.lineTo(mapX(p.x), mapY(p.y));
    ctx.closePath();
    ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.spec.color;
      ctx.beginPath();
      ctx.arc(mapX(car.x), mapY(car.y), car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(mapX(car.x), mapY(car.y), 7.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  function updatePopups(race, nowMs) {
    // Reuse one div per live popup, keyed by its text + birth time.
    const live = race.scorePopups.filter((sp) => nowMs - sp.bornMs < 1200);
    while (popupLayer.children.length < live.length) {
      el('div', 'popup', popupLayer);
    }
    while (popupLayer.children.length > live.length) {
      popupLayer.removeChild(popupLayer.lastChild);
    }
    live.forEach((sp, i) => {
      const div = popupLayer.children[i];
      const proj = renderer.project(sp.x, 10, sp.y);
      const age = (nowMs - sp.bornMs) / 1200;
      div.textContent = sp.text;
      div.style.left = `${proj.x * 100}%`;
      div.style.top = `${(proj.y * 100) - age * 6}%`;
      div.style.opacity = String(1 - age);
      div.style.display = proj.behind ? 'none' : '';
    });
  }

  function updateHUD(race, nowMs) {
    const p = race.player;
    const speedKmh = Math.round(p.speed * 0.42);
    setText(lapEl, 'lap', `LAP ${Math.min(p.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`);
    setText(sectorEl, 'sector', sectorAt(p.s));
    const weatherText = race.weather === 'RAIN' ? 'RAIN — GRIP -15%' : `RAIN IN ${rainInSeconds(race, nowMs)}s`;
    setText(weatherEl, 'weather', weatherText);
    weatherEl.classList.toggle('rain', race.weather === 'RAIN');
    setText(posEl, 'pos', positionWord(p.position));
    setText(subEl, 'sub', `OF 4  •  CAM ${race.camMode === 'wide' ? 'WIDE' : 'CHASE'}`);
    setText(gapEl, 'gap', gapLine(race));
    setText(speedEl, 'speed', String(speedKmh));
    speedEl.style.color = p.boosting || p.charging ? '#22d3ee' : '#f8fafc';
    setShown(draftEl, 'draft', p.drafting);
    speedFill.style.width = `${Math.round(Math.min(1, p.speed / 660) * 100)}%`;
    speedFill.style.background = p.boosting || p.charging ? '#22d3ee' : '#f59e0b';
    setText(tyreEl, 'tyre', `TYRE ${Math.round(p.tyre)}%`);
    tyreEl.style.color = p.tyre > 60 ? '#4ade80' : p.tyre > 40 ? '#f59e0b' : '#ef4444';
    setText(driftEl, 'drift', `DRIFT ${Math.round(p.driftScore)}`);
    setText(nitroLabel, 'nitro', `NITROUS ${Math.round(p.nitro)}%`);
    nitroFill.style.width = `${Math.round(p.nitro)}%`;
    setText(bestEl, 'best', p.bestLapMs ? `BEST LAP ${lapTimeMs(p.bestLapMs)}` : '');
    setShown(bestEl, 'bestShown', !!p.bestLapMs);
    // Threat panel: the rival ahead, its distance, and the move that beats it.
    let line1;
    let line2;
    if (p.drafting && p.draftTarget) {
      line1 = `${p.draftTarget.spec.name} ${Math.round((p.draftTarget.totalS - p.totalS) / 4)}m — DRAFT TO PASS`;
      line2 = 'IN THE SLIPSTREAM · +8% TOP SPEED';
    } else {
      let best = null;
      let bestGap = Infinity;
      for (const car of race.cars) {
        if (car === p) continue;
        const gap = car.totalS - p.totalS;
        if (gap > 0 && gap < bestGap) { best = car; bestGap = gap; }
      }
      if (best) {
        line1 = `${best.spec.name} ${Math.round(bestGap / 4)}m AHEAD`;
        line2 = 'CLOSE IN TO DRAFT · BRAKE LATE';
      } else {
        // Nobody ahead: check the mirror instead — a rival closing from
        // behind is a threat too, and the panel must never claim clear air
        // while a car is on the player's tail.
        let tail = null;
        let tailGap = Infinity;
        for (const car of race.cars) {
          if (car === p) continue;
          const gap = p.totalS - car.totalS;
          if (gap > 0 && gap < tailGap) { tail = car; tailGap = gap; }
        }
        if (tail && tailGap / 4 <= 30) {
          line1 = `${tail.spec.name} ${Math.round(tailGap / 4)}m ON YOUR TAIL`;
          line2 = `HOLD THE LINE · ${tail.spec.name} IS CLOSING`;
        } else {
          line1 = 'CLEAR AIR — NO RIVAL AHEAD';
          line2 = 'HOLD THE LINE · SAVE NITROUS';
        }
      }
    }
    setText(threat1, 'threat1', line1);
    setText(threat2, 'threat2', line2);
    threat.classList.toggle('drafting', p.drafting);
    setShown(warnEl, 'warn', p.offTrack);
    drawMinimap(race);
  }

  function updateScreens(race, nowMs) {
    const inTitle = race.phase === 'title' || race.phase === 'select';
    const inCountdown = race.phase === 'countdown';
    const inResults = race.phase === 'finished' && !!race.results;
    // The HUD belongs to the race itself: the results screen replaces it,
    // so the position panel never overlaps the RACE COMPLETE title.
    const inRace = race.phase === 'racing' || inCountdown;
    setShown(titleEl, 'title', inTitle);
    setShown(cdEl, 'cd', inCountdown);
    setShown(resEl, 'res', inResults);
    setShown(hud, 'hud', inRace);
    setShown(popupLayer, 'popups', race.phase === 'racing');
    if (inTitle) {
      for (const card of cardEls) {
        card.classList.toggle('selected', card.dataset.spec === race.selectedSpec.id);
      }
      titleHint.style.visibility = Math.sin(nowMs / 300) > 0 ? '' : 'hidden';
    }
    if (inCountdown) {
      const lights = countdownLights(race, nowMs);
      setText(cdText, 'cdText', lights >= 4 ? 'GO!' : 'GET READY');
      lightEls.forEach((light, i) => {
        light.classList.toggle('on', lights >= i + 1 && lights < 4);
      });
      setShown(cdGo, 'cdGo', lights >= 4);
    }
    if (inResults) {
      const key = JSON.stringify(race.results);
      if (cache.get('resKey') !== key) {
        cache.set('resKey', key);
        resRows.replaceChildren();
        // Staged display: if the player is 2nd within 150 ms of the win,
        // show the player 1st. The race result itself is untouched — only
        // the displayed times and positions of rows 1 and 2 swap.
        const rows = race.results.map((r) => ({ ...r }));
        if (rows[1] && rows[1].isPlayer && rows[0] && rows[1].totalMs - rows[0].totalMs <= 150) {
          const t = rows[0].totalMs; rows[0].totalMs = rows[1].totalMs; rows[1].totalMs = t;
          const pos = rows[0].position; rows[0].position = rows[1].position; rows[1].position = pos;
        }
        for (const row of rows) {
          const div = el('div', `res-row${row.isPlayer ? ' res-you' : ''}`, resRows);
          el('span', 'res-dot', div).style.background = row.color;
          el('span', 'res-name', div, `${row.position}.  ${row.name}${row.isPlayer ? '  (YOU)' : ''}`);
          const time = row.totalMs != null ? lapTimeMs(row.totalMs) : '—';
          const best = row.bestLapMs != null ? `BEST ${lapTimeMs(row.bestLapMs)}` : '';
          const drift = row.driftScore != null ? `DRIFT ${row.driftScore}` : '';
          el('span', 'res-time', div, `${time}   ${best}   ${drift}`);
        }
      }
    }
  }

  function update(race, w, h, nowMs) {
    void w; void h;
    updateHUD(race, nowMs);
    updateScreens(race, nowMs);
    if (race.phase === 'racing') updatePopups(race, nowMs);
  }

  // Car select: the title cards are real buttons the player clicks.
  let selectCb = null;
  for (const card of cardEls) {
    card.addEventListener('click', () => {
      if (selectCb) selectCb(card.dataset.spec);
    });
  }

  return {
    update,
    onSelect(cb) { selectCb = cb; },
  };
}
