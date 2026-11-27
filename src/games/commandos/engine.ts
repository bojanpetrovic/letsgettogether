/**
 * Commando Clash — pure game logic (no React, no DOM).
 *
 * Two commandos fight on a top-down battlefield, measured in tiles (see
 * maps.ts). Each has an energy bar and a few lives: run out of energy and you
 * lose a life and respawn. Weapons and med kits appear around the map.
 *
 * Height matters: low cover (crates, sandbags, barrels) stops shots fired from
 * the ground, but a commando up a watchtower shoots straight over it.
 */

import { buildMap, COLS, MAPS, ROWS, type Spawn, type Tile } from "./maps";

export interface BattleConfig {
  mapId: string;
  lives: number;
}

export const COMMANDOS = [
  { name: "Red", color: "#ff4d6d" }, // bottom of the screen
  { name: "Blue", color: "#3d9bff" }, // top, controls rotated 180°
];

export interface Vec {
  x: number;
  y: number;
}

/* ------------------------------------------------------------------ */
/* Weapons                                                             */
/* ------------------------------------------------------------------ */

export type WeaponId = "pistol" | "mg" | "shotgun" | "sniper" | "rocket" | "grenade";
export type PickupKind = Exclude<WeaponId, "pistol"> | "medkit";

interface WeaponDef {
  name: string;
  /** Damage per bullet / pellet, or at the centre of a blast. */
  dmg: number;
  /** Seconds between shots. */
  rate: number;
  /** Tiles per second. */
  speed: number;
  spread: number;
  pellets: number;
  /** Tiles; a grenade's longest throw. */
  range: number;
  ammo: number;
  /** Blast radius (tiles) for rockets and grenades. */
  radius?: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  pistol: { name: "Pistol", dmg: 12, rate: 0.3, speed: 16, spread: 0.04, pellets: 1, range: 8, ammo: Infinity },
  mg: { name: "Machine Gun", dmg: 6, rate: 0.075, speed: 18, spread: 0.11, pellets: 1, range: 8, ammo: 80 },
  shotgun: { name: "Shotgun", dmg: 8, rate: 0.75, speed: 14, spread: 0.42, pellets: 7, range: 4.2, ammo: 8 },
  sniper: { name: "Sniper", dmg: 65, rate: 1.2, speed: 45, spread: 0, pellets: 1, range: 22, ammo: 5 },
  rocket: { name: "Rockets", dmg: 55, rate: 1.0, speed: 8, spread: 0, pellets: 1, range: 12, ammo: 3, radius: 1.6 },
  grenade: { name: "Bombs", dmg: 60, rate: 0.6, speed: 9, spread: 0, pellets: 1, range: 6, ammo: 3, radius: 1.8 },
};

export const MEDKIT_HEAL = 50;
export const MAX_ENERGY = 100;

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

export interface Soldier {
  index: number;
  name: string;
  color: string;
  x: number;
  y: number;
  /** 0 on the ground, 0.5 on a ladder, 1 up a tower. */
  z: number;
  facing: number;
  energy: number;
  lives: number;
  weapon: WeaponId;
  ammo: number;
  cooldown: number;
  /** Seconds until respawn while down (> 0 means dead). */
  down: number;
  /** Spawn protection left (s). */
  shield: number;
  /** Time of the last shot (for bush concealment and muzzle flash). */
  firedAt: number;
  hitAt: number;
  /** Walking animation phase. */
  stride: number;
  out: boolean;
}

export interface Controls {
  /** Move stick, -1…1 each axis (screen directions). */
  move: Vec;
  /** Aim stick, -1…1. */
  aim: Vec;
  aiming: boolean;
  /** Set when the aim stick is released while holding bombs. */
  throwAt: Vec | null;
}

export interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  owner: number;
  dmg: number;
  /** Fired from a tower: flies over low cover. */
  high: boolean;
  left: number;
  weapon: WeaponId;
  /** Previous position, for drawing the streak. */
  px: number;
  py: number;
}

