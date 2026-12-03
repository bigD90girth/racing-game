// Ember Coast Circuit: a closed-loop track defined by control points, sampled through a
// Catmull-Rom spline. Every sample carries its position, tangent, curvature and arc
// length, so physics, AI, laps and the minimap all read the same road.

export const TRACK_HALF_WIDTH = 56;

// Control points of the loop, in world units. The loop runs clockwise: a long start
// straight along the south edge, a fast right-hander into the S-curves, the Salt Bridge
// along the north lake, the Thorn Hairpin on the west side, and the Gull Tunnel climb
// back to the straight.
const CONTROL = [
  [420, 1420], [900, 1460], [1400, 1410], [1800, 1260], [2010, 960],
  [1920, 620], [2030, 360], [1720, 220], [1220, 200], [820, 250],
  [520, 300], [430, 520], [700, 660], [520, 900], [380, 1060], [330, 1240],
];

// Named sectors, as fractions of total lap length. The HUD shows the sector the
// player is in; the names are what makes the circuit memorable.
const SECTORS = [
  { from: 0.00, to: 0.20, name: 'EMBER STRAIGHT' },
  { from: 0.20, to: 0.38, name: 'S-CURVES' },
  { from: 0.38, to: 0.58, name: 'SALT BRIDGE' },
  { from: 0.58, to: 0.74, name: 'THORN HAIRPIN' },
  { from: 0.74, to: 0.88, name: 'GULL TUNNEL' },
  { from: 0.88, to: 1.00, name: 'EMBER STRAIGHT' },
];

// Boost pads: arc-length fractions where a cyan pad sits on the racing line.
const BOOST_FRACTIONS = [0.10, 0.47];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildSamples() {
  const pts = [];
  const n = CONTROL.length;
  const per = 24;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let k = 0; k < per; k++) pts.push(catmullRom(p0, p1, p2, p3, k / per));
  }
  // Arc length + tangent + curvature per sample.
  let s = 0;
  const samples = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const seg = Math.hypot(dx, dy);
    const out = { x: p[0], y: p[1], angle: Math.atan2(dy, dx), s, curv: 0 };
    s += seg;
    return out;
  });
  const length = s;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[(i - 1 + samples.length) % samples.length].angle;
    const b = samples[(i + 1) % samples.length].angle;
    let d = b - a;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    samples[i].curv = d;
  }
  return { samples, length };
}

const { samples, length } = buildSamples();

export const TRACK = {
  samples,
  length,
  halfWidth: TRACK_HALF_WIDTH,
  // World bounds, for the background painter.
  minX: 180, minY: 60, maxX: 2180, maxY: 1620,
  boostPads: BOOST_FRACTIONS.map((f) => ({ s: f * length, len: 130 })),
  // The tunnel is a rock arch the road passes under on the west climb.
  tunnelS: 0.81 * length,
  // The bridge stretch crosses the north lake.
  bridgeFrom: 0.40 * length,
  bridgeTo: 0.56 * length,
};

/** Sample at arc length s (wraps). Samples are NOT evenly spaced in arc length
 * (the control points are uneven), so this binary-searches the samples' true
 * arc-length field instead of assuming a linear index — otherwise a placed car
 * lands hundreds of units from its claimed s. */
export function pointAt(s) {
  const n = samples.length;
  const wrapped = ((s % length) + length) % length;
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= wrapped) lo = mid; else hi = mid - 1;
  }
  const i0 = lo;
  const i1 = (i0 + 1) % n;
  const a = samples[i0];
  const b = samples[i1];
  const segLen = (i1 === 0 ? length - a.s : b.s - a.s) || 1;
  const f = Math.max(0, Math.min(1, (wrapped - a.s) / segLen));
  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    angle: a.angle + (angleDiff(b.angle, a.angle)) * f,
    curv: a.curv + (b.curv - a.curv) * f,
    s: wrapped,
    index: i0,
  };
}

export function angleDiff(b, a) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/**
 * Nearest centreline sample to (x, y), searching around a hint index so the call
 * stays cheap during a race. Returns arc length, lateral offset (positive = left of
 * the driving direction) and the sample index.
 */
export function nearestOnTrack(x, y, hint) {
  const n = samples.length;
  const span = 40;
  if (!Number.isFinite(hint)) hint = 0;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { s: 0, lateral: 0, index: hint, dist: Infinity };
  let best = -1;
  let bestD2 = Infinity;
  for (let k = -span; k <= span; k++) {
    const i = (((hint + k) % n) + n) % n;
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; best = i; }
  }
  if (best < 0) best = 0;
  const p = samples[best];
  const q = samples[(best + 1) % n];
  const tx = q.x - p.x;
  const ty = q.y - p.y;
  const tl = Math.hypot(tx, ty) || 1;
  const rx = x - p.x;
  const ry = y - p.y;
  const along = (rx * tx + ry * ty) / tl;
  const lateral = (rx * (-ty) + ry * tx) / tl;
  const s = p.s + Math.max(0, Math.min(along, tl));
  return { s: ((s % length) + length) % length, lateral, index: best, dist: Math.sqrt(bestD2) };
}

export function sectorAt(s) {
  const f = (((s % length) + length) % length) / length;
  for (const sec of SECTORS) if (f >= sec.from && f < sec.to) return sec.name;
  return 'EMBER STRAIGHT';
}

/** Target speed (world units/s) for a corner of this curvature: tight bends pay for braking early. */
export function cornerSpeed(curv) {
  const c = Math.abs(curv);
  if (c < 0.02) return 620;
  if (c < 0.05) return 520;
  if (c < 0.09) return 400;
  if (c < 0.14) return 300;
  return 220;
}
