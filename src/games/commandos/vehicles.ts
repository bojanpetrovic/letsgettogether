/**
 * Commando Clash vehicles (pure logic, like engine.ts).
 *
 * Now and then a tank is parachuted in, or a helicopter lands, as near the
 * middle of the battlefield as there's room. The first commando to reach
 * it climbs in and has it until the fuel runs out, it's shot to pieces, or
 * they double-tap MOVE to jump out. Then it's gone for good; another one
 * turns up a while later.
 *
 * The tank drives on the ground (up ramps, through crates, not over walls
 * or water), runs people over and fires explosive shells. The helicopter
 * flies over everything and fires a minigun down from above, so cover on
 * the ground doesn't help against it. Whoever is inside can't be hurt;
 * the vehicle takes the hits instead (bullets barely scratch a tank).
 */

import { COLS, ROWS } from "./maps";
import {
  damageCrate,
  explode,
  hurt,
  igniteBarrel,
  levelAt,
  RADIUS,
  resolve,
  say,
  shotLevel,
  sparks,
  tileAt,
  VEHICLE_GUNS,
  BLAST_RADIUS,
  type BattleState,
  type Bullet,
  type Controls,
  type Soldier,
  type Vec,
} from "./engine";

export type VehicleKind = "tank" | "heli";

export interface Vehicle {
  id: number;
  kind: VehicleKind;
  x: number;
  y: number;
  /** Ground level under it (the tank drives on it; the helicopter flies above it). */
  z: number;
  /** Height in the air, 0 (on the ground) … 1 (flying, or the tank high under its parachute). */
  alt: number;
  vx: number;
  vy: number;
  /** Which way the body points, and the gun. */
  heading: number;
  turret: number;
  hp: number;
  driver: number | null;
  /**
   * arriving: parachuting / flying in. waiting: parked, first to reach it
   * gets in. driven. leaving: empty and going (fades / flies off). wreck:
   * destroyed, burning.
   */
  phase: "arriving" | "waiting" | "driven" | "leaving" | "wreck";
  /** Seconds in this phase. */
  t: number;
  /** Seconds of driving left. */
  fuel: number;
  cooldown: number;
  firedAt: number;
  hitAt: number;
  /** Distance the tracks have rolled (for drawing them). */
  tread: number;
  /** Where it flies in from, and where it lands. */
  from: Vec;
  to: Vec;
  /** When each soldier was last run over (so it doesn't hit every frame). */
  crushed: number[];
  /** Time to the next engine / rotor sound. */
  hum: number;
  /** The direction a helicopter leaves in. */
  exit: number;
}

export const VEHICLES: Record<
  VehicleKind,
  { name: string; hp: number; fuel: number; radius: number; speed: number; turn: number }
> = {
  tank: { name: "Tank", hp: 220, fuel: 20, radius: 0.5, speed: 2.1, turn: 2.6 },
  heli: { name: "Chopper", hp: 140, fuel: 16, radius: 0.55, speed: 3.6, turn: 5 },
};

/** Seconds a vehicle waits for someone to climb in before it leaves. */
export const WAIT = 25;
const ARRIVE: Record<VehicleKind, number> = { tank: 2.2, heli: 2.6 };
export const LEAVE_FADE = 1.2;
export const WRECK_TIME = 4;
/** Bullets only do this share of their damage to a tank. */
const TANK_ARMOUR = 0.35;
const CRUSH_DMG = 30;
/** The gap after a vehicle is gone before the next one (s). */
const GAP: [number, number] = [24, 36];

const between = ([a, b]: [number, number]) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
function wrap(a: number) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export const vehicleOf = (s: BattleState, p: Soldier) =>
  p.vehicle === null ? undefined : s.vehicles.find((v) => v.id === p.vehicle);

/* ------------------------------------------------------------------ */
/* Each frame                                                          */
/* ------------------------------------------------------------------ */