export interface Grenade {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  dur: number;
  fuse: number;
  owner: number;
}

export interface Pickup {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  age: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  color: string;
  size: number;
}

export interface Blast {
  x: number;
  y: number;
  r: number;
  age: number;
}

export interface FloatText {
  player: number;
  text: string;
  color: string;
  age: number;
}

export type BattleEvent =
  | { type: "count" }
  | { type: "go" }
  | { type: "shot"; weapon: WeaponId }
  | { type: "throw" }
  | { type: "hit"; player: number }
  | { type: "ricochet" }
  | { type: "crate" }
  | { type: "boom"; size: number }
  | { type: "pickup"; kind: PickupKind }
  | { type: "empty" }
  | { type: "down"; player: number }
  | { type: "respawn" }
  | { type: "win" };

export interface BattleState {
  /** Screen size (px); the world is COLS × ROWS tiles. */
  w: number;
  h: number;
  config: BattleConfig;
  tiles: Tile[];
  crateHp: number[];
  spawns: Spawn[];
  soldiers: Soldier[];
  controls: Controls[];
  bullets: Bullet[];
  grenades: Grenade[];
  pickups: Pickup[];
  particles: Particle[];
  blasts: Blast[];
  scorch: { x: number; y: number; r: number }[];
  texts: FloatText[];
  /** Barrels about to go off (chain reactions). */
  fuses: { x: number; y: number; t: number; owner: number }[];
  phase: "countdown" | "fight" | "over";
  countdown: number;
  time: number;
  nextPickup: number;
  nextId: number;
  shake: number;
  winner: number | null;
  events: BattleEvent[];
}

/* ------------------------------------------------------------------ */
/* Tuning                                                              */
/* ------------------------------------------------------------------ */

const COUNTDOWN = 3.2;
export const RADIUS = 0.3;
const RUN_SPEED = 3;
const WATER_SLOW = 0.5;
const LADDER_SLOW = 0.7;
const RESPAWN_TIME = 2.2;
const SHIELD_TIME = 2;
const CRATE_HP = 40;
/** Damage taken up a tower from shots fired at ground level (the railing). */
const TOWER_COVER = 0.75;
/** Extra range when firing from a tower. */
const TOWER_RANGE = 1.3;
const MAX_PICKUPS = 6;
const FIRE_DEADZONE = 0.35;
const AIM_DEADZONE = 0.15;
const PICKUP_REACH = 0.55;
/** Seconds after firing (or being hit) that a bush stops hiding you. */
export const REVEAL_TIME = 0.8;

const PICKUP_WEIGHTS: [PickupKind, number][] = [
  ["mg", 3],
  ["shotgun", 3],
  ["sniper", 2],
  ["rocket", 2],
  ["grenade", 3],
  ["medkit", 3],
];

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

/** Height of each player's control zone. */
export const zoneHeight = (s: { h: number }) => s.h * 0.19;

/** Where the battlefield is drawn: tile size and top-left corner (px). */
export function view(s: { w: number; h: number }) {
  const z = zoneHeight(s);
  const fieldH = s.h - 2 * z;
  const tile = Math.min(s.w / COLS, fieldH / ROWS);
  return {
    tile,
    ox: (s.w - tile * COLS) / 2,
    oy: z + (fieldH - tile * ROWS) / 2,
  };
}

/* ------------------------------------------------------------------ */
/* Lifecycle                                                           */
/* ------------------------------------------------------------------ */

