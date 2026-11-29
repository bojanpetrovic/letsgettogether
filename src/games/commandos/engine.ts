/**
 * Commando Clash — pure game logic (no React, no DOM).
 *
 * Two to four commandos fight on a top-down battlefield, measured in tiles
 * (see maps.ts). Last one standing wins. Each has an energy bar and a few lives: run out of energy and you
 * lose a life and respawn. Weapons and med kits appear around the map.
 *
 * Height matters: low cover (crates, sandbags, rocks, barrels) stops shots
 * fired from its own level or below, but a commando on high ground or up a
 * watchtower shoots straight over it. Jump over low cover and down drops;
 * duck to take full cover behind it or in a trench. Low walls are only
 * waist high: shots fly over them, so they only hide a commando lying flat
 * right behind one (who can't shoot through it either).
 *
 * The sniper is aimed with a crosshair you move freely (direction and
 * distance) up to whatever blocks the shot; letting go fires at it. A
 * shield pickup soaks up most of the damage you take until it's used up.
 * Lava burns anyone standing in it. Now and then a tank or a helicopter
 * turns up for whoever gets to it first (see vehicles.ts).
 */

import { buildMap, COLS, MAPS, ROWS, type Spawn, type Theme, type Tile } from "./maps";
import { blastVehicles, driveVehicle, hitVehicle, updateVehicles, type Vehicle } from "./vehicles";

export type PlayerCount = 2 | 3 | 4;

export interface BattleConfig {
  /** 2: across the phone. 3–4: also from the left and right sides. */
  players: PlayerCount;
  mapId: string;
  lives: number;
  /** What both commandos start (and respawn) with. Pistol is the normal game. */
  startWeapon?: WeaponId;
  /** Tanks and helicopters turn up now and then (on unless turned off). */
  vehicles?: boolean;
}

export const COMMANDOS = [
  { name: "Red", color: "#ff4d6d" }, // bottom of the screen
  { name: "Blue", color: "#3d9bff" }, // top, controls rotated 180°
  { name: "Yellow", color: "#ffd23d" }, // left side (3–4 players)
  { name: "Green", color: "#4fe08a" }, // right side (4 players)
];

/** Where each player sits, by player index. */
export type Seat = "bottom" | "top" | "left" | "right";
export const SEATS: Seat[] = ["bottom", "top", "left", "right"];

export interface Vec {
  x: number;
  y: number;
}

/* ------------------------------------------------------------------ */
/* Weapons                                                             */
/* ------------------------------------------------------------------ */

export type WeaponId = "pistol" | "mg" | "shotgun" | "sniper" | "rocket" | "grenade";
/** The order the weapon button cycles through. */
export const WEAPON_ORDER: WeaponId[] = ["pistol", "mg", "shotgun", "sniper", "rocket", "grenade"];
export type PickupKind = Exclude<WeaponId, "pistol"> | "medkit" | "armor";
/** Everything that fires: hand weapons plus the tank's cannon and the helicopter's minigun. */
export type Gun = WeaponId | "cannon" | "minigun";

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

/** Vehicle guns (see vehicles.ts). */
export const VEHICLE_GUNS = {
  cannon: { dmg: 50, rate: 1.1, speed: 9, spread: 0, range: 11 },
  minigun: { dmg: 5, rate: 0.07, speed: 20, spread: 0.12, range: 9 },
};
/** What explodes, and how big. */
export const BLAST_RADIUS: Partial<Record<Gun, number>> = { rocket: 1.6, cannon: 1.5 };

export const MEDKIT_HEAL = 50;
/** Shield (armour): each pickup adds this much, up to MAX_ARMOR; it soaks up ARMOR_SOAK of each hit. */
export const ARMOR_PICKUP = 60;
export const MAX_ARMOR = 100;
const ARMOR_SOAK = 0.7;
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
  /** Height of the ground underfoot: -1 trench … 0 ground … 1 high ground, 2 up a tower. */
  z: number;
  /** Velocity (tiles/s): footing is instant on grass, slippery on ice. */
  vx: number;
  vy: number;
  /** Seconds left in the air (> 0 while jumping). */
  air: number;
  duck: boolean;
  /** Ammo for the weapons carried but not in hand. */
  bag: Partial<Record<WeaponId, number>>;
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
  /** Seconds towards the next lava burn. */
  burn: number;
  /** Shield points: soak up most of each hit until they run out. */
  armor: number;
  /** How they last went down (for the death animation). */
  death: Death | null;
  /** The vehicle they're driving (its id), if any. */
  vehicle: number | null;
}

/** What killed a commando: shot (knocked back), blown up, or burnt in lava. */
export interface Death {
  kind: "shot" | "blast" | "burn";
  /** Direction the blow pushed them (unit vector). */
  dx: number;
  dy: number;
  weapon: Gun | null;
  /** When and where. */
  at: number;
  x: number;
  y: number;
}

export type Blow = Pick<Death, "kind" | "dx" | "dy" | "weapon">;

