/**
 * Finger Football — pure game logic (no React, no DOM).
 *
 * Two people, one at each end of the phone, each managing a team of two
 * little footballers. Drag a footballer with your finger; it runs after the
 * finger (up to a top speed). Footballers kick the ball in the direction
 * they are running, harder the faster they run; a footballer standing still
 * traps the ball, so you can pass between your two. Score in the opponent's
 * goal.
 */

export interface MatchConfig {
  goalsToWin: number;
}

export const TEAMS = [
  { name: "Red", color: "#ff4d6d" }, // bottom, attacks upwards
  { name: "Blue", color: "#3d9bff" }, // top, attacks downwards
];

export const PLAYERS_PER_TEAM = 2;

export interface Footballer {
  team: number;
  /** Shirt number, 1 or 2. */
  num: number;
  x: number;
  y: number;
  /** Position at the start of this frame. */
  px: number;
  py: number;
  /** Velocity over the last frame (px/s). */
  vx: number;
  vy: number;
  /** Pointer currently steering this footballer, if any. */
  holder: number | null;
  /** Finger → footballer offset, so grabbing doesn't make it jump. */
  offX: number;
  offY: number;
  /** Where the finger wants it to be. */
  tx: number;
  ty: number;
  /** Direction it faces (radians), turns towards where it runs. */
  facing: number;
  /** Seconds since it last kicked (limits sound spam while dribbling). */
  sinceKick: number;
  /** 1 → 0 pulse after a kick. */
  pulse: number;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  /** Rolling angle for the drawing. */
  roll: number;
  /** Team that touched it last. */
  lastTouch: number | null;
}

export interface Confetti {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  color: string;
  age: number;
}

export type MatchEvent =
  | { type: "count" }
  | { type: "whistle" }
  | { type: "kick"; power: number }
  | { type: "trap" }
  | { type: "wall" }
  | { type: "post" }
  | { type: "goal"; team: number }
  | { type: "final" };

export interface MatchState {
  w: number;
  h: number;
  config: MatchConfig;
  ball: Ball;
  players: Footballer[];
  /** Active touches by pointer id (only ones steering a footballer). */
  touches: Map<number, { x: number; y: number }>;
  score: [number, number];
  phase: "kickoff" | "play" | "goal" | "over";
  /** Seconds left in the current kickoff countdown / goal celebration. */
  timer: number;
  /** Team that scored last (for the celebration). */
  scorer: number | null;
  winner: number | null;
  time: number;
  confetti: Confetti[];
  /** 1 → 0 net shake after a goal, per team's goal. */
  netShake: [number, number];
  events: MatchEvent[];
}

/* ------------------------------------------------------------------ */
/* Tuning                                                              */
/* ------------------------------------------------------------------ */

const KICKOFF = 2.4;
const CELEBRATE = 1.8;
/** Top running speed of a footballer (× pitch width per second). */
const RUN_SPEED = 2.6;
/** Bounciness off a running footballer, and off a nearly still one (a trap). */
const KICK_RESTITUTION = 0.45;
const TRAP_RESTITUTION = 0.05;
/** Slower than this (× pitch width per second) counts as standing still. */
const TRAP_SPEED = 0.35;
const WALL_RESTITUTION = 0.72;
const POST_RESTITUTION = 0.8;
/** Rolling friction: exponential + a little constant drag. */
const FRICTION = 0.9;
const DRAG = 0.12;
const MAX_SPEED = 1.9; // × pitch height per second
/** How close (× footballer radius) a touch must be to grab that footballer. */
const GRAB_REACH = 2.4;

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

export function field(s: MatchState) {
  const mx = s.w * 0.04;
  const my = s.h * 0.05;
  return { x: mx, y: my, w: s.w - 2 * mx, h: s.h - 2 * my };
}

/** Goal mouth: x range of the opening, and the y of each goal line. */
export function goalMouth(s: MatchState) {
  const f = field(s);
  const half = f.w * 0.2;
  return {
    left: s.w / 2 - half,
    right: s.w / 2 + half,
    top: f.y, // Blue's goal line — Red scores here
    bottom: f.y + f.h, // Red's goal line — Blue scores here
    depth: f.y,
  };
}

export const postRadius = (s: MatchState) => s.w * 0.013;
export const playerRadius = (s: MatchState) => s.w * 0.055;
const ballRadius = (s: MatchState) => s.w * 0.042;

