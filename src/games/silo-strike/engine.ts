/**
 * Silo Strike: every player defends three missile silos along their edge of
 * the phone and fires at everyone else's. A missile flies to the point it was
 * aimed at and explodes there; the blast wrecks enemy silos, shoots down
 * enemy missiles passing through it, and grabs any supply package it touches.
 * Last player with a working silo wins.
 *
 * Pure logic in arena coordinates (pixels); no DOM, no canvas.
 */

export type Seat = "bottom" | "top" | "left" | "right";
export type PlayerCount = 2 | 3 | 4;

export interface SiloConfig {
  players: PlayerCount;
  /** Hits a silo takes before it's destroyed. */
  armor: number;
  packages: boolean;
  /** Missile speed multiplier (1 = normal). */
  speed: number;
}

export const SEATS: Record<PlayerCount, Seat[]> = {
  2: ["bottom", "top"],
  3: ["bottom", "top", "left"],
  4: ["bottom", "top", "left", "right"],
};

export const SEAT_STYLES: Record<Seat, { name: string; color: string }> = {
  bottom: { name: "Red", color: "#ff4d6d" },
  top: { name: "Blue", color: "#3d9bff" },
  left: { name: "Yellow", color: "#ffd23d" },
  right: { name: "Green", color: "#4fe08a" },
};

/** Rotation that makes things upright for the player in each seat. */
export const FACING: Record<Seat, number> = {
  bottom: 0,
  top: Math.PI,
  left: Math.PI / 2,
  right: -Math.PI / 2,
};

/* Sizes are fractions of the arena's short side (u). */
export const SILO_R = 0.05;
const SILO_INSET = 0.075;
const SILO_SPOTS = [0.22, 0.5, 0.78];
/**
 * Missile speed (arena short sides per second). Slower with 3–4 players: the
 * square arena is smaller and there's more to watch, so everyone needs time
 * to see a missile coming and shoot it down.
 */
const MISSILE_SPEED = { 2: 0.5, 3: 0.32, 4: 0.3 } as const;
const BOMBLET_SPEED = 0.45;
export const BLAST_R = 0.085;
export const MEGA_R = 0.15;
const BOMBLET_R = 0.06;
const CLUSTER_SPREAD = 0.12;
export const PACKAGE_R = 0.05;
const PACKAGE_SPEED = 0.13;

/** Blast timing (seconds): grows, holds, fades. Only grow + hold does damage. */
export const BLAST_GROW = 0.22;
export const BLAST_HOLD = 0.3;
export const BLAST_FADE = 0.4;

export const MAX_AMMO = 3;
/** Seconds to load one missile. */
export const RELOAD = 3;
/** Seconds between shots from the same silo. */
const COOLDOWN = 0.45;
const INTRO = 3;
/** Pause after the last silo falls, so everyone sees it go. */
const OUTRO = 1.6;

export type PackageKind = "ammo" | "mega" | "cluster" | "rapid" | "shield" | "repair";

export const PACKAGES: Record<PackageKind, { label: string; color: string; description: string; weight: number }> = {
  ammo: { label: "AMMO", color: "#ffd23d", description: "Reloads all your silos", weight: 3 },
  mega: { label: "MEGA", color: "#ff7a3d", description: "Next 3 missiles: huge blast, double damage", weight: 2 },
  cluster: { label: "CLUSTER", color: "#c77dff", description: "Next 2 missiles burst into 5 bomblets", weight: 2 },
  rapid: { label: "RAPID", color: "#ff4dc4", description: "8 s of super-fast reloading", weight: 2 },
  shield: { label: "SHIELD", color: "#3dd6ff", description: "10 s force field over your silos", weight: 2 },
  repair: { label: "REPAIR", color: "#7dff6b", description: "Patches every silo, rebuilds a lost one", weight: 1.5 },
};
export const PACKAGE_KINDS = Object.keys(PACKAGES) as PackageKind[];
const MEGA_SHOTS = 3;
const CLUSTER_SHOTS = 2;
const RAPID_TIME = 8;
const SHIELD_TIME = 10;

export interface Silo {
  x: number;
  y: number;
  hp: number;
  ammo: number;
  /** Progress towards the next missile (seconds). */
  reload: number;
  cooldown: number;
  /** Barrel direction. */
  angle: number;
  /** Where it's being aimed right now (while a finger holds it). */
  aim: { x: number; y: number } | null;
  /** 1 → 0 after taking a hit. */
  flash: number;
  /** 1 → 0 after firing (recoil). */
  kick: number;
}