export interface Controls {
  /** Move stick, -1…1 each axis (screen directions). */
  move: Vec;
  /** Aim stick, -1…1. */
  aim: Vec;
  aiming: boolean;
  /** Set when the aim stick is released while holding bombs. */
  throwAt: Vec | null;
  /** Sniper: the crosshair (tiles) while aiming, and where to fire when let go. */
  target: Vec | null;
  fireAt: Vec | null;
  /** One-shot taps from the UI: weapon button, double / triple tap on MOVE. */
  switchWeapon: boolean;
  jump: boolean;
  duck: boolean;
}

export interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  owner: number;
  dmg: number;
  /** Height it was fired from: flies over low cover below that. */
  level: number;
  left: number;
  /** Distance flown so far (tiles). */
  dist: number;
  weapon: Gun;
  /** Previous position, for drawing the streak. */
  px: number;
  py: number;
  /** Fired lying down: stopped by the first low wall in the way. */
  low: boolean;
  /** Distance flown when it last passed over a low wall. */
  wallAt: number;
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
  | { type: "shot"; weapon: Gun }
  | { type: "throw" }
  | { type: "hit"; player: number }
  | { type: "ricochet" }
  | { type: "crate" }
  | { type: "boom"; size: number }
  | { type: "pickup"; kind: PickupKind }
  | { type: "empty" }
  | { type: "down"; player: number; kind: Death["kind"] }
  | { type: "respawn" }
  | { type: "win" }
  | { type: "jump" }
  | { type: "land" }
  | { type: "duck"; down: boolean }
  | { type: "switch" }
  | { type: "covered" }
  | { type: "burn" }
  | { type: "armor" }
  | { type: "vehicle"; what: "incoming" | "chopper" | "land" | "board" | "out" | "clank" | "crush" | "rotor" | "engine" };

export interface BattleState {
  /** Screen size (px); the world is COLS × ROWS tiles. */
  w: number;
  h: number;
  config: BattleConfig;
  tiles: Tile[];
  /** Ground height per tile (see maps.ts). */
  ground: number[];
  theme: Theme;
  night: boolean;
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
  vehicles: Vehicle[];
  /** Seconds until the next vehicle turns up (counts while there's none). */
  nextVehicle: number;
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
export const RESPAWN_TIME = 2.2;
const JUMP_TIME = 0.5;
const DUCK_SPEED = 0.45;
/** Damage taken while ducking out in the open. */
const DUCK_DAMAGE = 0.7;
/** Lying flat this close (tiles) behind a low wall, it covers you. */
const WALL_HUG = 1.3;
/** Blast damage that still gets to you lying behind a low wall. */
const WALL_BLAST = 0.3;
/** How quickly footing takes hold (1/s): instant-ish normally, skating on ice. */
const GRIP = 16;
const ICE_GRIP = 1.6;
/** Mid-air steering: almost as responsive as on the ground. */
const AIR_GRIP = 9;
/** Round obstacles: collision radius (tiles). */
const ROUND: Partial<Record<Tile, number>> = { o: 0.4, Y: 0.3, L: 0.14 };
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
/** Lava: damage every BURN_TICK seconds while standing in it (jump over it!). */
const LAVA_DMG = 9;
const BURN_TICK = 0.25;

/** Seconds after firing (or being hit) that a bush stops hiding you. */
export const REVEAL_TIME = 0.8;

const PICKUP_WEIGHTS: [PickupKind, number][] = [
  ["mg", 3],
  ["shotgun", 3],
  ["sniper", 2],
  ["rocket", 2],
  ["grenade", 3],
  ["medkit", 3],
  ["armor", 2],
];

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

/**
 * A player's control strip along their edge of the phone. Its local frame
 * reads the right way up for that player: x runs along the edge from their
 * left to their right (0…len), y from the battlefield out to their edge
 * (0…depth). (x, y, rot) place that frame's origin on screen.
 */
export interface Zone {
  seat: Seat;
  x: number;
  y: number;
  rot: number;
  len: number;
  depth: number;
}

export interface Layout {
  /** Tile size and the battlefield's top-left corner (px). */
  tile: number;
  ox: number;
  oy: number;
  /** One per player, by player index. */
  zones: Zone[];
}

type Screen = { w: number; h: number; config: { players: number } };

/** Two players: a strip across each end. Their depth, as a share of the height. */
const END_ZONE = 0.19;
/** Three or four players: the side strips' depth (share of the width) and the ends' least depth. */
const SIDE_ZONE = 0.15;
const MIN_END_ZONE = 0.15;

/** Where the battlefield and each player's controls go on this screen. */
export function layout(s: Screen): Layout {
  const { w, h } = s;
  if (s.config.players <= 2) {
    const z = h * END_ZONE;
    const fieldH = h - 2 * z;
    const tile = Math.min(w / COLS, fieldH / ROWS);
    return {
      tile,
      ox: (w - tile * COLS) / 2,
      oy: z + (fieldH - tile * ROWS) / 2,
      zones: [
        { seat: "bottom", x: 0, y: h - z, rot: 0, len: w, depth: z },
        { seat: "top", x: w, y: z, rot: Math.PI, len: w, depth: z },
      ],
    };
  }
  // The side players get strips the full height of the phone; the ends get
  // whatever is above and below the battlefield, between the side strips.
  const four = s.config.players >= 4;
  const left = w * SIDE_ZONE;
  const right = four ? w * SIDE_ZONE : w * 0.015;
  const tile = Math.min((w - left - right) / COLS, (h - 2 * h * MIN_END_ZONE) / ROWS);
  const ox = left + (w - left - right - tile * COLS) / 2;
  const oy = (h - tile * ROWS) / 2;
  const fieldR = ox + tile * COLS;
  const a = ox;
  const b = four ? fieldR : w;
  const zones: Zone[] = [
    { seat: "bottom", x: a, y: h - oy, rot: 0, len: b - a, depth: oy },
    { seat: "top", x: b, y: oy, rot: Math.PI, len: b - a, depth: oy },
    { seat: "left", x: ox, y: 0, rot: Math.PI / 2, len: h, depth: ox },
  ];
  if (four) zones.push({ seat: "right", x: fieldR, y: h, rot: -Math.PI / 2, len: h, depth: w - fieldR });
  return { tile, ox, oy, zones };
}

/** Where the battlefield is drawn: tile size and top-left corner (px). */
export function view(s: Screen) {
  const { tile, ox, oy } = layout(s);
  return { tile, ox, oy };
}

/** A screen point in a zone's local frame. */
export function toLocal(z: Zone, x: number, y: number) {
  const dx = x - z.x;
  const dy = y - z.y;
  const c = Math.cos(z.rot);
  const n = Math.sin(z.rot);
  return { x: dx * c + dy * n, y: -dx * n + dy * c };
}

/** A point in a zone's local frame on screen. */
export function toScreen(z: Zone, x: number, y: number) {
  const c = Math.cos(z.rot);
  const n = Math.sin(z.rot);
  return { x: z.x + x * c - y * n, y: z.y + x * n + y * c };
}

/** Whose control strip a screen point is in, and where in it. */
export function zoneAt(s: Screen, x: number, y: number) {
  const zones = layout(s).zones;
  for (let player = 0; player < zones.length; player++) {
    const q = toLocal(zones[player], x, y);
    const z = zones[player];
    if (q.x >= 0 && q.x <= z.len && q.y >= 0 && q.y <= z.depth) return { player, zone: z, local: q };
  }
  return null;
}

/** Long thin side strips get a different HUD arrangement. */
export const isThin = (z: Zone) => z.depth < z.len * 0.2;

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
    ground: map.ground,
    theme: def.theme,
    night: def.night ?? false,
    crateHp: map.tiles.map((t) => (t === "c" ? CRATE_HP : 0)),
    spawns: map.spawns,
    soldiers: Array.from({ length: config.players }, (_, i) => newSoldier(i, config.lives, config.startWeapon ?? "pistol")),
    controls: Array.from({ length: config.players }, newControls),
    bullets: [],
    grenades: [],
    pickups: [],
    particles: [],
    blasts: [],
    scorch: [],
    texts: [],
    fuses: [],
    vehicles: [],
    nextVehicle: 16 + Math.random() * 8,
    phase: "countdown",
    countdown: COUNTDOWN,
    time: 0,
    nextPickup: 6,
    nextId: 1,
    shake: 0,
    winner: null,
    events: [{ type: "count" }],
  };
  if (config.players >= 3) addSideStarts(s);
  for (const p of s.soldiers) {
    const sp = s.spawns.find((q) => q.player === p.index)!;
    p.x = sp.x;
    p.y = sp.y;
    p.z = levelAt(s, p.x, p.y);
    // Facing away from their own edge, into the battlefield.
    p.facing = [-Math.PI / 2, Math.PI / 2, 0, Math.PI][p.index];
  }
  // A fair first handful of weapons (nobody needs a med kit yet).
  for (let k = 0; k < 2; k++) spawnPickupPair(s, false);
  return s;
}