export function posts(s: MatchState) {
  const g = goalMouth(s);
  return [
    { x: g.left, y: g.top },
    { x: g.right, y: g.top },
    { x: g.left, y: g.bottom },
    { x: g.right, y: g.bottom },
  ];
}

/**
 * Starting positions (fractions of the screen): a defender in front of goal
 * and a forward near the centre. Blue mirrors Red through the centre spot.
 */
const FORMATION: [number, number][] = [
  [0.5, 0.84], // #1 defender
  [0.38, 0.6], // #2 forward
];

function formationSpot(s: MatchState, team: number, num: number) {
  const [fx, fy] = FORMATION[num - 1];
  return team === 0 ? { x: fx * s.w, y: fy * s.h } : { x: (1 - fx) * s.w, y: (1 - fy) * s.h };
}

/* ------------------------------------------------------------------ */
/* Lifecycle                                                           */
/* ------------------------------------------------------------------ */

export function createMatch(config: MatchConfig, w: number, h: number): MatchState {
  const s: MatchState = {
    w,
    h,
    config,
    ball: { x: w / 2, y: h / 2, vx: 0, vy: 0, r: 0, roll: 0, lastTouch: null },
    players: [],
    touches: new Map(),
    score: [0, 0],
    phase: "kickoff",
    timer: KICKOFF,
    scorer: null,
    winner: null,
    time: 0,
    confetti: [],
    netShake: [0, 0],
    events: [{ type: "count" }],
  };
  s.ball.r = ballRadius(s);
  for (const team of [0, 1]) {
    for (let num = 1; num <= PLAYERS_PER_TEAM; num++) {
      const p = formationSpot(s, team, num);
      s.players.push({
        team,
        num,
        x: p.x,
        y: p.y,
        px: p.x,
        py: p.y,
        vx: 0,
        vy: 0,
        holder: null,
        offX: 0,
        offY: 0,
        tx: p.x,
        ty: p.y,
        facing: team === 0 ? -Math.PI / 2 : Math.PI / 2,
        sinceKick: 1,
        pulse: 0,
      });
    }
  }
  return s;
}

export function resizeMatch(s: MatchState, w: number, h: number) {
  const sx = w / s.w;
  const sy = h / s.h;
  s.ball.x *= sx;
  s.ball.y *= sy;
  s.ball.vx *= sx;
  s.ball.vy *= sy;
  for (const p of s.players) {
    p.x *= sx;
    p.y *= sy;
    p.px = p.x;
    p.py = p.y;
    p.tx *= sx;
    p.ty *= sy;
    p.offX *= sx;
    p.offY *= sy;
  }
  for (const t of s.touches.values()) {
    t.x *= sx;
    t.y *= sy;
  }
  s.w = w;
  s.h = h;
  s.ball.r = ballRadius(s);
}

