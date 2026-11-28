/**
 * Foosball — pure game logic (no React, no DOM).
 *
 * The playfield is 1 unit wide and FIELD_L long; y runs from Blue's goal
 * (y = 0, top of the screen) to Red's goal (y = FIELD_L, bottom). Eight rods
 * cross it, interleaved like a real table. Each rod both slides and turns:
 * the player drags a handle sideways to slide it and rolls it (moving the
 * finger towards or away from the opponent) to turn it. The men hang from
 * the rod; only the part of a man low enough to touch the ball can hit it,
 * so tilting the men up lets the ball roll underneath, and a kick is only
 * as hard as the foot is moving when it meets the ball.
 */

export interface FoosConfig {
  goals: number;
}

export const TEAMS = [
  { name: "Red", color: "#ff4d6d" }, // defends the bottom goal, shoots up
  { name: "Blue", color: "#3d9bff" }, // defends the top goal, shoots down
];

export type RodKind = "goalie" | "defence" | "midfield" | "attack";

export interface Rod {
  team: number;
  kind: RodKind;
  y: number;
  /** Men's positions across the rod, relative to its offset. */
  men: number[];
  /** Current sideways offset, where the player is pulling it, and its range. */
  offset: number;
  target: number;
  min: number;
  max: number;
  /** Sideways speed (units/s), for pushing the ball. */
  vel: number;
  /**
   * How far the rod is turned (radians): 0 = men hanging straight down,
   * + = feet swung towards the opponent's goal. `prev` is the angle at the
   * start of this frame, `omega` the spin (rad/s).
   */
  angle: number;
  prev: number;
  omega: number;
  /** A finger is on it: the player sets the angle; otherwise it spins freely. */
  held: boolean;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
}

export type FoosEvent =
  | { type: "count" }
  | { type: "serve" }
  | { type: "touch"; speed: number }
  | { type: "wall"; speed: number }
  | { type: "goal"; team: number }
  | { type: "dead" }
  | { type: "win"; team: number };

export interface FoosState {
  w: number;
  h: number;
  config: FoosConfig;
  rods: Rod[];
  ball: Ball;
  score: [number, number];
  phase: "countdown" | "play" | "goal" | "over";
  /** Seconds left in the current countdown / goal celebration. */
  timer: number;
  /** How long the ball has been nearly still (dead-ball re-serve). */
  still: number;
  /** Who conceded last (serves towards them); null = random. */
  lastScorer: number | null;
  winner: number | null;
  time: number;
  events: FoosEvent[];
}

/* ------------------------------------------------------------------ */
/* Geometry and tuning                                                 */
/* ------------------------------------------------------------------ */

export const FIELD_L = 1.9;
export const BALL_R = 0.022;
export const MAN_R = 0.03;
/** Goal mouth: x range at each end. */
export const GOAL_HALF = 0.15;
/** From the rod down to the bottom of a man's foot (the rod is this high). */
export const LEG = 0.08;
/** The man's head and shoulders above the rod. */
export const HEAD = 0.05;

const FRICTION = 0.35; // steady slowing (units/s²)
const DRAG = 0.25;
const MAX_SPEED = 5;
const WALL_E = 0.8;
const MAN_E = 0.6;
/** Fastest a rod can spin (rad/s). */
export const MAX_OMEGA = 70;
/** Free rods: weight pulls the men back down; bearings slow the spin. */
const SWING_BACK = 120;
const SPIN_DAMP = 4;
/** How fast rods follow the player's finger (1/s). */
const ROD_FOLLOW = 28;
const COUNTDOWN = 2.4;
const GOAL_PAUSE = 1.8;
/** Re-serve a still ball after this long if no man can reach it… */
const DEAD_TIME = 2.5;
/** …or after this long even if someone could (nobody's playing it). */
const IDLE_TIME = 12;
const SUBSTEPS = 6;
/** Pull (units/s²) of the dish towards the nearest rod on a slow ball. */
const DISH = 0.7;