function newSoldier(index: number, lives: number, weapon: WeaponId): Soldier {
  return {
    index,
    ...COMMANDOS[index],
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    air: 0,
    duck: false,
    bag: {},
    facing: 0,
    energy: MAX_ENERGY,
    lives,
    weapon,
    ammo: weapon === "pistol" ? Infinity : WEAPONS[weapon].ammo,
    cooldown: 0,
    down: 0,
    shield: 0,
    firedAt: -10,
    hitAt: -10,
    stride: 0,
    out: false,
    burn: 0,
    armor: 0,
    death: null,
    vehicle: null,
  };
}

/**
 * The maps only mark starts for the two ends. The side players start on
 * open ground as near the middle of their edge as can be found; the map is
 * symmetric under a half turn, so the right side's start mirrors the left's.
 */
function addSideStarts(s: BattleState) {
  let best: { cx: number; cy: number } | null = null;
  let bestD = Infinity;
  for (let cy = 0; cy < ROWS; cy++) {
    for (let cx = 0; cx < COLS / 2; cx++) {
      if (s.tiles[cy * COLS + cx] !== "." || s.ground[cy * COLS + cx] !== 0) continue;
      if (s.spawns.some((q) => Math.hypot(q.x - cx - 0.5, q.y - cy - 0.5) < 3)) continue;
      // Not facing straight into a wall.
      if (tileAt(s, cx + 1.5, cy + 0.5) === "#") continue;
      // Close to the edge counts more than close to the middle row.
      const d = cx + Math.abs(cy + 0.5 - ROWS / 2) * 0.8;
      if (d < bestD) {
        bestD = d;
        best = { cx, cy };
      }
    }
  }
  const { cx, cy } = best ?? { cx: 0, cy: Math.floor(ROWS / 2) };
  s.spawns.push({ x: cx + 0.5, y: cy + 0.5, player: 2 });
  s.spawns.push({ x: COLS - cx - 0.5, y: ROWS - cy - 0.5, player: 3 });
}

