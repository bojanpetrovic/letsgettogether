/**
 * 8-Ball Pool — pure game logic (no React, no DOM).
 *
 * The table is measured in table widths: x 0…1 across, y 0…2 along (Blue's
 * end at y = 0, Red's at y = 2). Players take turns; the shooter places a
 * "bridge" finger to aim and swipes a second finger to strike (see Table.tsx).
 *
 * Rules (standard 8-ball, no calling pockets):
 * - The table is open after the break; the first ball legally potted after it
 *   decides who has solids (1–7) and who has stripes (9–15).
 * - Pot one of yours (and no foul) and you shoot again.
 * - Fouls: scratching the cue ball, hitting nothing, or hitting the wrong
 *   group first. The other player gets ball in hand anywhere.
 * - Pot the 8 after clearing your group to win the frame. Pot it early, or
 *   scratch while potting it, and you lose the frame. (Potted on the break,
 *   it is put back on the spot.)
 */

export interface PoolConfig {
  /** Frames needed to win the match. */
  frames: number;
}

export const PLAYERS = [
  { name: "Red", color: "#ff4d6d" }, // bottom end
  { name: "Blue", color: "#3d9bff" }, // top end
];

export type Group = "solids" | "stripes";

export interface Ball {
  /** 0 = cue ball, 1–15 object balls (8 = black). */
  n: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  potted: boolean;
  /** Which pocket it went into (for drawing), and how long ago. */
  pocket: number;
  sunk: number;
  /** Rolling animation: distance travelled and direction. */
  roll: number;
  rollDir: number;
}

export interface Aim {
  /** Direction the cue ball will travel (radians). */
  angle: number;
  /** Where the bridge finger is (table units), if down. */
  bridge: { x: number; y: number } | null;
  /** Fine adjustment from the cue finger (radians), added to the bridge aim. */
  fine: number;
  /** How far the cue is drawn back (table units, for drawing). */
  pull: number;
  /** Is the cue finger down? */
  stroking: boolean;
  /** Has an aim been set this turn? */
  set: boolean;
}

export type PoolEvent =
  | { type: "strike"; power: number }
  | { type: "click"; speed: number }
  | { type: "rail"; speed: number }
  | { type: "pocket"; n: number }
  | { type: "foul" }
  | { type: "turn" }
  | { type: "frame"; winner: number }
  | { type: "match"; winner: number };

export interface Shot {
  firstHit: number | null;
  potted: number[];
  scratch: boolean;
  /** Groups as they were before the shot (for the 8-ball rule). */
  clearedBefore: boolean;
}

export interface PoolState {
  w: number;
  h: number;
  config: PoolConfig;
  balls: Ball[];
  turn: number;
  groups: [Group | null, Group | null];
  phase: "aim" | "rolling" | "frameOver" | "over";
  /** Cue ball may be moved by hand (anywhere, or behind the line on the break). */
  ballInHand: boolean;
  kitchen: boolean;
  breakShot: boolean;
  breaker: number;
  shot: Shot;
  aim: Aim;
  frameWins: [number, number];
  /** Seconds left showing the end-of-frame result before the next rack. */
  pause: number;
  /** Short message for the player about to shoot ("Foul! Ball in hand"). */
  message: { text: string; color: string; age: number } | null;
  winner: number | null;
  time: number;
  events: PoolEvent[];
}

/* ------------------------------------------------------------------ */
/* Table geometry (table widths)                                       */
/* ------------------------------------------------------------------ */

export const R = 0.027;
export const TABLE_W = 1;
export const TABLE_L = 2;
/** Corner pocket mouth, measured along each rail from the corner. */
const CORNER_MOUTH = 0.085;
/** Side pocket mouth, half-width. */
const SIDE_MOUTH = 0.058;

/** Pocket centres (slightly outside the cushion lines) and capture radii. */
export const POCKETS = [
  { x: -0.012, y: -0.012, r: 0.062 },
  { x: 1.012, y: -0.012, r: 0.062 },
  { x: -0.03, y: 1, r: 0.058 },
  { x: 1.03, y: 1, r: 0.058 },
  { x: -0.012, y: 2.012, r: 0.062 },
  { x: 1.012, y: 2.012, r: 0.062 },
];

