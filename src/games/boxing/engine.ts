/**
 * Boxing — pure game logic (no React, no DOM).
 *
 * Two fighters, one at each end of the phone. Each has a left and a right
 * hand, and each hand has a Punch button and a Guard button.
 *
 * - A punch winds up briefly, then lands on the opponent's guard on the same
 *   side of the screen (my left hand meets their right guard).
 * - Holding Guard blocks (small chip damage) but costs stamina per block and
 *   slows stamina recovery; a guard with no stamina behind it breaks.
 *   Raising it just before impact is a Parry: no damage, attacker stunned.
 * - Punching costs stamina. Low stamina → weaker, slower punches; empty →
 *   no punches until it recovers.
 * - Health slowly recovers after a few seconds without taking damage.
 * - Taking damage makes your buttons shrink and wobble (worse right after a
 *   flurry of hits, which is tracked as "daze").
 */

export type HandIndex = 0 | 1; // 0 = left, 1 = right (fighter's own view)
export type ButtonKind = "punch" | "guard";

export interface FightConfig {
  /** Starting health for both fighters. */
  hp: number;
}

export const FIGHTER_STYLES = [
  { name: "Red", color: "#ff4d6d" }, // bottom of the screen
  { name: "Blue", color: "#3d9bff" }, // top, rotated 180°
];

export interface Hand {
  phase: "idle" | "windup" | "recover";
  /** Seconds spent in the current phase. */
  t: number;
  /** Length of this punch's wind-up (slower when tired). */
  windup: number;
  /** Damage multiplier locked in when the punch was thrown. */
  power: number;
  guard: boolean;
  /** Game time when the guard went up (for parry timing). */
  guardSince: number;
  /** Game time when the guard last came down. */
  guardDropped: number;
  /** This raise can still parry (guard had been down long enough before). */
  parryReady: boolean;
  /** How the last punch ended, for the recovery animation. */
  outcome: "hit" | "blocked" | "parried" | null;
}

export interface Fighter {
  index: number;
  name: string;
  color: string;
  hp: number;
  maxHp: number;
  /** Seconds before health starts coming back after taking damage. */
  hpDelay: number;
  stamina: number;
  /** Seconds before stamina starts coming back after a punch. */
  regenDelay: number;
  /** 0–1: short-term wobble from a flurry of hits. Wears off. */
  daze: number;
  /** Seconds unable to punch or raise guard. */
  stun: number;
  /** 1 → 0 head knock-back animation. */
  knock: number;
  hands: [Hand, Hand];
  /** Stats for the end screen / tests. */
  landed: number;
}

export interface FloatText {
  text: string;
  /** Which fighter it is shown next to (and facing). */
  fighter: number;
  color: string;
  age: number;
}

export interface Spark {
  x: number;
  y: number;
  color: string;
  age: number;
}

/** Things that happened this frame, for sound/haptics. Drained by the UI. */
export type FightEvent =
  | { type: "count" }
  | { type: "bell" }
  | { type: "throw"; power: number }
  | { type: "hit"; power: number }
  | { type: "block" }
  | { type: "parry" }
  | { type: "guardBreak" }
  | { type: "tired" }
  | { type: "ko" };

export interface FightState {
  w: number;
  h: number;
  config: FightConfig;
  fighters: [Fighter, Fighter];
  phase: "intro" | "fight" | "over";
  /** Seconds left in the "3-2-1 FIGHT" intro. */
  intro: number;
  time: number;
  winner: number | null;
  texts: FloatText[];
  sparks: Spark[];
  shake: number;
  events: FightEvent[];
  /** Where the boxers stand in the ring (cosmetic only, no effect on hits). */
  stage: Stage;
}

export interface Pt {
  x: number;
  y: number;
}

export interface Stage {
  pos: [Pt, Pt];
  /** −1 … +1: who is on top right now (+ = Red). Smoothed. */
  dominance: number;
  /** Short-term swing from recent clean hits and parries (+ = Red). */
  momentum: number;
}