const newControls = (): Controls => ({
  move: { x: 0, y: 0 },
  aim: { x: 0, y: 0 },
  aiming: false,
  throwAt: null,
  target: null,
  fireAt: null,
  switchWeapon: false,
  jump: false,
  duck: false,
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
/** Things in the way on foot that a jump clears. */
const HURDLES = new Set<Tile>(["c", "s", "x", "w"]);

/** Height of what you stand on at a point: ground level, tower deck 2, ladder 1. */
export function levelAt(s: BattleState, x: number, y: number): number {
  const t = tileAt(s, x, y);
  if (t === "T") return 2;
  if (t === "H") return 1;
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return 0;
  return s.ground[cy * COLS + cx];
}

/** The level a shot from here flies at (ramps and ladders count as the lower level). */
export const shotLevel = (z: number) => (z >= 1.5 ? 2 : z >= 0.75 ? 1 : z <= -0.75 ? -1 : 0);

/**
 * Does this tile block a soldier as a square? Walls always; low cover unless
 * jumping; and any change of height steeper than a ramp (or a ladder), except
 * hopping down while in the air.
 */
function boxBlocks(s: BattleState, p: Soldier, cx: number, cy: number): boolean {
  const t = tileAt(s, cx + 0.5, cy + 0.5);
  if (t === "#") return true;
  if (HURDLES.has(t) && p.air <= 0) return true;
  const diff = levelAt(s, cx + 0.5, cy + 0.5) - p.z;
  // A ladder lets you climb a whole level: onto it, or off it at either end
  // for as long as you're still touching it (the centre can already be over
  // the next tile before your height catches up).
  const allow = t === "H" || touchesLadder(s, p) ? 1 : 0.5;
  if (Math.abs(diff) <= allow + 1e-6) return false;
  return !(p.air > 0 && diff < 0);
}

function touchesLadder(s: BattleState, p: Soldier) {
  for (let cy = Math.floor(p.y - RADIUS); cy <= Math.floor(p.y + RADIUS); cy++) {
    for (let cx = Math.floor(p.x - RADIUS); cx <= Math.floor(p.x + RADIUS); cx++) {
      if (tileAt(s, cx + 0.5, cy + 0.5) === "H") return true;
    }
  }
  return false;
}

/**
 * How far a shot from this soldier along `angle` can travel before
 * something stops it (wall, tree trunk, or low cover at its level or above).
 */
export function lineOfFire(s: BattleState, p: Soldier, angle: number, range: number) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const level = shotLevel(p.z);
  let len = 0;
  while (len < range) {
    const px = p.x + dx * len;
    const py = p.y + dy * len;
    const t = tileAt(s, px, py);
    const low = t === "c" || t === "s" || t === "x" || t === "o" || (t === "w" && p.duck);
    if (t === "#" || (low && len > 0.4 && level <= levelAt(s, px, py))) break;
    if (t === "Y" && Math.hypot(px - Math.floor(px) - 0.5, py - Math.floor(py) - 0.5) < 0.3) break;
    len += 0.05;
  }
  return Math.min(len, range);
}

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

/** Is there a low wall between a blast and this soldier, close enough in front of them to hide behind? */
function lowWallShields(s: BattleState, from: Vec, p: Soldier): boolean {
  const d = Math.hypot(p.x - from.x, p.y - from.y);
  const n = Math.max(1, Math.ceil(d / 0.1));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const x = from.x + (p.x - from.x) * t;
    const y = from.y + (p.y - from.y) * t;
    if (tileAt(s, x, y) === "w" && d * (1 - t) < WALL_HUG) return true;
  }
  return false;
}

