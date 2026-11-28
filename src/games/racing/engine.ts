/**
 * Mini Racers — pure game logic (no React, no DOM).
 *
 * Two cars race laps around a top-down circuit in the middle of the screen.
 * Each player has a steering wheel and a single throttle/brake lever (up for
 * gas, down for brake, held down once stopped to reverse) in their own
 * control zone at their end.
 */

import { buildTrack, TRACKS, type Track } from "./tracks";

export interface RaceConfig {
  trackId: string;
  laps: number;
  /** Item boxes on the track (oil, nitro, rockets, shields). */
  items: boolean;
  /** Padded bumpers along both edges keep the cars on the road. */
  barriers: boolean;
}

export type ItemKind = "oil" | "nitro" | "rocket" | "shield";

export const DRIVERS = [
  { name: "Red", color: "#ff4d6d" }, // bottom of the screen
  { name: "Blue", color: "#3d9bff" }, // top, rotated 180°
];

export interface Controls {
  /** Wheel rotation in radians (+ = clockwise = turn right). */
  wheel: number;
  wheelHeld: boolean;
  /**
   * The throttle/brake lever, -1 … 1: positive is gas, negative is brake
   * (and, once stopped, reverse). 0 = coasting.
   */
  pedal: number;
  /** Set by a tap on the item button; the engine uses it up. */
  useItem: boolean;
}

export interface Car {
  index: number;
  name: string;
  color: string;
  x: number;
  y: number;
  heading: number;
  /** Signed speed along the heading (px/s); negative = reversing. */
  speed: number;
  /** Nearest centre-line sample (tracked locally, so crossings don't confuse it). */
  idx: number;
  /** Distance driven along the track, unwrapped (negative before the line). */
  progress: number;
  /** Seconds spent going backwards; shows "Wrong way" after a moment. */
  backwards: number;
  offTrack: boolean;
  finished: boolean;
  /** Race time when each lap was completed. */
  lapTimes: number[];
  /** Item held, if any, and how long its "slot machine" still spins. */
  item: ItemKind | null;
  rolling: number;
  /** Seconds left spinning out (hit oil or a rocket); no control meanwhile. */
  spin: number;
  /** Direction it keeps sliding in while it spins. */
  slide?: number;
  /** Direction it's actually travelling (lags behind where it points on snow). */
  drift?: number;
  /** Seconds of nitro left. */
  boost: number;
  /** Seconds of shield left. */
  shield: number;
  /** The lap just finished, shown for a moment: its time and if it's a best. */
  lapFlash: { time: number; best: boolean; age: number } | null;
}

export interface ItemBox {
  /** Track sample and sideways offset (× road width). */
  idx: number;
  off: number;
  /** Seconds until it reappears after being taken (0 = there). */
  respawn: number;
}

export interface Oil {
  x: number;
  y: number;
  idx: number;
  owner: number;
  age: number;
}

export interface Rocket {
  /** Position along the centre line in samples (fractional). */
  pos: number;
  owner: number;
  age: number;
  x: number;
  y: number;
  heading: number;
}

export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  color: string;
}

export interface Dust {
  x: number;
  y: number;
  age: number;
}

export type RaceEvent =
  | { type: "count" }
  | { type: "go" }
  | { type: "lap"; car: number; final: boolean }
  | { type: "bump"; power: number }
  | { type: "wall" }
  | { type: "barrier"; power: number }
  | { type: "finish"; car: number }
  | { type: "item" }
  | { type: "oil" }
  | { type: "nitro" }
  | { type: "rocket" }
  | { type: "shield" }
  | { type: "spin" }
  | { type: "blast" }
  | { type: "blocked" };