export function createBattle(config: BattleConfig, w: number, h: number): BattleState {
  const def = MAPS.find((m) => m.id === config.mapId) ?? MAPS[0];
  const map = buildMap(def);
  const s: BattleState = {
    w,
    h,
    config,
    tiles: map.tiles,
    crateHp: map.tiles.map((t) => (t === "c" ? CRATE_HP : 0)),
    spawns: map.spawns,
    soldiers: [0, 1].map((i) => newSoldier(i, config.lives)),
    controls: [newControls(), newControls()],
    bullets: [],
    grenades: [],
    pickups: [],
    particles: [],
    blasts: [],
    scorch: [],
    texts: [],
    fuses: [],
    phase: "countdown",
    countdown: COUNTDOWN,
    time: 0,
    nextPickup: 6,
    nextId: 1,
    shake: 0,
    winner: null,
    events: [{ type: "count" }],
  };
  for (const p of s.soldiers) {
    const sp = s.spawns.find((q) => q.player === p.index)!;
    p.x = sp.x;
    p.y = sp.y;
    p.facing = p.index === 0 ? -Math.PI / 2 : Math.PI / 2;
  }
  // A fair first handful of weapons (nobody needs a med kit yet).
  for (let k = 0; k < 2; k++) spawnPickupPair(s, false);
  return s;
}

function newSoldier(index: number, lives: number): Soldier {
  return {
    index,
    ...COMMANDOS[index],
    x: 0,
    y: 0,
    z: 0,
    facing: 0,
    energy: MAX_ENERGY,
    lives,
    weapon: "pistol",
    ammo: Infinity,
    cooldown: 0,
    down: 0,
    shield: 0,
    firedAt: -10,
    hitAt: -10,
    stride: 0,
    out: false,
  };
}

const newControls = (): Controls => ({
  move: { x: 0, y: 0 },
  aim: { x: 0, y: 0 },
  aiming: false,
  throwAt: null,
});

/** The world is in tiles, so a resize only changes how it is drawn. */
export function resizeBattle(s: BattleState, w: number, h: number) {
  s.w = w;
  s.h = h;
}

/* ------------------------------------------------------------------ */
/* Map queries                                                         */
/* ------------------------------------------------------------------ */

export function tileAt(s: BattleState, x: number, y: number): Tile {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return "#";
  return s.tiles[cy * COLS + cx];
}

function setTile(s: BattleState, cx: number, cy: number, t: Tile) {
  s.tiles[cy * COLS + cx] = t;
}

const LOW_COVER = new Set<Tile>(["c", "s", "x"]);

/** Can a soldier at height z stand on this tile? */
function solidFor(t: Tile, z: number): boolean {
  if (t === "#" || LOW_COVER.has(t)) return true;
  if (z === 0) return t === "T"; // can't walk into a tower from the ground…
  if (z === 1) return t !== "T" && t !== "H"; // …or step off one except by the ladder
  return false; // on a ladder: either way
}

const heightOf = (t: Tile) => (t === "T" ? 1 : t === "H" ? 0.5 : 0);

/** Is there a wall (or the map edge) between two points? */
export function wallBetween(s: BattleState, a: Vec, b: Vec): boolean {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.ceil(d / 0.1));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (tileAt(s, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t) === "#") return true;
  }
  return false;
}

/** Is this soldier hidden in a bush right now? */
export function concealed(s: BattleState, p: Soldier) {
  return (
    p.z === 0 &&
    tileAt(s, p.x, p.y) === "b" &&
    s.time - p.firedAt > REVEAL_TIME &&
    s.time - p.hitAt > REVEAL_TIME * 0.6
  );
}

/* ------------------------------------------------------------------ */
/* Simulation                                                          */
/* ------------------------------------------------------------------ */

export function step(s: BattleState, dt: number) {
  s.time += dt;
  s.shake = Math.max(0, s.shake - dt * 3);
  ageEffects(s, dt);

  if (s.phase === "countdown") {
    const before = Math.ceil(s.countdown);
    s.countdown -= dt;
    if (s.countdown > 0 && Math.ceil(s.countdown) < before) s.events.push({ type: "count" });
    if (s.countdown <= 0) {
      s.phase = "fight";
      s.events.push({ type: "go" });
    }
    for (const p of s.soldiers) {
      const c = s.controls[p.index];
      if (Math.hypot(c.aim.x, c.aim.y) > AIM_DEADZONE) p.facing = Math.atan2(c.aim.y, c.aim.x);
      c.throwAt = null;
    }
    return;
  }

  for (const p of s.soldiers) updateSoldier(s, p, s.controls[p.index], dt);
  separate(s);
  updateBullets(s, dt);
  updateGrenades(s, dt);
  for (const f of s.fuses) f.t -= dt;
  const lit = s.fuses.filter((f) => f.t <= 0);
  s.fuses = s.fuses.filter((f) => f.t > 0);
  for (const f of lit) explode(s, f.x, f.y, 1.7, 55, f.owner);

  if (s.phase === "fight") {
    collectPickups(s);
    s.nextPickup -= dt;
    if (s.nextPickup <= 0) {
      if (s.pickups.length <= MAX_PICKUPS - 2) spawnPickupPair(s);
      s.nextPickup = 7 + Math.random() * 4;
    }
  }
  for (const k of s.pickups) k.age += dt;
}