/** The cushion noses at each pocket mouth: balls can rattle off them. */
export const JAWS = [
  { x: CORNER_MOUTH, y: 0 },
  { x: 0, y: CORNER_MOUTH },
  { x: 1 - CORNER_MOUTH, y: 0 },
  { x: 1, y: CORNER_MOUTH },
  { x: 0, y: 1 - SIDE_MOUTH },
  { x: 0, y: 1 + SIDE_MOUTH },
  { x: 1, y: 1 - SIDE_MOUTH },
  { x: 1, y: 1 + SIDE_MOUTH },
  { x: CORNER_MOUTH, y: 2 },
  { x: 0, y: 2 - CORNER_MOUTH },
  { x: 1 - CORNER_MOUTH, y: 2 },
  { x: 1, y: 2 - CORNER_MOUTH },
];

/** Cushion segments: [axis, position, from, to] (vertical: x = pos for y in range). */
const CUSHIONS: { vertical: boolean; at: number; from: number; to: number }[] = [
  { vertical: false, at: 0, from: CORNER_MOUTH, to: 1 - CORNER_MOUTH },
  { vertical: false, at: 2, from: CORNER_MOUTH, to: 1 - CORNER_MOUTH },
  { vertical: true, at: 0, from: CORNER_MOUTH, to: 1 - SIDE_MOUTH },
  { vertical: true, at: 0, from: 1 + SIDE_MOUTH, to: 2 - CORNER_MOUTH },
  { vertical: true, at: 1, from: CORNER_MOUTH, to: 1 - SIDE_MOUTH },
  { vertical: true, at: 1, from: 1 + SIDE_MOUTH, to: 2 - CORNER_MOUTH },
];

/* ------------------------------------------------------------------ */
/* Tuning                                                              */
/* ------------------------------------------------------------------ */

/** Fastest cue ball (table widths per second) for a full-power stroke. */
export const MAX_SPEED = 5.2;
/** Rolling friction: steady slowing (widths/s²) plus a little drag. */
const ROLL_DECEL = 0.3;
const DRAG = 0.13;
const BALL_RESTITUTION = 0.95;
const CUSHION_RESTITUTION = 0.72;
const JAW_RESTITUTION = 0.5;
const SUBSTEPS = 12;
const FRAME_PAUSE = 2.6;

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

/** Height of the HUD strip at each end. */
export const hudHeight = (s: { h: number }) => s.h * 0.075;

/** Rail thickness around the cloth (table widths). */
export const RAIL = 0.075;

/** Where the table is drawn: px per table width and the cloth's top-left. */
export function view(s: { w: number; h: number }) {
  const hud = hudHeight(s);
  const availH = s.h - hud * 2;
  const k = Math.min(s.w / (TABLE_W + RAIL * 2), availH / (TABLE_L + RAIL * 2));
  return {
    k,
    ox: (s.w - TABLE_W * k) / 2,
    oy: hud + (availH - TABLE_L * k) / 2,
  };
}

export const toScreen = (s: PoolState, x: number, y: number) => {
  const v = view(s);
  return { x: v.ox + x * v.k, y: v.oy + y * v.k };
};
export const toTable = (s: { w: number; h: number }, px: number, py: number) => {
  const v = view(s);
  return { x: (px - v.ox) / v.k, y: (py - v.oy) / v.k };
};

/* ------------------------------------------------------------------ */
/* Setup                                                               */
/* ------------------------------------------------------------------ */

export const isSolid = (n: number) => n >= 1 && n <= 7;
export const isStripe = (n: number) => n >= 9 && n <= 15;
export const groupOf = (n: number): Group | null => (isSolid(n) ? "solids" : isStripe(n) ? "stripes" : null);

export function createPool(config: PoolConfig, w: number, h: number): PoolState {
  const s: PoolState = {
    w,
    h,
    config,
    balls: [],
    turn: 0,
    groups: [null, null],
    phase: "aim",
    ballInHand: true,
    kitchen: true,
    breakShot: true,
    breaker: 0,
    shot: newShot(false),
    aim: newAim(),
    frameWins: [0, 0],
    pause: 0,
    message: null,
    winner: null,
    time: 0,
    events: [],
  };
  rack(s, 0);
  return s;
}