export interface RaceState {
  w: number;
  h: number;
  config: RaceConfig;
  track: Track;
  cars: [Car, Car];
  controls: [Controls, Controls];
  phase: "countdown" | "race" | "over";
  /** Seconds left before the lights go green. */
  countdown: number;
  /** Seconds since the start. */
  time: number;
  winner: number | null;
  dust: Dust[];
  /** Seconds until another bump can slow the cars (one knock per contact). */
  bumpCooldown: number;
  boxes: ItemBox[];
  oils: Oil[];
  rockets: Rocket[];
  sparks: Spark[];
  events: RaceEvent[];
}

/* ------------------------------------------------------------------ */
/* Tuning (speeds scale with the track area, `scale`)                  */
/* ------------------------------------------------------------------ */

const COUNTDOWN = 3.2;
/** Top speed on tarmac (× scale per second). */
const TOP_SPEED = 0.5;
/** How quickly speed approaches its target (1/s). */
const RESPONSE = 1.5;
const BRAKE = 1.7; // × top speed per second
const REVERSE_TOP = 0.3; // × top speed
/** Brake beyond this (0–1) reverses once stopped; less just holds the car. */
const REVERSE_FROM = 0.3;
/** Grass multiplies drag, so top speed there is roughly a third. */
const GRASS_DRAG = 3;
const COAST_DRAG = 0.6;
/** Max turning rate (rad/s), reached from this fraction of top speed. */
const TURN_RATE = 5.2;
const TURN_FULL_AT = 0.15;
/** Full lock is a quarter turn of the wheel either way. */
export const WHEEL_MAX = (90 * Math.PI) / 180;
const WHEEL_RETURN = 9; // 1/s spring back when let go
/** How quickly the car's travel catches up with where it points on snow (1/s). */
const SNOW_GRIP = 5;
/** Local search window (samples) for tracking where a car is on the track. */
const TRACK_WINDOW = 14;

const BOX_RESPAWN = 3;
const ITEM_ROLL = 0.8;
const SPIN_TIME = 1.1;
const NITRO_TIME = 1.6;
const NITRO_SPEED = 1.45; // × top speed
const SHIELD_TIME = 6;
const ROCKET_SPEED = 1.8; // × top speed
const ROCKET_LIFE = 3.5;
const OIL_LIFE = 25;
const MAX_OILS = 6;

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

/** Height of each player's control zone. */
export const zoneHeight = (s: { h: number }) => s.h * 0.25;

/** Where the circuit is drawn: the band between the two control zones. */
export function trackArea(s: { w: number; h: number }) {
  const z = zoneHeight(s);
  return { x: 0, y: z, w: s.w, h: s.h - 2 * z };
}

const scaleOf = (s: { w: number; h: number }) => {
  const a = trackArea(s);
  return Math.min(a.w, a.h);
};
export const roadWidth = (s: { w: number; h: number }) => scaleOf(s) * 0.115;
/** Kerb width beside the road, as a share of the road width. */
export const KERB = 0.16;
/** Bumpers stand just beyond the kerb: distance of their middle from the centre line (× road width). */
export const BARRIER_AT = 0.5 + KERB + 0.05;
/** Cars keep their size; the wide road leaves room to overtake. */
export const carLength = (s: { w: number; h: number }) => scaleOf(s) * 0.0437;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Controls in a player's own zone coordinates: x to their right, y from the
 * track edge towards them. Converted to screen coordinates by `toScreen`.
 */
function zoneLayout(s: { w: number; h: number }) {
  const z = zoneHeight(s);
  const r = Math.min(z * 0.38, s.w * 0.21);
  const pw = s.w * 0.28;
  const ph = z * 0.78;
  return {
    wheel: { x: s.w * 0.25, y: z * 0.58, r },
    lever: { x: s.w * 0.66, y: z * 0.16, w: pw, h: ph },
    item: { x: s.w * 0.545, y: z * 0.45, r: Math.min(s.w * 0.065, z * 0.16) },
  };
}

function toScreen(s: { w: number; h: number }, player: number, x: number, y: number) {
  const z = zoneHeight(s);
  return player === 0 ? { x, y: s.h - z + y } : { x: s.w - x, y: z - y };
}

