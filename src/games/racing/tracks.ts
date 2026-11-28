/**
 * Race tracks: each is a closed centre line, defined either by a parametric
 * curve or by control points (smoothed with a Catmull-Rom spline).
 * `buildTrack` turns one into evenly spaced samples in screen pixels.
 */

type Pt = [number, number];

/** Where the race is: sets the scenery, colours and (on snow) the grip. */
export type RaceTheme = "grass" | "city" | "snow" | "desert";

export interface TrackDef {
  id: string;
  name: string;
  /** Closed curve for t in [0, 2π). Any scale; it is normalised later. */
  curve: (t: number) => Pt;
  /** Extra smoothing passes (rounds off cusps such as the heart's tip). */
  smooth?: number;
  theme?: RaceTheme;
  /** Covered stretches (through a hill, under buildings): [from, to] as fractions of the curve, 0–1. */
  tunnels?: [number, number][];
  /** Where the road crosses itself, one branch dives under in a tunnel (instead of going over a bridge). */
  under?: boolean;
}

const { sin, cos, PI, sign, abs, pow } = Math;

/** Closed Catmull-Rom spline through control points, as a curve in t ∈ [0, 2π). */
function spline(points: Pt[]): (t: number) => Pt {
  const n = points.length;
  return (t) => {
    const u = ((t / (2 * PI)) * n) % n;
    const i = Math.floor(u);
    const f = u - i;
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    const cr = (a: number, b: number, c: number, d: number) =>
      0.5 * (2 * b + (-a + c) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f * f * f);
    return [cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])];
  };
}

const polar = (r: (t: number) => number) => (t: number): Pt => [r(t) * cos(t), r(t) * sin(t)];

/**
 * Straights joined by rounded corners (radius `r`, same units as the
 * points): street circuits, hairpins and the like. Parametrised by distance
 * along the path, so samples come out evenly spaced.
 */
function rounded(points: Pt[], r: number): (t: number) => Pt {
  const n = points.length;
  const path: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const l1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const l2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const d1: Pt = [(p1[0] - p0[0]) / l1, (p1[1] - p0[1]) / l1];
    const d2: Pt = [(p2[0] - p1[0]) / l2, (p2[1] - p1[1]) / l2];
    const turn = Math.acos(Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1])));
    const tl = Math.min(r * Math.tan(turn / 2), l1 * 0.48, l2 * 0.48);
    const a: Pt = [p1[0] - d1[0] * tl, p1[1] - d1[1] * tl];
    if (turn < 1e-3) {
      path.push(p1);
      continue;
    }
    // A true circular arc from where the corner starts to where it ends.
    const rr = tl / Math.tan(turn / 2);
    const side = d1[0] * d2[1] - d1[1] * d2[0] > 0 ? 1 : -1;
    const cx = a[0] - d1[1] * side * rr;
    const cy = a[1] + d1[0] * side * rr;
    const a0 = Math.atan2(a[1] - cy, a[0] - cx);
    for (let k = 0; k <= 16; k++) {
      const ang = a0 + side * turn * (k / 16);
      path.push([cx + rr * Math.cos(ang), cy + rr * Math.sin(ang)]);
    }
  }
  const m = path.length;
  const cum = [0];
  for (let i = 1; i <= m; i++) {
    const p = path[i % m];
    const q = path[i - 1];
    cum.push(cum[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1]));
  }
  const total = cum[m];
  return (t) => {
    const d = (((t / (2 * PI)) % 1) + 1) % 1 * total;
    let lo = 0;
    let hi = m;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= d) lo = mid;
      else hi = mid;
    }
    const f = (d - cum[lo]) / (cum[lo + 1] - cum[lo] || 1);
    const p = path[lo];
    const q = path[(lo + 1) % m];
    return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
  };
}