/* ------------------------------------------------------------------ */
/* Tuning                                                              */
/* ------------------------------------------------------------------ */

export const MAX_STAMINA = 100;
export const PUNCH_COST = 20;
/** Below this you are too tired to throw anything. */
export const MIN_STAMINA_TO_PUNCH = 8;
const BASE_DAMAGE = 10;
const CHIP_FACTOR = 0.15;
const WINDUP_FRESH = 0.18;
const WINDUP_TIRED = 0.36;
export const RECOVER = 0.16;
const PARRY_WINDOW = 0.15;
/** Guard must have been down this long for a raise to count as a parry. */
const PARRY_REARM = 0.4;
const PARRY_STUN = 0.75;
const HIT_STAGGER = 0.2;
const STAMINA_REGEN = 28;
const REGEN_DELAY = 0.7;
/** Stamina a block costs the defender; with less than this the guard breaks. */
const BLOCK_STAMINA_COST = 10;
const GUARD_BREAK_POWER = 0.8;
const PARRY_STAMINA_COST = 12;
/** Health regen: fraction of max HP per second, after a quiet spell. */
const HP_REGEN = 0.01;
const HP_REGEN_DELAY = 3;
const DAZE_PER_HIT = 0.2;
const DAZE_DECAY = 0.14;
const INTRO = 2.6;
const TEXT_LIFE = 0.9;
const SPARK_LIFE = 0.35;

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

/** Height of each player's control zone (top and bottom of the screen). */
export const zoneHeight = (s: FightState) => s.h * 0.32;

/** The ring in the middle of the screen. */
export function ringRect(s: FightState) {
  const z = zoneHeight(s);
  return { x: 0, y: z, w: s.w, h: s.h - 2 * z };
}

/** Where each fighter stands in the ring (screen coords) and which way is "forward". */
/** Size unit for everything drawn in the ring. */
export const ringUnit = (s: FightState) => {
  const r = ringRect(s);
  return Math.min(r.w, r.h);
};

/** Distance between the two boxers' centres (× ring unit). */
const BOXER_GAP = 0.44;

/** Where a boxer stands and which way they face (towards the opponent). */
export function fighterPos(s: FightState, i: number) {
  const me = s.stage.pos[i];
  const other = s.stage.pos[1 - i];
  return { x: me.x, y: me.y, angle: Math.atan2(other.y - me.y, other.x - me.x) };
}

/** Each boxer's own corner, a little inside the ropes: Red bottom-left, Blue top-right. */
export function cornerSpots(s: FightState): [Pt, Pt] {
  const r = ringRect(s);
  const u = ringUnit(s);
  const inX = u * 0.2;
  const inY = u * 0.17;
  return [
    { x: r.x + inX, y: r.y + r.h - inY },
    { x: r.x + r.w - inX, y: r.y + inY },
  ];
}

/**
 * Where the boxers want to be. Even fight: both near the centre, slowly
 * circling. The one losing gets backed towards their own corner, with the
 * one on top standing between them and the middle of the ring.
 */
