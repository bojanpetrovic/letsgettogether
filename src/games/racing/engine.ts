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
}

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
  | { type: "finish"; car: number };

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
const TURN_RATE = 3.9;
const TURN_FULL_AT = 0.15;
/** Full lock is a quarter turn of the wheel either way. */
export const WHEEL_MAX = (90 * Math.PI) / 180;
const WHEEL_RETURN = 9; // 1/s spring back when let go
/** Local search window (samples) for tracking where a car is on the track. */
const TRACK_WINDOW = 14;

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
export const roadWidth = (s: { w: number; h: number }) => scaleOf(s) * 0.095;
export const carLength = (s: { w: number; h: number }) => roadWidth(s) * 0.46;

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
  const pw = s.w * 0.3;
  const ph = z * 0.82;
  return {
    wheel: { x: s.w * 0.25, y: z * 0.58, r },
    lever: { x: s.w * 0.6, y: z * 0.1, w: pw, h: ph },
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
    events: [{ type: "count" }],
  };
  placeOnGrid(s);
  return s;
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
  };
}

const newControls = (): Controls => ({ wheel: 0, wheelHeld: false, pedal: 0 });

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
  s.dust = [];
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

  if (s.phase === "countdown") {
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
}

function drive(s: RaceState, car: Car, ctl: Controls, dt: number) {
  const scale = scaleOf(s);
  const top = TOP_SPEED * scale;
  const racing = s.phase === "race" && !car.finished;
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
  car.speed += accel * dt;

  // Steering: needs some speed to bite; reversing turns the other way.
  const steer = Math.max(-1, Math.min(1, ctl.wheel / WHEEL_MAX));
  const grip = Math.min(1, Math.abs(car.speed) / (TURN_FULL_AT * top));
  car.heading += steer * TURN_RATE * grip * Math.sign(car.speed) * dt;

  car.x += Math.cos(car.heading) * car.speed * dt;
  car.y += Math.sin(car.heading) * car.speed * dt;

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

  // Grass check + dust.
  const dist = distanceToCentre(s, car);
  car.offTrack = dist > s.track.width / 2;
  if (car.offTrack && Math.abs(car.speed) > top * 0.15 && Math.random() < 0.5) {
    s.dust.push({ x: car.x - Math.cos(car.heading) * r, y: car.y - Math.sin(car.heading) * r, age: 0 });
  }
}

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
  car.lapTimes.push(s.time);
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