export interface Player {
  name: string;
  color: string;
  seat: Seat;
  silos: Silo[];
  alive: boolean;
  /** Power-ups. */
  mega: number;
  cluster: number;
  rapid: number;
  shield: number;
}

export type MissileKind = "normal" | "mega" | "cluster" | "bomblet";

export interface Missile {
  owner: number;
  kind: MissileKind;
  sx: number;
  sy: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  /** Seconds in the air. */
  t: number;
  dead: boolean;
}

export interface Blast {
  owner: number;
  x: number;
  y: number;
  maxR: number;
  damage: number;
  t: number;
  r: number;
  /** Silos ("player:silo") already damaged by this blast. */
  hit: Set<string>;
}

export interface Package {
  kind: PackageKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  /** Has been inside the arena (so leaving it removes the package). */
  entered: boolean;
}

export interface Toast {
  text: string;
  color: string;
  x: number;
  y: number;
  seat: Seat;
  t: number;
}

/** A missile shot down mid-air. */
export interface Pop {
  x: number;
  y: number;
  color: string;
  t: number;
}

export type Phase = "intro" | "play" | "ending" | "over";

export type SiloEvent =
  | { type: "count"; n: number }
  | { type: "go" }
  | { type: "launch"; kind: MissileKind }
  | { type: "empty" }
  | { type: "boom"; big: boolean }
  | { type: "intercept" }
  | { type: "hit"; player: number }
  | { type: "destroyed"; player: number }
  | { type: "shielded" }
  | { type: "collect"; kind: PackageKind }
  | { type: "reloaded"; player: number }
  | { type: "eliminated"; player: number }
  | { type: "over" };

export interface SiloState {
  config: SiloConfig;
  w: number;
  h: number;
  players: Player[];
  missiles: Missile[];
  blasts: Blast[];
  packages: Package[];
  toasts: Toast[];
  pops: Pop[];
  phase: Phase;
  phaseT: number;
  /** Seconds until the next package. */
  nextPackage: number;
  /** Screen shake, 1 → 0. */
  shake: number;
  /** Winner's index, or null for a draw. */
  winner: number | null;
  events: SiloEvent[];
}

export const unit = (s: { w: number; h: number }) => Math.min(s.w, s.h);

/**
 * Where the arena sits on a screen of size cw × ch. Two players use the whole
 * screen; three or four get a centred square so every base is equally far
 * from the others.
 */
export function arenaFor(players: PlayerCount, cw: number, ch: number) {
  if (players < 3) return { x: 0, y: 0, w: cw, h: ch };
  const size = Math.min(cw, ch);
  return { x: (cw - size) / 2, y: (ch - size) / 2, w: size, h: size };
}

function siloSpot(seat: Seat, k: number, w: number, h: number) {
  const inset = SILO_INSET * Math.min(w, h);
  const f = SILO_SPOTS[k];
  switch (seat) {
    case "bottom":
      return { x: w * f, y: h - inset };
    case "top":
      return { x: w * (1 - f), y: inset };
    case "left":
      return { x: inset, y: h * f };
    case "right":
      return { x: w - inset, y: h * (1 - f) };
  }
}

export function createSilo(config: SiloConfig, w: number, h: number): SiloState {
  const players = SEATS[config.players].map((seat) => ({
    ...SEAT_STYLES[seat],
    seat,
    alive: true,
    mega: 0,
    cluster: 0,
    rapid: 0,
    shield: 0,
    silos: SILO_SPOTS.map((_, k) => {
      const p = siloSpot(seat, k, w, h);
      return {
        ...p,
        hp: config.armor,
        ammo: MAX_AMMO,
        reload: 0,
        cooldown: 0,
        angle: Math.atan2(h / 2 - p.y, w / 2 - p.x),
        aim: null,
        flash: 0,
        kick: 0,
      };
    }),
  }));
  return {
    config,
    w,
    h,
    players,
    missiles: [],
    blasts: [],
    packages: [],
    toasts: [],
    pops: [],
    phase: "intro",
    phaseT: 0,
    nextPackage: 4,
    shake: 0,
    winner: null,
    events: [],
  };
}