export const TRACKS: TrackDef[] = [
  { id: "oval", name: "Oval", curve: (t) => [cos(t), 0.72 * sin(t)] },
  {
    id: "block",
    name: "Block",
    // Superellipse: a square with rounded corners.
    curve: (t) => [sign(cos(t)) * pow(abs(cos(t)), 0.45), sign(sin(t)) * pow(abs(sin(t)), 0.45)],
    smooth: 2,
  },
  { id: "tri", name: "Tri-Oval", curve: polar((t) => 0.78 + 0.16 * cos(3 * t)) },
  { id: "clover", name: "Clover", curve: polar((t) => 0.72 + 0.2 * cos(4 * t)), smooth: 1 },
  { id: "star", name: "Star", curve: polar((t) => 0.74 + 0.15 * cos(5 * t)), smooth: 1 },
  {
    id: "peanut",
    name: "Peanut",
    curve: (t) => [0.62 * sin(t) * (0.45 + 0.75 * cos(t) ** 2), cos(t)],
  },
  { id: "eight", name: "Figure 8", curve: (t) => [1.25 * sin(t) * cos(t), sin(t)] },
  {
    id: "overpass",
    name: "Overpass",
    // A lopsided figure 8: big sweeping loop, tight little one, one bridge.
    curve: spline([
      [0.2, 0.9],
      [0.6, 0.92],
      [0.85, 0.8],
      [0.8, 0.6],
      [0.55, 0.5],
      [0.35, 0.35],
      [0.3, 0.15],
      [0.55, 0.08],
      [0.75, 0.2],
      [0.7, 0.38],
      [0.5, 0.5],
      [0.25, 0.62],
      [0.1, 0.75],
    ]),
    smooth: 2,
  },
  {
    id: "pretzel",
    name: "Pretzel",
    // Trefoil knot: three crossings, three bridges.
    curve: (t) => [sin(t) + 2 * sin(2 * t), cos(t) - 2 * cos(2 * t)],
  },
  { id: "wavy", name: "Wavy", curve: (t) => [cos(t) + 0.05 * cos(5 * t), 0.85 * sin(t) + 0.07 * sin(4 * t)], smooth: 2 },
  {
    id: "heart",
    name: "Heart",
    curve: spline([
      [0.5, 0.25], // the dip at the top
      [0.67, 0.12],
      [0.83, 0.1],
      [0.96, 0.27],
      [0.92, 0.5],
      [0.73, 0.72],
      [0.5, 0.92], // the point at the bottom
      [0.27, 0.72],
      [0.08, 0.5],
      [0.04, 0.27],
      [0.17, 0.1],
      [0.33, 0.12],
    ]),
    smooth: 7,
  },
  {
    id: "switchback",
    name: "Switchback",
    curve: spline([
      [0.12, 0.12],
      [0.5, 0.08],
      [0.88, 0.12],
      [0.9, 0.42],
      [0.62, 0.43],
      [0.34, 0.48],
      [0.38, 0.67],
      [0.75, 0.66],
      [0.9, 0.72],
      [0.85, 0.9],
      [0.5, 0.93],
      [0.12, 0.88],
      [0.1, 0.5],
    ]),
    smooth: 2,
  },
  {
    id: "streets",
    name: "City Streets",
    theme: "city",
    // Right-angle corners round the blocks, with a chicane on the back straight.
    curve: rounded(
      [
        [0.1, 0.1],
        [0.62, 0.1],
        [0.62, 0.3],
        [0.9, 0.3],
        [0.9, 0.5],
        [0.74, 0.62],
        [0.9, 0.76],
        [0.9, 0.9],
        [0.38, 0.9],
        [0.38, 0.66],
        [0.1, 0.66],
      ],
      0.1,
    ),
  },
  {
    id: "snail",
    name: "Snail",
    // A square spiral in, then straight back out over a bridge.
    curve: rounded(
      [
        [0.3, 0.08],
        [0.92, 0.08],
        [0.92, 0.92],
        [0.08, 0.92],
        [0.08, 0.3],
        [0.7, 0.3],
        [0.7, 0.7],
        [0.3, 0.7],
      ],
      0.1,
    ),
  },
  {
    id: "hairpins",
    name: "Hairpins",
    // Back and forth down the hill: three tight hairpins and a fast return.
    curve: rounded(
      [
        [0.08, 0.08],
        [0.92, 0.08],
        [0.92, 0.28],
        [0.3, 0.28],
        [0.3, 0.48],
        [0.92, 0.48],
        [0.92, 0.68],
        [0.3, 0.68],
        [0.3, 0.92],
        [0.08, 0.92],
      ],
      0.09,
    ),
  },
  {
    id: "lightning",
    name: "Lightning",
    // A lightning bolt: long diagonal blasts and needle-sharp tips.
    curve: rounded(
      [
        [0.25, 0.05],
        [0.85, 0.05],
        [0.6, 0.38],
        [0.9, 0.38],
        [0.42, 0.95],
        [0.5, 0.58],
        [0.1, 0.58],
      ],
      0.13,
    ),
  },
  {
    id: "grandprix",
    name: "Grand Prix",
    // A bit of everything: a long straight, a hairpin, esses, a fast sweeper.
    curve: spline([
      [0.1, 0.15],
      [0.5, 0.1],
      [0.85, 0.12],
      [0.92, 0.25],
      [0.78, 0.32],
      [0.55, 0.3],
      [0.48, 0.42],
      [0.65, 0.5],
      [0.88, 0.55],
      [0.9, 0.78],
      [0.75, 0.9],
      [0.5, 0.82],
      [0.3, 0.9],
      [0.1, 0.84],
      [0.14, 0.66],
      [0.08, 0.45],
    ]),
    smooth: 1,
  },
  {
    id: "loop",
    name: "Loop-the-Loop",
    // The road curls back inside itself and crosses over on a bridge.
    curve: polar((t) => 0.45 + 0.85 * cos(t)),
    smooth: 1,
  },
  {
    id: "downtown",
    name: "Downtown",
    theme: "city",
    // Round the blocks, over a flyover, and through an underpass beneath the towers.
    curve: rounded(
      [
        [0.08, 0.08],
        [0.7, 0.08],
        [0.7, 0.68],
        [0.3, 0.68],
        [0.3, 0.3],
        [0.92, 0.3],
        [0.92, 0.92],
        [0.08, 0.92],
      ],
      0.1,
    ),
    tunnels: [[0.7, 0.8]],
  },
  {
    id: "mountain",
    name: "Mountain Pass",
    theme: "snow",
    // Hairpins down the slope, then back up through a tunnel in the mountain.
    curve: rounded(
      [
        [0.08, 0.08],
        [0.92, 0.08],
        [0.92, 0.3],
        [0.35, 0.3],
        [0.35, 0.52],
        [0.92, 0.52],
        [0.92, 0.92],
        [0.08, 0.92],
      ],
      0.1,
    ),
    tunnels: [[0.82, 0.95]],
  },
  {
    id: "frozen",
    name: "Frozen Lake",
    theme: "snow",
    // A figure 8 on the ice: the crossing dives under in a tunnel.
    curve: (t) => [sin(t), 0.62 * sin(2 * t)],
    under: true,
  },
  {
    id: "canyon",
    name: "Canyon Run",
    theme: "desert",
    // Through the canyon: one tunnel under the road, another through a mesa.
    curve: spline([
      [0.1, 0.3],
      [0.22, 0.12],
      [0.5, 0.08],
      [0.9, 0.2],
      [0.88, 0.5],
      [0.5, 0.6],
      [0.18, 0.72],
      [0.22, 0.92],
      [0.6, 0.94],
      [0.85, 0.78],
      [0.62, 0.45],
      [0.3, 0.38],
    ]),
    smooth: 2,
    under: true,
    tunnels: [[0.1, 0.18]],
  },
  {
    id: "oasis",
    name: "Oasis",
    theme: "desert",
    // Sweeping round the oasis, with a tunnel through the big dune.
    curve: spline([
      [0.1, 0.3],
      [0.3, 0.1],
      [0.6, 0.15],
      [0.9, 0.1],
      [0.88, 0.4],
      [0.8, 0.57],
      [0.9, 0.72],
      [0.75, 0.92],
      [0.4, 0.85],
      [0.15, 0.92],
      [0.08, 0.6],
    ]),
    smooth: 2,
    tunnels: [[0.55, 0.68]],
  },
  {
    id: "underpass",
    name: "Underpass",
    // A lopsided figure 8 where the crossing goes underground.
    curve: spline([
      [0.8, 0.9],
      [0.4, 0.92],
      [0.15, 0.8],
      [0.2, 0.6],
      [0.45, 0.5],
      [0.65, 0.35],
      [0.7, 0.15],
      [0.45, 0.08],
      [0.25, 0.2],
      [0.3, 0.38],
      [0.5, 0.5],
      [0.75, 0.62],
      [0.9, 0.75],
    ]),
    smooth: 2,
    under: true,
    tunnels: [[0.0, 0.06]],
  },
];

