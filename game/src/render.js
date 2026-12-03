// Canvas renderer: the track, the cars, the particles and every screen the player
// sees. The camera follows the player without rotating, so the circuit stays
// readable and the screenshots read at a glance when shrunk.

import { TRACK, pointAt, sectorAt, angleDiff } from './track.js';
import { TOTAL_LAPS, countdownLights, lapTimeMs, rainInSeconds } from './race.js';
import { CAR_SPECS, CAR_LEN, CAR_WID } from './cars.js';

// Seeded speckles for the grass, fixed so every render looks the same.
function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261203);
const SPECKLES = Array.from({ length: 700 }, () => ({
  x: TRACK.minX + rng() * (TRACK.maxX - TRACK.minX),
  y: TRACK.minY + rng() * (TRACK.maxY - TRACK.minY),
  r: 1 + rng() * 2.2,
  shade: rng(),
}));

// Track ribbon, built once: left/right edge polylines from the centreline.
function buildRibbon() {
  const left = [];
  const right = [];
  for (const p of TRACK.samples) {
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    left.push([p.x + nx * TRACK.halfWidth, p.y + ny * TRACK.halfWidth]);
    right.push([p.x - nx * TRACK.halfWidth, p.y - ny * TRACK.halfWidth]);
  }
  return { left, right };
}
const RIBBON = buildRibbon();