/** Rod layout from Blue's goal (top) to Red's (bottom). */
const LAYOUT: { team: number; kind: RodKind; men: number; spread: number }[] = [
  { team: 1, kind: "goalie", men: 1, spread: 0 },
  { team: 1, kind: "defence", men: 2, spread: 0.36 },
  { team: 0, kind: "attack", men: 3, spread: 0.29 },
  { team: 1, kind: "midfield", men: 5, spread: 0.19 },
  { team: 0, kind: "midfield", men: 5, spread: 0.19 },
  { team: 1, kind: "attack", men: 3, spread: 0.29 },
  { team: 0, kind: "defence", men: 2, spread: 0.36 },
  { team: 0, kind: "goalie", men: 1, spread: 0 },
];

/** Which way a team kicks: Red up the screen (−y), Blue down (+y). */
export const forward = (team: number) => (team === 0 ? -1 : 1);

/* ------------------------------------------------------------------ */
/* Layout on screen                                                    */
/* ------------------------------------------------------------------ */

/** Score strip at each end. */
export const zoneHeight = (s: { h: number }) => s.h * 0.065;

/** px per unit and the playfield's top-left corner. */
export function view(s: { w: number; h: number }) {
  const z = zoneHeight(s);
  const availH = s.h - z * 2;
  // Narrow enough to leave room either side to grab the rod handles.
  const k = Math.min(s.w * 0.62, (availH * 0.9) / FIELD_L);
  return { k, ox: (s.w - k) / 2, oy: z + (availH - FIELD_L * k) / 2 };
}

/* ------------------------------------------------------------------ */
/* Lifecycle                                                           */
/* ------------------------------------------------------------------ */

export function createFoos(config: FoosConfig, w: number, h: number): FoosState {
  const rods: Rod[] = LAYOUT.map((r, i) => {
    const men = Array.from({ length: r.men }, (_, k) => (k - (r.men - 1) / 2) * r.spread);
    const half = (r.men - 1) / 2 * r.spread;
    // The goalie guards the goal mouth; other rods reach the side walls.
    const reach = r.kind === "goalie" ? 0.3 : 0.5 - half - MAN_R * 0.6;
    return {
      team: r.team,
      kind: r.kind,
      y: (FIELD_L * (i + 0.5)) / LAYOUT.length,
      men,
      offset: 0.5,
      target: 0.5,
      min: 0.5 - reach,
      max: 0.5 + reach,
      vel: 0,
      angle: 0,
      prev: 0,
      omega: 0,
      held: false,
    };
  });
  const s: FoosState = {
    w,
    h,
    config,
    rods,
    ball: { x: 0.5, y: FIELD_L / 2, vx: 0, vy: 0, spin: 0 },
    score: [0, 0],
    phase: "countdown",
    timer: COUNTDOWN,
    still: 0,
    lastScorer: null,
    winner: null,
    time: 0,
    events: [{ type: "count" }],
  };
  placeForServe(s);
  return s;
}

export function resizeFoos(s: FoosState, w: number, h: number) {
  s.w = w;
  s.h = h;
}

/** Ball waits at the side of the halfway line, ready to roll in. */
function placeForServe(s: FoosState) {
  const fromLeft = Math.random() < 0.5;
  s.ball = { x: fromLeft ? BALL_R * 1.5 : 1 - BALL_R * 1.5, y: FIELD_L / 2, vx: 0, vy: 0, spin: 0 };
}

function serve(s: FoosState) {
  const b = s.ball;
  const dir = b.x < 0.5 ? 1 : -1;
  // Rolls in across the middle with a slight random drift.
  b.vx = dir * (1.1 + Math.random() * 0.4);
  b.vy = (Math.random() - 0.5) * 0.35;
  s.still = 0;
  s.events.push({ type: "serve" });
}

/* ------------------------------------------------------------------ */
/* Player actions                                                      */
/* ------------------------------------------------------------------ */

