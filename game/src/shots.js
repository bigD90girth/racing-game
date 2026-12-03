// Screenshot states: every shot is one moment of ONE deterministic race
// (botrace.js runs the same scripted race and stops at the moment), so the
// numbers agree across shots: tyre only falls, drift only rises, the rain
// countdown only shrinks. File order is race order:
//   1-start (grid, first red light) -> 2-boost (fastest straight, lap 2)
//   -> 3-drift (Thorn Hairpin slide, lap 2) -> 4-finish (results, in the rain).
// The race is frozen at the moment: main.js never steps it in shot mode, so
// nothing can move between setup and capture.

import { runBotRace } from './botrace.js';

/** Returns { race, shotNowMs } — the frozen race and its virtual clock. */
export function applyShot(race, name, nowMs) {
  void race;
  void nowMs;
  if (name === 'start' || name === 'straight' || name === 'drift' || name === 'finish') {
    return runBotRace(name);
  }
  // Unknown shot: the start grid.
  return runBotRace('start');
}

export const SHOT_NAMES = ['start', 'straight', 'drift', 'finish'];