/** Keep everything in place (relatively) when the screen size changes. */
export function resizeSilo(s: SiloState, w: number, h: number) {
  const sx = w / s.w;
  const sy = h / s.h;
  if (sx === 1 && sy === 1) return;
  for (const p of s.players) {
    p.silos.forEach((silo, k) => {
      Object.assign(silo, siloSpot(p.seat, k, w, h));
      if (silo.aim) silo.aim = { x: silo.aim.x * sx, y: silo.aim.y * sy };
    });
  }
  for (const m of s.missiles) {
    m.sx *= sx;
    m.sy *= sy;
    m.x *= sx;
    m.y *= sy;
    m.tx *= sx;
    m.ty *= sy;
  }
  for (const o of [...s.blasts, ...s.packages, ...s.toasts, ...s.pops]) {
    o.x *= sx;
    o.y *= sy;
  }
  s.w = w;
  s.h = h;
}

export const siloAlive = (silo: Silo) => silo.hp > 0;

/** The working silo nearest (x, y) within `reach`, if any. */
export function siloAt(s: SiloState, x: number, y: number, reach: number): { player: number; silo: number } | null {
  let best: { player: number; silo: number } | null = null;
  let bestD = reach;
  s.players.forEach((p, i) => {
    if (!p.alive) return;
    p.silos.forEach((silo, k) => {
      if (!siloAlive(silo)) return;
      const d = Math.hypot(silo.x - x, silo.y - y);
      if (d < bestD) {
        bestD = d;
        best = { player: i, silo: k };
      }
    });
  });
  return best;
}

/** Blast radius of the next missile a player would fire. */
export function nextBlastRadius(s: SiloState, player: number): number {
  const p = s.players[player];
  return unit(s) * (p.mega > 0 ? MEGA_R : BLAST_R);
}

/** Show where a silo is aiming (null to stop). */
export function aim(s: SiloState, player: number, k: number, target: { x: number; y: number } | null) {
  const silo = s.players[player].silos[k];
  silo.aim = target;
  if (target) silo.angle = Math.atan2(target.y - silo.y, target.x - silo.x);
}

/** Fire from silo k of a player at (tx, ty). */
export function fire(s: SiloState, player: number, k: number, tx: number, ty: number): boolean {
  const p = s.players[player];
  const silo = p.silos[k];
  if (s.phase !== "play" || !p.alive || !siloAlive(silo)) return false;
  if (silo.cooldown > 0) return false;
  if (silo.ammo <= 0) {
    s.events.push({ type: "empty" });
    return false;
  }
  let kind: MissileKind = "normal";
  if (p.mega > 0) {
    kind = "mega";
    p.mega--;
  } else if (p.cluster > 0) {
    kind = "cluster";
    p.cluster--;
  }
  silo.ammo--;
  silo.cooldown = COOLDOWN * (p.rapid > 0 ? 0.5 : 1);
  silo.angle = Math.atan2(ty - silo.y, tx - silo.x);
  silo.kick = 1;
  const r = unit(s) * SILO_R * 0.9;
  const sx = silo.x + Math.cos(silo.angle) * r;
  const sy = silo.y + Math.sin(silo.angle) * r;
  s.missiles.push({ owner: player, kind, sx, sy, x: sx, y: sy, tx, ty, t: 0, dead: false });
  s.events.push({ type: "launch", kind });
  return true;
}

function explode(s: SiloState, m: Missile) {
  const u = unit(s);
  if (m.kind === "cluster") {
    // Burst into bomblets that scatter round the target.
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + Math.random() * 0.5;
      const d = u * CLUSTER_SPREAD * (0.6 + Math.random() * 0.5);
      s.missiles.push({
        owner: m.owner,
        kind: "bomblet",
        sx: m.x,
        sy: m.y,
        x: m.x,
        y: m.y,
        tx: clamp(m.x + Math.cos(a) * d, 0, s.w),
        ty: clamp(m.y + Math.sin(a) * d, 0, s.h),
        t: 0,
        dead: false,
      });
    }
  }
  const big = m.kind === "mega";
  const maxR = u * (big ? MEGA_R : m.kind === "bomblet" ? BOMBLET_R : m.kind === "cluster" ? BOMBLET_R : BLAST_R);
  s.blasts.push({ owner: m.owner, x: m.x, y: m.y, maxR, damage: big ? 2 : 1, t: 0, r: 0, hit: new Set() });
  s.shake = Math.max(s.shake, big ? 0.7 : 0.3);
  s.events.push({ type: "boom", big });
}