/**
 * The track's shape normalised to fit [0,1]², aspect kept. Always sampled at
 * the same resolution so smoothing looks identical in thumbnails and races.
 */
export function normalizedShape(def: TrackDef): Pt[] {
  const samples = 240;
  let pts: Pt[] = [];
  for (let i = 0; i < samples; i++) pts.push(def.curve((i / samples) * 2 * PI));
  for (let k = 0; k < (def.smooth ?? 0); k++) {
    pts = pts.map((p, i) => {
      const a = pts[(i - 1 + samples) % samples];
      const b = pts[(i + 1) % samples];
      return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
    });
  }
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY);
  const offX = (1 - (Math.max(...xs) - minX) / span) / 2;
  const offY = (1 - (Math.max(...ys) - minY) / span) / 2;
  return pts.map(([x, y]) => [offX + (x - minX) / span, offY + (y - minY) / span]);
}

export interface Track {
  /** Evenly spaced centre-line samples (screen px), closed loop. */
  x: number[];
  y: number[];
  /** Unit direction of travel at each sample. */
  dx: number[];
  dy: number[];
  /** Spacing between samples (px) and total length. */
  step: number;
  length: number;
  /** Road width (px). */
  width: number;
  /** A clear patch of grass away from the road (for the start lights). */
  infield: { x: number; y: number };
  /**
   * Height of the road at each sample: 0 ground, up to 1 on a bridge, down
   * to -1 in a tunnel. Where the road crosses itself one branch rises over
   * the other on a bridge (or dives under it in a tunnel).
   */
  elev: number[];
  /** Sample ranges [from, to] (inclusive, may wrap) that are raised. */
  bridges: { from: number; to: number }[];
  /** Sample ranges (inclusive, may wrap) that go underground, ramps included. */
  tunnels: { from: number; to: number }[];
  theme: RaceTheme;
}

