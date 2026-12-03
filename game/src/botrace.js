// One coherent deterministic race, driven by a scripted bot: the same race the
// screenshots are taken from, so tyre %, drift score, speed and the rain
// countdown are consistent across shots (the round-1 shots were staged from
// separate states and their numbers contradicted each other).
//
// The race is run twice, both times from the same seed: pass 1 scans the whole
// race and records the best moments (peak drift in the Thorn Hairpin on lap 2,
// a nitrous-pad boost on a straight, the finish); pass 2 re-runs and stops
// exactly at the requested moment, leaving the live race object frozen there.
// The virtual clock starts at 0 and steps at a fixed 1/60 s — nothing here
// reads the wall clock, so the race is identical on every run, in Node and in
// the browser. Math.random is seeded for the run (particles, dust) and
// restored afterwards.

import { TRACK, pointAt, sectorAt } from './track.js';
import { makeRace, startCountdown, stepRace, TOTAL_LAPS, rainInSeconds } from './race.js';
import { aiInput } from './cars.js';

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DT = 1 / 60;
const STEP_MS = 1000 / 60;
const HAIRPIN = { from: 0.58, to: 0.74 };

function lapFraction(car) {
  return (((car.s % TRACK.length) + TRACK.length) % TRACK.length) / TRACK.length;
}

/** The scripted player: the AI line, nitrous on straights, and a forced hard
 * steer through the Thorn Hairpin on lap 2 so the slide is real, not posed. */
function botInput(race) {
  const p = race.player;
  const input = aiInput(p, p.totalS, DT);
  const ahead = pointAt(p.s + 150);
  const onStraight = Math.abs(ahead.curv) < 0.02;
  // Burn nitrous to accelerate — on straights, and out of corners while still
  // below race pace — so the car arrives at the boost pads already fast.
  input.nitroHeld = (onStraight || p.speed < 520) && p.nitro > 40;
  if (race.phase === 'racing' && p.lap === 2) {
    const f = lapFraction(p);
    if (f >= HAIRPIN.from && f < HAIRPIN.to && p.speed > 300) {
      input.steer = (input.steer >= 0 ? 1 : -1);
    }
  }
  return input;
}

/** Run the race once. onStep(race, t) runs after every step; stop(t) ends the
 * run early. Returns the race and the final virtual time. */
function runRace(onStep, stop) {
  const origRandom = Math.random;
  Math.random = mulberry32(20261203);
  try {
    const race = makeRace('kestrel');
    startCountdown(race, 0);
    let t = 0;
    const maxSteps = 60 * 120; // 2 minutes of race, far past the finish
    for (let i = 0; i < maxSteps; i++) {
      if (race.phase === 'racing' || race.phase === 'countdown') {
        stepRace(race, race.phase === 'racing' ? botInput(race) : { throttle: 0, brake: 0, steer: 0 }, DT, t);
      }
      if (onStep) onStep(race, t);
      if (stop && stop(race, t)) break;
      t += STEP_MS;
    }
    return { race, t };
  } finally {
    Math.random = origRandom;
  }
}