function damage(s: SiloState, i: number, k: number, amount: number) {
  const p = s.players[i];
  const silo = p.silos[k];
  // Once the winner is decided, stray missiles can't change it.
  if (s.phase !== "play") return;
  if (p.shield > 0) {
    s.events.push({ type: "shielded" });
    return;
  }
  silo.hp = Math.max(0, silo.hp - amount);
  silo.flash = 1;
  s.shake = Math.max(s.shake, 0.6);
  if (silo.hp > 0) {
    s.events.push({ type: "hit", player: i });
    return;
  }
  silo.aim = null;
  s.shake = 1;
  s.events.push({ type: "destroyed", player: i });
  if (p.silos.every((x) => !siloAlive(x))) {
    p.alive = false;
    s.events.push({ type: "eliminated", player: i });
  }
}

function collect(s: SiloState, i: number, pkg: Package) {
  const p = s.players[i];
  switch (pkg.kind) {
    case "ammo":
      for (const silo of p.silos) if (siloAlive(silo)) {
        silo.ammo = MAX_AMMO;
        silo.reload = 0;
      }
      break;
    case "mega":
      p.mega += MEGA_SHOTS;
      break;
    case "cluster":
      p.cluster += CLUSTER_SHOTS;
      break;
    case "rapid":
      p.rapid = RAPID_TIME;
      break;
    case "shield":
      p.shield = SHIELD_TIME;
      break;
    case "repair": {
      for (const silo of p.silos) if (siloAlive(silo)) silo.hp = Math.min(s.config.armor, silo.hp + 1);
      const lost = p.silos.find((silo) => !siloAlive(silo));
      if (lost) {
        lost.hp = 1;
        lost.ammo = 1;
        lost.reload = 0;
      }
      break;
    }
  }
  s.toasts.push({ text: PACKAGES[pkg.kind].label, color: PACKAGES[pkg.kind].color, x: pkg.x, y: pkg.y, seat: p.seat, t: 0 });
  s.events.push({ type: "collect", kind: pkg.kind });
}

function spawnPackage(s: SiloState) {
  const u = unit(s);
  const total = PACKAGE_KINDS.reduce((a, k) => a + PACKAGES[k].weight, 0);
  let roll = Math.random() * total;
  let kind: PackageKind = "ammo";
  for (const k of PACKAGE_KINDS) {
    roll -= PACKAGES[k].weight;
    if (roll <= 0) {
      kind = k;
      break;
    }
  }
  let dir: number;
  let off: number;
  if (s.config.players === 2) {
    // Drift sideways across the middle band, between the two bases.
    dir = Math.random() < 0.5 ? 0 : Math.PI;
    dir += (Math.random() - 0.5) * 0.35;
    off = (Math.random() - 0.5) * s.h * 0.3;
  } else {
    // Corner to corner, through the middle, so nobody gets it for free.
    dir = Math.PI / 4 + Math.floor(Math.random() * 4) * (Math.PI / 2) + (Math.random() - 0.5) * 0.4;
    off = (Math.random() - 0.5) * u * 0.35;
  }
  const dx = Math.cos(dir);
  const dy = Math.sin(dir);
  const far = Math.hypot(s.w, s.h) / 2 + u * PACKAGE_R * 2;
  const speed = u * PACKAGE_SPEED;
  s.packages.push({
    kind,
    x: s.w / 2 - dx * far - dy * off,
    y: s.h / 2 - dy * far + dx * off,
    vx: dx * speed,
    vy: dy * speed,
    t: 0,
    entered: false,
  });
}

