/**
 * Paddle Battle — pure game logic (no React, no DOM).
 *
 * Up to four players sit around the phone, one per screen edge.
 * Each defends their edge with a paddle; letting a ball past costs a life.
 * A player with no lives left is out and their edge becomes a wall.
 * Last player standing wins.
 *
 * Power-ups (optional) float in the middle. A ball that touches one gives it
 * to the player who hit that ball last.
 */

import {
  DURATION,
  POWERUPS,
  randomPowerUp,
  type PowerUpKind,
} from "./powerups";

export type Side = "bottom" | "top" | "left" | "right";
export type PlayerCount = 2 | 3 | 4;

export interface GameConfig {
  players: PlayerCount;
  lives: number;
  powerUps: boolean;
}

export const PLAYER_STYLES: { name: string; color: string; side: Side }[] = [
  { name: "Pink", color: "#ff4d8d", side: "bottom" },
  { name: "Cyan", color: "#3dd6ff", side: "top" },
  { name: "Yellow", color: "#ffd23d", side: "left" },
  { name: "Lime", color: "#7dff6b", side: "right" },
];

export const SIDES: Side[] = ["bottom", "top", "left", "right"];

/** Seconds remaining on each timed effect (0 = inactive). */
export interface Effects {
  grow: number;
  shrink: number;
  ice: number;
  shield: number;
}

export interface Player {
  index: number;
  name: string;
  color: string;
  side: Side;
  lives: number;
  alive: boolean;
  /** Paddle centre along its edge (x for top/bottom, y for left/right). */
  pos: number;
  /** Where the player's finger wants the paddle. */
  target: number;
  /** 1 → 0 flash after losing a life. */
  flash: number;
  effects: Effects;
}

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  trail: { x: number; y: number }[];
  /** Who touched it last — they collect any power-up it hits. */
  lastHitter: number | null;
  /** Paddle hits on this ball; drives its speed. */
  hits: number;
  dead: boolean;
}

export interface PowerUpItem {
  kind: PowerUpKind;
  x: number;
  y: number;
  r: number;
  age: number;
  life: number;
}

/** Short text shown at a player's edge, facing them. */
export interface Toast {
  text: string;
  player: number;
  color: string;
  age: number;
}

/** Expanding ring where something happened. */
export interface Burst {
  x: number;
  y: number;
  color: string;
  age: number;
}

export type Phase = "countdown" | "play" | "over";

/** Things that happened this frame, for sound effects. Drained by the UI. */
export type GameEvent =
  | { type: "count" }
  | { type: "serve" }
  | { type: "paddle"; player: number; speed: number }
  | { type: "wall" }
  | { type: "lifeLost"; eliminated: boolean }
  | { type: "powerup"; kind: PowerUpKind }
  | { type: "shield" }
  | { type: "over" };

export interface GameState {
  w: number;
  h: number;
  config: GameConfig;
  players: Player[];
  balls: Ball[];
  items: PowerUpItem[];
  toasts: Toast[];
  bursts: Burst[];
  phase: Phase;
  /** Seconds left before the serve. */
  countdown: number;
  /** Shows 3-2-1 only before the very first serve. */
  firstServe: boolean;
  servingTo: number;
  winner: number | null;
  /**
   * 3–4 players: square arena with players on adjacent edges, so corners
   * between two active players get a solid block.
   */
  multiSide: boolean;
  shake: number;
  /** Seconds of play until the next power-up appears. */
  nextSpawn: number;
  /** Total paddle hits in the game (handy for tests). */
  totalHits: number;
  events: GameEvent[];
}

/* ------------------------------------------------------------------ */
/* Tuning                                                              */
/* ------------------------------------------------------------------ */

const FIRST_COUNTDOWN = 3;
const SERVE_COUNTDOWN = 1.2;
const MAX_BOUNCE_ANGLE = (55 * Math.PI) / 180;
const SERVE_SPREAD = (25 * Math.PI) / 180;
const MAX_BALLS = 5;
const MAX_ITEMS = 2;
const ITEM_LIFE = 12;
const FIRST_SPAWN = 4;
const spawnGap = () => 5 + Math.random() * 4;
const TOAST_LIFE = 1.6;
const BURST_LIFE = 0.5;
const GROW_FACTOR = 1.5;
const SHRINK_FACTOR = 0.6;
/** Paddle follow rate (per second): normal vs frozen. */
const FOLLOW = 28;
const FOLLOW_ICED = 4;

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */

export const unit = (s: GameState) => Math.min(s.w, s.h);
const isHorizontal = (side: Side) => side === "bottom" || side === "top";
export const sideLength = (s: GameState, side: Side) =>
  isHorizontal(side) ? s.w : s.h;

/** Distance from screen edge to the outer face of the paddle. */
export const paddleInset = (s: GameState) => unit(s) * 0.075;
export const paddleThickness = (s: GameState) => unit(s) * 0.03;
export const cornerSize = (s: GameState) =>
  paddleInset(s) + paddleThickness(s) + unit(s) * 0.05;
const ballRadius = (s: GameState) => unit(s) * 0.028;
const itemRadius = (s: GameState) => unit(s) * 0.05;

/** Current paddle length including grow/shrink effects. */
export function paddleLength(s: GameState, p: Player): number {
  let len = sideLength(s, p.side) * (s.multiSide ? 0.22 : 0.26);
  if (p.effects.grow > 0) len *= GROW_FACTOR;
  if (p.effects.shrink > 0) len *= SHRINK_FACTOR;
  return len;
}

/** A corner block sits between two adjacent edges that are both defended. */
const CORNERS: { a: Side; b: Side; at: (s: GameState, c: number) => Rect }[] = [
  { a: "top", b: "left", at: (_, c) => ({ x: 0, y: 0, w: c, h: c }) },
  { a: "top", b: "right", at: (s, c) => ({ x: s.w - c, y: 0, w: c, h: c }) },
  { a: "bottom", b: "left", at: (s, c) => ({ x: 0, y: s.h - c, w: c, h: c }) },
  {
    a: "bottom",
    b: "right",
    at: (s, c) => ({ x: s.w - c, y: s.h - c, w: c, h: c }),
  },
];

const baseSpeed = (s: GameState) => unit(s) * 0.85;
const maxSpeed = (s: GameState) => unit(s) * 2.8;

/** Inward-pointing normal and along-edge tangent for each side. */
const NORMAL: Record<Side, [number, number]> = {
  bottom: [0, -1],
  top: [0, 1],
  left: [1, 0],
  right: [-1, 0],
};
const tangent = (side: Side): [number, number] =>
  isHorizontal(side) ? [1, 0] : [0, 1];

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function paddleRect(s: GameState, p: Player): Rect {
  const len = paddleLength(s, p);
  const inset = paddleInset(s);
  const t = paddleThickness(s);
  switch (p.side) {
    case "bottom":
      return { x: p.pos - len / 2, y: s.h - inset - t, w: len, h: t };
    case "top":
      return { x: p.pos - len / 2, y: inset, w: len, h: t };
    case "left":
      return { x: inset, y: p.pos - len / 2, w: t, h: len };
    case "right":
      return { x: s.w - inset - t, y: p.pos - len / 2, w: t, h: len };
  }
}

/*
 * Corners next to a wall have no block, so the neighbouring paddle can reach
 * all the way to the wall. Otherwise a ball could bounce wall→block→wall and
 * shuttle between corners forever where no paddle can touch it.
 */
export function cornerRects(s: GameState): Rect[] {
  const c = cornerSize(s);
  return CORNERS.filter(({ a, b }) => ownerOf(s, a) && ownerOf(s, b)).map(
    ({ at }) => at(s, c),
  );
}

function clampPaddle(s: GameState, p: Player, v: number): number {
  const len = paddleLength(s, p);
  const c = cornerSize(s);
  // The edges at either end of this paddle's track.
  const [lowEnd, highEnd]: [Side, Side] = isHorizontal(p.side)
    ? ["left", "right"]
    : ["top", "bottom"];
  const min = (ownerOf(s, lowEnd) ? c : 0) + len / 2;
  const max =
    sideLength(s, p.side) - (ownerOf(s, highEnd) ? c : 0) - len / 2;
  return Math.min(max, Math.max(min, v));
}