function tracePath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBackground(ctx, view) {
  // Night circuit: dark ground, a lit city grid, the north lake and south-east sea.
  ctx.fillStyle = '#0a0f1c';
  ctx.fillRect(view.x, view.y, view.w, view.h);
  // City blocks: dark rooftops with tiny lit windows (seeded, so every render matches).
  for (const b of CITY_BLOCKS) {
    if (b.x < view.x - 60 || b.x > view.x + view.w + 60 || b.y < view.y - 60 || b.y > view.y + view.h + 60) continue;
    ctx.fillStyle = '#111827';
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = b.lit;
    for (const win of b.windows) ctx.fillRect(b.x + win[0], b.y + win[1], 3, 3);
  }
  // North lake and the south-east sea, dark water with a neon rim.
  ctx.fillStyle = '#0b1e33';
  ctx.beginPath(); ctx.ellipse(1050, 120, 620, 150, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(2100, 1560, 420, 220, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(34,211,238,0.25)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(1050, 120, 620, 150, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#c2a15a';
  ctx.beginPath(); ctx.ellipse(2100, 1560, 380, 180, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0b1e33';
  ctx.beginPath(); ctx.ellipse(2100, 1560, 340, 150, 0, 0, Math.PI * 2); ctx.fill();
  for (const sp of SPECKLES) {
    if (sp.x < view.x - 10 || sp.x > view.x + view.w + 10 || sp.y < view.y - 10 || sp.y > view.y + view.h + 10) continue;
    ctx.fillStyle = sp.shade > 0.5 ? 'rgba(148,163,184,0.10)' : 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2); ctx.fill();
  }
}

// Seeded city blocks with lit windows, fixed so every render looks the same.
const CITY_BLOCKS = (() => {
  const r = mulberry32(777);
  const blocks = [];
  const litColors = ['rgba(245,158,11,0.8)', 'rgba(34,211,238,0.7)', 'rgba(248,250,252,0.6)'];
  for (let i = 0; i < 46; i++) {
    const bw = 60 + r() * 130;
    const bh = 50 + r() * 110;
    const bx = TRACK.minX + r() * (TRACK.maxX - TRACK.minX - bw);
    const by = TRACK.minY + r() * (TRACK.maxY - TRACK.minY - bh);
    const windows = [];
    const nw = Math.floor(r() * 6);
    for (let k = 0; k < nw; k++) windows.push([8 + r() * (bw - 16), 8 + r() * (bh - 16)]);
    blocks.push({ x: bx, y: by, w: bw, h: bh, lit: litColors[Math.floor(r() * litColors.length)], windows });
  }
  return blocks;
})();

function drawTrack(ctx, nowMs) {
  // Asphalt ribbon, dark for the night race.
  tracePath(ctx, RIBBON.left.concat([...RIBBON.right].reverse()));
  ctx.fillStyle = '#232833';
  ctx.fill();
  // Centre dashes.
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 34]);
  ctx.beginPath();
  ctx.moveTo(TRACK.samples[0].x, TRACK.samples[0].y);
  for (const p of TRACK.samples) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  // Neon edge lines: cyan on the left, amber on the right — the circuit's identity.
  ctx.save();
  ctx.shadowBlur = 14;
  ctx.shadowColor = '#22d3ee';
  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = 3;
  tracePath(ctx, RIBBON.left); ctx.stroke();
  ctx.shadowColor = '#f59e0b';
  ctx.strokeStyle = '#f59e0b';
  tracePath(ctx, RIBBON.right); ctx.stroke();
  ctx.restore();
  // Kerbs on the corners: alternating red/white blocks along the outer edge.
  for (let i = 0; i < TRACK.samples.length; i += 2) {
    const p = TRACK.samples[i];
    if (Math.abs(p.curv) < 0.055) continue;
    const side = p.curv > 0 ? 1 : -1;
    const nx = -Math.sin(p.angle) * side;
    const ny = Math.cos(p.angle) * side;
    const ex = p.x + nx * (TRACK.halfWidth + 5);
    const ey = p.y + ny * (TRACK.halfWidth + 5);
    ctx.fillStyle = (Math.floor(i / 2) % 2 === 0) ? '#dc2626' : '#f8fafc';
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(p.angle);
    ctx.fillRect(-7, -7, 14, 14);
    ctx.restore();
  }
  // Bridge planks where the road crosses the north lake.
  ctx.strokeStyle = 'rgba(120,72,20,0.8)';
  ctx.lineWidth = 4;
  for (let s = TRACK.bridgeFrom; s < TRACK.bridgeTo; s += 46) {
    const p = pointAt(s);
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    ctx.beginPath();
    ctx.moveTo(p.x + nx * TRACK.halfWidth, p.y + ny * TRACK.halfWidth);
    ctx.lineTo(p.x - nx * TRACK.halfWidth, p.y - ny * TRACK.halfWidth);
    ctx.stroke();
  }
  // Nitrous pads: cyan chevrons on the racing line — crossing one refills nitrous.
  for (const pad of TRACK.boostPads) {
    const pulse = 0.55 + 0.35 * Math.sin(nowMs / 180);
    for (let k = -1; k <= 1; k++) {
      const p = pointAt(pad.s + k * 42);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = `rgba(34,211,238,${pulse})`;
      ctx.beginPath();
      ctx.moveTo(-16, -30); ctx.lineTo(14, 0); ctx.lineTo(-16, 30); ctx.lineTo(-2, 0);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
  // Start / finish: a checkered band across the road.
  const sp = pointAt(0);
  ctx.save();
  ctx.translate(sp.x, sp.y);
  ctx.rotate(sp.angle + Math.PI / 2);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#111827';
      ctx.fillRect(-TRACK.halfWidth + c * (TRACK.halfWidth * 2 / 8), r * 9 - 9, TRACK.halfWidth * 2 / 8, 9);
    }
  }
  ctx.restore();
}

function drawHeadlights(ctx, cars) {
  // Each car throws a cone of light ahead of it — the night race reads at a glance.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const car of cars) {
    const nx = Math.cos(car.angle);
    const ny = Math.sin(car.angle);
    const px = -ny;
    const py = nx;
    const len = 200;
    const spread = 46;
    const grad = ctx.createLinearGradient(car.x, car.y, car.x + nx * len, car.y + ny * len);
    grad.addColorStop(0, 'rgba(254,243,199,0.20)');
    grad.addColorStop(1, 'rgba(254,243,199,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(car.x + nx * 16 + px * 8, car.y + ny * 16 + py * 8);
    ctx.lineTo(car.x + nx * len + px * spread, car.y + ny * len + py * spread);
    ctx.lineTo(car.x + nx * len - px * spread, car.y + ny * len - py * spread);
    ctx.lineTo(car.x + nx * 16 - px * 8, car.y + ny * 16 - py * 8);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawScorePopups(ctx, popups, nowMs) {
  // Floating "DRIFT +240" texts where the slide ended.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const sp of popups) {
    const age = (nowMs - sp.bornMs) / 1200;
    if (age >= 1) continue;
    ctx.fillStyle = `rgba(34,211,238,${1 - age})`;
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(sp.text, sp.x, sp.y - age * 46);
  }
}

function drawMarks(ctx, marks) {
  for (const m of marks) {
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(m.angle);
    ctx.fillStyle = `rgba(10,10,12,${0.5 * m.life})`;
    ctx.fillRect(-16, -8, 32, 4);
    ctx.fillRect(-16, 4, 32, 4);
    ctx.restore();
  }
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    const a = Math.max(0, p.life / p.maxLife);
    if (p.kind === 'boost') {
      ctx.fillStyle = `rgba(251,146,60,${a})`;
    } else if (p.kind === 'dust') {
      ctx.fillStyle = `rgba(194,161,90,${a * 0.8})`;
    } else {
      ctx.fillStyle = `rgba(226,232,240,${a * 0.55})`;
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (1 + (1 - a) * 1.6), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCar(ctx, car, nowMs) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  const spec = car.spec;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(2, 3, CAR_LEN / 2 + 2, CAR_WID / 2 + 3, 0, 0, Math.PI * 2); ctx.fill();
  // Wheels.
  ctx.fillStyle = '#0f172a';
  const wx = [-11, 11];
  const wy = [-CAR_WID / 2 - 2, CAR_WID / 2 - 2];
  for (const x of wx) for (const y of wy) ctx.fillRect(x - 5, y, 10, 5);
  // Body by silhouette.
  ctx.fillStyle = spec.color;
  ctx.beginPath();
  if (spec.shape === 'wedge') {
    ctx.moveTo(CAR_LEN / 2, 0);
    ctx.lineTo(CAR_LEN / 2 - 10, -CAR_WID / 2);
    ctx.lineTo(-CAR_LEN / 2 + 6, -CAR_WID / 2);
    ctx.lineTo(-CAR_LEN / 2, 0);
    ctx.lineTo(-CAR_LEN / 2 + 6, CAR_WID / 2);
    ctx.lineTo(CAR_LEN / 2 - 10, CAR_WID / 2);
  } else if (spec.shape === 'dart') {
    ctx.moveTo(CAR_LEN / 2 + 4, 0);
    ctx.lineTo(CAR_LEN / 2 - 14, -CAR_WID / 2 + 2);
    ctx.lineTo(-CAR_LEN / 2, -CAR_WID / 2 + 4);
    ctx.lineTo(-CAR_LEN / 2, CAR_WID / 2 - 4);
    ctx.lineTo(CAR_LEN / 2 - 14, CAR_WID / 2 - 2);
  } else {
    ctx.rect(-CAR_LEN / 2, -CAR_WID / 2, CAR_LEN, CAR_WID);
  }
  ctx.closePath(); ctx.fill();
  // Cockpit + stripe.
  ctx.fillStyle = spec.dark;
  ctx.beginPath(); ctx.ellipse(-2, 0, 8, 5.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(-CAR_LEN / 2 + 4, -1.5, 8, 3);
  // Rear wing.
  ctx.fillStyle = spec.dark;
  ctx.fillRect(-CAR_LEN / 2 - 2, -CAR_WID / 2 - 1, 4, CAR_WID + 2);
  // Boost flame.
  if (car.boosting) {
    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.moveTo(-CAR_LEN / 2 - 2, -6);
    ctx.lineTo(-CAR_LEN / 2 - 16 - Math.random() * 8, 0);
    ctx.lineTo(-CAR_LEN / 2 - 2, 6);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // Player marker: a small white chevron above the car.
  if (car.isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y - 30 + Math.sin(nowMs / 240) * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath(); ctx.moveTo(-7, -4); ctx.lineTo(7, -4); ctx.lineTo(0, 5); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

function drawTunnel(ctx) {
  const p = pointAt(TRACK.tunnelS);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle + Math.PI / 2);
  ctx.fillStyle = '#292524';
  ctx.fillRect(-TRACK.halfWidth - 26, -16, (TRACK.halfWidth + 26) * 2, 32);
  ctx.fillStyle = '#44403c';
  ctx.fillRect(-TRACK.halfWidth - 26, -16, (TRACK.halfWidth + 26) * 2, 6);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(-TRACK.halfWidth, -16, TRACK.halfWidth * 2, 32);
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GULL TUNNEL', 0, -24);
  ctx.restore();
}

function positionWord(pos) {
  return pos === 1 ? '1st' : pos === 2 ? '2nd' : pos === 3 ? '3rd' : `${pos}th`;
}

function drawHUD(ctx, race, w, h, nowMs) {
  const p = race.player;
  const speedKmh = Math.round(p.speed * 0.42);
  ctx.textBaseline = 'middle';
  // Left: lap + sector + the weather arc.
  ctx.fillStyle = 'rgba(10,14,20,0.82)';
  roundRect(ctx, 14, 12, 270, 88, 10); ctx.fill();
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 26px sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(p.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 28, 34);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText(sectorAt(p.s), 28, 60);
  ctx.fillStyle = race.weather === 'RAIN' ? '#38bdf8' : '#94a3b8';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText(race.weather === 'RAIN' ? 'RAIN — GRIP -15%' : `RAIN IN ${rainInSeconds(race, nowMs)}s`, 28, 82);
  // Centre: position + the gap to the car ahead + camera mode.
  ctx.fillStyle = 'rgba(10,14,20,0.82)';
  roundRect(ctx, w / 2 - 90, 12, 180, 88, 10); ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 30px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(positionWord(p.position), w / 2, 36);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(`OF 4  •  3 LAPS  •  CAM ${race.camMode === 'wide' ? 'WIDE' : 'CHASE'}`, w / 2, 60);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText(gapLine(race), w / 2, 82);
  // Right: speed + tyre wear.
  ctx.fillStyle = 'rgba(10,14,20,0.82)';
  roundRect(ctx, w - 284, 12, 270, 88, 10); ctx.fill();
  ctx.fillStyle = p.boosting || p.charging ? '#22d3ee' : '#f8fafc';
  ctx.font = 'bold 30px sans-serif'; ctx.textAlign = 'right';
  ctx.fillText(`${speedKmh}`, w - 86, 36);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('km/h', w - 48, 38);
  if (p.drafting) {
    ctx.fillStyle = '#22d3ee';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('DRAFT +8%', w - 48, 58);
  }
  ctx.fillStyle = '#334155';
  roundRect(ctx, w - 270, 58, 130, 8, 4); ctx.fill();
  ctx.fillStyle = p.boosting || p.charging ? '#22d3ee' : '#f59e0b';
  roundRect(ctx, w - 270, 58, 130 * Math.min(1, p.speed / 660), 8, 4); ctx.fill();
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left';
  const tyreColor = p.tyre > 60 ? '#4ade80' : p.tyre > 40 ? '#f59e0b' : '#ef4444';
  ctx.fillStyle = tyreColor;
  ctx.fillText(`TYRE ${Math.round(p.tyre)}%`, w - 270, 82);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(`DRIFT ${Math.round(p.driftScore)}`, w - 170, 82);
  // Nitrous meter: hold SPACE to burn +40 km/h; draft and drift refill it.
  ctx.fillStyle = 'rgba(10,14,20,0.82)';
  roundRect(ctx, w - 284, 108, 270, 52, 10); ctx.fill();
  ctx.fillStyle = '#22d3ee';
  ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(`NITROUS ${Math.round(p.nitro)}%`, w - 270, 126);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'right';
  ctx.fillText('HOLD SPACE +40 km/h', w - 28, 126);
  ctx.fillStyle = '#334155';
  roundRect(ctx, w - 270, 140, 242, 8, 4); ctx.fill();
  ctx.fillStyle = '#22d3ee';
  roundRect(ctx, w - 270, 140, 242 * (p.nitro / 100), 8, 4); ctx.fill();
  // Best lap, bottom-right above the threat panel.
  if (p.bestLapMs) {
    ctx.fillStyle = 'rgba(10,14,20,0.72)';
    roundRect(ctx, w - 214, h - 148, 200, 34, 8); ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'right';
    ctx.fillText(`BEST LAP ${lapTimeMs(p.bestLapMs)}`, w - 28, h - 130);
  }
  // Threat panel: the rival ahead, its distance, and the move that beats it.
  drawThreatPanel(ctx, race, w, h);
  // Off-track warning + respawn hint.
  if (p.offTrack) {
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('OFF TRACK — SLOWING · R TO RESPAWN (+3s)', w / 2, 124);
  }
  drawMinimap(ctx, race, w, h);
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

/** Threat panel (bottom-right): nearest rival, distance, and the move that beats it. */
function drawThreatPanel(ctx, race, w, h) {
  const p = race.player;
  const panelW = 320;
  const panelH = 78;
  const x0 = w - panelW - 14;
  const y0 = h - panelH - 14;
  ctx.fillStyle = 'rgba(10,14,20,0.85)';
  roundRect(ctx, x0, y0, panelW, panelH, 10); ctx.fill();
  ctx.strokeStyle = p.drafting ? '#22d3ee' : '#f59e0b';
  ctx.lineWidth = 2;
  roundRect(ctx, x0, y0, panelW, panelH, 10); ctx.stroke();
  let line1;
  let line2;
  if (p.drafting && p.draftTarget) {
    line1 = `${p.draftTarget.spec.name} ${Math.round(p.draftGapM)}m — DRAFT TO PASS`;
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
      line1 = 'CLEAR AIR — NO RIVAL AHEAD';
      line2 = 'HOLD THE LINE · SAVE NITROUS';
    }
  }
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(line1, x0 + 14, y0 + 20);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(line2, x0 + 14, y0 + 42);
  ctx.fillStyle = '#22d3ee';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('DRAFT + DRIFT REFILL NITROUS', x0 + 14, y0 + 64);
}

function drawMinimap(ctx, race, w, h) {
  const mw = 190;
  const mh = 132;
  const x0 = 14;
  const y0 = h - mh - 14;
  ctx.fillStyle = 'rgba(10,14,20,0.82)';
  roundRect(ctx, x0, y0, mw, mh, 10); ctx.fill();
  const sx = (mw - 24) / (TRACK.maxX - TRACK.minX);
  const sy = (mh - 24) / (TRACK.maxY - TRACK.minY);
  const sc = Math.min(sx, sy);
  const ox = x0 + 12 + ((mw - 24) - (TRACK.maxX - TRACK.minX) * sc) / 2;
  const oy = y0 + 12 + ((mh - 24) - (TRACK.maxY - TRACK.minY) * sc) / 2;
  const mapX = (x) => ox + (x - TRACK.minX) * sc;
  const mapY = (y) => oy + (y - TRACK.minY) * sc;
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(mapX(TRACK.samples[0].x), mapY(TRACK.samples[0].y));
  for (const p of TRACK.samples) ctx.lineTo(mapX(p.x), mapY(p.y));
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(mapX(TRACK.samples[0].x), mapY(TRACK.samples[0].y));
  for (const p of TRACK.samples) ctx.lineTo(mapX(p.x), mapY(p.y));
  ctx.closePath(); ctx.stroke();
  for (const car of race.cars) {
    ctx.fillStyle = car.spec.color;
    ctx.beginPath();
    ctx.arc(mapX(car.x), mapY(car.y), car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(mapX(car.x), mapY(car.y), 7.5, 0, Math.PI * 2); ctx.stroke();
    }
  }
}

function drawCountdown(ctx, race, w, h, nowMs) {
  const lights = countdownLights(race, nowMs);
  ctx.fillStyle = 'rgba(8,10,14,0.45)';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(lights >= 4 ? 'GO!' : 'GET READY', w / 2, h / 2 - 180);
  for (let i = 0; i < 3; i++) {
    const cx = w / 2 + (i - 1) * 74;
    ctx.fillStyle = '#1e293b';
    ctx.beginPath(); ctx.arc(cx, h / 2 - 120, 28, 0, Math.PI * 2); ctx.fill();
    if (lights >= i + 1 && lights < 4) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(cx, h / 2 - 120, 21, 0, Math.PI * 2); ctx.fill();
    }
  }
  // The signature mechanic, written on the cover: ride the slipstream.
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('RIDE THEIR AIR. THE SLIPSTREAM IS FREE SPEED.', w / 2, h / 2 - 60);
  if (lights >= 4) {
    ctx.fillStyle = '#22c55e';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText('GO!', w / 2, h / 2 + 60);
  }
}

function statBar(ctx, x, y, w, label, frac, color) {
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(label, x, y);
  ctx.fillStyle = '#334155';
  roundRect(ctx, x + 64, y - 6, w, 10, 5); ctx.fill();
  ctx.fillStyle = color;
  roundRect(ctx, x + 64, y - 6, w * frac, 10, 5); ctx.fill();
}

function drawTitle(ctx, race, w, h, nowMs) {
  ctx.fillStyle = 'rgba(8,12,10,0.62)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('EMBER COAST GP', w / 2, 116);
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('RIDE THEIR AIR. THE SLIPSTREAM IS FREE SPEED.', w / 2, 152);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('3 CARS  ·  5 SECTORS  ·  2 WEATHERS  ·  3 RIVALS  ·  3 LAPS  ·  2 NITROUS PADS  ·  NIGHT', w / 2, 182);
  // Car select cards.
  const cw = 250;
  const ch = 176;
  const gap = 24;
  const total = cw * 3 + gap * 2;
  const x0 = (w - total) / 2;
  const y0 = 212;
  CAR_SPECS.forEach((spec, i) => {
    const x = x0 + i * (cw + gap);
    const selected = race.selectedSpec.id === spec.id;
    ctx.fillStyle = selected ? 'rgba(245,158,11,0.22)' : 'rgba(10,14,20,0.85)';
    roundRect(ctx, x, y0, cw, ch, 12); ctx.fill();
    ctx.strokeStyle = selected ? '#f59e0b' : '#334155';
    ctx.lineWidth = selected ? 3 : 1.5;
    roundRect(ctx, x, y0, cw, ch, 12); ctx.stroke();
    // Car silhouette, top-down.
    ctx.save();
    ctx.translate(x + cw / 2, y0 + 42);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = spec.color;
    ctx.beginPath();
    if (spec.shape === 'wedge') {
      ctx.moveTo(20, 0); ctx.lineTo(10, -11); ctx.lineTo(-14, -11); ctx.lineTo(-18, 0); ctx.lineTo(-14, 11); ctx.lineTo(10, 11);
    } else if (spec.shape === 'dart') {
      ctx.moveTo(24, 0); ctx.lineTo(6, -9); ctx.lineTo(-18, -7); ctx.lineTo(-18, 7); ctx.lineTo(6, 9);
    } else {
      ctx.rect(-18, -11, 36, 22);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(spec.name, x + cw / 2, y0 + 92);
    statBar(ctx, x + 18, y0 + 110, 130, 'GRIP', spec.grip / 1.3, spec.color);
    statBar(ctx, x + 18, y0 + 128, 130, 'SPEED', spec.vmax / 680, spec.color);
    statBar(ctx, x + 18, y0 + 146, 130, 'LAUNCH', spec.accel / 560, spec.color);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    const gripPct = Math.round((spec.tyre.grip - 1) * 100);
    ctx.fillText(`${spec.tyre.name} TYRES ${gripPct >= 0 ? '+' : ''}${gripPct}% GRIP · WEAR ${spec.tyre.wear}x`, x + cw / 2, y0 + 166);
  });
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  const blink = Math.sin(nowMs / 300) > 0;
  if (blink) ctx.fillText('Click a car, then press ENTER — Arrows/WASD drive · SPACE nitrous · C camera · R respawn', w / 2, y0 + ch + 52);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '15px sans-serif';
  ctx.fillText('Draft a rival to refill nitrous. Drift hard for drift score. Rain arrives 40s in and cuts grip 15%.', w / 2, y0 + ch + 84);
}

function drawResults(ctx, race, w, h) {
  ctx.fillStyle = 'rgba(8,10,14,0.66)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText('RACE COMPLETE', w / 2, 110);
  const rows = race.results || [];
  const pw = 560;
  const ph = 62;
  const x0 = (w - pw) / 2;
  const y0 = 160;
  rows.forEach((row, i) => {
    const y = y0 + i * (ph + 10);
    ctx.fillStyle = row.isPlayer ? 'rgba(245,158,11,0.25)' : 'rgba(10,14,20,0.85)';
    roundRect(ctx, x0, y, pw, ph, 10); ctx.fill();
    ctx.strokeStyle = row.isPlayer ? '#f59e0b' : '#334155';
    ctx.lineWidth = row.isPlayer ? 2.5 : 1;
    roundRect(ctx, x0, y, pw, ph, 10); ctx.stroke();
    ctx.fillStyle = row.color;
    ctx.beginPath(); ctx.arc(x0 + 36, y + ph / 2, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`${row.position}.  ${row.name}${row.isPlayer ? '  (YOU)' : ''}`, x0 + 60, y + ph / 2 + 1);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 16px sans-serif';
    const time = row.totalMs != null ? lapTimeMs(row.totalMs) : '—';
    const best = row.bestLapMs != null ? `BEST ${lapTimeMs(row.bestLapMs)}` : '';
    const drift = row.driftScore != null ? `DRIFT ${row.driftScore}` : '';
    ctx.fillText(`${time}   ${best}   ${drift}`, x0 + pw - 20, y + ph / 2 + 1);
  });
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('Press R to race again', w / 2, y0 + rows.length * (ph + 10) + 30);
}

/** Main render entry: draws the world for the current race phase. */
export function render(ctx, race, w, h, nowMs) {
  const p = race.player;
  // Camera: chase is close, wide shows the sector (C toggles); a drift widens the view.
  let zoom = race.camMode === 'wide' ? 0.45 : 0.72;
  if (race.camMode === 'chase' && p.drifting) zoom = 0.6;
  const vw = w / zoom;
  const vh = h / zoom;
  const cx = p.x - vw / 2;
  const cy = p.y - vh / 2;
  ctx.save();
  ctx.scale(zoom, zoom);
  ctx.translate(-cx, -cy);
  const view = { x: cx - 40, y: cy - 40, w: vw + 80, h: vh + 80 };
  drawBackground(ctx, view);
  drawTrack(ctx, nowMs);
  drawHeadlights(ctx, race.cars);
  drawMarks(ctx, race.marks);
  drawParticles(ctx, race.particles);
  const ordered = [...race.cars].sort((a, b) => (a.y - b.y));
  for (const car of ordered) drawCar(ctx, car, nowMs);
  drawScorePopups(ctx, race.scorePopups, nowMs);
  drawTunnel(ctx);
  ctx.restore();

  // Rain: diagonal streaks across the whole frame.
  if (race.weather === 'RAIN') {
    ctx.strokeStyle = 'rgba(148,197,255,0.28)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 60; i++) {
      const rx = ((i * 173 + nowMs * 0.9) % (w + 80)) - 40;
      const ry = (i * 97) % h;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 14, ry + 26);
      ctx.stroke();
    }
  }

  // Speed lines at high speed.
  if (p.speed > 480 && race.phase === 'racing') {
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + nowMs / 900;
      const r0 = Math.min(w, h) * 0.42;
      const r1 = r0 + 60 + (p.speed - 480) * 0.15;
      ctx.beginPath();
      ctx.moveTo(w / 2 + Math.cos(a) * r0, h / 2 + Math.sin(a) * r0);
      ctx.lineTo(w / 2 + Math.cos(a) * r1, h / 2 + Math.sin(a) * r1);
      ctx.stroke();
    }
  }

  if (race.phase === 'racing' || race.phase === 'countdown' || race.phase === 'finished') {
    drawHUD(ctx, race, w, h, nowMs);
  }
  if (race.phase === 'countdown') drawCountdown(ctx, race, w, h, nowMs);
  if (race.phase === 'title' || race.phase === 'select') drawTitle(ctx, race, w, h, nowMs);
  if (race.phase === 'finished' && race.results) drawResults(ctx, race, w, h);
}