function rectToScreen(s: { w: number; h: number }, player: number, r: Rect): Rect {
  const z = zoneHeight(s);
  return player === 0
    ? { x: r.x, y: s.h - z + r.y, w: r.w, h: r.h }
    : { x: s.w - r.x - r.w, y: z - r.y - r.h, w: r.w, h: r.h };
}

/** Screen positions of one player's wheel and pedals. */
export function controlsFor(s: { w: number; h: number }, player: number) {
  const l = zoneLayout(s);
  const c = toScreen(s, player, l.wheel.x, l.wheel.y);
  return {
    wheel: { x: c.x, y: c.y, r: l.wheel.r },
    lever: rectToScreen(s, player, l.lever),
    item: { ...toScreen(s, player, l.item.x, l.item.y), r: l.item.r },
  };
}

/* ------------------------------------------------------------------ */
/* Lifecycle                                                           */
/* ------------------------------------------------------------------ */

export function createRace(config: RaceConfig, w: number, h: number): RaceState {
  const def = TRACKS.find((t) => t.id === config.trackId) ?? TRACKS[0];
  const dims = { w, h };
  const track = buildTrack(def, trackArea(dims), roadWidth(dims));
  const s: RaceState = {
    w,
    h,
    config,
    track,
    cars: [newCar(0), newCar(1)],
    controls: [newControls(), newControls()],
    phase: "countdown",
    countdown: COUNTDOWN,
    time: 0,
    winner: null,
    dust: [],
    bumpCooldown: 0,
    boxes: config.items ? placeBoxes(track) : [],
    oils: [],
    rockets: [],
    sparks: [],
    events: [{ type: "count" }],
  };
  placeOnGrid(s);
  return s;
}

/**
 * Two rows of item boxes, a third and two thirds of the way round, each
 * on a stretch clear of crossings so nobody grabs one from a bridge above.
 */
function placeBoxes(t: Track): ItemBox[] {
  const n = t.x.length;
  const boxes: ItemBox[] = [];
  for (const f of [0.34, 0.68]) {
    let idx = Math.round(n * f);
    for (let k = 0; k < n / 4; k++) {
      const c = (Math.round(n * f) + (k % 2 ? 1 : -1) * Math.ceil(k / 2) + n) % n;
      if (t.elev[c] === 0 && t.elev.every((e, j) => e === 0 || Math.hypot(t.x[j] - t.x[c], t.y[j] - t.y[c]) > t.width * 2)) {
        idx = c;
        break;
      }
    }
    for (const off of [-0.25, 0, 0.25]) boxes.push({ idx, off, respawn: 0 });
  }
  return boxes;
}

function newCar(index: number): Car {
  return {
    index,
    ...DRIVERS[index],
    x: 0,
    y: 0,
    heading: 0,
    speed: 0,
    idx: 0,
    progress: 0,
    backwards: 0,
    offTrack: false,
    finished: false,
    lapTimes: [],
    item: null,
    rolling: 0,
    spin: 0,
    boost: 0,
    shield: 0,
    lapFlash: null,
  };
}

const newControls = (): Controls => ({ wheel: 0, wheelHeld: false, pedal: 0, useItem: false });

/** Both cars side by side just behind the start line, facing the race direction. */
function placeOnGrid(s: RaceState) {
  const t = s.track;
  const back = Math.round((carLength(s) * 1.4) / t.step);
  const i = (t.x.length - back) % t.x.length;
  const nx = -t.dy[i];
  const ny = t.dx[i];
  s.cars.forEach((c, k) => {
    const side = (k === 0 ? 1 : -1) * t.width * 0.22;
    c.x = t.x[i] + nx * side;
    c.y = t.y[i] + ny * side;
    c.heading = Math.atan2(t.dy[i], t.dx[i]);
    c.speed = 0;
    c.idx = i;
    c.progress = -back * t.step;
  });
}