export function updateVehicles(s: BattleState, dt: number) {
  if (s.config.vehicles !== false && s.phase === "fight" && s.vehicles.length === 0) {
    s.nextVehicle -= dt;
    if (s.nextVehicle <= 0) {
      spawnVehicle(s);
      s.nextVehicle = between(GAP);
    }
  }
  for (const v of s.vehicles) {
    v.t += dt;
    v.cooldown = Math.max(0, v.cooldown - dt);
    hum(s, v, dt);
    switch (v.phase) {
      case "arriving":
        arrive(s, v);
        break;
      case "waiting":
        if (s.phase === "fight") board(s, v);
        if (v.phase === "waiting" && v.t > WAIT) leave(v);
        break;
      case "leaving":
        if (v.kind === "heli") {
          // Lift off, then away over the nearest side.
          v.alt = Math.min(1, v.alt + dt * 1.5);
          if (v.alt > 0.6) {
            v.heading += clamp(wrap(v.exit - v.heading), -4 * dt, 4 * dt);
            v.x += Math.cos(v.heading) * 5 * dt;
            v.y += Math.sin(v.heading) * 5 * dt;
          }
        }
        break;
      case "wreck":
        if (Math.random() < dt * 10) {
          s.particles.push({
            x: v.x + (Math.random() - 0.5) * 0.6,
            y: v.y + (Math.random() - 0.5) * 0.5,
            vx: (Math.random() - 0.5) * 0.4,
            vy: -0.6 - Math.random() * 0.6,
            age: 0,
            life: 1.2,
            color: Math.random() < 0.3 ? "#ff9f1c" : "#3a3a3a",
            size: 0.1 + Math.random() * 0.1,
          });
        }
        break;
      case "driven":
        break; // the driver's controls move it (driveVehicle)
    }
  }
  s.vehicles = s.vehicles.filter(
    (v) =>
      !(v.phase === "wreck" && v.t > WRECK_TIME) &&
      !(v.phase === "leaving" && v.kind === "tank" && v.t > LEAVE_FADE) &&
      !(v.phase === "leaving" && v.kind === "heli" && (v.x < -3 || v.x > COLS + 3 || v.y < -3 || v.y > ROWS + 3)),
  );
}

/** Engine rumble and rotor chop, as a stream of short sounds. */
function hum(s: BattleState, v: Vehicle, dt: number) {
  v.hum -= dt;
  if (v.hum > 0) return;
  if (v.kind === "heli" && (v.phase !== "waiting" && v.phase !== "wreck")) {
    s.events.push({ type: "vehicle", what: "rotor" });
    v.hum = 0.13;
  } else if (v.kind === "tank" && v.phase === "driven") {
    s.events.push({ type: "vehicle", what: "engine" });
    v.hum = 0.28;
  } else v.hum = 0.2;
}

/* ------------------------------------------------------------------ */
/* Turning up, getting in, going                                       */
/* ------------------------------------------------------------------ */

function spawnVehicle(s: BattleState) {
  let kind: VehicleKind = Math.random() < 0.5 ? "tank" : "heli";
  let spot = parking(s, kind);
  if (!spot && kind === "tank") {
    kind = "heli";
    spot = parking(s, kind);
  }
  if (!spot) return;
  const def = VEHICLES[kind];
  // The helicopter flies in from off the nearer side.
  const from = kind === "heli" ? { x: spot.x < COLS / 2 ? -2 : COLS + 2, y: spot.y - 3 } : spot;
  const heading = kind === "heli" ? Math.atan2(spot.y - from.y, spot.x - from.x) : Math.random() < 0.5 ? 0 : Math.PI;
  s.vehicles.push({
    id: s.nextId++,
    kind,
    x: from.x,
    y: from.y,
    z: levelAt(s, spot.x, spot.y),
    alt: 1,
    vx: 0,
    vy: 0,
    heading,
    turret: heading,
    hp: def.hp,
    driver: null,
    phase: "arriving",
    t: 0,
    fuel: def.fuel,
    cooldown: 0,
    firedAt: -10,
    hitAt: -10,
    tread: 0,
    from,
    to: spot,
    crushed: s.soldiers.map(() => -10),
    hum: 0,
    exit: from.x < 0 ? Math.PI : 0,
  });
  s.events.push({ type: "vehicle", what: kind === "tank" ? "incoming" : "chopper" });
  for (const p of s.soldiers) if (!p.out) say(s, p.index, kind === "tank" ? "TANK DROP!" : "CHOPPER!", "#ffd23d");
}