/** Pull a rod to a sideways offset (clamped to how far it can slide). */
export function setRod(s: FoosState, rod: number, offset: number) {
  const r = s.rods[rod];
  r.target = Math.max(r.min, Math.min(r.max, offset));
}

/** A finger takes hold of a rod (or lets go: then it spins on freely). */
export function holdRod(s: FoosState, rod: number, held: boolean) {
  s.rods[rod].held = held;
}

/** Roll a held rod by this many radians (+ = feet towards the opponent). */
export function turnRod(s: FoosState, rod: number, by: number) {
  s.rods[rod].angle += by;
}

/**
 * Where a man is, seen from above: the foot (bottom of the man) and head
 * project forwards/backwards of the rod as it turns; `low` is whether his
 * foot is down at ball height (otherwise the ball rolls underneath).
 */
export function manPose(r: Rod, man: number) {
  const fwd = forward(r.team);
  const sin = Math.sin(r.angle);
  const cos = Math.cos(r.angle);
  return {
    x: r.offset + r.men[man],
    footY: r.y + fwd * sin * LEG,
    headY: r.y - fwd * sin * HEAD,
    /** 1 = facing straight up (hanging), 0 = lying flat, < 0 = upside down. */
    cos,
    low: LEG * (1 - cos) < BALL_R * 2,
  };
}

/* ------------------------------------------------------------------ */
/* Simulation                                                          */
/* ------------------------------------------------------------------ */

export function step(s: FoosState, dt: number) {
  s.time += dt;
  moveRods(s, dt);
  if (s.phase !== "play") settleAngles(s);

  if (s.phase === "countdown") {
    const before = Math.ceil(s.timer / (COUNTDOWN / 3));
    s.timer -= dt;
    const now = Math.ceil(s.timer / (COUNTDOWN / 3));
    if (s.timer > 0 && now < before) s.events.push({ type: "count" });
    if (s.timer <= 0) {
      s.phase = "play";
      serve(s);
    }
    return;
  }
  if (s.phase === "goal") {
    s.timer -= dt;
    rollBall(s, dt); // let it rattle about in the goal
    if (s.timer <= 0) {
      s.phase = "countdown";
      s.timer = COUNTDOWN;
      placeForServe(s);
      s.events.push({ type: "count" });
    }
    return;
  }
  if (s.phase !== "play") return;

  const h = dt / SUBSTEPS;
  for (let k = 0; k < SUBSTEPS; k++) {
    rollBall(s, h);
    // The rods turn smoothly through the frame, so a fast swing can't skip
    // past the ball.
    const t = (k + 1) / SUBSTEPS;
    for (const r of s.rods) hitMen(s, r, r.prev + (r.angle - r.prev) * t, r.omega);
    keepIn(s);
    if (checkGoal(s)) {
      settleAngles(s);
      return;
    }
  }
  settleAngles(s);

  // The table is slightly dished round the rods, so a slow ball drifts
  // back within reach of the nearest men instead of dying between rods.
  const b = s.ball;
  if (Math.hypot(b.vx, b.vy) < 0.3) {
    // Settle just in front of or behind the nearest men, where a kick (or a
    // back-kick) connects, without rolling through the rod.
    let off = Infinity;
    for (const r of s.rods) {
      const side = Math.sign(b.y - r.y) || 1;
      const spot = r.y + side * (MAN_R + BALL_R + 0.01);
      if (Math.abs(spot - b.y) < Math.abs(off)) off = spot - b.y;
    }
    if (Math.abs(off) > 0.008) b.vy += Math.sign(off) * DISH * dt;
  }

  // Dead ball: stopped where no man can reach it (or left alone for ages).
  const sp = Math.hypot(s.ball.vx, s.ball.vy);
  s.still = sp < 0.06 ? s.still + dt : 0;
  if (s.still > (reachable(s) ? IDLE_TIME : DEAD_TIME)) {
    s.events.push({ type: "dead" });
    s.phase = "countdown";
    s.timer = COUNTDOWN;
    placeForServe(s);
  }
}