/** Keep the race when the screen size changes (rebuild the track, keep positions on it). */
export function resizeRace(s: RaceState, w: number, h: number) {
  if (w === s.w && h === s.h) return;
  const def = TRACKS.find((t) => t.id === s.config.trackId) ?? TRACKS[0];
  const old = s.track;
  const ax = trackArea(s);
  s.w = w;
  s.h = h;
  const na = trackArea(s);
  s.track = buildTrack(def, na, roadWidth(s));
  const k = s.track.step / old.step;
  for (const c of s.cars) {
    c.x = na.x + ((c.x - ax.x) / ax.w) * na.w;
    c.y = na.y + ((c.y - ax.y) / ax.h) * na.h;
    c.speed *= k;
  }
  for (const o of s.oils) {
    o.x = na.x + ((o.x - ax.x) / ax.w) * na.w;
    o.y = na.y + ((o.y - ax.y) / ax.h) * na.h;
  }
  s.dust = [];
  s.sparks = [];
}

/* ------------------------------------------------------------------ */
/* Simulation                                                          */
/* ------------------------------------------------------------------ */

export function step(s: RaceState, dt: number) {
  for (const c of s.controls) {
    if (!c.wheelHeld) c.wheel -= c.wheel * Math.min(1, WHEEL_RETURN * dt);
  }
  for (const d of s.dust) d.age += dt;
  s.dust = s.dust.filter((d) => d.age < 0.6);

  for (const p of s.sparks) {
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  s.sparks = s.sparks.filter((p) => p.age < 0.6);
  for (const c of s.cars) if (c.lapFlash) c.lapFlash.age += dt;

  if (s.phase === "countdown") {
    for (const c of s.controls) c.useItem = false;
    const before = Math.ceil(s.countdown);
    s.countdown -= dt;
    if (s.countdown > 0 && Math.ceil(s.countdown) < before) s.events.push({ type: "count" });
    if (s.countdown <= 0) {
      s.phase = "race";
      s.events.push({ type: "go" });
    }
    return;
  }

  s.time += dt;
  s.bumpCooldown = Math.max(0, s.bumpCooldown - dt);
  for (const car of s.cars) drive(s, car, s.controls[car.index], dt);
  collideCars(s);
  for (const car of s.cars) {
    if (s.phase === "race") trackProgress(s, car, dt);
  }
  updateItems(s, dt);
}

function drive(s: RaceState, car: Car, ctl: Controls, dt: number) {
  const scale = scaleOf(s);
  const top = TOP_SPEED * scale;
  const racing = s.phase === "race" && !car.finished && car.spin <= 0;
  car.spin = Math.max(0, car.spin - dt);
  car.boost = Math.max(0, car.boost - dt);
  car.shield = Math.max(0, car.shield - dt);
  const pedal = racing ? Math.max(-1, Math.min(1, ctl.pedal)) : 0;
  const throttle = Math.max(0, pedal);
  const brake = Math.max(0, -pedal);
  const drag = RESPONSE * (car.offTrack ? GRASS_DRAG : 1);

  let accel = -drag * car.speed;
  // Speed settles at throttle × top speed.
  if (throttle > 0) accel += RESPONSE * top * throttle;
  else if (brake > 0) {
    if (car.speed > top * 0.03) {
      accel -= BRAKE * top * brake;
      // Don't brake through zero into reverse within one frame.
      if (car.speed + accel * dt < 0) accel = -car.speed / dt;
    } else {
      // Stopped (or already reversing): pull further down to back up.
      const rev = Math.max(0, (brake - REVERSE_FROM) / (1 - REVERSE_FROM));
      accel += -RESPONSE * REVERSE_TOP * top * rev;
    }
  } else accel -= COAST_DRAG * car.speed * (car.offTrack ? 2 : 1);
  // Nitro: a hard shove up to well past top speed (unless braking).
  if (car.boost > 0 && brake === 0) accel = Math.max(accel, RESPONSE * 2.5 * (NITRO_SPEED * top - car.speed));
  car.speed += accel * dt;

  // Steering: needs some speed to bite; reversing turns the other way.
  // Spinning out, the car just whirls round as it slides.
  const steer = racing ? Math.max(-1, Math.min(1, ctl.wheel / WHEEL_MAX)) : 0;
  if (car.spin > 0) {
    car.heading += 11 * dt * (car.index ? -1 : 1);
    car.speed *= Math.exp(-2.2 * dt);
  }
  const grip = Math.min(1, Math.abs(car.speed) / (TURN_FULL_AT * top));
  car.heading += steer * TURN_RATE * grip * Math.sign(car.speed) * dt;

  // On snow the tyres only slowly drag the car round to where it points.
  if (s.track.theme === "snow" && car.spin <= 0) {
    const was = car.drift ?? car.heading;
    const d = Math.atan2(Math.sin(car.heading - was), Math.cos(car.heading - was));
    car.drift = was + d * Math.min(1, SNOW_GRIP * dt);
  } else car.drift = car.heading;
  // While spinning it keeps sliding the way it was going, not where it points.
  const travel = car.spin > 0 ? (car.slide ?? car.heading) : car.drift;
  if (car.spin <= 0) car.slide = undefined;
  car.x += Math.cos(travel) * car.speed * dt;
  car.y += Math.sin(travel) * car.speed * dt;

  // The edge of the screen area is a wall.
  const a = trackArea(s);
  const r = carLength(s) / 2;
  const inside = {
    x: Math.max(a.x + r, Math.min(a.x + a.w - r, car.x)),
    y: Math.max(a.y + r, Math.min(a.y + a.h - r, car.y)),
  };
  if (inside.x !== car.x || inside.y !== car.y) {
    if (Math.abs(car.speed) > top * 0.2) s.events.push({ type: "wall" });
    car.x = inside.x;
    car.y = inside.y;
    car.speed *= 0.3;
  }

  // Bridges have railings, tunnels have walls, and the bumpers (if on) line every bit of road.
  const w = s.track.width;
  if (Math.abs(s.track.elev[car.idx]) > 0.02) railings(s, car, top, w * 0.5 - carLength(s) * 0.3, false);
  else if (s.config.barriers) railings(s, car, top, w * (0.5 + KERB) - carLength(s) * 0.3, true);

  // Grass check + dust (with bumpers, the kerb is part of the road).
  const dist = distanceToCentre(s, car);
  car.offTrack = dist > w / 2 + (s.config.barriers ? w * KERB : 0);
  if (car.offTrack && Math.abs(car.speed) > top * 0.15 && Math.random() < 0.5) {
    s.dust.push({ x: car.x - Math.cos(car.heading) * r, y: car.y - Math.sin(car.heading) * r, age: 0 });
  }
}

/**
 * Keep a car within `limit` of the centre line. A bridge railing scrapes
 * it along; a padded bumper turns it back along the road, keeping most of
 * its speed (a head-on hit loses more than a glancing one).
 */
function railings(s: RaceState, car: Car, top: number, limit: number, bumper: boolean) {
  const t = s.track;
  const n = t.x.length;
  let bi = car.idx;
  let best = Infinity;
  for (let k = -4; k <= 4; k++) {
    const i = (car.idx + k + n) % n;
    const d = Math.hypot(t.x[i] - car.x, t.y[i] - car.y);
    if (d < best) {
      best = d;
      bi = i;
    }
  }
  if (best <= limit) return;
  const nx = (car.x - t.x[bi]) / best;
  const ny = (car.y - t.y[bi]) / best;
  car.x = t.x[bi] + nx * limit;
  car.y = t.y[bi] + ny * limit;
  const along = Math.atan2(t.dy[bi], t.dx[bi]) + (Math.cos(car.heading - Math.atan2(t.dy[bi], t.dx[bi])) < 0 ? Math.PI : 0);
  let d = along - car.heading;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  if (!bumper) {
    // Scrape along the rail: lose the sideways part and a little speed.
    if (Math.abs(car.speed) > top * 0.25) s.events.push({ type: "wall" });
    car.speed *= 0.97;
    car.heading += d * 0.25;
    return;
  }
  // How square-on it hit (0 = sliding along, 1 = straight into it).
  const impact = Math.abs(Math.sin(d));
  if (impact > 0.25 && Math.abs(car.speed) > top * 0.2) s.events.push({ type: "barrier", power: impact });
  car.speed *= 1 - 0.3 * impact;
  car.heading += d * 0.35;
  // A little bounce back off the padding.
  car.x -= nx * impact * carLength(s) * 0.08;
  car.y -= ny * impact * carLength(s) * 0.08;
}

/** Height of the road under a car (0 ground … 1 bridge). */
export const carElev = (s: RaceState, car: Car) => s.track.elev[car.idx];

/** Distance from the car to the nearest piece of centre line near its tracked position. */
function distanceToCentre(s: RaceState, car: Car) {
  const t = s.track;
  const n = t.x.length;
  let best = Infinity;
  for (let k = -TRACK_WINDOW; k <= TRACK_WINDOW; k++) {
    const i = (car.idx + k + n) % n;
    best = Math.min(best, Math.hypot(t.x[i] - car.x, t.y[i] - car.y));
  }
  return best;
}

/**
 * Move the car's tracked position along the centre line (searching only
 * nearby samples, so a figure-8 crossing can't teleport it), and count laps.
 */
function trackProgress(s: RaceState, car: Car, dt: number) {
  if (car.finished) return;
  const t = s.track;
  const n = t.x.length;
  let bestK = 0;
  let best = Infinity;
  for (let k = -TRACK_WINDOW; k <= TRACK_WINDOW; k++) {
    const i = (car.idx + k + n) % n;
    const d = Math.hypot(t.x[i] - car.x, t.y[i] - car.y);
    if (d < best) {
      best = d;
      bestK = k;
    }
  }
  car.idx = (car.idx + bestK + n) % n;
  car.progress += bestK * t.step;
  car.backwards = bestK < 0 ? car.backwards + dt : Math.max(0, car.backwards - dt * 2);

  // Each lap counts once: reversing over the line and driving across it
  // again doesn't add another.
  const lapsNow = Math.floor(car.progress / t.length);
  if (lapsNow <= car.lapTimes.length) return;
  const prevBest = bestLap(car);
  car.lapTimes.push(s.time);
  const lap = lastLap(car)!;
  car.lapFlash = { time: lap, best: prevBest === null || lap < prevBest, age: 0 };
  if (lapsNow >= s.config.laps) {
    car.finished = true;
    s.events.push({ type: "finish", car: car.index });
    if (s.winner === null) {
      s.winner = car.index;
      s.phase = "over";
    }
  } else {
    s.events.push({ type: "lap", car: car.index, final: lapsNow === s.config.laps - 1 });
  }
}

/** Cars are round-ish blobs: push them apart and trade some speed. */
function collideCars(s: RaceState) {
  const [a, b] = s.cars;
  if (Math.abs(carElev(s, a) - carElev(s, b)) > 0.5) return; // one is on the bridge above
  const r = carLength(s) * 0.5;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 0.01;
  if (d >= 2 * r) return;
  const nx = dx / d;
  const ny = dy / d;
  const overlap = 2 * r - d;
  a.x -= (nx * overlap) / 2;
  a.y -= (ny * overlap) / 2;
  b.x += (nx * overlap) / 2;
  b.y += (ny * overlap) / 2;
  // Closing speed along the line between them.
  const va = a.speed * (Math.cos(a.heading) * nx + Math.sin(a.heading) * ny);
  const vb = b.speed * (Math.cos(b.heading) * nx + Math.sin(b.heading) * ny);
  const closing = va - vb;
  const top = TOP_SPEED * scaleOf(s);
  // Rubbing side by side just pushes; a real knock (once per contact) slows both.
  if (closing < top * 0.15 || s.bumpCooldown > 0) return;
  s.bumpCooldown = 0.4;
  const loss = 1 - 0.35 * Math.min(1, closing / top);
  a.speed *= loss;
  b.speed *= loss;
  s.events.push({ type: "bump", power: Math.min(1, closing / top) });
}

/* ------------------------------------------------------------------ */
/* Read-outs for the HUD                                               */
/* ------------------------------------------------------------------ */

/** Lap the car is on (1-based), capped at the race length. */
export const currentLap = (s: RaceState, car: Car) =>
  Math.min(s.config.laps, Math.max(1, Math.floor(car.progress / s.track.length) + 1));

/** 1 for the leader, 2 for the other car. */
export const position = (s: RaceState, car: Car) => {
  const other = s.cars[1 - car.index];
  if (car.finished !== other.finished) return car.finished ? 1 : 2;
  return car.progress >= other.progress ? 1 : 2;
};

export const wrongWay = (car: Car) => car.backwards > 0.8;

export const speedRatio = (s: RaceState, car: Car) =>
  Math.abs(car.speed) / (TOP_SPEED * scaleOf(s));

/** Time on the lap in progress (s). */
export const lapClock = (s: RaceState, car: Car) =>
  car.finished ? (lastLap(car) ?? 0) : Math.max(0, s.time - (car.lapTimes[car.lapTimes.length - 1] ?? 0));

export function lastLap(car: Car): number | null {
  const n = car.lapTimes.length;
  if (n === 0) return null;
  return car.lapTimes[n - 1] - (n > 1 ? car.lapTimes[n - 2] : 0);
}

export function bestLap(car: Car): number | null {
  let best: number | null = null;
  car.lapTimes.forEach((t, i) => {
    const lap = t - (i > 0 ? car.lapTimes[i - 1] : 0);
    if (best === null || lap < best) best = lap;
  });
  return best;
}

/* ------------------------------------------------------------------ */
/* Items                                                               */
/* ------------------------------------------------------------------ */

/** Where an item box sits (screen px). */
export function boxPos(s: RaceState, b: ItemBox) {
  const t = s.track;
  return { x: t.x[b.idx] - t.dy[b.idx] * b.off * t.width, y: t.y[b.idx] + t.dx[b.idx] * b.off * t.width };
}

/** Point on the centre line at a fractional sample position. */
function along(t: Track, pos: number) {
  const n = t.x.length;
  const i = Math.floor(((pos % n) + n) % n);
  const j = (i + 1) % n;
  const f = pos - Math.floor(pos);
  return { x: t.x[i] + (t.x[j] - t.x[i]) * f, y: t.y[i] + (t.y[j] - t.y[i]) * f, i };
}

function updateItems(s: RaceState, dt: number) {
  const t = s.track;
  const L = carLength(s);
  const top = TOP_SPEED * scaleOf(s);

  for (const b of s.boxes) b.respawn = Math.max(0, b.respawn - dt);
  for (const car of s.cars) {
    const ctl = s.controls[car.index];
    car.rolling = Math.max(0, car.rolling - dt);
    // Drive through a box to get a random item.
    if (car.item === null && !car.finished) {
      for (const b of s.boxes) {
        if (b.respawn > 0 || Math.abs(carElev(s, car)) > 0.5) continue;
        const p = boxPos(s, b);
        if (Math.hypot(p.x - car.x, p.y - car.y) > L * 0.75) continue;
        b.respawn = BOX_RESPAWN;
        car.item = rollItem(s, car);
        car.rolling = ITEM_ROLL;
        s.events.push({ type: "item" });
        break;
      }
    }
    if (ctl.useItem) {
      ctl.useItem = false;
      if (car.item && car.rolling <= 0 && s.phase === "race" && !car.finished) fireItem(s, car);
    }
  }

  // Oil slicks: spin out anyone who drives over one (not the dropper straight away).
  for (const o of s.oils) o.age += dt;
  s.oils = s.oils.filter((o) => {
    if (o.age > OIL_LIFE) return false;
    for (const car of s.cars) {
      if (car.index === o.owner && o.age < 1) continue;
      if (Math.abs(carElev(s, car) - t.elev[o.idx]) > 0.5) continue;
      if (Math.hypot(o.x - car.x, o.y - car.y) > t.width * 0.3) continue;
      hitCar(s, car);
      return false;
    }
    return true;
  });

  // Rockets fly along the track and home in on the first car they reach.
  s.rockets = s.rockets.filter((r) => {
    r.age += dt;
    if (r.age > ROCKET_LIFE) {
      burst(s, r.x, r.y, "#999999", 6);
      return false;
    }
    r.pos += (ROCKET_SPEED * top * dt) / t.step;
    const p = along(t, r.pos);
    const ahead = along(t, r.pos + 1);
    r.heading = Math.atan2(ahead.y - p.y, ahead.x - p.x);
    r.x = p.x;
    r.y = p.y;
    for (const car of s.cars) {
      if (car.index === r.owner && r.age < 1.5) continue;
      if (Math.abs(carElev(s, car) - t.elev[p.i]) > 0.5) continue;
      if (Math.hypot(car.x - r.x, car.y - r.y) > L * 0.9) continue;
      hitCar(s, car);
      burst(s, r.x, r.y, "#ff9f1c", 16);
      s.events.push({ type: "blast" });
      return false;
    }
    return true;
  });
}

/** Leaders get defensive items; whoever is behind gets ones to catch up. */
function rollItem(s: RaceState, car: Car): ItemKind {
  const leading = position(s, car) === 1;
  const table: [ItemKind, number][] = leading
    ? [
        ["oil", 4],
        ["shield", 3],
        ["rocket", 1],
        ["nitro", 1],
      ]
    : [
        ["oil", 1],
        ["shield", 1],
        ["rocket", 3],
        ["nitro", 4],
      ];
  let r = Math.random() * table.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of table) {
    r -= w;
    if (r <= 0) return k;
  }
  return "nitro";
}