/**
 * A clear, level spot that's fair: about as far from every player's start
 * as from the others', and near the middle of the map. Where the middle is
 * built up that can still favour one side, so half the time it lands on
 * the mirror-image spot instead (the maps are symmetric under a half turn).
 */
function parking(s: BattleState, kind: VehicleKind): Vec | null {
  const r = VEHICLES[kind].radius + 0.15;
  const starts = s.spawns.filter((q) => q.player !== null && q.player < s.soldiers.length);
  const score = (q: Vec) => {
    const d = starts.map((st) => Math.hypot(st.x - q.x, st.y - q.y));
    return (Math.max(...d) - Math.min(...d)) * 1.5 + Math.hypot(q.x - COLS / 2, q.y - ROWS / 2);
  };
  const spots: Vec[] = [];
  for (let y = 1; y <= ROWS - 1; y += 0.5) for (let x = 1; x <= COLS - 1; x += 0.5) spots.push({ x, y });
  spots.sort((a, b) => score(a) - score(b));
  const free = (q: Vec) =>
    clearFor(s, q, r) &&
    !s.soldiers.some((p) => !p.out && Math.hypot(p.x - q.x, p.y - q.y) < r + 0.6) &&
    !s.pickups.some((k) => Math.hypot(k.x - q.x, k.y - q.y) < r);
  const best = spots.find(free);
  if (!best) return null;
  const mirror = { x: COLS - best.x, y: ROWS - best.y };
  return Math.random() < 0.5 && free(mirror) ? mirror : best;
}

function clearFor(s: BattleState, q: Vec, r: number) {
  const z = levelAt(s, q.x, q.y);
  if (z !== Math.round(z)) return false; // not on a ramp
  for (let cy = Math.floor(q.y - r); cy <= Math.floor(q.y + r); cy++) {
    for (let cx = Math.floor(q.x - r); cx <= Math.floor(q.x + r); cx++) {
      const t = tileAt(s, cx + 0.5, cy + 0.5);
      if (t !== "." && t !== "b") return false;
      if (levelAt(s, cx + 0.5, cy + 0.5) !== z) return false;
    }
  }
  return true;
}

function arrive(s: BattleState, v: Vehicle) {
  const k = Math.min(1, v.t / ARRIVE[v.kind]);
  if (v.kind === "tank") {
    v.alt = 1 - k; // floating down under its parachute
  } else {
    const e = 1 - (1 - k) * (1 - k);
    v.x = v.from.x + (v.to.x - v.from.x) * e;
    v.y = v.from.y + (v.to.y - v.from.y) * e;
    v.alt = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
  }
  if (k < 1) return;
  v.x = v.to.x;
  v.y = v.to.y;
  v.alt = 0;
  v.phase = "waiting";
  v.t = 0;
  if (v.kind === "tank") {
    s.shake = Math.max(s.shake, 0.5);
    s.events.push({ type: "vehicle", what: "land" });
  }
  for (let k2 = 0; k2 < 14; k2++) {
    const a = Math.random() * Math.PI * 2;
    s.particles.push({
      x: v.x + Math.cos(a) * 0.5,
      y: v.y + Math.sin(a) * 0.5,
      vx: Math.cos(a) * 1.8,
      vy: Math.sin(a) * 1.8,
      age: 0,
      life: 0.7,
      color: "rgba(200,190,160,0.7)",
      size: 0.14,
    });
  }
  // Anyone underneath is shoved aside.
  for (const p of s.soldiers) pushAside(s, v, p);
}

function board(s: BattleState, v: Vehicle) {
  const def = VEHICLES[v.kind];
  for (const p of s.soldiers) {
    if (p.out || p.down > 0 || p.vehicle !== null || p.air > 0) continue;
    if (Math.abs(p.z - v.z) > 0.6) continue;
    if (Math.hypot(p.x - v.x, p.y - v.y) > def.radius + RADIUS + 0.05) continue;
    p.vehicle = v.id;
    p.duck = false;
    p.vx = p.vy = 0;
    v.driver = p.index;
    v.phase = "driven";
    v.t = 0;
    v.fuel = def.fuel;
    v.turret = p.facing;
    s.events.push({ type: "vehicle", what: "board" });
    say(s, p.index, v.kind === "tank" ? "TANK!" : "CHOPPER!", "#ffd23d");
    return;
  }
}

