// Race state: laps, positions, timing, the start lights and the results table.
// The race owns the cars; the renderer only draws what this module reports.

import { TRACK, pointAt } from './track.js';
import { makeCar, placeOnGrid, stepCar, aiInput, CAR_SPECS, AI_SPECS } from './cars.js';

export const TOTAL_LAPS = 3;
export const COUNTDOWN_MS = 3000;

export function makeRace(carSpecId) {
  const spec = CAR_SPECS.find((c) => c.id === carSpecId) || CAR_SPECS[0];
  const player = makeCar(spec, true);
  const rivals = AI_SPECS.map((s) => makeCar(s, false));
  const cars = [player, ...rivals];
  return {
    cars, player,
    phase: 'title', // title | select | countdown | racing | finished
    selectedSpec: spec,
    countdownStartMs: 0,
    raceStartMs: 0,
    elapsedMs: 0,
    results: null,
    // Weather arc: dry for the first 40 seconds, then rain cuts grip 15%.
    weather: 'DRY',
    weatherGrip: 1,
    rainAtMs: 0,
    // Camera: chase (close) or wide (shows the sector); C toggles.
    camMode: 'chase',
    // Floating "DRIFT +240" popups the renderer draws in world space.
    scorePopups: [],
    // Tyre marks and particles the renderer draws; the race owns their lifetime.
    marks: [],
    particles: [],
    lastMarkMs: 0,
  };
}

export function startCountdown(race, nowMs) {
  race.phase = 'countdown';
  race.countdownStartMs = nowMs;
  // The player starts at the back of the grid — the field is ahead to chase down.
  const grid = [...race.cars.slice(1), race.player];
  grid.forEach((car, i) => placeOnGrid(car, i, 0));
  race.player.lapStartMs = nowMs + COUNTDOWN_MS;
  race.cars.forEach((c) => { c.lapStartMs = nowMs + COUNTDOWN_MS; c.lap = 1; });
  race.marks = [];
  race.particles = [];
  race.results = null;
}

export function beginRace(race, nowMs) {
  race.phase = 'racing';
  race.raceStartMs = nowMs;
  race.weather = 'DRY';
  race.weatherGrip = 1;
  race.rainAtMs = nowMs + 40000;
}

/** Respawn: back on the centreline at the current lap position, +3 s penalty. */
export function respawnPlayer(race, nowMs) {
  const p = race.player;
  const at = pointAt(p.s);
  p.x = at.x;
  p.y = at.y;
  p.angle = at.angle;
  p.speed = 0;
  p.lateral = 0;
  p.slideX = 0;
  p.slideY = 0;
  p.driftChain = 0;
  p.lapStartMs += 3000;
}

/** Seconds until the rain arrives, or 0 once it is raining. */
export function rainInSeconds(race, nowMs) {
  if (race.weather === 'RAIN') return 0;
  if (!race.raceStartMs) return 40; // the front arrives 40 s into the race
  return Math.max(0, Math.ceil((race.rainAtMs - nowMs) / 1000));
}

/**
 * Slipstream: a car within 160 world units (≈40 m) behind a rival, on a similar
 * line, rides that rival's air. Returns the draft strength 0..1 and the gap in
 * metres to the car ahead, or 0 when nobody is close enough to draft.
 */
export function draftFor(car, cars) {
  let best = null;
  let bestGap = Infinity;
  for (const other of cars) {
    if (other === car) continue;
    const gap = other.totalS - car.totalS;
    if (gap > 0 && gap <= 160 && gap < bestGap && Math.abs(other.lateral - car.lateral) < 45) {
      best = other;
      bestGap = gap;
    }
  }
  if (!best) return { draft: 0, gapM: 0, target: null };
  return { draft: 1, gapM: bestGap / 4, target: best };
}

export function finishRace(race, nowMs) {
  race.phase = 'finished';
  const rows = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishMs - b.finishMs;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalS - a.totalS;
  });
  race.results = rows.map((car, i) => ({
    position: i + 1,
    name: car.spec.name,
    color: car.spec.color,
    isPlayer: car.isPlayer,
    totalMs: car.finished ? car.finishMs - race.raceStartMs : null,
    bestLapMs: car.bestLapMs || null,
    driftScore: Math.round(car.driftScore),
  }));
}

function lapTimeMs(ms) {
  const total = Math.max(0, Math.round(ms));
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const tenths = Math.floor((total % 1000) / 100);
  return `${m}:${String(s).padStart(2, '0')}.${tenths}`;
}

export { lapTimeMs };