const SAMPLES = 420;

/**
 * Place a track inside `area` (screen px), leaving room for the road edges,
 * resample it evenly, and start it on its straightest stretch.
 */
export function buildTrack(
  def: TrackDef,
  area: { x: number; y: number; w: number; h: number },
  width: number,
): Track {
  const shape = normalizedShape(def);
  const pad = width * 0.9;
  const size = Math.min(area.w - 2 * pad, area.h - 2 * pad);
  const ox = area.x + (area.w - size) / 2;
  const oy = area.y + (area.h - size) / 2;
  const px = shape.map((p) => ox + p[0] * size);
  const py = shape.map((p) => oy + p[1] * size);

  // Even spacing by arc length.
  const n = px.length;
  const cum = [0];
  for (let i = 1; i <= n; i++) {
    cum.push(cum[i - 1] + Math.hypot(px[i % n] - px[i - 1], py[i % n] - py[i - 1]));
  }
  const length = cum[n];
  const step = length / SAMPLES;
  let x: number[] = [];
  let y: number[] = [];
  /** Where each sample was on the original curve (0–1), for placing tunnels. */
  let u: number[] = [];
  let j = 0;
  for (let k = 0; k < SAMPLES; k++) {
    const d = k * step;
    while (cum[j + 1] < d) j++;
    const f = (d - cum[j]) / (cum[j + 1] - cum[j] || 1);
    x.push(px[j] + (px[(j + 1) % n] - px[j]) * f);
    y.push(py[j] + (py[(j + 1) % n] - py[j]) * f);
    u.push((j + f) / n);
  }

  // Start/finish on the straightest bit (least turning over the next
  // stretch) that no other part of the track comes near — not on the
  // figure-8 crossing, for instance.
  const heading = (i: number) =>
    Math.atan2(y[(i + 1) % SAMPLES] - y[i], x[(i + 1) % SAMPLES] - x[i]);
  // (Far enough that a bridge's ramps don't reach the starting grid either.)
  const clearOfOtherParts = (i: number, gap: number) => {
    for (let j = 0; j < SAMPLES; j++) {
      const arc = Math.min(Math.abs(i - j), SAMPLES - Math.abs(i - j)) * step;
      if (arc > width * 4 && Math.hypot(x[i] - x[j], y[i] - y[j]) < width * gap) return false;
    }
    return true;
  };
  let best = 0;
  let bestTurn = Infinity;
  for (const gap of [3.4, 2.5, 0]) {
    for (let i = 0; i < SAMPLES; i++) {
      if (gap > 0 && !clearOfOtherParts(i, gap)) continue;
      let turn = 0;
      for (let k = -12; k < 12; k++) {
        const a = (i + k + SAMPLES) % SAMPLES;
        let d = heading((a + 1) % SAMPLES) - heading(a);
        d = Math.atan2(Math.sin(d), Math.cos(d));
        turn += Math.abs(d);
      }
      if (turn < bestTurn) {
        bestTurn = turn;
        best = i;
      }
    }
    if (bestTurn < Infinity) break;
  }
  x = [...x.slice(best), ...x.slice(0, best)];
  y = [...y.slice(best), ...y.slice(0, best)];
  u = [...u.slice(best), ...u.slice(0, best)];

  const dx: number[] = [];
  const dy: number[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const a = (i - 1 + SAMPLES) % SAMPLES;
    const b = (i + 1) % SAMPLES;
    const l = Math.hypot(x[b] - x[a], y[b] - y[a]) || 1;
    dx.push((x[b] - x[a]) / l);
    dy.push((y[b] - y[a]) / l);
  }
  const { elev, bridges, tunnels } = bridgesFor(x, y, step, width, def.under ?? false);
  // Covered stretches: dip down a ramp, along underground, and back up.
  const ramp = Math.ceil((width * 1.4) / step);
  const nearStart = (i: number) => i < Math.ceil((width * 4) / step) || i > SAMPLES - ramp - 2;
  for (const [a, b] of def.tunnels ?? []) {
    const inside = u.map((v, i) => !nearStart(i) && (a <= b ? v >= a && v <= b : v >= a || v <= b));
    const first = inside.indexOf(true);
    const last = inside.lastIndexOf(true);
    if (first < 0) continue;
    for (let i = first - ramp; i <= last + ramp; i++) {
      const k = (i + SAMPLES) % SAMPLES;
      const out = i < first ? first - i : i > last ? i - last : 0;
      const depth = out === 0 ? 1 : 1 - smooth(out / ramp);
      elev[k] = Math.min(elev[k], -depth);
    }
    tunnels.push({ from: (first - ramp + SAMPLES) % SAMPLES, to: (last + ramp) % SAMPLES });
  }
  return {
    x,
    y,
    dx,
    dy,
    step,
    length,
    width,
    infield: emptiestSpot(x, y, area),
    elev,
    bridges,
    tunnels,
    theme: def.theme ?? "grass",
  };
}