/** Could any man get a foot on the ball where it is now? */
function reachable(s: FoosState) {
  const b = s.ball;
  return s.rods.some((r) => {
    if (Math.abs(b.y - r.y) > LEG + MAN_R + BALL_R) return false;
    return r.men.some((m) => b.x >= r.min + m - MAN_R - BALL_R && b.x <= r.max + m + MAN_R + BALL_R);
  });
}

function moveRods(s: FoosState, dt: number) {
  for (const r of s.rods) {
    const before = r.offset;
    r.offset += (r.target - r.offset) * Math.min(1, ROD_FOLLOW * dt);
    r.vel = (r.offset - before) / Math.max(dt, 1e-4);
    if (r.held) {
      // The finger turned it: spin is how fast it turned this frame.
      r.omega = Math.max(-MAX_OMEGA, Math.min(MAX_OMEGA, (r.angle - r.prev) / Math.max(dt, 1e-4)));
    } else {
      // Spins on after a flick, slowing, and the men swing back to hanging
      // down (a damped pendulum).
      r.omega += (-SWING_BACK * Math.sin(r.angle) - SPIN_DAMP * r.omega) * dt;
      r.angle += r.omega * dt;
    }
  }
}

/** Keep angles tidy (−π…π) once the frame is done. */
function settleAngles(s: FoosState) {
  for (const r of s.rods) {
    r.angle = Math.atan2(Math.sin(r.angle), Math.cos(r.angle));
    r.prev = r.angle;
  }
}

function rollBall(s: FoosState, dt: number) {
  const b = s.ball;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > 0) {
    const ns = Math.max(0, sp - (FRICTION + DRAG * sp) * dt);
    b.vx *= ns / sp;
    b.vy *= ns / sp;
    b.spin += sp * dt;
  }
  // Side walls
  if (b.x < BALL_R) {
    b.x = BALL_R;
    if (b.vx < 0) wall(s, "x");
  } else if (b.x > 1 - BALL_R) {
    b.x = 1 - BALL_R;
    if (b.vx > 0) wall(s, "x");
  }
  // End walls, except across the goal mouths
  const inMouth = Math.abs(b.x - 0.5) < GOAL_HALF - BALL_R * 0.5;
  if (!inMouth || s.phase === "goal") {
    const lo = s.phase === "goal" && inMouth ? -0.06 : BALL_R;
    const hi = s.phase === "goal" && inMouth ? FIELD_L + 0.06 : FIELD_L - BALL_R;
    if (b.y < lo) {
      b.y = lo;
      if (b.vy < 0) wall(s, "y");
    } else if (b.y > hi) {
      b.y = hi;
      if (b.vy > 0) wall(s, "y");
    }
  }
  // Goal posts
  for (const py of [0, FIELD_L]) {
    for (const px of [0.5 - GOAL_HALF, 0.5 + GOAL_HALF]) {
      const dx = b.x - px;
      const dy = b.y - py;
      const d = Math.hypot(dx, dy);
      if (d < BALL_R && d > 0) {
        const nx = dx / d;
        const ny = dy / d;
        b.x = px + nx * BALL_R;
        b.y = py + ny * BALL_R;
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          b.vx -= (1 + WALL_E) * vn * nx;
          b.vy -= (1 + WALL_E) * vn * ny;
          s.events.push({ type: "wall", speed: -vn });
        }
      }
    }
  }
}

/**
 * After the men have pushed it, the ball still can't go through a wall
 * (pinned against one, it just stops there: a pin shot).
 */