const newShot = (clearedBefore: boolean): Shot => ({ firstHit: null, potted: [], scratch: false, clearedBefore });

const newAim = (): Aim => ({ angle: -Math.PI / 2, bridge: null, fine: 0, pull: 0, stroking: false, set: false });

/** The breaker's end: Red breaks from the bottom (y = 2), Blue from the top. */
export const headY = (breaker: number) => (breaker === 0 ? 1.5 : 0.5);
const footY = (breaker: number) => (breaker === 0 ? 0.5 : 1.5);

/** Rack the balls at the foot spot, cue ball on the head spot with ball in hand. */
function rack(s: PoolState, breaker: number) {
  const dir = breaker === 0 ? -1 : 1; // rows go away from the breaker
  const fy = footY(breaker);
  // 8 in the middle, one of each group in the back corners, the rest shuffled.
  const others = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15];
  shuffle(others);
  const solidCorner = others.findIndex(isSolid);
  const sc = others.splice(solidCorner, 1)[0];
  const stripeCorner = others.findIndex(isStripe);
  const st = others.splice(stripeCorner, 1)[0];
  const order: number[] = [];
  const gap = R * 2.01;
  const spots: { x: number; y: number; slot: string }[] = [];
  for (let row = 0; row < 5; row++) {
    for (let k = 0; k <= row; k++) {
      const slot = row === 2 && k === 1 ? "eight" : row === 4 && k === 0 ? "cornerA" : row === 4 && k === 4 ? "cornerB" : "";
      spots.push({ x: 0.5 + (k - row / 2) * gap, y: fy + dir * row * gap * 0.866, slot });
    }
  }
  const swap = Math.random() < 0.5;
  for (const sp of spots) {
    if (sp.slot === "eight") order.push(8);
    else if (sp.slot === "cornerA") order.push(swap ? sc : st);
    else if (sp.slot === "cornerB") order.push(swap ? st : sc);
    else order.push(others.shift()!);
  }
  s.balls = [ball(0, 0.5, headY(breaker))];
  spots.forEach((sp, i) => s.balls.push(ball(order[i], sp.x, sp.y)));
  s.turn = breaker;
  s.breaker = breaker;
  s.groups = [null, null];
  s.phase = "aim";
  s.ballInHand = true;
  s.kitchen = true;
  s.breakShot = true;
  s.aim = newAim();
  s.aim.angle = breaker === 0 ? -Math.PI / 2 : Math.PI / 2;
  s.shot = newShot(false);
}

const ball = (n: number, x: number, y: number): Ball => ({
  n,
  x,
  y,
  vx: 0,
  vy: 0,
  potted: false,
  pocket: -1,
  sunk: 0,
  roll: 0,
  rollDir: 0,
});

function shuffle<T>(a: T[]) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
}

export function resizePool(s: PoolState, w: number, h: number) {
  s.w = w;
  s.h = h;
}

export const cueBall = (s: PoolState) => s.balls[0];

/* ------------------------------------------------------------------ */
/* Player actions                                                      */
/* ------------------------------------------------------------------ */

/** Can the cue ball be put here (ball in hand)? */
export function canPlaceCue(s: PoolState, x: number, y: number) {
  if (x < R || x > TABLE_W - R || y < R || y > TABLE_L - R) return false;
  if (s.kitchen) {
    // Behind the head string on the break.
    if (s.breaker === 0 ? y < headY(0) : y > headY(1)) return false;
  }
  return s.balls.every((b) => b.n === 0 || b.potted || Math.hypot(b.x - x, b.y - y) >= R * 2.02);
}

export function placeCue(s: PoolState, x: number, y: number) {
  if (s.phase !== "aim" || !s.ballInHand) return false;
  // Slide towards the wanted spot as far as allowed.
  const c = cueBall(s);
  if (canPlaceCue(s, x, y)) {
    c.x = x;
    c.y = y;
    return true;
  }
  return false;
}