function ageEffects(s: BattleState, dt: number) {
  for (const q of s.particles) {
    q.age += dt;
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    q.vx *= 1 - Math.min(1, dt * 3);
    q.vy *= 1 - Math.min(1, dt * 3);
  }
  s.particles = s.particles.filter((q) => q.age < q.life);
  for (const b of s.blasts) b.age += dt;
  s.blasts = s.blasts.filter((b) => b.age < 0.6);
  for (const t of s.texts) t.age += dt;
  s.texts = s.texts.filter((t) => t.age < 1.6);
}

function updateSoldier(s: BattleState, p: Soldier, c: Controls, dt: number) {
  if (p.out) return;
  if (p.down > 0) {
    p.down -= dt;
    if (p.down <= 0 && s.phase === "fight") respawn(s, p);
    c.throwAt = null;
    return;
  }
  p.cooldown = Math.max(0, p.cooldown - dt);
  p.shield = Math.max(0, p.shield - dt);
  if (s.phase !== "fight") return;

  // Move
  let mx = c.move.x;
  let my = c.move.y;
  const mag = Math.hypot(mx, my);
  if (mag > 1) {
    mx /= mag;
    my /= mag;
  }
  const here = tileAt(s, p.x, p.y);
  const speed = RUN_SPEED * (here === "~" ? WATER_SLOW : 1) * (here === "H" ? LADDER_SLOW : 1);
  if (mag > 0.08) {
    moveAxis(s, p, mx * speed * dt, 0);
    moveAxis(s, p, 0, my * speed * dt);
    p.stride += Math.min(1, mag) * speed * dt * 2.2;
  }
  p.z = heightOf(tileAt(s, p.x, p.y));

  // Aim + fire
  const aimMag = Math.hypot(c.aim.x, c.aim.y);
  if (aimMag > AIM_DEADZONE) p.facing = Math.atan2(c.aim.y, c.aim.x);
  else if (mag > 0.2) p.facing = Math.atan2(my, mx);

  if (p.weapon === "grenade") {
    if (c.throwAt) {
      const t = c.throwAt;
      if (Math.hypot(t.x, t.y) > FIRE_DEADZONE * 0.7 && p.cooldown <= 0) throwGrenade(s, p, t);
    }
  } else if (aimMag > FIRE_DEADZONE && p.cooldown <= 0) fire(s, p);
  c.throwAt = null;
}

/** Commandos can't walk through each other. */
function separate(s: BattleState) {
  const [a, b] = s.soldiers;
  if (a.down > 0 || b.down > 0 || a.out || b.out || a.z !== b.z) return;
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  let d = Math.hypot(dx, dy);
  if (d >= RADIUS * 2) return;
  if (d < 1e-6) {
    dx = 1;
    dy = 0;
    d = 1;
  }
  const push = (RADIUS * 2 - d) / 2;
  a.x -= (dx / d) * push;
  a.y -= (dy / d) * push;
  b.x += (dx / d) * push;
  b.y += (dy / d) * push;
  resolve(s, a);
  resolve(s, b);
}

/** Move along one axis, then push out of anything solid. */
function moveAxis(s: BattleState, p: Soldier, dx: number, dy: number) {
  // Sub-step so a fast frame can't tunnel through a thin corner.
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.1));
  for (let i = 0; i < n; i++) {
    p.x += dx / n;
    p.y += dy / n;
    resolve(s, p);
    p.z = heightOf(tileAt(s, p.x, p.y));
  }
}