function stageTargets(s: FightState): [Pt, Pt] {
  const r = ringRect(s);
  const u = ringUnit(s);
  const gap = BOXER_GAP * u;
  const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  const orbit = 0.32 * Math.sin(s.time * 0.45) + 0.12 * Math.sin(s.time * 1.1);
  // Neutral axis from Red to Blue: pointing up the screen, gently rotating.
  const ax = Math.sin(orbit);
  const ay = -Math.cos(orbit);
  const neutral: [Pt, Pt] = [
    { x: c.x - (ax * gap) / 2, y: c.y - (ay * gap) / 2 },
    { x: c.x + (ax * gap) / 2, y: c.y + (ay * gap) / 2 },
  ];
  const d = s.stage.dominance;
  if (Math.abs(d) < 0.02) return neutral;

  const loser = d > 0 ? 1 : 0;
  const winner = 1 - loser;
  const k = Math.pow(Math.min(1, Math.abs(d)), 0.8) * 0.85;
  const corner = cornerSpots(s)[loser];
  const from = neutral[loser];
  const lt = { x: from.x + (corner.x - from.x) * k, y: from.y + (corner.y - from.y) * k };
  // Winner: one gap away from the loser, on the side of the ring's centre.
  const nx = loser === 0 ? ax : -ax;
  const ny = loser === 0 ? ay : -ay;
  let vx = c.x - lt.x;
  let vy = c.y - lt.y;
  const l = Math.hypot(vx, vy) || 1;
  vx /= l;
  vy /= l;
  const mix = Math.min(1, k * 1.3);
  let dx = nx + (vx - nx) * mix;
  let dy = ny + (vy - ny) * mix;
  const dl = Math.hypot(dx, dy) || 1;
  dx /= dl;
  dy /= dl;
  const out: [Pt, Pt] = [neutral[0], neutral[1]];
  out[loser] = lt;
  out[winner] = { x: lt.x + dx * gap, y: lt.y + dy * gap };
  return out;
}

function updateStage(s: FightState, dt: number) {
  const [red, blue] = s.fighters;
  const st = s.stage;
  st.momentum *= Math.exp(-0.45 * dt);
  const hpLead = red.hp / red.maxHp - blue.hp / blue.maxHp;
  const want =
    s.phase === "intro" ? 0 : Math.max(-1, Math.min(1, hpLead * 1.6 + st.momentum * 0.6));
  st.dominance += (want - st.dominance) * Math.min(1, dt * 1.5);

  if (s.phase !== "over") {
    const targets = stageTargets(s);
    const follow = Math.min(1, dt * (s.phase === "intro" ? 1.6 : 3));
    for (const i of [0, 1]) {
      st.pos[i].x += (targets[i].x - st.pos[i].x) * follow;
      st.pos[i].y += (targets[i].y - st.pos[i].y) * follow;
    }
  }
  // Keep them exactly one gap apart so punches always reach (except while
  // walking out of their corners at the start).
  if (s.phase !== "intro") {
    const [a, b] = st.pos;
    const gap = BOXER_GAP * ringUnit(s);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    const fix = (d - gap) / 2;
    a.x += (dx / d) * fix;
    a.y += (dy / d) * fix;
    b.x -= (dx / d) * fix;
    b.y -= (dy / d) * fix;
  }
  // Stay inside the ropes.
  const r = ringRect(s);
  const m = ringUnit(s) * 0.14;
  for (const p of st.pos) {
    p.x = Math.max(r.x + m, Math.min(r.x + r.w - m, p.x));
    p.y = Math.max(r.y + m, Math.min(r.y + r.h - m, p.y));
  }
}

export interface ButtonLayout {
  kind: ButtonKind;
  hand: HandIndex;
  x: number;
  y: number;
  r: number;
}

/** How hurt a fighter is: 0 fresh … 1 nearly knocked out. */
export const hurt = (f: Fighter) => 1 - Math.max(0, f.hp) / f.maxHp;

/** Health is currently coming back. */
export const healing = (f: Fighter) => f.hpDelay <= 0 && f.hp > 0 && f.hp < f.maxHp;

/**
 * Current button positions for a fighter, in screen coordinates.
 * The more hurt / dazed, the smaller the buttons and the more they wobble.
 */