function keepIn(s: FoosState) {
  const b = s.ball;
  if (b.x < BALL_R) {
    b.x = BALL_R;
    if (b.vx < 0) b.vx = 0;
  } else if (b.x > 1 - BALL_R) {
    b.x = 1 - BALL_R;
    if (b.vx > 0) b.vx = 0;
  }
  if (Math.abs(b.x - 0.5) >= GOAL_HALF - BALL_R * 0.5) {
    if (b.y < BALL_R) {
      b.y = BALL_R;
      if (b.vy < 0) b.vy = 0;
    } else if (b.y > FIELD_L - BALL_R) {
      b.y = FIELD_L - BALL_R;
      if (b.vy > 0) b.vy = 0;
    }
  }
}

function wall(s: FoosState, axis: "x" | "y") {
  const b = s.ball;
  const v = axis === "x" ? b.vx : b.vy;
  s.events.push({ type: "wall", speed: Math.abs(v) });
  if (axis === "x") b.vx = -b.vx * WALL_E;
  else b.vy = -b.vy * WALL_E;
}

/**
 * Ball against the men. A man hangs from the rod; the part of him below the
 * top of the ball (his lower leg and foot) is a short segment seen from above,
 * from where the leg dips below ball height down to the foot. The ball bounces
 * off it, taking on the leg's speed: sideways from the rod sliding, and
 * forwards/backwards from the rod turning.
 */
function hitMen(s: FoosState, r: Rod, angle: number, omega: number) {
  const b = s.ball;
  if (Math.abs(b.y - r.y) > LEG + MAN_R + BALL_R) return;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // Depth along the man where he is low enough to touch the ball.
  if (cos <= 0) return; // upside down: feet in the air
  const d0 = (LEG - BALL_R * 2) / cos;
  if (d0 >= LEG) return; // lifted: the ball rolls underneath
  const fwd = forward(r.team);
  const y0 = r.y + fwd * sin * Math.max(0, d0);
  const y1 = r.y + fwd * sin * LEG;
  for (let m = 0; m < r.men.length; m++) {
    const fx = r.offset + r.men[m];
    // Closest point on the low segment to the ball.
    const lo = Math.min(y0, y1);
    const hi = Math.max(y0, y1);
    const cy = Math.max(lo, Math.min(hi, b.y));
    const dx = b.x - fx;
    const dy = b.y - cy;
    const dist = Math.hypot(dx, dy);
    const min = MAN_R + BALL_R;
    if (dist >= min) continue;
    const nx = dist > 1e-6 ? dx / dist : 0;
    const ny = dist > 1e-6 ? dy / dist : Math.sign(b.y - r.y) || fwd;
    b.x = fx + nx * min;
    b.y = cy + ny * min;
    // Speed of the leg where it touches: rod sliding + rod turning.
    const depth = sin !== 0 ? (cy - r.y) / (fwd * sin) : LEG;
    const legVy = fwd * cos * Math.max(0, Math.min(LEG, depth)) * omega;
    const rvx = b.vx - r.vel;
    const rvy = b.vy - legVy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      b.vx = r.vel + rvx - (1 + MAN_E) * vn * nx;
      b.vy = legVy + rvy - (1 + MAN_E) * vn * ny;
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > MAX_SPEED) {
        b.vx *= MAX_SPEED / sp;
        b.vy *= MAX_SPEED / sp;
      }
      s.events.push({ type: "touch", speed: -vn });
    }
  }
}

function checkGoal(s: FoosState) {
  const b = s.ball;
  if (Math.abs(b.x - 0.5) > GOAL_HALF) return false;
  let scorer: number | null = null;
  if (b.y < -BALL_R) scorer = 0; // into Blue's goal at the top
  else if (b.y > FIELD_L + BALL_R) scorer = 1;
  if (scorer === null) return false;
  s.score[scorer] += 1;
  s.lastScorer = scorer;
  s.events.push({ type: "goal", team: scorer });
  if (s.score[scorer] >= s.config.goals) {
    s.phase = "over";
    s.winner = scorer;
    s.events.push({ type: "win", team: scorer });
  } else {
    s.phase = "goal";
    s.timer = GOAL_PAUSE;
  }
  return true;
}