function resolve(s: BattleState, p: Soldier) {
  const r = RADIUS;
  for (let pass = 0; pass < 2; pass++) {
    for (let cy = Math.floor(p.y - r); cy <= Math.floor(p.y + r); cy++) {
      for (let cx = Math.floor(p.x - r); cx <= Math.floor(p.x + r); cx++) {
        if (!solidFor(tileAt(s, cx + 0.5, cy + 0.5), p.z)) continue;
        const qx = Math.max(cx, Math.min(cx + 1, p.x));
        const qy = Math.max(cy, Math.min(cy + 1, p.y));
        const dx = p.x - qx;
        const dy = p.y - qy;
        const d = Math.hypot(dx, dy);
        if (d >= r) continue;
        if (d > 1e-6) {
          p.x += (dx / d) * (r - d);
          p.y += (dy / d) * (r - d);
        } else {
          // Centre inside the box: leave by the nearest side.
          const exits = [
            [p.x - cx + r, -1, 0],
            [cx + 1 - p.x + r, 1, 0],
            [p.y - cy + r, 0, -1],
            [cy + 1 - p.y + r, 0, 1],
          ].sort((a, b) => a[0] - b[0]);
          const [dist, ex, ey] = exits[0];
          p.x += ex * dist;
          p.y += ey * dist;
        }
      }
    }
  }
}

function fire(s: BattleState, p: Soldier) {
  const w = WEAPONS[p.weapon];
  const high = p.z === 1;
  const range = w.range * (high ? TOWER_RANGE : 1);
  for (let k = 0; k < w.pellets; k++) {
    const a = p.facing + (Math.random() - 0.5) * w.spread * 2;
    const speed = w.speed * (w.pellets > 1 ? 0.85 + Math.random() * 0.3 : 1);
    const x = p.x + Math.cos(p.facing) * RADIUS * 1.1;
    const y = p.y + Math.sin(p.facing) * RADIUS * 1.1;
    s.bullets.push({
      x,
      y,
      px: x,
      py: y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      owner: p.index,
      dmg: w.dmg,
      high,
      left: range,
      weapon: p.weapon,
    });
  }
  p.cooldown = w.rate;
  p.firedAt = s.time;
  p.shield = 0; // firing ends spawn protection
  s.events.push({ type: "shot", weapon: p.weapon });
  spendAmmo(s, p);
}

function throwGrenade(s: BattleState, p: Soldier, aim: Vec) {
  const w = WEAPONS.grenade;
  const mag = Math.min(1, Math.hypot(aim.x, aim.y));
  const dist = Math.max(1.2, mag * w.range * (p.z === 1 ? TOWER_RANGE : 1));
  const a = Math.atan2(aim.y, aim.x);
  p.facing = a;
  const x1 = Math.max(0.3, Math.min(COLS - 0.3, p.x + Math.cos(a) * dist));
  const y1 = Math.max(0.3, Math.min(ROWS - 0.3, p.y + Math.sin(a) * dist));
  s.grenades.push({
    x0: p.x,
    y0: p.y,
    x1,
    y1,
    t: 0,
    dur: 0.35 + dist / w.speed,
    fuse: 0.55,
    owner: p.index,
  });
  p.cooldown = w.rate;
  p.firedAt = s.time;
  p.shield = 0;
  s.events.push({ type: "throw" });
  spendAmmo(s, p);
}

function spendAmmo(s: BattleState, p: Soldier) {
  if (p.ammo === Infinity) return;
  p.ammo -= 1;
  if (p.ammo <= 0) {
    p.weapon = "pistol";
    p.ammo = Infinity;
    s.events.push({ type: "empty" });
    say(s, p.index, "Out of ammo", "#ffd23d");
  }
}