export function buttonsFor(s: FightState, i: number): ButtonLayout[] {
  const f = s.fighters[i];
  const z = zoneHeight(s);
  const base = Math.min(s.w * 0.115, z * 0.17);
  const h = hurt(f);
  const scale = Math.max(0.45, 1 - 0.35 * h - 0.25 * f.daze);
  const amp = s.w * (0.035 * h + 0.06 * f.daze);
  const speed = 1 + 1.2 * h + 2.5 * f.daze;

  const out: ButtonLayout[] = [];
  const specs: { kind: ButtonKind; hand: HandIndex; lx: number; ly: number }[] = [
    { kind: "punch", hand: 0, lx: 0.27, ly: 0.4 },
    { kind: "guard", hand: 0, lx: 0.27, ly: 0.79 },
    { kind: "punch", hand: 1, lx: 0.73, ly: 0.4 },
    { kind: "guard", hand: 1, lx: 0.73, ly: 0.79 },
  ];
  specs.forEach((b, k) => {
    // Each button drifts on its own slightly different loop.
    const t = s.time * speed;
    const ox = amp * Math.sin(t * (1.3 + k * 0.17) + k * 1.9);
    const oy = amp * Math.sin(t * (1.7 + k * 0.23) + k * 0.7);
    // Local coords: x across from the player's left, y from the ring towards them.
    const lx = b.lx * s.w + ox;
    const ly = b.ly * z + oy;
    const [x, y] = i === 0 ? [lx, s.h - z + ly] : [s.w - lx, z - ly];
    out.push({ kind: b.kind, hand: b.hand, x, y, r: base * (b.kind === "guard" ? 0.92 : 1) * scale });
  });
  return out;
}