/** Is this soldier hidden in a bush right now? */
export function concealed(s: BattleState, p: Soldier) {
  // Ducking in a bush gives you away less when you fire.
  const reveal = p.duck ? REVEAL_TIME * 0.4 : REVEAL_TIME;
  return (
    p.air <= 0 &&
    tileAt(s, p.x, p.y) === "b" &&
    s.time - p.firedAt > reveal &&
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
      c.fireAt = null;
      c.jump = false;
      c.duck = false;
      if (c.switchWeapon) switchWeapon(s, p);
      c.switchWeapon = false;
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
  updateVehicles(s, dt);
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
    c.fireAt = null;
    c.jump = c.duck = c.switchWeapon = false;
    return;
  }
  p.cooldown = Math.max(0, p.cooldown - dt);
  p.shield = Math.max(0, p.shield - dt);
  if (s.phase !== "fight") return;
  if (p.vehicle !== null) {
    driveVehicle(s, p, c, dt);
    return;
  }

  if (c.switchWeapon) switchWeapon(s, p);
  // Jump (double tap) and duck (triple tap; again to stand up).
  if (c.duck) {
    p.duck = !p.duck;
    p.air = 0;
    s.events.push({ type: "duck", down: p.duck });
  } else if (c.jump && p.air <= 0) {
    p.air = JUMP_TIME;
    p.duck = false;
    p.vx *= 1.25;
    p.vy *= 1.25;
    s.events.push({ type: "jump" });
  }
  c.switchWeapon = c.jump = c.duck = false;

  // Move: the stick sets where you want to go; footing decides how fast
  // you get there (ice is slippery; you can still steer in the air).
  let mx = c.move.x;
  let my = c.move.y;
  const mag = Math.hypot(mx, my);
  if (mag > 1) {
    mx /= mag;
    my /= mag;
  }
  const here = tileAt(s, p.x, p.y);
  const ice = here === "~" && s.theme === "snow";
  const wading = here === "~" && !ice && p.air <= 0;
  const speed =
    RUN_SPEED *
    (wading ? WATER_SLOW : 1) *
    (here === "H" ? LADDER_SLOW : 1) *
    (p.duck ? DUCK_SPEED : 1) *
    (ice ? 1.15 : 1) *
    (p.air > 0 ? 1.15 : 1);
  const grip = p.air > 0 ? AIR_GRIP : ice ? ICE_GRIP : GRIP;
  const k = Math.min(1, grip * dt);
  p.vx += (mx * speed - p.vx) * k;
  p.vy += (my * speed - p.vy) * k;
  const wasAir = p.air > 0;
  p.air = Math.max(0, p.air - dt);
  if (Math.hypot(p.vx, p.vy) > 0.01) {
    const bx = p.x;
    const by = p.y;
    moveAxis(s, p, p.vx * dt, 0);
    moveAxis(s, p, 0, p.vy * dt);
    // Bumped into something: lose that part of the velocity.
    if (Math.abs(p.x - bx) < Math.abs(p.vx * dt) * 0.5) p.vx = 0;
    if (Math.abs(p.y - by) < Math.abs(p.vy * dt) * 0.5) p.vy = 0;
    p.stride += Math.hypot(p.x - bx, p.y - by) * 2.2;
  }
  p.z = levelAt(s, p.x, p.y);
  if (wasAir && p.air <= 0) {
    resolve(s, p); // landed on something low? step off it
    p.z = levelAt(s, p.x, p.y);
    s.events.push({ type: "land" });
  }

  // Lava burns while you stand in it (jumping over is fine).
  if (s.theme === "volcano" && tileAt(s, p.x, p.y) === "~" && p.air <= 0) {
    p.burn += dt;
    if (p.burn >= BURN_TICK) {
      p.burn -= BURN_TICK;
      s.events.push({ type: "burn" });
      for (let k = 0; k < 3; k++) {
        s.particles.push({
          x: p.x + (Math.random() - 0.5) * 0.4,
          y: p.y + (Math.random() - 0.5) * 0.4,
          vx: (Math.random() - 0.5) * 0.6,
          vy: -0.8 - Math.random() * 0.8,
          age: 0,
          life: 0.6,
          color: Math.random() < 0.5 ? "#ffb02e" : "#ff5a1f",
          size: 0.08,
        });
      }
      hurt(s, p, LAVA_DMG, p.index, { kind: "burn", dx: Math.cos(p.facing), dy: Math.sin(p.facing), weapon: null });
      if (p.down > 0) return;
    }
  } else p.burn = BURN_TICK * 0.7; // stepping in bites almost at once

  // Aim + fire
  const aimMag = Math.hypot(c.aim.x, c.aim.y);
  const sniper = p.weapon === "sniper";
  // The sniper fires at the crosshair when you let go (before anything
  // else can turn the soldier), and faces the crosshair while aiming.
  if (sniper && c.fireAt) {
    if (p.cooldown <= 0) {
      p.facing = Math.atan2(c.fireAt.y - p.y, c.fireAt.x - p.x);
      fire(s, p);
    }
    c.fireAt = null;
  }
  if (sniper && c.target) p.facing = Math.atan2(c.target.y - p.y, c.target.x - p.x);
  else if (aimMag > AIM_DEADZONE) p.facing = Math.atan2(c.aim.y, c.aim.x);
  else if (mag > 0.2 && !(sniper && c.aiming)) p.facing = Math.atan2(my, mx);

  if (p.weapon === "grenade") {
    if (c.throwAt) {
      const t = c.throwAt;
      if (Math.hypot(t.x, t.y) > FIRE_DEADZONE * 0.7 && p.cooldown <= 0) throwGrenade(s, p, t);
    }
  } else if (!sniper && aimMag > FIRE_DEADZONE && p.cooldown <= 0) fire(s, p);
  c.throwAt = null;
}

/** Commandos can't walk through each other. */
function separate(s: BattleState) {
  for (let i = 0; i < s.soldiers.length; i++) {
    for (let j = i + 1; j < s.soldiers.length; j++) push(s, s.soldiers[i], s.soldiers[j]);
  }
}

function push(s: BattleState, a: Soldier, b: Soldier) {
  if (a.down > 0 || b.down > 0 || a.out || b.out || Math.abs(a.z - b.z) > 0.5) return;
  if (a.vehicle !== null || b.vehicle !== null) return;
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
  a.z = levelAt(s, a.x, a.y);
  b.z = levelAt(s, b.x, b.y);
}