function updateBullets(s: BattleState, dt: number) {
  const keep: Bullet[] = [];
  for (const b of s.bullets) {
    b.px = b.x;
    b.py = b.y;
    const speed = Math.hypot(b.vx, b.vy);
    const n = Math.max(1, Math.ceil((speed * dt) / 0.12));
    let alive = true;
    for (let i = 0; i < n && alive; i++) {
      const lx = b.x;
      const ly = b.y;
      b.x += (b.vx * dt) / n;
      b.y += (b.vy * dt) / n;
      b.left -= (speed * dt) / n;
      alive = bulletStep(s, b, lx, ly);
      if (alive && b.left <= 0) {
        alive = false;
        if (b.weapon === "rocket") explode(s, b.x, b.y, WEAPONS.rocket.radius!, b.dmg, b.owner);
      }
    }
    if (alive) keep.push(b);
  }
  s.bullets = keep;
}

/** Advance one sub-step; returns false when the bullet is spent. */
function bulletStep(s: BattleState, b: Bullet, lx: number, ly: number): boolean {
  const rocket = b.weapon === "rocket";
  const t = tileAt(s, b.x, b.y);
  const stop = t === "#" || (!b.high && LOW_COVER.has(t));
  if (stop) {
    const cx = Math.floor(b.x);
    const cy = Math.floor(b.y);
    if (rocket) explode(s, lx, ly, WEAPONS.rocket.radius!, b.dmg, b.owner);
    else if (t === "c") {
      damageCrate(s, cx, cy, b.dmg, b.owner);
      s.events.push({ type: "crate" });
    } else if (t === "x") {
      igniteBarrel(s, cx, cy, b.owner, 0);
    } else {
      sparks(s, lx, ly, "#ffe08a", 3);
      s.events.push({ type: "ricochet" });
    }
    return false;
  }
  for (const p of s.soldiers) {
    if (p.index === b.owner || p.down > 0 || p.out) continue;
    if (Math.hypot(p.x - b.x, p.y - b.y) > RADIUS + 0.06) continue;
    if (rocket) {
      explode(s, b.x, b.y, WEAPONS.rocket.radius!, b.dmg, b.owner);
      return false;
    }
    const cover = p.z === 1 && !b.high ? TOWER_COVER : 1;
    hurt(s, p, b.dmg * cover, b.owner);
    sparks(s, b.x, b.y, "#ff3b3b", 4);
    return false;
  }
  return true;
}

function updateGrenades(s: BattleState, dt: number) {
  const keep: Grenade[] = [];
  for (const g of s.grenades) {
    if (g.t < g.dur) g.t = Math.min(g.dur, g.t + dt);
    else {
      g.fuse -= dt;
      if (g.fuse <= 0) {
        explode(s, g.x1, g.y1, WEAPONS.grenade.radius!, WEAPONS.grenade.dmg, g.owner);
        continue;
      }
    }
    keep.push(g);
  }
  s.grenades = keep;
}

/** Where a grenade is now, and how high (0–1) along its arc. */
export function grenadePos(g: Grenade) {
  const k = g.t / g.dur;
  return {
    x: g.x0 + (g.x1 - g.x0) * k,
    y: g.y0 + (g.y1 - g.y0) * k,
    h: Math.sin(Math.PI * k),
  };
}