/**
 * Find where the road crosses itself and lift one branch over the other:
 * flat on top across the crossing, with a ramp up and down either side.
 * With `under`, the other branch dives into a tunnel instead.
 */
function bridgesFor(x: number[], y: number[], step: number, width: number, under: boolean) {
  const n = x.length;
  const arc = (i: number, j: number) => Math.min(Math.abs(i - j), n - Math.abs(i - j)) * step;
  const cross = (i: number, j: number) => {
    const [px, py, qx, qy] = [x[i], y[i], x[(i + 1) % n], y[(i + 1) % n]];
    const [rx, ry, sx, sy] = [x[j], y[j], x[(j + 1) % n], y[(j + 1) % n]];
    const d = (qx - px) * (sy - ry) - (qy - py) * (sx - rx);
    if (Math.abs(d) < 1e-9) return false;
    const t = ((rx - px) * (sy - ry) - (ry - py) * (sx - rx)) / d;
    const u = ((rx - px) * (qy - py) - (ry - py) * (qx - px)) / d;
    return t >= 0 && t < 1 && u >= 0 && u < 1;
  };
  const crossings: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (arc(i, j) < width * 3 || !cross(i, j)) continue;
      if (crossings.some(([a, b]) => arc(a, i) < width * 2 && arc(b, j) < width * 2)) continue;
      crossings.push([i, j]);
    }
  }
  const flat = Math.ceil((width * 1.0) / step);
  const ramp = Math.ceil((width * 1.8) / step);
  const reach = flat + ramp;
  const elev = new Array<number>(n).fill(0);
  const bridges: { from: number; to: number }[] = [];
  const tunnels: { from: number; to: number }[] = [];
  const passes = crossings.flat();
  for (const [i, j] of crossings) {
    // Move whichever branch keeps its ramps clear of every other crossing.
    const clear = (c: number) => passes.every((p) => p === i || p === j || arc(c, p) > reach * step);
    const top = clear(j) || !clear(i) ? j : i;
    const sign = under ? -1 : 1;
    for (let k = -reach; k <= reach; k++) {
      const idx = (top + k + n) % n;
      const off = Math.abs(k);
      const h = off <= flat ? 1 : 1 - smooth((off - flat) / ramp);
      elev[idx] = under ? Math.min(elev[idx], -h) : Math.max(elev[idx], h);
    }
    (sign > 0 ? bridges : tunnels).push({ from: (top - reach + n) % n, to: (top + reach) % n });
  }
  return { elev, bridges, tunnels };
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** The point in the area farthest from any road: where the start lights go. */
function emptiestSpot(x: number[], y: number[], area: { x: number; y: number; w: number; h: number }) {
  let best = { x: area.x + area.w / 2, y: area.y + area.h / 2 };
  let bestD = -1;
  const grid = 24;
  for (let gx = 1; gx < grid; gx++) {
    for (let gy = 1; gy < grid; gy++) {
      const px = area.x + (area.w * gx) / grid;
      const py = area.y + (area.h * gy) / grid;
      let d = Math.min(px - area.x, area.x + area.w - px, py - area.y, area.y + area.h - py);
      for (let i = 0; i < x.length; i += 3) d = Math.min(d, Math.hypot(x[i] - px, y[i] - py));
      if (d > bestD) {
        bestD = d;
        best = { x: px, y: py };
      }
    }
  }
  return best;
}