/** Which side an alive player defends, or null if that edge is a wall. */
export function ownerOf(s: GameState, side: Side): Player | null {
  return s.players.find((p) => p.side === side && p.alive) ?? null;
}

/**
 * Where the arena sits on a screen of size cw×ch.
 * 2 players use the whole screen; 3–4 players get a centred square so every
 * edge is the same length (fair), and the leftover space becomes extra
 * touch room for the top and bottom players.
 */
export function arenaFor(players: PlayerCount, cw: number, ch: number): Rect {
  if (players < 3) return { x: 0, y: 0, w: cw, h: ch };
  const size = Math.min(cw, ch);
  return { x: (cw - size) / 2, y: (ch - size) / 2, w: size, h: size };
}

/* ------------------------------------------------------------------ */
/* Lifecycle                                                           */
/* ------------------------------------------------------------------ */

export function createGame(config: GameConfig, w: number, h: number): GameState {
  const s: GameState = {
    w,
    h,
    config,
    players: [],
    balls: [],
    items: [],
    toasts: [],
    bursts: [],
    phase: "countdown",
    countdown: FIRST_COUNTDOWN,
    firstServe: true,
    servingTo: 0,
    winner: null,
    multiSide: config.players >= 3,
    shake: 0,
    nextSpawn: FIRST_SPAWN,
    totalHits: 0,
    events: [{ type: "count" }],
  };
  s.players = PLAYER_STYLES.slice(0, config.players).map((style, index) => {
    const mid = sideLength(s, style.side) / 2;
    return {
      index,
      ...style,
      lives: config.lives,
      alive: true,
      pos: mid,
      target: mid,
      flash: 0,
      effects: { grow: 0, shrink: 0, ice: 0, shield: 0 },
    };
  });
  s.servingTo = randomAlive(s);
  return s;
}

/** Keep everything proportional when the screen size changes. */
export function resizeGame(s: GameState, w: number, h: number) {
  if (w === s.w && h === s.h) return;
  const sx = w / s.w;
  const sy = h / s.h;
  const su = Math.min(w, h) / unit(s);
  for (const b of s.balls) {
    b.x *= sx;
    b.y *= sy;
    b.vx *= su;
    b.vy *= su;
    b.trail = [];
  }
  for (const it of s.items) {
    it.x *= sx;
    it.y *= sy;
  }
  for (const p of s.players) {
    const k = isHorizontal(p.side) ? sx : sy;
    p.pos *= k;
    p.target *= k;
  }
  s.bursts = [];
  s.w = w;
  s.h = h;
  for (const b of s.balls) b.r = ballRadius(s);
  for (const it of s.items) it.r = itemRadius(s);
}

function randomAlive(s: GameState): number {
  const alive = s.players.filter((p) => p.alive);
  return alive[Math.floor(Math.random() * alive.length)].index;
}

function newBall(s: GameState, x: number, y: number, vx: number, vy: number): Ball {
  return {
    x,
    y,
    vx,
    vy,
    r: ballRadius(s),
    trail: [],
    lastHitter: null,
    hits: 0,
    dead: false,
  };
}

function serve(s: GameState) {
  const target = s.players[s.servingTo];
  const [nx, ny] = NORMAL[target.side];
  const [tx, ty] = tangent(target.side);
  const a = (Math.random() * 2 - 1) * SERVE_SPREAD;
  const speed = baseSpeed(s);
  // Travel towards the target's edge, i.e. against its inward normal.
  s.balls = [
    newBall(
      s,
      s.w / 2,
      s.h / 2,
      speed * (-nx * Math.cos(a) + tx * Math.sin(a)),
      speed * (-ny * Math.cos(a) + ty * Math.sin(a)),
    ),
  ];
  s.phase = "play";
  s.firstServe = false;
  s.events.push({ type: "serve" });
}

function startCountdown(s: GameState) {
  s.balls = [];
  s.phase = "countdown";
  s.countdown = SERVE_COUNTDOWN;
  s.servingTo = randomAlive(s);
}