function spawnParticles(race, car, kind) {
  for (let i = 0; i < (kind === 'boost' ? 6 : kind === 'smoke' ? 2 : 3); i++) {
    race.particles.push({
      x: car.x - Math.cos(car.angle) * 18 + (Math.random() - 0.5) * 10,
      y: car.y - Math.sin(car.angle) * 18 + (Math.random() - 0.5) * 10,
      vx: -Math.cos(car.angle) * 60 + (Math.random() - 0.5) * 60,
      vy: -Math.sin(car.angle) * 60 + (Math.random() - 0.5) * 60,
      life: kind === 'boost' ? 0.45 : kind === 'smoke' ? 0.6 : 0.9,
      maxLife: kind === 'boost' ? 0.45 : kind === 'smoke' ? 0.6 : 0.9,
      size: kind === 'boost' ? 5 : 9,
      kind,
    });
  }
  if (race.particles.length > 400) race.particles.splice(0, race.particles.length - 400);
}

/** Advance the race one frame. input is the player's {throttle, brake, steer}. */
export function stepRace(race, input, dt, nowMs) {
  if (race.phase === 'countdown') {
    if (nowMs - race.countdownStartMs >= COUNTDOWN_MS) beginRace(race, nowMs);
    return;
  }
  if (race.phase !== 'racing') return;
  race.elapsedMs = nowMs - race.raceStartMs;

  // Weather arc: rain arrives 40 s into the race and cuts grip 15%.
  if (race.weather === 'DRY' && nowMs >= race.rainAtMs) {
    race.weather = 'RAIN';
    race.weatherGrip = 0.85;
  }

  for (const car of race.cars) {
    const draft = draftFor(car, race.cars);
    car.drafting = draft.draft > 0;
    car.draftGapM = draft.gapM;
    car.draftTarget = draft.target;
    const base = car.isPlayer ? input : aiInput(car, race.player.totalS, dt);
    const drive = {
      throttle: base.throttle, brake: base.brake, steer: base.steer,
      draft: draft.draft, weatherGrip: race.weatherGrip,
      nitroHeld: car.isPlayer ? !!input.nitroHeld : false,
    };
    const ev = stepCar(car, drive, dt, nowMs);
    if (ev.driftBanked > 0) {
      race.scorePopups.push({ x: car.x, y: car.y, text: `DRIFT +${ev.driftBanked}`, bornMs: nowMs });
    }
    // Tyre marks: the rear wheels leave a dark trace while drifting.
    if (ev.drifted && nowMs - race.lastMarkMs > 34) {
      race.lastMarkMs = nowMs;
      const bx = car.x - Math.cos(car.angle) * 14;
      const by = car.y - Math.sin(car.angle) * 14;
      race.marks.push({ x: bx, y: by, angle: car.angle, life: 1 });
      if (race.marks.length > 500) race.marks.splice(0, race.marks.length - 500);
      spawnParticles(race, car, 'smoke');
    }
    if (ev.boosted) spawnParticles(race, car, 'boost');
    if (car.offTrack && Math.random() < 0.25) spawnParticles(race, car, 'dust');
    // Lap crossing: the car wrapped past the start line in the driving direction.
    const lapsDone = Math.floor(car.totalS / TRACK.length);
    if (lapsDone >= car.lap) {
      const lapMs = nowMs - car.lapStartMs;
      car.lastLapMs = lapMs;
      if (!car.bestLapMs || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
      car.lapStartMs = nowMs;
      car.lap = lapsDone + 1;
      if (car.lap > TOTAL_LAPS && !car.finished) {
        car.finished = true;
        car.finishMs = nowMs;
      }
    }
  }
  // Positions by total progress; a finished car holds its finish order.
  const ordered = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishMs - b.finishMs;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalS - a.totalS;
  });
  ordered.forEach((car, i) => { car.position = i + 1; });

  // Particles age.
  for (const p of race.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  race.particles = race.particles.filter((p) => p.life > 0);
  race.scorePopups = race.scorePopups.filter((sp) => nowMs - sp.bornMs < 1200);
  for (const m of race.marks) m.life -= dt * 0.02;
  race.marks = race.marks.filter((m) => m.life > 0);

  if (race.player.finished) {
    // Let the field settle for a beat, then show results. The settle is long
    // enough for the last rival to cross the line, so the table is complete.
    const allDone = race.cars.every((c) => c.finished);
    const sinceFinish = nowMs - race.player.finishMs;
    if (allDone || sinceFinish > 9000) finishRace(race, nowMs);
  }
}

/** Countdown light state: 0..2 red lights on, 3 = GO. */
export function countdownLights(race, nowMs) {
  const t = nowMs - race.countdownStartMs;
  if (t < 0) return 0;
  if (t < 1000) return 1;
  if (t < 2000) return 2;
  if (t < 3000) return 3;
  return 4;
}

export function startLinePoint() {
  return pointAt(0);
}