export function step(s: SiloState, dt: number) {
  s.phaseT += dt;
  s.shake = Math.max(0, s.shake - dt * 2.5);
  for (const p of s.players) {
    for (const silo of p.silos) {
      silo.flash = Math.max(0, silo.flash - dt * 2.5);
      silo.kick = Math.max(0, silo.kick - dt * 5);
    }
  }
  for (const t of s.toasts) t.t += dt;
  s.toasts = s.toasts.filter((t) => t.t < 1.4);
  for (const p of s.pops) p.t += dt;
  s.pops = s.pops.filter((p) => p.t < 0.5);

  if (s.phase === "intro") {
    const before = Math.ceil(INTRO - (s.phaseT - dt));
    const now = Math.ceil(INTRO - s.phaseT);
    if (s.phaseT - dt <= 0) s.events.push({ type: "count", n: INTRO });
    else if (now < before && now > 0) s.events.push({ type: "count", n: now });
    if (s.phaseT >= INTRO) {
      s.phase = "play";
      s.phaseT = 0;
      s.events.push({ type: "go" });
    }
    return;
  }
  if (s.phase === "over") return;

  const u = unit(s);

  // Power-ups wear off, silos reload.
  for (const [i, p] of s.players.entries()) {
    p.rapid = Math.max(0, p.rapid - dt);
    p.shield = Math.max(0, p.shield - dt);
    for (const silo of p.silos) {
      silo.cooldown = Math.max(0, silo.cooldown - dt);
      if (!siloAlive(silo) || silo.ammo >= MAX_AMMO) {
        silo.reload = 0;
        continue;
      }
      silo.reload += dt * (p.rapid > 0 ? 5 : 1);
      if (silo.reload >= RELOAD) {
        silo.reload = 0;
        silo.ammo++;
        s.events.push({ type: "reloaded", player: i });
      }
    }
  }

  // Missiles fly straight to their target and explode there.
  for (const m of s.missiles) {
    if (m.dead) continue;
    m.t += dt;
    const base = m.kind === "bomblet" ? BOMBLET_SPEED : MISSILE_SPEED[s.config.players] * s.config.speed;
    const speed = u * base * Math.min(1, 0.45 + m.t * 2.5);
    const dx = m.tx - m.x;
    const dy = m.ty - m.y;
    const d = Math.hypot(dx, dy);
    if (d <= speed * dt) {
      m.x = m.tx;
      m.y = m.ty;
      m.dead = true;
      explode(s, m);
    } else {
      m.x += (dx / d) * speed * dt;
      m.y += (dy / d) * speed * dt;
    }
  }

  // Blasts: grow, hold, fade. While hot they wreck what they touch.
  for (const b of s.blasts) {
    b.t += dt;
    b.r =
      b.t < BLAST_GROW
        ? b.maxR * (1 - (1 - b.t / BLAST_GROW) ** 2)
        : b.t < BLAST_GROW + BLAST_HOLD
          ? b.maxR
          : b.maxR * Math.max(0, 1 - (b.t - BLAST_GROW - BLAST_HOLD) / BLAST_FADE) * 0.3 + b.maxR * 0.7;
    if (b.t > BLAST_GROW + BLAST_HOLD) continue;
    for (const m of s.missiles) {
      if (m.dead || m.owner === b.owner) continue;
      if (Math.hypot(m.x - b.x, m.y - b.y) < b.r) {
        m.dead = true;
        s.pops.push({ x: m.x, y: m.y, color: s.players[m.owner].color, t: 0 });
        s.events.push({ type: "intercept" });
      }
    }
    s.players.forEach((p, i) => {
      if (i === b.owner || !p.alive) return;
      p.silos.forEach((silo, k) => {
        const key = `${i}:${k}`;
        if (!siloAlive(silo) || b.hit.has(key)) return;
        if (Math.hypot(silo.x - b.x, silo.y - b.y) < b.r + u * SILO_R * 0.6) {
          b.hit.add(key);
          damage(s, i, k, b.damage);
        }
      });
    });
    for (const pkg of s.packages) {
      if (pkg.t < 0) continue;
      if (Math.hypot(pkg.x - b.x, pkg.y - b.y) < b.r + u * PACKAGE_R) {
        pkg.t = -1; // collected
        if (s.players[b.owner].alive) collect(s, b.owner, pkg);
      }
    }
  }
  s.blasts = s.blasts.filter((b) => b.t < BLAST_GROW + BLAST_HOLD + BLAST_FADE);
  s.missiles = s.missiles.filter((m) => !m.dead);

  // Supply packages drift across.
  if (s.config.packages && s.phase === "play") {
    s.nextPackage -= dt;
    if (s.nextPackage <= 0) {
      if (s.packages.length < 2) spawnPackage(s);
      s.nextPackage = 6 + Math.random() * 5;
    }
  }
  const margin = u * PACKAGE_R * 2.5;
  s.packages = s.packages.filter((pkg) => {
    if (pkg.t < 0) return false;
    pkg.t += dt;
    pkg.x += pkg.vx * dt;
    pkg.y += pkg.vy * dt;
    const inside = pkg.x > 0 && pkg.x < s.w && pkg.y > 0 && pkg.y < s.h;
    if (inside) pkg.entered = true;
    const gone = pkg.x < -margin || pkg.x > s.w + margin || pkg.y < -margin || pkg.y > s.h + margin;
    return !(pkg.entered && gone) && pkg.t < 40;
  });

  // Last one standing.
  const alive = s.players.filter((p) => p.alive);
  if (s.phase === "play" && alive.length <= 1) {
    s.phase = "ending";
    s.phaseT = 0;
    s.winner = alive.length === 1 ? s.players.indexOf(alive[0]) : null;
  }
  if (s.phase === "ending" && s.phaseT >= OUTRO) {
    s.phase = "over";
    s.events.push({ type: "over" });
  }
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}