/** Move along one axis, then push out of anything solid. */
function moveAxis(s: BattleState, p: Soldier, dx: number, dy: number) {
  // Sub-step so a fast frame can't tunnel through a thin corner.
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.1));
  for (let i = 0; i < n; i++) {
    p.x += dx / n;
    p.y += dy / n;
    resolve(s, p);
    p.z = levelAt(s, p.x, p.y);
  }
}

export function resolve(s: BattleState, p: Soldier) {
  const r = RADIUS;
  for (let pass = 0; pass < 3; pass++) {
    for (let cy = Math.floor(p.y - r); cy <= Math.floor(p.y + r); cy++) {
      for (let cx = Math.floor(p.x - r); cx <= Math.floor(p.x + r); cx++) {
        if (!boxBlocks(s, p, cx, cy)) {
          // Round things (rocks, tree trunks, lamp posts) push you round them.
          const t = tileAt(s, cx + 0.5, cy + 0.5);
          const rr = ROUND[t];
          if (rr === undefined || (t === "o" && p.air > 0)) continue;
          const dx = p.x - (cx + 0.5);
          const dy = p.y - (cy + 0.5);
          const d = Math.hypot(dx, dy) || 1e-6;
          if (d < rr + r) {
            p.x += (dx / d) * (rr + r - d);
            p.y += (dy / d) * (rr + r - d);
          }
          continue;
        }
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
          // Centre inside the box (landed on a crate, say): leave by the
          // nearest side that isn't blocked too.
          const exits = [
            [p.x - cx + r, -1, 0],
            [cx + 1 - p.x + r, 1, 0],
            [p.y - cy + r, 0, -1],
            [cy + 1 - p.y + r, 0, 1],
          ].sort((a, b) => a[0] - b[0]);
          const [dist, ex, ey] = exits.find(([, ex, ey]) => !boxBlocks(s, p, cx + ex, cy + ey)) ?? exits[0];
          p.x += ex * dist;
          p.y += ey * dist;
        }
      }
    }
  }
}

function fire(s: BattleState, p: Soldier) {
  const w = WEAPONS[p.weapon];
  const level = shotLevel(p.z);
  const range = w.range * (level >= 1 ? TOWER_RANGE : 1);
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
      level,
      left: range,
      dist: 0,
      weapon: p.weapon,
      low: p.duck,
      wallAt: -Infinity,
    });
  }
  p.cooldown = w.rate;
  p.firedAt = s.time;
  p.shield = 0; // firing ends spawn protection
  s.events.push({ type: "shot", weapon: p.weapon });
  if (p.weapon !== "rocket") {
    // A spent case flicks out to the right of the gun.
    const side = p.facing + Math.PI / 2 + (Math.random() - 0.5) * 0.6;
    const v = 1.6 + Math.random() * 1.2;
    s.particles.push({
      x: p.x + Math.cos(p.facing) * 0.15,
      y: p.y + Math.sin(p.facing) * 0.15,
      vx: Math.cos(side) * v,
      vy: Math.sin(side) * v,
      age: 0,
      life: 1.4,
      color: p.weapon === "shotgun" ? "#c0392b" : "#e0b54a",
      size: p.weapon === "sniper" ? 0.08 : 0.055,
    });
  }
  spendAmmo(s, p);
}

function throwGrenade(s: BattleState, p: Soldier, aim: Vec) {
  const w = WEAPONS.grenade;
  const mag = Math.min(1, Math.hypot(aim.x, aim.y));
  const dist = Math.max(1.2, mag * w.range * (p.z >= 0.75 ? TOWER_RANGE : 1));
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
    // Empty: drop it and pull out the best thing still in the bag.
    const next = [...WEAPON_ORDER].reverse().find((w) => (p.bag[w] ?? 0) > 0) ?? "pistol";
    p.weapon = next;
    p.ammo = next === "pistol" ? Infinity : p.bag[next]!;
    delete p.bag[next];
    s.events.push({ type: "empty" });
    say(s, p.index, next === "pistol" ? "Out of ammo" : WEAPONS[next].name.toUpperCase(), "#ffd23d");
  }
}

/** Weapons this soldier can switch to, in button order. */
export const carried = (p: Soldier) =>
  WEAPON_ORDER.filter((w) => w === "pistol" || w === p.weapon || (p.bag[w] ?? 0) > 0);

/** The weapon button: put the current one away and take out the next. */
function switchWeapon(s: BattleState, p: Soldier) {
  const list = carried(p);
  if (list.length < 2) return;
  const next = list[(list.indexOf(p.weapon) + 1) % list.length];
  if (p.weapon !== "pistol") p.bag[p.weapon] = p.ammo;
  p.weapon = next;
  p.ammo = next === "pistol" ? Infinity : p.bag[next]!;
  delete p.bag[next];
  p.cooldown = Math.max(p.cooldown, 0.2);
  s.events.push({ type: "switch" });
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
      b.dist += (speed * dt) / n;
      alive = bulletStep(s, b, lx, ly);
      if (alive && b.left <= 0) {
        alive = false;
        const r = BLAST_RADIUS[b.weapon];
        if (r) explode(s, b.x, b.y, r, b.dmg, b.owner);
        else if (b.level >= 3) sparks(s, b.x, b.y, "#c9b48a", 2); // from the air: kicks up dirt
      }
    }
    if (alive) keep.push(b);
  }
  s.bullets = keep;
}