/** Pass 1: scan the whole race and record the best moment for each shot. */
export function scanBotRace() {
  const found = { drift: null, straight: null, finish: null };
  let bestChain = -1;
  let bestAnyDrift = null;
  let bestGap = -1;
  let bestGapDrift = null;
  let bestBoost = { speed: -1, t: null };
  const laps = [];
  let lastLap = 1;
  const { race, t } = runRace((r, nowMs) => {
    const p = r.player;
    if (p.lap !== lastLap) {
      laps.push({ lap: lastLap, ms: nowMs, tyre: Math.round(p.tyre), drift: Math.round(p.driftScore) });
      lastLap = p.lap;
    }
    if (r.phase === 'racing' && p.lap === 2 && sectorAt(p.s) === 'THORN HAIRPIN' && p.drifting) {
      // The field rubber-bands, so a rival is always 6–14 m behind in the
      // hairpin — no drift moment has clear air. Pick the moment with the
      // BIGGEST gap (and a real slide, chain >= 100): early in the drift,
      // the heading is barely rotated, so the chase cam still sits on the
      // racing line and the rival behind is out of frame instead of filling
      // it. Late in the drift the slide swings the camera off the line and
      // the rival next to it reads as a giant slab.
      const minGapM = Math.min(...r.cars.filter((c) => c !== p).map((c) => Math.abs(c.totalS - p.totalS) / 4));
      if (p.driftChain > bestChain) { bestChain = p.driftChain; bestAnyDrift = nowMs; }
      if (p.driftChain >= 100 && minGapM > bestGap) { bestGap = minGapM; bestGapDrift = nowMs; }
    }
    if (!found.finish && r.phase === 'finished') found.finish = nowMs;
    // Boost shot: the fastest moment on lap 2+ while the car is on a nitrous
    // pad or burning nitrous — the peak of the race's fastest straight.
    if (r.phase === 'racing' && p.lap >= 2 && (p.boosting || p.charging) && p.speed > bestBoost.speed) {
      bestBoost = { speed: p.speed, t: nowMs };
    }
  });
  const p = race.player;
  return {
    found: { ...found, drift: bestGapDrift ?? bestAnyDrift, straight: bestBoost.t },
    endMs: t,
    laps,
    finish: {
      phase: race.phase,
      playerLap: p.lap,
      playerFinished: p.finished,
      finishMs: p.finishMs,
      playerPosition: p.position,
      playerTyre: Math.round(p.tyre),
      playerNitro: Math.round(p.nitro),
      playerDrift: Math.round(p.driftScore),
      playerBestLap: p.bestLapMs,
      allFinished: race.cars.every((c) => c.finished),
      results: (race.results || []).map((row) => ({ name: row.name, position: row.position, totalMs: row.totalMs, bestLapMs: row.bestLapMs, driftScore: row.driftScore })),
      gaps: race.cars.map((c) => ({ name: c.spec.name, totalS: Math.round(c.totalS), position: c.position })),
      maxGapM: Math.max(...race.cars.map((c) => Math.abs(c.totalS - p.totalS))) / 4,
      nan: race.cars.some((c) => !Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(c.speed) || !Number.isFinite(c.totalS)),
    },
  };
}

/** Visible numbers for a shot's HUD, taken from the frozen race. */
export function shotReport(race, nowMs) {
  const p = race.player;
  let ahead = null;
  let aheadGap = Infinity;
  for (const car of race.cars) {
    if (car === p) continue;
    const gap = car.totalS - p.totalS;
    if (gap > 0 && gap < aheadGap) { ahead = car; aheadGap = gap; }
  }
  return {
    lap: Math.min(p.lap, TOTAL_LAPS),
    speedKmh: Math.round(p.speed * 0.42),
    tyre: Math.round(p.tyre),
    nitro: Math.round(p.nitro),
    drift: Math.round(p.driftScore),
    position: p.position,
    sector: sectorAt(p.s),
    weather: race.weather,
    rainIn: rainInSeconds(race, nowMs),
    bestLapMs: p.bestLapMs,
    drafting: p.drafting,
    draftGapM: Math.round(p.draftGapM),
    draftTarget: p.draftTarget ? p.draftTarget.spec.name : null,
    aheadName: ahead ? ahead.spec.name : null,
    aheadGapM: ahead ? Math.round(aheadGap / 4) : null,
    charging: p.charging,
    boosting: p.boosting,
    drifting: p.drifting,
  };
}

/**
 * Run the race and stop exactly at the requested shot's moment.
 * Returns { race, shotNowMs, report } — the live race object frozen there.
 * 'start' needs no race: the grid at the first red light.
 */
export function runBotRace(shotName) {
  if (shotName === 'start') {
    const race = makeRace('kestrel');
    startCountdown(race, 0);
    return { race, shotNowMs: 500, report: shotReport(race, 500) };
  }
  const scan = scanBotRace();
  const target = scan.found[shotName];
  if (target == null) {
    // Fallback: the finish is the only moment guaranteed to exist; a missing
    // drift/boost moment means the bot never did it — surface that, don't fake it.
    throw new Error(`botrace: no ${shotName} moment found in the scanned race`);
  }
  const { race } = runRace(null, (_r, t) => t >= target);
  // The race stopped at the first step at or after the target time.
  return { race, shotNowMs: target, report: shotReport(race, target) };
}