/** Strike the cue ball along the current aim. power 0…1. */
export function shoot(s: PoolState, power: number) {
  if (s.phase !== "aim") return;
  const c = cueBall(s);
  const p = Math.max(0.03, Math.min(1, power));
  const a = s.aim.angle + s.aim.fine;
  c.vx = Math.cos(a) * MAX_SPEED * p;
  c.vy = Math.sin(a) * MAX_SPEED * p;
  s.phase = "rolling";
  s.ballInHand = false;
  s.shot = newShot(groupCleared(s, s.turn));
  s.aim.pull = 0;
  s.aim.stroking = false;
  s.message = null;
  s.events.push({ type: "strike", power: p });
}

/** Has this player potted every ball of their group? */
export function groupCleared(s: PoolState, player: number) {
  const g = s.groups[player];
  if (!g) return false;
  return s.balls.every((b) => groupOf(b.n) !== g || b.potted);
}

/** Balls of a player's group still on the table. */
export const remaining = (s: PoolState, player: number) => {
  const g = s.groups[player];
  return g ? s.balls.filter((b) => groupOf(b.n) === g && !b.potted).length : null;
};

/* ------------------------------------------------------------------ */
/* Simulation                                                          */
/* ------------------------------------------------------------------ */

export function step(s: PoolState, dt: number) {
  s.time += dt;
  if (s.message) s.message.age += dt;
  for (const b of s.balls) if (b.potted) b.sunk += dt;

  if (s.phase === "frameOver") {
    s.pause -= dt;
    if (s.pause <= 0) rack(s, 1 - s.breaker);
    return;
  }
  if (s.phase !== "rolling") return;

  const h = dt / SUBSTEPS;
  for (let k = 0; k < SUBSTEPS; k++) {
    for (const b of s.balls) {
      if (b.potted) continue;
      b.x += b.vx * h;
      b.y += b.vy * h;
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 0) {
        b.roll += sp * h;
        b.rollDir = Math.atan2(b.vy, b.vx);
        const ns = Math.max(0, sp - (ROLL_DECEL + DRAG * sp) * h);
        b.vx *= ns / sp;
        b.vy *= ns / sp;
      }
    }
    collideBalls(s);
    for (const b of s.balls) if (!b.potted) cushions(s, b);
    for (const b of s.balls) if (!b.potted) checkPocket(s, b);
  }

  const moving = s.balls.some((b) => !b.potted && Math.hypot(b.vx, b.vy) > 0.004);
  if (!moving) {
    for (const b of s.balls) b.vx = b.vy = 0;
    endShot(s);
  }
}

function collideBalls(s: PoolState) {
  const list = s.balls.filter((b) => !b.potted);
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= 4 * R * R || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      // Separate
      const overlap = 2 * R - d;
      a.x -= (nx * overlap) / 2;
      a.y -= (ny * overlap) / 2;
      b.x += (nx * overlap) / 2;
      b.y += (ny * overlap) / 2;
      // Equal masses: swap the normal components (with a little loss).
      const va = a.vx * nx + a.vy * ny;
      const vb = b.vx * nx + b.vy * ny;
      const rel = va - vb;
      if (rel <= 0) continue;
      const imp = ((1 + BALL_RESTITUTION) / 2) * rel;
      a.vx -= imp * nx;
      a.vy -= imp * ny;
      b.vx += imp * nx;
      b.vy += imp * ny;
      if (s.shot.firstHit === null) {
        if (a.n === 0) s.shot.firstHit = b.n;
        else if (b.n === 0) s.shot.firstHit = a.n;
      }
      s.events.push({ type: "click", speed: rel });
    }
  }
}

function cushions(s: PoolState, b: Ball) {
  for (const c of CUSHIONS) {
    if (c.vertical) {
      if (b.y < c.from || b.y > c.to) continue;
      if (c.at === 0 && b.x < R) {
        b.x = R;
        if (b.vx < 0) bounce(s, b, "x");
      } else if (c.at === 1 && b.x > 1 - R) {
        b.x = 1 - R;
        if (b.vx > 0) bounce(s, b, "x");
      }
    } else {
      if (b.x < c.from || b.x > c.to) continue;
      if (c.at === 0 && b.y < R) {
        b.y = R;
        if (b.vy < 0) bounce(s, b, "y");
      } else if (c.at === 2 && b.y > 2 - R) {
        b.y = 2 - R;
        if (b.vy > 0) bounce(s, b, "y");
      }
    }
  }
  // Cushion noses at the pocket mouths.
  for (const j of JAWS) {
    const dx = b.x - j.x;
    const dy = b.y - j.y;
    const d = Math.hypot(dx, dy);
    if (d >= R || d === 0) continue;
    const nx = dx / d;
    const ny = dy / d;
    b.x = j.x + nx * R;
    b.y = j.y + ny * R;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      b.vx -= (1 + JAW_RESTITUTION) * vn * nx;
      b.vy -= (1 + JAW_RESTITUTION) * vn * ny;
      s.events.push({ type: "rail", speed: -vn });
    }
  }
}