function fireItem(s: RaceState, car: Car) {
  const L = carLength(s);
  const kind = car.item!;
  car.item = null;
  switch (kind) {
    case "oil": {
      const x = car.x - Math.cos(car.heading) * L * 1.1;
      const y = car.y - Math.sin(car.heading) * L * 1.1;
      s.oils.push({ x, y, idx: car.idx, owner: car.index, age: 0 });
      if (s.oils.length > MAX_OILS) s.oils.shift();
      s.events.push({ type: "oil" });
      break;
    }
    case "nitro":
      car.boost = NITRO_TIME;
      s.events.push({ type: "nitro" });
      break;
    case "rocket":
      // Flies on round the track (the way the race goes) from just ahead of the car.
      s.rockets.push({ pos: car.idx + 2, owner: car.index, age: 0, x: car.x, y: car.y, heading: car.heading });
      s.events.push({ type: "rocket" });
      break;
    case "shield":
      car.shield = SHIELD_TIME;
      s.events.push({ type: "shield" });
      break;
  }
}

/** Oil or a rocket: spin out, unless a shield soaks it up. */
function hitCar(s: RaceState, car: Car) {
  if (car.shield > 0) {
    car.shield = 0;
    burst(s, car.x, car.y, "#7dd3ff", 10);
    s.events.push({ type: "blocked" });
    return;
  }
  if (car.spin > 0) return;
  car.spin = SPIN_TIME;
  car.slide = car.heading;
  car.boost = 0;
  s.events.push({ type: "spin" });
}

function burst(s: RaceState, x: number, y: number, color: string, n: number) {
  const L = carLength(s);
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2;
    const v = L * (2 + Math.random() * 5);
    s.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, color });
  }
}