/** Ball to the centre (nudged towards the team that conceded), players to formation. */
function restart(s: MatchState, towardTeam: number | null) {
  const offset = towardTeam === null ? 0 : (towardTeam === 0 ? 1 : -1) * s.h * 0.06;
  s.ball.x = s.w / 2;
  s.ball.y = s.h / 2 + offset;
  s.ball.vx = 0;
  s.ball.vy = 0;
  s.ball.lastTouch = null;
  for (const p of s.players) {
    const spot = formationSpot(s, p.team, p.num);
    p.x = p.px = p.tx = spot.x;
    p.y = p.py = p.ty = spot.y;
    p.vx = p.vy = 0;
    p.facing = p.team === 0 ? -Math.PI / 2 : Math.PI / 2;
    // Anyone still holding on keeps steering, from the new spot.
    const t = p.holder === null ? null : s.touches.get(p.holder);
    if (t) {
      p.offX = p.x - t.x;
      p.offY = p.y - t.y;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Input                                                               */
/* ------------------------------------------------------------------ */

/**
 * A finger touches down. If it lands on (or near) a footballer, it picks
 * that one up. Otherwise the nearest free footballer of the team whose half
 * was touched runs to the finger.
 */
export function touchDown(s: MatchState, id: number, x: number, y: number): boolean {
  if (s.phase === "over") return false;
  const free = s.players.filter((p) => p.holder === null);
  if (!free.length) return false;
  const dist = (p: Footballer) => Math.hypot(p.x - x, p.y - y);
  const nearest = free.reduce((a, b) => (dist(a) <= dist(b) ? a : b));

  let pick: Footballer | undefined;
  let offX = 0;
  let offY = 0;
  if (dist(nearest) <= playerRadius(s) * GRAB_REACH) {
    pick = nearest;
    offX = pick.x - x;
    offY = pick.y - y;
  } else {
    const team = y > s.h / 2 ? 0 : 1;
    const mine = free.filter((p) => p.team === team);
    if (!mine.length) return false;
    pick = mine.reduce((a, b) => (dist(a) <= dist(b) ? a : b));
  }
  pick.holder = id;
  pick.offX = offX;
  pick.offY = offY;
  pick.tx = x + offX;
  pick.ty = y + offY;
  s.touches.set(id, { x, y });
  return true;
}

export function touchMove(s: MatchState, id: number, x: number, y: number) {
  const t = s.touches.get(id);
  if (!t) return;
  t.x = x;
  t.y = y;
  const p = s.players.find((p) => p.holder === id);
  if (p) {
    p.tx = x + p.offX;
    p.ty = y + p.offY;
  }
}

export function touchUp(s: MatchState, id: number) {
  s.touches.delete(id);
  for (const p of s.players) {
    if (p.holder === id) {
      p.holder = null;
      p.tx = p.x;
      p.ty = p.y;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Simulation                                                          */
/* ------------------------------------------------------------------ */

export function step(s: MatchState, dt: number) {
  s.time += dt;
  s.netShake = [Math.max(0, s.netShake[0] - dt * 2), Math.max(0, s.netShake[1] - dt * 2)];
  for (const c of s.confetti) {
    c.age += dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vx *= Math.exp(-2 * dt);
    c.vy *= Math.exp(-2 * dt);
    c.rot += dt * 6;
  }
  s.confetti = s.confetti.filter((c) => c.age < 1.6);
  for (const p of s.players) {
    p.sinceKick += dt;
    p.pulse = Math.max(0, p.pulse - dt * 4);
  }

  if (s.phase === "kickoff") {
    const before = Math.ceil((s.timer / KICKOFF) * 3);
    s.timer -= dt;
    if (s.timer > 0 && Math.ceil((s.timer / KICKOFF) * 3) < before) s.events.push({ type: "count" });
    if (s.timer <= 0) {
      s.phase = "play";
      s.events.push({ type: "whistle" });
    }
    settle(s, dt);
    return;
  }

  if (s.phase === "goal") {
    s.timer -= dt;
    rollBall(s, dt, false);
    if (s.timer <= 0) {
      restart(s, s.scorer === null ? null : 1 - s.scorer);
      s.phase = "play";
      s.events.push({ type: "whistle" });
    }
    settle(s, dt);
    return;
  }

  if (s.phase === "play") {
    run(s, dt);
    rollBall(s, dt, true);
  }
  settle(s, dt);
}

/** Footballers run towards their fingers (capped speed) and shoulder each other apart. */
function run(s: MatchState, dt: number) {
  const f = field(s);
  const r = playerRadius(s);
  const maxStep = RUN_SPEED * s.w * dt;
  for (const p of s.players) {
    if (p.holder === null) continue;
    const tx = Math.max(f.x + r, Math.min(f.x + f.w - r, p.tx));
    const ty = Math.max(f.y + r, Math.min(f.y + f.h - r, p.ty));
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.hypot(dx, dy);
    const k = d > maxStep ? maxStep / d : 1;
    p.x += dx * k;
    p.y += dy * k;
  }
  // Players can't overlap: push pairs apart. Someone being steered is
  // "heavier" than someone standing around, so they barge them aside.
  for (let iter = 0; iter < 3; iter++) {
    for (let i = 0; i < s.players.length; i++) {
      for (let j = i + 1; j < s.players.length; j++) {
        const a = s.players[i];
        const b = s.players[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.01;
        const overlap = 2 * r - d;
        if (overlap <= 0) continue;
        const nx = dx / d;
        const ny = dy / d;
        const aHeld = a.holder !== null;
        const bHeld = b.holder !== null;
        const shareA = aHeld === bHeld ? 0.5 : aHeld ? 0 : 1;
        a.x -= nx * overlap * shareA;
        a.y -= ny * overlap * shareA;
        b.x += nx * overlap * (1 - shareA);
        b.y += ny * overlap * (1 - shareA);
      }
    }
  }
  for (const p of s.players) {
    p.x = Math.max(f.x + r, Math.min(f.x + f.w - r, p.x));
    p.y = Math.max(f.y + r, Math.min(f.y + f.h - r, p.y));
  }
}

/** End of frame: record velocities and facing, then this position becomes "previous". */
function settle(s: MatchState, dt: number) {
  for (const p of s.players) {
    p.vx = (p.x - p.px) / dt;
    p.vy = (p.y - p.py) / dt;
    if (Math.hypot(p.vx, p.vy) > s.w * 0.2) {
      const want = Math.atan2(p.vy, p.vx);
      let diff = want - p.facing;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      p.facing += diff * Math.min(1, dt * 14);
    }
    p.px = p.x;
    p.py = p.y;
  }
}

/**
 * Move the ball (and footballers along their paths) in small sub-steps so
 * neither a fast ball nor a fast run can skip past each other.
 */
function rollBall(s: MatchState, dt: number, live: boolean) {
  const b = s.ball;
  let longest = Math.hypot(b.vx, b.vy) * dt;
  for (const p of s.players) longest = Math.max(longest, Math.hypot(p.x - p.px, p.y - p.py));
  const steps = Math.min(40, Math.max(1, Math.ceil(longest / (b.r * 0.4))));
  const h = dt / steps;

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    b.x += b.vx * h;
    b.y += b.vy * h;
    if (live) {
      for (const p of s.players) {
        touchBall(s, p, p.px + (p.x - p.px) * t, p.py + (p.y - p.py) * t, dt);
      }
    }
    for (const q of posts(s)) bounceOffPost(s, q.x, q.y);
    walls(s);
    if (live && checkGoal(s)) return;
  }

  // Rolling friction.
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > 0) {
    const slowed = Math.max(0, speed * Math.exp(-FRICTION * dt) - DRAG * s.h * dt);
    b.vx *= slowed / speed;
    b.vy *= slowed / speed;
    b.roll += (speed * dt) / b.r;
  }
}

/** Ball vs one footballer at position (fx, fy) this sub-step. */
function touchBall(s: MatchState, p: Footballer, fx: number, fy: number, dt: number) {
  const b = s.ball;
  const dx = b.x - fx;
  const dy = b.y - fy;
  const dist = Math.hypot(dx, dy);
  const minDist = playerRadius(s) + b.r;
  if (dist >= minDist) return;
  const nx = dist > 0 ? dx / dist : 0;
  const ny = dist > 0 ? dy / dist : p.team === 0 ? -1 : 1;
  // Push the ball out of the footballer.
  b.x = fx + nx * minDist;
  b.y = fy + ny * minDist;

  // This frame's running velocity.
  const pvx = (p.x - p.px) / dt;
  const pvy = (p.y - p.py) / dt;
  const still = Math.hypot(pvx, pvy) < TRAP_SPEED * s.w;
  const rvx = b.vx - pvx;
  const rvy = b.vy - pvy;
  const vn = rvx * nx + rvy * ny;
  if (vn >= 0) return; // already separating
  const e = still ? TRAP_RESTITUTION : KICK_RESTITUTION;
  const before = Math.hypot(b.vx, b.vy);
  b.vx -= (1 + e) * vn * nx;
  b.vy -= (1 + e) * vn * ny;
  if (still) {
    // Trap: kill most of the sideways roll too, so the ball settles at their feet.
    const tx = -ny;
    const ty = nx;
    const vt = b.vx * tx + b.vy * ty;
    b.vx -= 0.6 * vt * tx;
    b.vy -= 0.6 * vt * ty;
  }
  const max = MAX_SPEED * s.h;
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > max) {
    b.vx *= max / speed;
    b.vy *= max / speed;
  }
  b.lastTouch = p.team;

  if (p.sinceKick > 0.12) {
    const change = Math.abs(Math.hypot(b.vx, b.vy) - before) + Math.abs(vn) * 0.5;
    if (still && before > s.w * 0.4) {
      s.events.push({ type: "trap" });
      p.sinceKick = 0;
    } else if (!still && change > s.w * 0.3) {
      s.events.push({ type: "kick", power: Math.min(1, Math.hypot(b.vx, b.vy) / max) });
      p.sinceKick = 0;
      p.pulse = 1;
    }
  }
}

function bounceOffPost(s: MatchState, px: number, py: number) {
  const b = s.ball;
  const pr = postRadius(s);
  const dx = b.x - px;
  const dy = b.y - py;
  const dist = Math.hypot(dx, dy);
  const minDist = pr + b.r;
  if (dist >= minDist || dist === 0) return;
  const nx = dx / dist;
  const ny = dy / dist;
  b.x = px + nx * minDist;
  b.y = py + ny * minDist;
  const vn = b.vx * nx + b.vy * ny;
  if (vn >= 0) return;
  b.vx -= (1 + POST_RESTITUTION) * vn * nx;
  b.vy -= (1 + POST_RESTITUTION) * vn * ny;
  if (Math.abs(vn) > s.w * 0.2) s.events.push({ type: "post" });
}

/** Side lines, the end lines either side of each goal, and the nets. */
function walls(s: MatchState) {
  const b = s.ball;
  const f = field(s);
  const g = goalMouth(s);
  const loud = (v: number) => Math.abs(v) > s.w * 0.25;
  if (b.x - b.r < f.x) {
    b.x = f.x + b.r;
    if (loud(b.vx)) s.events.push({ type: "wall" });
    b.vx = Math.abs(b.vx) * WALL_RESTITUTION;
  } else if (b.x + b.r > f.x + f.w) {
    b.x = f.x + f.w - b.r;
    if (loud(b.vx)) s.events.push({ type: "wall" });
    b.vx = -Math.abs(b.vx) * WALL_RESTITUTION;
  }
  const inGoal = b.y < f.y || b.y > f.y + f.h;
  if (inGoal) {
    // In the net: side netting keeps it between the posts, the back of the
    // net swallows its speed so it doesn't roll back out.
    const minX = g.left + b.r;
    const maxX = g.right - b.r;
    if (b.x < minX || b.x > maxX) {
      b.x = Math.max(minX, Math.min(maxX, b.x));
      b.vx = 0;
    }
    if (b.y - b.r < 0 || b.y + b.r > s.h) {
      b.y = Math.max(b.r, Math.min(s.h - b.r, b.y));
      b.vy = 0;
      b.vx *= 0.3;
    }
    return;
  }
  const inMouth = b.x > g.left && b.x < g.right;
  if (!inMouth) {
    if (b.y - b.r < f.y) {
      b.y = f.y + b.r;
      if (loud(b.vy)) s.events.push({ type: "wall" });
      b.vy = Math.abs(b.vy) * WALL_RESTITUTION;
    } else if (b.y + b.r > f.y + f.h) {
      b.y = f.y + f.h - b.r;
      if (loud(b.vy)) s.events.push({ type: "wall" });
      b.vy = -Math.abs(b.vy) * WALL_RESTITUTION;
    }
  }
}

/** Ball centre over a goal line between the posts → goal. */
function checkGoal(s: MatchState): boolean {
  const b = s.ball;
  const g = goalMouth(s);
  if (b.x <= g.left || b.x >= g.right) return false;
  let team: number | null = null;
  if (b.y < g.top) team = 0; // Red scores in the top goal
  else if (b.y > g.bottom) team = 1; // Blue scores in the bottom goal
  if (team === null) return false;

  s.score[team] += 1;
  s.scorer = team;
  s.netShake[team === 0 ? 1 : 0] = 1;
  s.events.push({ type: "goal", team });
  burstConfetti(s, b.x, team === 0 ? g.top : g.bottom, TEAMS[team].color);

  if (s.score[team] >= s.config.goalsToWin) {
    s.phase = "over";
    s.winner = team;
    s.events.push({ type: "final" });
  } else {
    s.phase = "goal";
    s.timer = CELEBRATE;
  }
  return true;
}

function burstConfetti(s: MatchState, x: number, y: number, color: string) {
  const colors = [color, "#ffffff", color, "#ffd23d"];
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = s.w * (0.4 + Math.random() * 1.4);
    s.confetti.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      rot: Math.random() * 6,
      color: colors[i % colors.length],
      age: Math.random() * 0.3,
    });
  }
}