function bounce(s: PoolState, b: Ball, axis: "x" | "y") {
  const v = axis === "x" ? b.vx : b.vy;
  s.events.push({ type: "rail", speed: Math.abs(v) });
  if (axis === "x") {
    b.vx = -b.vx * CUSHION_RESTITUTION;
    b.vy *= 0.97;
  } else {
    b.vy = -b.vy * CUSHION_RESTITUTION;
    b.vx *= 0.97;
  }
}

function checkPocket(s: PoolState, b: Ball) {
  let pocket = POCKETS.findIndex((p) => Math.hypot(b.x - p.x, b.y - p.y) < p.r);
  // Anything that got past the cushion line (through a mouth) drops too.
  const out = b.x < -R * 0.6 || b.x > TABLE_W + R * 0.6 || b.y < -R * 0.6 || b.y > TABLE_L + R * 0.6;
  if (pocket < 0 && out) {
    let best = Infinity;
    POCKETS.forEach((p, i) => {
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      if (d < best) {
        best = d;
        pocket = i;
      }
    });
  }
  if (pocket < 0) return;
  b.potted = true;
  b.pocket = pocket;
  b.sunk = 0;
  b.x = POCKETS[pocket].x;
  b.y = POCKETS[pocket].y;
  b.vx = b.vy = 0;
  if (b.n === 0) s.shot.scratch = true;
  else s.shot.potted.push(b.n);
  s.events.push({ type: "pocket", n: b.n });
}

/** Everything has stopped: apply the rules and decide whose turn it is. */
function endShot(s: PoolState) {
  const me = s.turn;
  const opp = 1 - me;
  const sh = s.shot;
  const mine = s.groups[me];
  const eightPotted = sh.potted.includes(8);

  let foul = sh.scratch || sh.firstHit === null;
  let why = sh.scratch ? "Scratch!" : sh.firstHit === null ? "No ball hit" : "";
  if (!foul && sh.firstHit !== null) {
    if (mine) {
      const legal = sh.clearedBefore ? sh.firstHit === 8 : groupOf(sh.firstHit) === mine;
      if (!legal) {
        foul = true;
        why = "Wrong ball first";
      }
    } else if (sh.firstHit === 8 && !s.breakShot) {
      foul = true;
      why = "Hit the 8 first";
    }
  }

  // The 8-ball decides the frame (except on the break, where it's re-spotted).
  if (eightPotted) {
    if (s.breakShot) {
      respot8(s);
    } else {
      const won = sh.clearedBefore && !foul;
      return endFrame(s, won ? me : opp, won ? "8-ball down!" : sh.clearedBefore ? "Fouled on the 8" : "8-ball too early");
    }
  }

  // First legal pot after the break claims a group.
  if (!foul && !mine && !s.breakShot) {
    const first = sh.potted.find((n) => groupOf(n) !== null);
    if (first !== undefined) {
      const g = groupOf(first)!;
      s.groups[me] = g;
      s.groups[opp] = g === "solids" ? "stripes" : "solids";
      say(s, `${PLAYERS[me].name} takes ${g.toUpperCase()}`, PLAYERS[me].color);
    }
  }

  const potsOwn = sh.potted.some((n) => {
    const g = groupOf(n);
    if (g === null) return false;
    return s.groups[me] === null || s.groups[me] === g;
  });

  s.breakShot = false;
  s.kitchen = false;
  s.phase = "aim";
  s.aim = newAim();
  s.aim.angle = s.turn === 0 ? -Math.PI / 2 : Math.PI / 2;

  if (sh.scratch) {
    const c = cueBall(s);
    c.potted = false;
    c.sunk = 0;
    c.x = 0.5;
    c.y = 1;
    if (!canPlaceCue(s, c.x, c.y)) freeSpot(s, c);
  }
  if (foul) {
    s.turn = opp;
    s.ballInHand = true;
    s.events.push({ type: "foul" });
    say(s, `Foul: ${why} ${PLAYERS[opp].name} has ball in hand`, "#ffd23d");
  } else if (!potsOwn) {
    s.turn = opp;
    s.events.push({ type: "turn" });
    if (!s.message || s.message.age > 0) say(s, `${PLAYERS[opp].name}'s turn`, PLAYERS[opp].color);
  } else if (!s.message || s.message.age > 0) {
    say(s, "Shoot again", PLAYERS[me].color);
  }
  s.aim.angle = s.turn === 0 ? -Math.PI / 2 : Math.PI / 2;
}