/** Advance one sub-step; returns false when the bullet is spent. */
function bulletStep(s: BattleState, b: Bullet, lx: number, ly: number): boolean {
  const radius = BLAST_RADIUS[b.weapon];
  const rocket = radius !== undefined;
  // Fired from a helicopter: comes down from above, so nothing on the ground is in the way.
  const air = b.level >= 3;
  const t = tileAt(s, b.x, b.y);
  const under = levelAt(s, b.x, b.y);
  // Round things only count inside their circle.
  const rr = ROUND[t];
  const inRound = rr !== undefined && Math.hypot(b.x - Math.floor(b.x) - 0.5, b.y - Math.floor(b.y) - 0.5) < rr;
  const stop =
    !air &&
    (t === "#" ||
    (LOW_COVER.has(t) && b.level <= under) ||
    (t === "o" && inRound && b.level <= under) ||
    (t === "Y" && inRound));
  if (stop) {
    const cx = Math.floor(b.x);
    const cy = Math.floor(b.y);
    if (rocket) explode(s, lx, ly, radius, b.dmg, b.owner);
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
  if (!air && t === "w" && b.level <= under) {
    // Waist high: a shot fired lying down hits it; anything else flies over.
    if (b.low) {
      sparks(s, lx, ly, "#ffe08a", 3);
      s.events.push({ type: "ricochet" });
      return false;
    }
    b.wallAt = b.dist;
  }
  for (const p of s.soldiers) {
    if (p.index === b.owner || p.down > 0 || p.out || p.vehicle !== null) continue;
    if (Math.hypot(p.x - b.x, p.y - b.y) > RADIUS + 0.06) continue;
    if (p.duck && b.dist - b.wallAt < WALL_HUG) {
      // Flat behind the low wall it just flew over: it goes over their head.
      // (Rockets clip the top of the wall and blow up there.)
      if (rocket) {
        explode(s, b.x, b.y, radius, b.dmg, b.owner);
        return false;
      }
      continue;
    }
    if (rocket) {
      explode(s, b.x, b.y, radius, b.dmg, b.owner);
      return false;
    }
    const sp = Math.hypot(b.vx, b.vy);
    const blow: Blow = { kind: "shot", dx: b.vx / sp, dy: b.vy / sp, weapon: b.weapon };
    let mult = p.z >= 1.5 && b.level < 2 ? TOWER_COVER : 1;
    if (p.duck) {
      // Ducked behind low cover (on the side the shot comes from), or down in
      // a trench under ground-level fire: fully covered.
      const fx = p.x - (b.vx / sp) * 0.75;
      const fy = p.y - (b.vy / sp) * 0.75;
      const ft = tileAt(s, fx, fy);
      const behindCover = !air && (LOW_COVER.has(ft) || ft === "o") && levelAt(s, fx, fy) >= p.z - 0.25;
      const inTrench = p.z <= -0.75 && b.level <= 0 && b.dist > 1.5;
      if (behindCover || inTrench) {
        sparks(s, b.x, b.y, "#ffe08a", 3);
        s.events.push({ type: "covered" });
        return false;
      }
      mult *= DUCK_DAMAGE;
    }
    hurt(s, p, b.dmg * mult, b.owner, blow);
    sparks(s, b.x, b.y, "#ff3b3b", 4);
    return false;
  }
  return !hitVehicle(s, b);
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

export function explode(s: BattleState, x: number, y: number, radius: number, dmg: number, owner: number) {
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
  blastVehicles(s, x, y, radius, dmg, owner);
  for (const p of s.soldiers) {
    if (p.down > 0 || p.out || p.vehicle !== null) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d > radius + RADIUS) continue;
    if (wallBetween(s, { x, y }, p)) continue;
    const behind = p.duck && lowWallShields(s, { x, y }, p);
    const blow: Blow = d > 1e-3 ? { kind: "blast", dx: (p.x - x) / d, dy: (p.y - y) / d, weapon: null } : { kind: "blast", dx: 0, dy: 1, weapon: null };
    hurt(s, p, dmg * (1 - 0.6 * Math.min(1, d / radius)) * (p.duck ? DUCK_DAMAGE : 1) * (behind ? WALL_BLAST : 1), owner, blow);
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

export function damageCrate(s: BattleState, cx: number, cy: number, dmg: number, owner: number) {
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

export function igniteBarrel(s: BattleState, cx: number, cy: number, owner: number, delay: number) {
  if (tileAt(s, cx + 0.5, cy + 0.5) !== "x") return;
  setTile(s, cx, cy, ".");
  s.fuses.push({ x: cx + 0.5, y: cy + 0.5, t: delay, owner });
}

export function hurt(s: BattleState, p: Soldier, dmg: number, from: number, blow: Blow) {
  if (p.shield > 0 || p.down > 0 || p.out || p.vehicle !== null || s.phase !== "fight") return;
  if (p.armor > 0) {
    // The shield takes most of the hit until it's worn through.
    const soak = Math.min(p.armor, dmg * ARMOR_SOAK);
    p.armor -= soak;
    dmg -= soak;
    s.events.push({ type: "armor" });
    sparks(s, p.x, p.y, "#7dd3ff", 4);
    if (p.armor <= 0) say(s, p.index, "Shield gone!", "#7dd3ff");
  }
  p.energy -= dmg;
  p.hitAt = s.time;
  s.events.push({ type: "hit", player: p.index });
  if (p.energy > 0) return;
  // Out of energy: lose a life.
  p.energy = 0;
  p.lives -= 1;
  p.down = RESPAWN_TIME;
  p.death = { ...blow, at: s.time, x: p.x, y: p.y };
  s.events.push({ type: "down", player: p.index, kind: blow.kind });
  // Scraps of uniform: a burst when blown up, a few flung back when shot.
  const blast = blow.kind === "blast";
  for (let k = 0; k < (blast ? 22 : 10); k++) {
    const a = blast ? Math.random() * Math.PI * 2 : Math.atan2(blow.dy, blow.dx) + (Math.random() - 0.5) * 1.4;
    const v = (blast ? 2 + Math.random() * 3.5 : 1.2 + Math.random() * 2) * (blow.kind === "burn" ? 0.4 : 1);
    s.particles.push({
      x: p.x,
      y: p.y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      age: 0,
      life: 0.6 + Math.random() * 0.5,
      color: blow.kind === "burn" ? (k % 2 ? "#ff9f1c" : "#3a3a3a") : k % 3 === 0 ? "#3a3a3a" : p.color,
      size: blast ? 0.06 + Math.random() * 0.08 : 0.07,
    });
  }
  if (p.lives <= 0) {
    p.out = true;
    say(s, p.index, "Out!", "#ff4d4d");
    // Last one standing wins. (Once it's over nobody else can be hurt, so
    // there's always someone left.)
    const left = s.soldiers.filter((q) => !q.out);
    if (left.length <= 1) {
      s.phase = "over";
      s.winner = left[0]?.index ?? from;
      s.events.push({ type: "win" });
    }
  } else {
    say(s, p.index, p.lives === 1 ? "Last life!" : `${p.lives} lives left`, "#ffd23d");
  }
}

function respawn(s: BattleState, p: Soldier) {
  const foes = s.soldiers.filter((q) => q !== p && !q.out);
  // As far from the nearest opponent as possible.
  let best = s.spawns[0];
  let bestD = -1;
  for (const sp of s.spawns) {
    const d = Math.min(Infinity, ...foes.map((q) => Math.hypot(sp.x - q.x, sp.y - q.y)));
    if (d > bestD) {
      bestD = d;
      best = sp;
    }
  }
  p.x = best.x;
  p.y = best.y;
  p.z = levelAt(s, p.x, p.y);
  p.vx = 0;
  p.vy = 0;
  p.air = 0;
  p.duck = false;
  p.energy = MAX_ENERGY;
  // Everything you'd collected is lost (you get your starting weapon back).
  const start = s.config.startWeapon ?? "pistol";
  p.weapon = start;
  p.ammo = start === "pistol" ? Infinity : WEAPONS[start].ammo;
  p.bag = {};
  p.armor = 0;
  p.cooldown = 0;
  p.shield = SHIELD_TIME;
  p.down = 0;
  p.vehicle = null;
  s.events.push({ type: "respawn" });
}

export function sparks(s: BattleState, x: number, y: number, color: string, n: number) {
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2;
    const v = 1 + Math.random() * 2.5;
    s.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: 0.25, color, size: 0.06 });
  }
  if (s.particles.length > 400) s.particles.splice(0, s.particles.length - 400);
}

export function say(s: BattleState, player: number, text: string, color: string) {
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
  armor: "SHIELD",
};

function collectPickups(s: BattleState) {
  s.pickups = s.pickups.filter((k) => {
    for (const p of s.soldiers) {
      if (p.down > 0 || p.out || p.vehicle !== null) continue;
      if (Math.hypot(p.x - k.x, p.y - k.y) > PICKUP_REACH) continue;
      if (k.kind === "armor") {
        if (p.armor >= MAX_ARMOR) continue; // already fully shielded
        p.armor = Math.min(MAX_ARMOR, p.armor + ARMOR_PICKUP);
        say(s, p.index, PICKUP_NAME.armor, "#7dd3ff");
      } else if (k.kind === "medkit") {
        if (p.energy >= MAX_ENERGY) continue; // leave it for later
        p.energy = Math.min(MAX_ENERGY, p.energy + MEDKIT_HEAL);
        say(s, p.index, PICKUP_NAME.medkit, "#7dff6b");
      } else {
        // Goes in the bag; only taken out straight away if all you had was the pistol.
        if (p.weapon === k.kind) p.ammo += WEAPONS[k.kind].ammo;
        else if (p.weapon === "pistol") {
          p.weapon = k.kind;
          p.ammo = WEAPONS[k.kind].ammo + (p.bag[k.kind] ?? 0);
          delete p.bag[k.kind];
          p.cooldown = Math.min(p.cooldown, 0.15);
        } else p.bag[k.kind] = (p.bag[k.kind] ?? 0) + WEAPONS[k.kind].ammo;
        say(s, p.index, PICKUP_NAME[k.kind], "#ffffff");
      }
      s.events.push({ type: "pickup", kind: k.kind });
      return false;
    }
    return true;
  });
}