function loseLife(s: GameState, p: Player) {
  p.lives -= 1;
  p.flash = 1;
  s.shake = 1;
  if (p.lives <= 0) {
    p.lives = 0;
    p.alive = false;
    p.effects = { grow: 0, shrink: 0, ice: 0, shield: 0 };
  }
  s.events.push({ type: "lifeLost", eliminated: !p.alive });
  const alive = s.players.filter((q) => q.alive);
  if (alive.length <= 1) {
    s.events.push({ type: "over" });
    s.phase = "over";
    s.winner = alive[0]?.index ?? null;
    s.balls = [];
    s.items = [];
  }
}

/* ------------------------------------------------------------------ */
/* Input                                                               */
/* ------------------------------------------------------------------ */

/** Pick the alive player whose edge is closest to a touch. */
export function playerAt(s: GameState, x: number, y: number): number | null {
  let best: Player | null = null;
  let bestDist = Infinity;
  for (const p of s.players) {
    if (!p.alive) continue;
    const d =
      p.side === "bottom"
        ? s.h - y
        : p.side === "top"
          ? y
          : p.side === "left"
            ? x
            : s.w - x;
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best?.index ?? null;
}

export function steer(s: GameState, playerIndex: number, x: number, y: number) {
  const p = s.players[playerIndex];
  if (!p?.alive) return;
  p.target = isHorizontal(p.side) ? x : y;
}

/* ------------------------------------------------------------------ */
/* Simulation                                                          */
/* ------------------------------------------------------------------ */

export function step(s: GameState, dt: number) {
  for (const p of s.players) {
    p.flash = Math.max(0, p.flash - dt * 1.6);
    const e = p.effects;
    e.grow = Math.max(0, e.grow - dt);
    e.shrink = Math.max(0, e.shrink - dt);
    e.ice = Math.max(0, e.ice - dt);
    e.shield = Math.max(0, e.shield - dt);
    if (!p.alive) continue;
    // Paddles chase the fingers quickly but not instantly (no teleporting);
    // a frozen paddle is sluggish.
    const follow = Math.min(1, dt * (e.ice > 0 ? FOLLOW_ICED : FOLLOW));
    p.target = clampPaddle(s, p, p.target);
    p.pos = clampPaddle(s, p, p.pos + (p.target - p.pos) * follow);
  }
  s.shake = Math.max(0, s.shake - dt * 3);
  for (const t of s.toasts) t.age += dt;
  s.toasts = s.toasts.filter((t) => t.age < TOAST_LIFE);
  for (const b of s.bursts) b.age += dt;
  s.bursts = s.bursts.filter((b) => b.age < BURST_LIFE);
  ageItems(s, dt);

  if (s.phase === "countdown") {
    const before = Math.ceil(s.countdown);
    s.countdown -= dt;
    if (s.firstServe && s.countdown > 0 && Math.ceil(s.countdown) < before) {
      s.events.push({ type: "count" });
    }
    if (s.countdown <= 0) serve(s);
    return;
  }
  if (s.phase !== "play") return;

  for (const b of [...s.balls]) {
    const speed = Math.hypot(b.vx, b.vy);
    // Sub-step so a fast ball can't tunnel through a paddle.
    const steps = Math.max(1, Math.ceil((speed * dt) / (b.r * 0.5)));
    const h = dt / steps;
    for (let i = 0; i < steps && !b.dead && s.phase === "play"; i++) {
      b.x += b.vx * h;
      b.y += b.vy * h;
      collide(s, b);
    }
    b.trail.push({ x: b.x, y: b.y });
    if (b.trail.length > 10) b.trail.shift();
  }
  if (s.phase !== "play") return;
  s.balls = s.balls.filter((b) => !b.dead);

  spawnItems(s, dt);

  if (s.balls.length === 0) startCountdown(s);
}

function collide(s: GameState, b: Ball) {
  // Edges with nobody defending them are walls.
  for (const side of SIDES) {
    if (!ownerOf(s, side) && bounceOffEdge(s, b, side)) s.events.push({ type: "wall" });
  }

  for (const r of cornerRects(s)) {
    if (bounceOffRect(b, r)) s.events.push({ type: "wall" });
  }

  for (const p of s.players) {
    if (!p.alive) continue;
    const r = paddleRect(s, p);
    if (!circleHitsRect(b, r)) continue;
    const [nx, ny] = NORMAL[p.side];
    if (b.vx * nx + b.vy * ny >= 0) continue; // already moving away
    hitPaddle(s, b, p, r);
  }

  for (const it of s.items) {
    if (b.lastHitter === null) continue; // nobody to give it to yet
    if ((b.x - it.x) ** 2 + (b.y - it.y) ** 2 < (b.r + it.r) ** 2) {
      collect(s, it, b);
    }
  }
  s.items = s.items.filter((it) => it.life > 0);

  // Ball fully past a defended edge → that player loses a life,
  // unless their shield is up.
  for (const p of s.players) {
    if (!p.alive) continue;
    const out =
      (p.side === "bottom" && b.y - b.r > s.h) ||
      (p.side === "top" && b.y + b.r < 0) ||
      (p.side === "left" && b.x + b.r < 0) ||
      (p.side === "right" && b.x - b.r > s.w);
    const atEdge =
      (p.side === "bottom" && b.y + b.r > s.h) ||
      (p.side === "top" && b.y - b.r < 0) ||
      (p.side === "left" && b.x - b.r < 0) ||
      (p.side === "right" && b.x + b.r > s.w);
    if (atEdge && p.effects.shield > 0) {
      p.effects.shield = 0;
      bounceOffEdge(s, b, p.side);
      s.bursts.push({ x: b.x, y: b.y, color: POWERUPS.shield.color, age: 0 });
      toast(s, p, "Saved!", POWERUPS.shield.color);
      s.events.push({ type: "shield" });
      return;
    }
    if (out) {
      b.dead = true;
      loseLife(s, p);
      return;
    }
  }
}

/** Returns true if the ball actually bounced. */
function bounceOffEdge(s: GameState, b: Ball, side: Side): boolean {
  if (side === "left" && b.x - b.r < 0) {
    b.x = b.r;
    b.vx = Math.abs(b.vx);
  } else if (side === "right" && b.x + b.r > s.w) {
    b.x = s.w - b.r;
    b.vx = -Math.abs(b.vx);
  } else if (side === "top" && b.y - b.r < 0) {
    b.y = b.r;
    b.vy = Math.abs(b.vy);
  } else if (side === "bottom" && b.y + b.r > s.h) {
    b.y = s.h - b.r;
    b.vy = -Math.abs(b.vy);
  } else return false;
  return true;
}

function hitPaddle(s: GameState, b: Ball, p: Player, r: Rect) {
  const [nx, ny] = NORMAL[p.side];
  const [tx, ty] = tangent(p.side);
  const len = paddleLength(s, p);
  // Where on the paddle did it land? −1 (one end) … +1 (other end).
  const along = (b.x - (r.x + r.w / 2)) * tx + (b.y - (r.y + r.h / 2)) * ty;
  const offset = Math.max(-1, Math.min(1, along / (len / 2)));
  const angle = offset * MAX_BOUNCE_ANGLE;

  b.hits += 1;
  b.lastHitter = p.index;
  s.totalHits += 1;
  const speed = Math.min(maxSpeed(s), baseSpeed(s) * Math.pow(1.07, b.hits));
  b.vx = speed * (nx * Math.cos(angle) + tx * Math.sin(angle));
  b.vy = speed * (ny * Math.cos(angle) + ty * Math.sin(angle));
  s.events.push({
    type: "paddle",
    player: p.index,
    speed: (speed - baseSpeed(s)) / (maxSpeed(s) - baseSpeed(s)),
  });

  // Push the ball out onto the paddle's playing face.
  switch (p.side) {
    case "bottom":
      b.y = r.y - b.r;
      break;
    case "top":
      b.y = r.y + r.h + b.r;
      break;
    case "left":
      b.x = r.x + r.w + b.r;
      break;
    case "right":
      b.x = r.x - b.r;
      break;
  }
}

function circleHitsRect(b: Ball, r: Rect): boolean {
  const cx = Math.max(r.x, Math.min(b.x, r.x + r.w));
  const cy = Math.max(r.y, Math.min(b.y, r.y + r.h));
  return (b.x - cx) ** 2 + (b.y - cy) ** 2 < b.r * b.r;
}

/** Reflect a ball off a solid rectangle along the axis of least overlap. */
function bounceOffRect(b: Ball, r: Rect): boolean {
  if (!circleHitsRect(b, r)) return false;
  const overlapLeft = b.x + b.r - r.x;
  const overlapRight = r.x + r.w - (b.x - b.r);
  const overlapTop = b.y + b.r - r.y;
  const overlapBottom = r.y + r.h - (b.y - b.r);
  const minX = Math.min(overlapLeft, overlapRight);
  const minY = Math.min(overlapTop, overlapBottom);
  if (minX < minY) {
    if (overlapLeft < overlapRight) {
      b.x -= overlapLeft;
      b.vx = -Math.abs(b.vx);
    } else {
      b.x += overlapRight;
      b.vx = Math.abs(b.vx);
    }
  } else {
    if (overlapTop < overlapBottom) {
      b.y -= overlapTop;
      b.vy = -Math.abs(b.vy);
    } else {
      b.y += overlapBottom;
      b.vy = Math.abs(b.vy);
    }
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* Power-ups                                                           */
/* ------------------------------------------------------------------ */

/** Items age (and expire) even during the serve countdown. */
function ageItems(s: GameState, dt: number) {
  for (const it of s.items) {
    it.age += dt;
    if (it.age >= it.life) it.life = 0;
  }
  s.items = s.items.filter((it) => it.life > 0);
}

/** New items only appear while a ball is in play. */
function spawnItems(s: GameState, dt: number) {
  if (!s.config.powerUps) return;
  s.nextSpawn -= dt;
  if (s.nextSpawn > 0) return;
  s.nextSpawn = spawnGap();
  if (s.items.length >= MAX_ITEMS) return;

  // Somewhere in the middle, not on top of another item or a ball.
  const r = itemRadius(s);
  const u = unit(s);
  for (let attempt = 0; attempt < 12; attempt++) {
    const x = s.w * (0.25 + Math.random() * 0.5);
    const y = s.h * (0.3 + Math.random() * 0.4);
    const clear =
      s.items.every((it) => Math.hypot(it.x - x, it.y - y) > r * 4) &&
      s.balls.every((b) => Math.hypot(b.x - x, b.y - y) > u * 0.15);
    if (clear) {
      s.items.push({ kind: randomPowerUp(), x, y, r, age: 0, life: ITEM_LIFE });
      return;
    }
  }
}

function collect(s: GameState, it: PowerUpItem, b: Ball) {
  const p = s.players[b.lastHitter!];
  it.life = 0;
  const info = POWERUPS[it.kind];
  s.bursts.push({ x: it.x, y: it.y, color: info.color, age: 0 });
  if (!p.alive) return;
  toast(s, p, info.label, info.color);
  s.events.push({ type: "powerup", kind: it.kind });
  const others = s.players.filter((q) => q.alive && q !== p);

  switch (it.kind) {
    case "grow":
      p.effects.grow = DURATION.grow;
      break;
    case "shrink":
      for (const q of others) q.effects.shrink = DURATION.shrink;
      break;
    case "ice":
      for (const q of others) q.effects.ice = DURATION.ice;
      break;
    case "shield":
      p.effects.shield = DURATION.shield;
      break;
    case "life":
      p.lives = Math.min(p.lives + 1, s.config.lives + 2);
      break;
    case "multi": {
      // Split into extra balls fanning out from this one.
      const speed = Math.hypot(b.vx, b.vy);
      const heading = Math.atan2(b.vy, b.vx);
      for (const spread of [-0.45, 0.45]) {
        if (s.balls.length >= MAX_BALLS) break;
        const a = heading + spread;
        const extra = newBall(s, b.x, b.y, Math.cos(a) * speed, Math.sin(a) * speed);
        extra.lastHitter = b.lastHitter;
        extra.hits = b.hits;
        s.balls.push(extra);
      }
      break;
    }
  }
}

function toast(s: GameState, p: Player, text: string, color: string) {
  // One message per player at a time — newest wins.
  s.toasts = s.toasts.filter((t) => t.player !== p.index);
  s.toasts.push({ text, player: p.index, color, age: 0 });
}