function respot8(s: PoolState) {
  const b = s.balls.find((b) => b.n === 8)!;
  b.potted = false;
  b.sunk = 0;
  b.x = 0.5;
  b.y = footY(s.breaker);
  if (s.balls.some((o) => o !== b && !o.potted && Math.hypot(o.x - b.x, o.y - b.y) < R * 2)) freeSpot(s, b);
  s.shot.potted = s.shot.potted.filter((n) => n !== 8);
}

/** Put a ball back on the table at the nearest free spot along the long axis. */
function freeSpot(s: PoolState, b: Ball) {
  for (let k = 0; k < 200; k++) {
    const y = b.y + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * R * 0.5;
    if (y < R || y > TABLE_L - R) continue;
    if (s.balls.every((o) => o === b || o.potted || Math.hypot(o.x - b.x, o.y - y) >= R * 2.02)) {
      b.y = y;
      return;
    }
  }
}

function endFrame(s: PoolState, winner: number, why: string) {
  s.frameWins[winner] += 1;
  s.events.push({ type: "frame", winner });
  if (s.frameWins[winner] >= s.config.frames) {
    s.phase = "over";
    s.winner = winner;
    s.events.push({ type: "match", winner });
    say(s, `${why} ${PLAYERS[winner].name} wins!`, PLAYERS[winner].color);
  } else {
    s.phase = "frameOver";
    s.pause = FRAME_PAUSE;
    say(s, `${why} Frame to ${PLAYERS[winner].name}`, PLAYERS[winner].color);
  }
}

function say(s: PoolState, text: string, color: string) {
  s.message = { text, color, age: 0 };
}

/* ------------------------------------------------------------------ */
/* Aiming aid                                                          */
/* ------------------------------------------------------------------ */

/**
 * Where the cue ball would first touch something along the aim: another
 * ball (with the direction it would send it) or a cushion.
 */
export function predict(s: PoolState) {
  const c = cueBall(s);
  const a = s.aim.angle + s.aim.fine;
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  let best = Infinity;
  let hit: Ball | null = null;
  for (const b of s.balls) {
    if (b.n === 0 || b.potted) continue;
    // Ray vs circle of radius 2R round the target ball.
    const fx = c.x - b.x;
    const fy = c.y - b.y;
    const bq = fx * dx + fy * dy;
    const cq = fx * fx + fy * fy - 4 * R * R;
    const disc = bq * bq - cq;
    if (disc < 0) continue;
    const t = -bq - Math.sqrt(disc);
    if (t > 0 && t < best) {
      best = t;
      hit = b;
    }
  }
  // Cushion distance
  let wall = Infinity;
  if (dx > 0) wall = Math.min(wall, (TABLE_W - R - c.x) / dx);
  if (dx < 0) wall = Math.min(wall, (R - c.x) / dx);
  if (dy > 0) wall = Math.min(wall, (TABLE_L - R - c.y) / dy);
  if (dy < 0) wall = Math.min(wall, (R - c.y) / dy);
  if (hit && best < wall) {
    const gx = c.x + dx * best;
    const gy = c.y + dy * best;
    const ox = hit.x - gx;
    const oy = hit.y - gy;
    const ol = Math.hypot(ox, oy) || 1;
    return { kind: "ball" as const, x: gx, y: gy, ball: hit, dir: { x: ox / ol, y: oy / ol } };
  }
  return { kind: "wall" as const, x: c.x + dx * wall, y: c.y + dy * wall, ball: null, dir: null };
}