function explode(s: BattleState, x: number, y: number, radius: number, dmg: number, owner: number) {
  s.blasts.push({ x, y, r: radius, age: 0 });
  s.scorch.push({ x, y, r: radius * 0.45 });
  if (s.scorch.length > 24) s.scorch.shift();
  s.shake = Math.max(s.shake, Math.min(1, radius * 0.5));
  s.events.push({ type: "boom", size: radius });
  for (let k = 0; k < 18; k++) {
    const a = Math.random() * Math.PI * 2;
    const v = 1 + Math.random() * 4;
    s.particles.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      age: 0,
      life: 0.5 + Math.random() * 0.6,
      color: k % 3 === 0 ? "#3a3a3a" : k % 3 === 1 ? "#ff9f1c" : "#ffd23d",
      size: 0.08 + Math.random() * 0.12,
    });
  }
  for (const p of s.soldiers) {
    if (p.down > 0 || p.out) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d > radius + RADIUS) continue;
    if (wallBetween(s, { x, y }, p)) continue;
    hurt(s, p, dmg * (1 - 0.6 * Math.min(1, d / radius)), owner);
  }
  // Crates and barrels caught in the blast.
  for (let cy = Math.floor(y - radius); cy <= Math.floor(y + radius); cy++) {
    for (let cx = Math.floor(x - radius); cx <= Math.floor(x + radius); cx++) {
      if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) continue;
      if (Math.hypot(cx + 0.5 - x, cy + 0.5 - y) > radius + 0.3) continue;
      const t = tileAt(s, cx + 0.5, cy + 0.5);
      if (t === "c") damageCrate(s, cx, cy, dmg * 1.5, owner);
      else if (t === "x") igniteBarrel(s, cx, cy, owner, 0.18);
    }
  }
}

function damageCrate(s: BattleState, cx: number, cy: number, dmg: number, owner: number) {
  const i = cy * COLS + cx;
  s.crateHp[i] -= dmg;
  sparks(s, cx + 0.5, cy + 0.5, "#c08a4a", 3);
  if (s.crateHp[i] > 0) return;
  setTile(s, cx, cy, ".");
  for (let k = 0; k < 10; k++) {
    const a = Math.random() * Math.PI * 2;
    s.particles.push({
      x: cx + 0.5,
      y: cy + 0.5,
      vx: Math.cos(a) * 3,
      vy: Math.sin(a) * 3,
      age: 0,
      life: 0.7,
      color: "#a8763e",
      size: 0.12,
    });
  }
  s.events.push({ type: "crate" });
  // Something useful inside, sometimes.
  if (Math.random() < 0.4) addPickup(s, randomKind(s), cx + 0.5, cy + 0.5);
  void owner;
}

function igniteBarrel(s: BattleState, cx: number, cy: number, owner: number, delay: number) {
  if (tileAt(s, cx + 0.5, cy + 0.5) !== "x") return;
  setTile(s, cx, cy, ".");
  s.fuses.push({ x: cx + 0.5, y: cy + 0.5, t: delay, owner });
}

function hurt(s: BattleState, p: Soldier, dmg: number, from: number) {
  if (p.shield > 0 || p.down > 0 || p.out || s.phase !== "fight") return;
  p.energy -= dmg;
  p.hitAt = s.time;
  s.events.push({ type: "hit", player: p.index });
  if (p.energy > 0) return;
  // Out of energy: lose a life.
  p.energy = 0;
  p.lives -= 1;
  p.down = RESPAWN_TIME;
  s.events.push({ type: "down", player: p.index });
  for (let k = 0; k < 14; k++) {
    const a = Math.random() * Math.PI * 2;
    s.particles.push({
      x: p.x,
      y: p.y,
      vx: Math.cos(a) * 2.5,
      vy: Math.sin(a) * 2.5,
      age: 0,
      life: 0.8,
      color: p.color,
      size: 0.1,
    });
  }
  if (p.lives <= 0) {
    p.out = true;
    say(s, p.index, "Out!", "#ff4d4d");
    s.phase = "over";
    s.winner = from === p.index ? 1 - p.index : from;
    s.events.push({ type: "win" });
  } else {
    say(s, p.index, p.lives === 1 ? "Last life!" : `${p.lives} lives left`, "#ffd23d");
  }
}

function respawn(s: BattleState, p: Soldier) {
  const foe = s.soldiers[1 - p.index];
  // As far from the opponent as possible.
  let best = s.spawns[0];
  let bestD = -1;
  for (const sp of s.spawns) {
    const d = Math.hypot(sp.x - foe.x, sp.y - foe.y);
    if (d > bestD) {
      bestD = d;
      best = sp;
    }
  }
  p.x = best.x;
  p.y = best.y;
  p.z = 0;
  p.energy = MAX_ENERGY;
  p.weapon = "pistol";
  p.ammo = Infinity;
  p.cooldown = 0;
  p.shield = SHIELD_TIME;
  p.down = 0;
  s.events.push({ type: "respawn" });
}