function leave(v: Vehicle) {
  v.phase = "leaving";
  v.t = 0;
  v.driver = null;
}

/** The driver gets out next to it (or under it, from a helicopter). */
function getOut(s: BattleState, v: Vehicle, why: "out" | "fuel" | "destroyed") {
  if (v.driver === null) return;
  const p = s.soldiers[v.driver];
  v.driver = null;
  p.vehicle = null;
  const spot = freeSpot(s, v, p);
  p.x = spot.x;
  p.y = spot.y;
  p.z = levelAt(s, p.x, p.y);
  p.vx = p.vy = 0;
  p.air = 0;
  p.duck = false;
  resolve(s, p);
  if (why === "destroyed") return;
  // Getting out (or running dry) is safe for a moment; being blown out isn't.
  p.shield = Math.max(p.shield, 1);
  leave(v);
  s.events.push({ type: "vehicle", what: "out" });
  say(s, p.index, why === "fuel" ? "OUT OF FUEL!" : "BAILED OUT", "#ffd23d");
}

/** The nearest spot a commando can stand, clear of the vehicle. */
function freeSpot(s: BattleState, v: Vehicle, p: Soldier): Vec {
  const min = VEHICLES[v.kind].radius + RADIUS;
  let best: Vec | null = null;
  let bestScore = Infinity;
  for (let cy = 0; cy < ROWS; cy++) {
    for (let cx = 0; cx < COLS; cx++) {
      const q = { x: cx + 0.5, y: cy + 0.5 };
      const d = Math.hypot(q.x - v.x, q.y - v.y);
      if (d < min || d > 5) continue;
      const t = tileAt(s, q.x, q.y);
      if (t !== "." && t !== "b" && !(t === "~" && s.theme !== "volcano")) continue;
      if (s.soldiers.some((o) => o !== p && !o.out && o.down <= 0 && Math.hypot(o.x - q.x, o.y - q.y) < 0.7)) continue;
      const score = d + Math.abs(levelAt(s, q.x, q.y) - v.z) * 1.5;
      if (score < bestScore) {
        bestScore = score;
        best = q;
      }
    }
  }
  return best ?? s.spawns[0];
}

/* ------------------------------------------------------------------ */
/* Driving                                                             */
/* ------------------------------------------------------------------ */

/** Called instead of the soldier's own update while they're inside. */
export function driveVehicle(s: BattleState, p: Soldier, c: Controls, dt: number) {
  const v = vehicleOf(s, p);
  const out = c.jump;
  c.jump = c.duck = c.switchWeapon = false;
  c.throwAt = null;
  c.fireAt = null;
  if (!v || v.phase !== "driven") {
    p.vehicle = null;
    return;
  }
  if (out) return getOut(s, v, "out");
  v.fuel -= dt;
  if (v.fuel <= 0) return getOut(s, v, "fuel");

  const mag = Math.min(1, Math.hypot(c.move.x, c.move.y));
  if (v.kind === "tank") driveTank(s, v, c.move, mag, dt);
  else flyHeli(s, v, c.move, mag, dt);

  // The aim stick turns the gun (the tank's turret takes a moment); push far to fire.
  const am = Math.hypot(c.aim.x, c.aim.y);
  if (am > 0.15) {
    const want = Math.atan2(c.aim.y, c.aim.x);
    if (v.kind === "tank") v.turret += clamp(wrap(want - v.turret), -4 * dt, 4 * dt);
    else v.turret = want;
    if (am > 0.35 && v.cooldown <= 0 && Math.abs(wrap(want - v.turret)) < 0.2) shoot(s, v, p);
  }
  p.x = v.x;
  p.y = v.y;
  p.z = v.kind === "tank" ? v.z : levelAt(s, v.x, v.y);
  p.facing = v.turret;
}