/** Which button (if any) is under a screen point. Generous hit area. */
export function buttonAt(s: FightState, x: number, y: number) {
  let best: { fighter: number; button: ButtonLayout; d: number } | null = null;
  for (const i of [0, 1]) {
    for (const b of buttonsFor(s, i)) {
      const d = Math.hypot(b.x - x, b.y - y);
      if (d <= b.r * 1.15 && (!best || d < best.d)) best = { fighter: i, button: b, d };
    }
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Lifecycle                                                           */
/* ------------------------------------------------------------------ */

const newHand = (): Hand => ({
  phase: "idle",
  t: 0,
  windup: WINDUP_FRESH,
  power: 1,
  guard: false,
  guardSince: -1,
  guardDropped: -10,
  parryReady: false,
  outcome: null,
});

export function createFight(config: FightConfig, w: number, h: number): FightState {
  const s: FightState = {
    w,
    h,
    config,
    fighters: FIGHTER_STYLES.map((st, index) => ({
      index,
      ...st,
      hp: config.hp,
      maxHp: config.hp,
      hpDelay: 0,
      stamina: MAX_STAMINA,
      regenDelay: 0,
      daze: 0,
      stun: 0,
      knock: 0,
      hands: [newHand(), newHand()],
      landed: 0,
    })) as [Fighter, Fighter],
    phase: "intro",
    intro: INTRO,
    time: 0,
    winner: null,
    texts: [],
    sparks: [],
    shake: 0,
    events: [{ type: "count" }],
    stage: { pos: [{ x: 0, y: 0 }, { x: 0, y: 0 }], dominance: 0, momentum: 0 },
  };
  // They start in their own corners and walk out during the countdown.
  const [redCorner, blueCorner] = cornerSpots(s);
  s.stage.pos = [{ ...redCorner }, { ...blueCorner }];
  return s;
}

export function resizeFight(s: FightState, w: number, h: number) {
  const before = ringRect(s);
  s.w = w;
  s.h = h;
  const after = ringRect(s);
  for (const p of s.stage.pos) {
    p.x = after.x + ((p.x - before.x) / before.w) * after.w;
    p.y = after.y + ((p.y - before.y) / before.h) * after.h;
  }
  s.sparks = [];
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

export function canPunch(f: Fighter, hand: HandIndex) {
  const hd = f.hands[hand];
  return (
    f.stun <= 0 &&
    hd.phase === "idle" &&
    !hd.guard &&
    f.stamina >= MIN_STAMINA_TO_PUNCH
  );
}

export function punch(s: FightState, i: number, hand: HandIndex): boolean {
  const f = s.fighters[i];
  if (s.phase !== "fight") return false;
  if (!canPunch(f, hand)) {
    if (f.stamina < MIN_STAMINA_TO_PUNCH && f.stun <= 0) {
      say(s, i, "Too tired!", "#ffd23d");
      s.events.push({ type: "tired" });
    }
    return false;
  }
  const fresh = f.stamina / MAX_STAMINA;
  const hd = f.hands[hand];
  hd.phase = "windup";
  hd.t = 0;
  hd.windup = WINDUP_FRESH + (WINDUP_TIRED - WINDUP_FRESH) * (1 - fresh);
  hd.power = 0.4 + 0.6 * fresh;
  hd.outcome = null;
  f.stamina = Math.max(0, f.stamina - PUNCH_COST);
  f.regenDelay = REGEN_DELAY;
  s.events.push({ type: "throw", power: hd.power });
  return true;
}

/** Raise/lower a guard. Can't raise while stunned or mid-punch on that hand. */
export function setGuard(s: FightState, i: number, hand: HandIndex, up: boolean) {
  const f = s.fighters[i];
  const hd = f.hands[hand];
  if (!up) {
    if (hd.guard) hd.guardDropped = s.time;
    hd.guard = false;
    return;
  }
  if (hd.guard || s.phase === "over") return;
  if (f.stun > 0 || hd.phase === "windup") return;
  hd.guard = true;
  hd.guardSince = s.time;
  // Tapping guard over and over doesn't fish for parries.
  hd.parryReady = s.time - hd.guardDropped >= PARRY_REARM;
}

/* ------------------------------------------------------------------ */
/* Simulation                                                          */
/* ------------------------------------------------------------------ */

export function step(s: FightState, dt: number) {
  s.time += dt;
  updateStage(s, dt);
  s.shake = Math.max(0, s.shake - dt * 4);
  for (const t of s.texts) t.age += dt;
  s.texts = s.texts.filter((t) => t.age < TEXT_LIFE);
  for (const p of s.sparks) p.age += dt;
  s.sparks = s.sparks.filter((p) => p.age < SPARK_LIFE);

  for (const f of s.fighters) {
    f.daze = Math.max(0, f.daze - DAZE_DECAY * dt);
    f.knock = Math.max(0, f.knock - dt * 5);
    f.stun = Math.max(0, f.stun - dt);
    if (s.phase === "fight") {
      if (f.hpDelay > 0) f.hpDelay -= dt;
      else f.hp = Math.min(f.maxHp, f.hp + HP_REGEN * f.maxHp * dt);
    }
    if (f.regenDelay > 0) f.regenDelay -= dt;
    else {
      // Guarding is tiring: one guard halves recovery, two stop it.
      const guards = Number(f.hands[0].guard) + Number(f.hands[1].guard);
      f.stamina = Math.min(
        MAX_STAMINA,
        f.stamina + STAMINA_REGEN * (1 - guards / 2) * dt,
      );
    }
  }

  if (s.phase === "intro") {
    const beat = INTRO / 3;
    const before = Math.ceil(s.intro / beat);
    s.intro -= dt;
    if (s.intro > 0 && Math.ceil(s.intro / beat) < before) s.events.push({ type: "count" });
    if (s.intro <= 0) {
      s.phase = "fight";
      s.events.push({ type: "bell" });
      say(s, 0, "FIGHT!", "#ffffff");
      say(s, 1, "FIGHT!", "#ffffff");
    }
    return;
  }

  // Collect every punch that connects this frame first, so two punches
  // landing together are a trade (neither cancels the other).
  const landing: [Fighter, HandIndex][] = [];
  for (const f of s.fighters) {
    for (const hand of [0, 1] as HandIndex[]) {
      const hd = f.hands[hand];
      hd.t += dt;
      if (hd.phase === "windup" && hd.t >= hd.windup) {
        landing.push([f, hand]);
        hd.phase = "recover";
        hd.t = 0;
      } else if (hd.phase === "recover" && hd.t >= RECOVER) {
        hd.phase = "idle";
        hd.t = 0;
      }
    }
  }
  for (const [f, hand] of landing) {
    if (s.phase === "fight") land(s, f, hand);
  }
}

function land(s: FightState, attacker: Fighter, hand: HandIndex) {
  const defender = s.fighters[1 - attacker.index];
  const hd = attacker.hands[hand];
  // My left fist meets their right guard (same side of the screen).
  const guard = defender.hands[(1 - hand) as HandIndex];
  const target = fighterPos(s, defender.index);

  if (guard.guard) {
    if (guard.parryReady && s.time - guard.guardSince <= PARRY_WINDOW) {
      hd.outcome = "parried";
      attacker.stun = PARRY_STUN;
      attacker.stamina = Math.max(0, attacker.stamina - PARRY_STAMINA_COST);
      cancelWindups(attacker);
      say(s, defender.index, "PARRY!", "#7dff6b");
      say(s, attacker.index, "Stunned!", "#ffd23d");
      s.sparks.push({ x: target.x, y: target.y, color: "#7dff6b", age: 0 });
      s.events.push({ type: "parry" });
      s.stage.momentum += (defender.index === 0 ? 1 : -1) * 0.15;
    } else if (defender.stamina >= BLOCK_STAMINA_COST) {
      hd.outcome = "blocked";
      defender.hp -= BASE_DAMAGE * hd.power * CHIP_FACTOR;
      defender.hpDelay = HP_REGEN_DELAY;
      defender.stamina -= BLOCK_STAMINA_COST;
      say(s, defender.index, "Blocked", "#c9c9d9");
      s.events.push({ type: "block" });
    } else {
      // Too tired to hold it: the punch smashes through.
      guard.guard = false;
      guard.guardDropped = s.time;
      say(s, defender.index, "Guard broken!", "#ff9f43");
      s.events.push({ type: "guardBreak" });
      cleanHit(s, attacker, defender, hd, GUARD_BREAK_POWER);
    }
  } else {
    cleanHit(s, attacker, defender, hd, 1);
  }

  if (defender.hp <= 0 && s.phase === "fight") {
    defender.hp = 0;
    s.phase = "over";
    s.winner = attacker.index;
    s.shake = 1;
    say(s, defender.index, "K.O.", "#ff4d6d");
    s.events.push({ type: "ko" });
    say(s, attacker.index, "WINNER!", attacker.color);
  }
}

function cleanHit(
  s: FightState,
  attacker: Fighter,
  defender: Fighter,
  hd: Hand,
  factor: number,
) {
  const target = fighterPos(s, defender.index);
  hd.outcome = "hit";
  defender.hp -= BASE_DAMAGE * hd.power * factor;
  defender.hpDelay = HP_REGEN_DELAY;
  defender.daze = Math.min(1, defender.daze + DAZE_PER_HIT);
  defender.knock = 1;
  defender.stun = Math.max(defender.stun, HIT_STAGGER);
  cancelWindups(defender);
  attacker.landed += 1;
  s.stage.momentum = Math.max(-1, Math.min(1, s.stage.momentum + (attacker.index === 0 ? 1 : -1) * 0.3 * factor));
  s.events.push({ type: "hit", power: hd.power * factor });
  s.shake = Math.max(s.shake, 0.6 * hd.power);
  s.sparks.push({ x: target.x, y: target.y, color: attacker.color, age: 0 });
  if (hd.power < 0.6) say(s, attacker.index, "Weak…", "#ffd23d");
}

function cancelWindups(f: Fighter) {
  for (const hd of f.hands) {
    if (hd.phase === "windup") {
      hd.phase = "recover";
      hd.t = 0;
      hd.outcome = null;
    }
  }
}

function say(s: FightState, fighter: number, text: string, color: string) {
  s.texts = s.texts.filter((t) => t.fighter !== fighter);
  s.texts.push({ text, fighter, color, age: 0 });
}