function sparks(s: BattleState, x: number, y: number, color: string, n: number) {
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2;
    const v = 1 + Math.random() * 2.5;
    s.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: 0.25, color, size: 0.06 });
  }
  if (s.particles.length > 400) s.particles.splice(0, s.particles.length - 400);
}

function say(s: BattleState, player: number, text: string, color: string) {
  s.texts = s.texts.filter((t) => t.player !== player);
  s.texts.push({ player, text, color, age: 0 });
}

/* ------------------------------------------------------------------ */
/* Pickups                                                             */
/* ------------------------------------------------------------------ */

function randomKind(s: BattleState, medkits = true): PickupKind {
  // Med kits turn up more when someone is hurting, but never pile up.
  const hurting = s.soldiers.some((p) => !p.out && p.energy < 50);
  const lying = s.pickups.filter((k) => k.kind === "medkit").length;
  const medWeight = !medkits || lying >= 2 ? 0 : hurting ? 2 : 1;
  const weights = PICKUP_WEIGHTS.map(([k, w]) => [k, k === "medkit" ? w * medWeight : w] as const);
  let r = Math.random() * weights.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of weights) {
    r -= w;
    if (r <= 0) return k;
  }
  return "mg";
}

function addPickup(s: BattleState, kind: PickupKind, x: number, y: number) {
  s.pickups.push({ id: s.nextId++, kind, x, y, age: 0 });
}

/** A random free spot and its mirror image, so both sides get the same offer. */
function spawnPickupPair(s: BattleState, medkits = true) {
  const kind = randomKind(s, medkits);
  for (let tries = 0; tries < 60; tries++) {
    const cx = Math.floor(Math.random() * COLS);
    const cy = Math.floor(Math.random() * ROWS);
    const mx = COLS - 1 - cx;
    const my = ROWS - 1 - cy;
    if (cx === mx && cy === my) continue;
    const spots = [
      { x: cx + 0.5, y: cy + 0.5 },
      { x: mx + 0.5, y: my + 0.5 },
    ];
    const ok = spots.every((q) => {
      const t = tileAt(s, q.x, q.y);
      if (t !== "." && t !== "b" && t !== "T") return false;
      if (s.pickups.some((k) => Math.hypot(k.x - q.x, k.y - q.y) < 1.5)) return false;
      return s.soldiers.every((p) => p.out || Math.hypot(p.x - q.x, p.y - q.y) > 2.5);
    });
    if (!ok) continue;
    for (const q of spots) addPickup(s, kind, q.x, q.y);
    return;
  }
}

const PICKUP_NAME: Record<PickupKind, string> = {
  mg: "MACHINE GUN",
  shotgun: "SHOTGUN",
  sniper: "SNIPER",
  rocket: "ROCKETS",
  grenade: "BOMBS",
  medkit: `+${MEDKIT_HEAL} ENERGY`,
};

function collectPickups(s: BattleState) {
  s.pickups = s.pickups.filter((k) => {
    for (const p of s.soldiers) {
      if (p.down > 0 || p.out) continue;
      if (Math.hypot(p.x - k.x, p.y - k.y) > PICKUP_REACH) continue;
      if (k.kind === "medkit") {
        if (p.energy >= MAX_ENERGY) continue; // leave it for later
        p.energy = Math.min(MAX_ENERGY, p.energy + MEDKIT_HEAL);
        say(s, p.index, PICKUP_NAME.medkit, "#7dff6b");
      } else {
        if (p.weapon === k.kind) p.ammo += WEAPONS[k.kind].ammo;
        else {
          p.weapon = k.kind;
          p.ammo = WEAPONS[k.kind].ammo;
        }
        p.cooldown = Math.min(p.cooldown, 0.15);
        say(s, p.index, PICKUP_NAME[k.kind], "#ffffff");
      }
      s.events.push({ type: "pickup", kind: k.kind });
      return false;
    }
    return true;
  });
}