function driveTank(s: BattleState, v: Vehicle, move: Vec, mag: number, dt: number) {
  const def = VEHICLES.tank;
  let speed = 0;
  if (mag > 0.15) {
    // Turn towards the stick and roll forwards; pull the other way to reverse.
    const want = Math.atan2(move.y, move.x);
    let diff = wrap(want - v.heading);
    let dir = 1;
    if (Math.abs(diff) > 2.2) {
      diff = wrap(want + Math.PI - v.heading);
      dir = -0.6;
    }
    v.heading += clamp(diff, -def.turn * dt, def.turn * dt);
    speed = dir * def.speed * mag * Math.max(0, Math.cos(diff));
  }
  const bx = v.x;
  const by = v.y;
  const dx = Math.cos(v.heading) * speed * dt;
  const dy = Math.sin(v.heading) * speed * dt;
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.08));
  for (let i = 0; i < n; i++) {
    v.x += dx / n;
    resolveTank(s, v);
    v.y += dy / n;
    resolveTank(s, v);
    v.z = levelAt(s, v.x, v.y);
  }
  const moved = Math.hypot(v.x - bx, v.y - by);
  v.tread += Math.sign(speed) * moved;
  v.vx = (v.x - bx) / dt;
  v.vy = (v.y - by) / dt;
  // Nobody stands in a tank's way: they're shoved aside, and hurt if it's moving.
  for (const q of s.soldiers) {
    if (!pushAside(s, v, q)) continue;
    if (moved / dt > 0.6 && s.time - v.crushed[q.index] > 0.8) {
      v.crushed[q.index] = s.time;
      const d = Math.hypot(q.x - v.x, q.y - v.y) || 1;
      hurt(s, q, CRUSH_DMG, v.driver!, { kind: "shot", dx: (q.x - v.x) / d, dy: (q.y - v.y) / d, weapon: null });
      s.events.push({ type: "vehicle", what: "crush" });
    }
  }
}

/** Push a soldier out from under a (ground) vehicle; true if they were in the way. */
function pushAside(s: BattleState, v: Vehicle, q: Soldier) {
  if (q.out || q.down > 0 || q.vehicle !== null || Math.abs(q.z - v.z) > 0.6) return false;
  let dx = q.x - v.x;
  let dy = q.y - v.y;
  let d = Math.hypot(dx, dy);
  const min = VEHICLES[v.kind].radius + RADIUS;
  if (d >= min) return false;
  if (d < 1e-6) {
    dx = 1;
    dy = 0;
    d = 1;
  }
  q.x = v.x + (dx / d) * min;
  q.y = v.y + (dy / d) * min;
  resolve(s, q);
  q.z = levelAt(s, q.x, q.y);
  return true;
}

const TANK_BLOCKS = new Set(["#", "T", "H", "s", "w", "o", "Y", "L", "~"]);

/** Keep the tank out of walls, water and steep drops; crates are crushed, barrels set off. */
function resolveTank(s: BattleState, v: Vehicle) {
  const r = VEHICLES.tank.radius;
  for (let pass = 0; pass < 2; pass++) {
    for (let cy = Math.floor(v.y - r); cy <= Math.floor(v.y + r); cy++) {
      for (let cx = Math.floor(v.x - r); cx <= Math.floor(v.x + r); cx++) {
        const qx = clamp(v.x, cx, cx + 1);
        const qy = clamp(v.y, cy, cy + 1);
        const dx = v.x - qx;
        const dy = v.y - qy;
        const d = Math.hypot(dx, dy);
        if (d >= r) continue;
        const out = cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS;
        const t = out ? "#" : tileAt(s, cx + 0.5, cy + 0.5);
        if (t === "c") {
          damageCrate(s, cx, cy, 999, v.driver ?? 0);
          continue;
        }
        if (t === "x") {
          igniteBarrel(s, cx, cy, v.driver ?? 0, 0.3);
          continue;
        }
        const steep = Math.abs(levelAt(s, cx + 0.5, cy + 0.5) - v.z) > 0.5 + 1e-6;
        if (!out && !TANK_BLOCKS.has(t) && !steep) continue;
        if (d > 1e-6) {
          v.x += (dx / d) * (r - d);
          v.y += (dy / d) * (r - d);
        } else {
          const ex = v.x - (cx + 0.5);
          const ey = v.y - (cy + 0.5);
          if (Math.abs(ex) > Math.abs(ey)) v.x = ex > 0 ? cx + 1 + r : cx - r;
          else v.y = ey > 0 ? cy + 1 + r : cy - r;
        }
      }
    }
  }
}

function flyHeli(s: BattleState, v: Vehicle, move: Vec, mag: number, dt: number) {
  const def = VEHICLES.heli;
  // A little drift: it speeds up and slows down rather than stopping dead.
  const k = Math.min(1, 2.6 * dt);
  const go = mag > 0.15 ? 1 : 0;
  v.vx += (move.x * def.speed * go - v.vx) * k;
  v.vy += (move.y * def.speed * go - v.vy) * k;
  v.x = clamp(v.x + v.vx * dt, 0.5, COLS - 0.5);
  v.y = clamp(v.y + v.vy * dt, 0.5, ROWS - 0.5);
  v.alt = Math.min(1, v.alt + dt * 1.5);
  const sp = Math.hypot(v.vx, v.vy);
  if (sp > 0.4) v.heading += clamp(wrap(Math.atan2(v.vy, v.vx) - v.heading), -def.turn * dt, def.turn * dt);
  v.z = levelAt(s, v.x, v.y);
}

function shoot(s: BattleState, v: Vehicle, p: Soldier) {
  const tank = v.kind === "tank";
  const g = tank ? VEHICLE_GUNS.cannon : VEHICLE_GUNS.minigun;
  const a = v.turret + (Math.random() - 0.5) * g.spread * 2;
  const reach = tank ? 0.8 : 0.5;
  const x = v.x + Math.cos(v.turret) * reach;
  const y = v.y + Math.sin(v.turret) * reach;
  const b: Bullet = {
    x,
    y,
    px: x,
    py: y,
    vx: Math.cos(a) * g.speed,
    vy: Math.sin(a) * g.speed,
    owner: p.index,
    dmg: g.dmg,
    level: tank ? shotLevel(v.z) : 3,
    left: g.range,
    dist: 0,
    weapon: tank ? "cannon" : "minigun",
    low: false,
    wallAt: -Infinity,
  };
  s.bullets.push(b);
  v.cooldown = g.rate;
  v.firedAt = s.time;
  p.firedAt = s.time;
  if (tank) s.shake = Math.max(s.shake, 0.25);
  s.events.push({ type: "shot", weapon: b.weapon });
}

/* ------------------------------------------------------------------ */
/* Damage                                                              */
/* ------------------------------------------------------------------ */

const hittable = (v: Vehicle) => v.phase === "waiting" || v.phase === "driven";

export function damageVehicle(s: BattleState, v: Vehicle, dmg: number, from: number) {
  if (!hittable(v) || v.driver === from) return;
  v.hp -= dmg;
  v.hitAt = s.time;
  s.events.push({ type: "vehicle", what: "clank" });
  if (v.hp > 0) return;
  // Destroyed: whoever's inside is thrown out, then it blows up (and that hurts).
  const driver = v.driver;
  getOut(s, v, "destroyed");
  v.phase = "wreck";
  v.t = 0;
  v.alt = 0;
  v.driver = null;
  if (driver !== null) say(s, driver, v.kind === "tank" ? "TANK DESTROYED!" : "SHOT DOWN!", "#ff4d4d");
  explode(s, v.x, v.y, 1.8, 45, from);
}

/** A bullet reaching a vehicle: true if it hit (and is spent). */
export function hitVehicle(s: BattleState, b: Bullet): boolean {
  for (const v of s.vehicles) {
    if (!hittable(v) || v.driver === b.owner) continue;
    if (Math.hypot(b.x - v.x, b.y - v.y) > VEHICLES[v.kind].radius) continue;
    const r = BLAST_RADIUS[b.weapon];
    if (r) explode(s, b.x, b.y, r, b.dmg, b.owner);
    else {
      damageVehicle(s, v, b.dmg * (v.kind === "tank" ? TANK_ARMOUR : 1), b.owner);
      sparks(s, b.x, b.y, "#ffe08a", 3);
    }
    return true;
  }
  return false;
}

/** An explosion hurts vehicles on the ground near it (not a helicopter in the air). */
export function blastVehicles(s: BattleState, x: number, y: number, radius: number, dmg: number, owner: number) {
  for (const v of s.vehicles) {
    if (!hittable(v) || (v.kind === "heli" && v.alt > 0.5)) continue;
    const d = Math.hypot(v.x - x, v.y - y);
    if (d > radius + VEHICLES[v.kind].radius) continue;
    damageVehicle(s, v, dmg * (1 - 0.5 * Math.min(1, d / radius)), owner);
  }
}
