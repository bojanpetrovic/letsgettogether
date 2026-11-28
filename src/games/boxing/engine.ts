/**
 * Boxing — pure game logic (no React, no DOM).
 *
 * Two fighters, one at each end of the phone. Each has a left and a right
 * hand, and each hand has a Punch button and a Guard button.
 *
 * - A punch winds up briefly, then lands on the opponent's guard on the same
 *   side of the screen (my left hand meets their right guard).
 * - Holding Guard blocks (small chip damage). Stamina keeps recovering behind
 *   it, but each block costs some; a guard with no stamina behind it breaks.
 *   Raising it just before impact is a Parry: no damage, attacker stunned.
 * - Punching costs stamina. Low stamina → weaker, slower punches; empty →
 *   no punches until it recovers.
 * - Tap a Punch button twice quickly for an Uppercut: a slower, dipping
 *   wind-up and a longer recovery, but it hits much harder and a block costs the
 *   defender double stamina.
 * - Health slowly recovers after a few seconds without taking damage.
 * - Taking damage makes your buttons shrink and wobble (worse right after a
 *   flurry of hits, which is tracked as "daze").
 * - Combos: certain sequences of presses power up the punch that finishes
 *   them (see COMBOS).
 * - The fight runs over timed rounds. Clean hits, combos, parries and
 *   knockdowns score points. Run out of health and you go down: tap fast to
 *   get up before the count of 10. Stay down (or go down 3 times in a round)
 *   and it's over; otherwise the most points after the last round wins.
 */

export type HandIndex = 0 | 1; // 0 = left, 1 = right (fighter's own view)
export type ButtonKind = "punch" | "guard";

export interface FightConfig {
  /** Starting health for both fighters. */
  hp: number;
  /** Number of rounds. */
  rounds: number;
  /** Length of each round, seconds. */
  roundTime: number;
}

/** Special punches you get by pressing buttons in the right order. */
export type ComboId = "oneTwo" | "triple" | "flurry" | "counter" | "body";

export const COMBOS: Record<ComboId, { name: string; points: number }> = {
  oneTwo: { name: "ONE-TWO", points: 1 },
  triple: { name: "TRIPLE THREAT", points: 3 },
  flurry: { name: "FLURRY", points: 2 },
  counter: { name: "COUNTER", points: 2 },
  body: { name: "BODY BLOW", points: 2 },
};

/** Something a fighter did, remembered for spotting combos. */
export interface Move {
  /** J = jab thrown, U = uppercut, G = guard tapped. */
  move: "J" | "U" | "G";
  hand: HandIndex;
  t: number;
  /** This punch finished a One-Two (so the next one can't chain another). */
  oneTwo?: boolean;
}

export const FIGHTER_STYLES = [
  { name: "Red", color: "#ff4d6d" }, // bottom of the screen
  { name: "Blue", color: "#3d9bff" }, // top, rotated 180°
];

export interface Hand {
  phase: "idle" | "windup" | "recover";
  /** What this hand is throwing (or just threw). */
  kind: "jab" | "upper";
  /** Game time of the last tap on this Punch button (for the double tap). */
  tapAt: number;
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
  outcome: "hit" | "blocked" | "parried" | "miss" | null;
  /** The combo this punch finishes (powers it up), or a flurry's free extra punch. */
  combo: ComboId | "flurryHit" | null;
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
  /** 1 → 0: snapped up and back by an uppercut. */
  lift: number;
  hands: [Hand, Hand];
  /** Stats for the end screen / tests. */
  landed: number;
  /** Score for the whole fight. */
  points: number;
  /** Knockdowns suffered this round, and in the whole fight. */
  knockdowns: number;
  totalKnockdowns: number;
  /** Recent moves, for spotting combos. */
  history: Move[];
  /** Free extra punches still to come from a Flurry, and the gap until the next. */
  flurry: number;
  flurryCd: number;
  /** Seconds left stepping in after the opponent (keeps a combo in range). */
  press: number;
  /** A punch thrown before this game time is a Counter (just parried). */
  counterUntil: number;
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
  | { type: "throw"; power: number; upper?: boolean }
  | { type: "hit"; power: number; upper?: boolean }
  | { type: "block" }
  | { type: "parry" }
  | { type: "guardBreak" }
  | { type: "tired" }
  | { type: "miss" }
  | { type: "combo"; id: ComboId }
  | { type: "knockdown" }
  | { type: "countBeat"; n: number }
  | { type: "mash" }
  | { type: "getUp" }
  | { type: "roundEnd" }
  | { type: "decision" }
  | { type: "ko" };

/** A big combo name flashed on the attacker's side of the ring. */
export interface Banner {
  text: string;
  fighter: number;
  age: number;
}

/** A fighter on the canvas, and the referee's count. */
export interface Down {
  fighter: number;
  /** Seconds since they went down. */
  t: number;
  /** 0–1: how close they are to getting up (filled by tapping). */
  meter: number;
}

export interface FightState {
  w: number;
  h: number;
  config: FightConfig;
  fighters: [Fighter, Fighter];
  phase: "intro" | "fight" | "down" | "break" | "over";
  /** Seconds left in the "3-2-1 FIGHT" intro. */
  intro: number;
  time: number;
  winner: number | null;
  /** How it ended. */
  decision: "KO" | "TKO" | "points" | "draw" | null;
  /** Current round (1-based) and seconds left in it. */
  round: number;
  clock: number;
  /** Seconds left in the rest between rounds. */
  rest: number;
  down: Down | null;
  banners: Banner[];
  texts: FloatText[];
  sparks: Spark[];
  shake: number;
  events: FightEvent[];
  /** Where the boxers stand in the ring. Punches only land within reach. */
  stage: Stage;
  /**
   * Where each player is leaning their fingers on the buttons (-1…1 per
   * axis, screen directions): the boxer steps that way.
   */
  move: [Pt, Pt];
  /**
   * How far each button has been dragged by a leaning finger (px, per
   * fighter, per button in `buttonsFor` order). Held buttons follow the
   * finger; released ones spring back home.
   */
  drag: [Pt[], Pt[]];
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
/** Second tap within this long of the first turns the punch into an uppercut. */
const DOUBLE_TAP = 0.32;
/** Uppercut: longer (dipping) wind-up, more cost, much more damage. */
const UPPER_WINDUP = 1.6;
const UPPER_COST = 32;
const UPPER_DAMAGE = 1.8;
export const UPPER_RECOVER = 0.3;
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
/** The countdown after someone gets back up (just "2, 1"). */
const RESUME = (INTRO * 2) / 3;
/** Rest between rounds. */
const REST = 5;
/** Share of missing health recovered between rounds. */
const REST_HEAL = 0.5;

/** Combos: how quickly the presses must follow each other. */
const ONE_TWO_GAP = 0.5;
const CHAIN_WINDOW = 1.3; // jab, jab, uppercut / four alternating jabs
const FLURRY_WINDOW = 1.8;
const BODY_WINDOW = 1.0; // guard, guard, punch
const COUNTER_WINDOW = 0.8;
const FLURRY_EXTRA = 3;
const FLURRY_GAP = 0.14;
/** A punch this soon after your previous one steps in after the opponent. */
const PRESS_GAP = 0.8;
const PRESS_TIME = 0.3;
const PRESS_SPEED = 1;
/** Stepping in stops at this gap (× ring unit). */
const PRESS_TO = 0.42;
const BODY_STAMINA_DRAIN = 30;

/** Points. */
const PTS_JAB = 1;
const PTS_UPPER = 2;
const PTS_PARRY = 1;
const PTS_KNOCKDOWN = 5;

/** Knockdowns: the referee counts to 10, one beat this long. */
export const COUNT_BEAT = 0.7;
/** Each tap fills this much of the get-up meter (less after each knockdown); it drains meanwhile. */
const GETUP_TAP = 0.085;
const GETUP_DRAIN = 0.15;
const KNOCKDOWNS_FOR_TKO = 3;
const TEXT_LIFE = 0.9;
const SPARK_LIFE = 0.35;
export const BANNER_LIFE = 1.3;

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

/** Where the boxers meet when they walk out at the start (× ring unit apart). */
const START_GAP = 0.44;
/** A punch lands only if the boxers' centres are at most this far apart. */
export const REACH = 0.5;
/** Closer than this they bump into each other. */
const MIN_GAP = 0.3;
/** Footwork speed (ring units per second) at full lean. */
const STEP_SPEED = 0.55;

/** Where a boxer stands and which way they face (towards the opponent). */
export function fighterPos(s: FightState, i: number) {
  const me = s.stage.pos[i];
  const other = s.stage.pos[1 - i];
  return { x: me.x, y: me.y, angle: Math.atan2(other.y - me.y, other.x - me.x) };
}

/** Distance between the two boxers, in ring units. */
export function boxerGap(s: FightState) {
  const [a, b] = s.stage.pos;
  return Math.hypot(b.x - a.x, b.y - a.y) / ringUnit(s);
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

function updateStage(s: FightState, dt: number) {
  const [red, blue] = s.fighters;
  const st = s.stage;
  const r = ringRect(s);
  const u = ringUnit(s);
  st.momentum *= Math.exp(-0.45 * dt);
  const hpLead = red.hp / red.maxHp - blue.hp / blue.maxHp;
  const want = s.phase === "intro" ? 0 : Math.max(-1, Math.min(1, hpLead * 1.6 + st.momentum * 0.6));
  st.dominance += (want - st.dominance) * Math.min(1, dt * 1.5);

  if (s.phase === "intro") {
    // Walk out of the corners to meet in the middle.
    const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    const targets = [
      { x: c.x, y: c.y + (START_GAP * u) / 2 },
      { x: c.x, y: c.y - (START_GAP * u) / 2 },
    ];
    const follow = Math.min(1, dt * 1.6);
    for (const i of [0, 1]) {
      st.pos[i].x += (targets[i].x - st.pos[i].x) * follow;
      st.pos[i].y += (targets[i].y - st.pos[i].y) * follow;
    }
  } else if (s.phase === "break") {
    // Back to their corners for the rest.
    const corners = cornerSpots(s);
    const follow = Math.min(1, dt * 2);
    for (const i of [0, 1]) {
      st.pos[i].x += (corners[i].x - st.pos[i].x) * follow;
      st.pos[i].y += (corners[i].y - st.pos[i].y) * follow;
    }
  } else if (s.phase === "fight") {
    // Footwork: each player steers their boxer by leaning on the buttons.
    for (const i of [0, 1]) {
      const f = s.fighters[i];
      // Mid-combo, the boxer steps in after the opponent to stay in range.
      if (f.press > 0) {
        f.press -= dt;
        const me = st.pos[i];
        const them = st.pos[1 - i];
        const d = Math.hypot(them.x - me.x, them.y - me.y) || 1;
        if (d > PRESS_TO * u) {
          const step = Math.min(d - PRESS_TO * u, PRESS_SPEED * u * dt);
          me.x += ((them.x - me.x) / d) * step;
          me.y += ((them.y - me.y) / d) * step;
        }
      }
      let { x: mx, y: my } = s.move[i];
      const m = Math.hypot(mx, my);
      if (m > 1) {
        mx /= m;
        my /= m;
      }
      const busy = f.hands.some((h) => h.phase === "windup");
      const guarding = f.hands.some((h) => h.guard);
      const speed =
        f.stun > 0
          ? 0
          : STEP_SPEED * u * (busy ? 0.55 : 1) * (guarding ? 0.75 : 1) * (f.stamina < MIN_STAMINA_TO_PUNCH ? 0.7 : 1);
      st.pos[i].x += mx * speed * dt;
      st.pos[i].y += my * speed * dt;
    }
  }

  // They can't walk through each other.
  const [a, b] = st.pos;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1;
  if (d < MIN_GAP * u) {
    const fix = (MIN_GAP * u - d) / 2;
    a.x -= (dx / d) * fix;
    a.y -= (dy / d) * fix;
    b.x += (dx / d) * fix;
    b.y += (dy / d) * fix;
  }
  clampToRing(s);
}

/** Stay inside the ropes. */
function clampToRing(s: FightState) {
  const r = ringRect(s);
  const m = ringUnit(s) * 0.14;
  for (const p of s.stage.pos) {
    p.x = Math.max(r.x + m, Math.min(r.x + r.w - m, p.x));
    p.y = Math.max(r.y + m, Math.min(r.y + r.h - m, p.y));
  }
}

/** A clean hit (or a block) shoves the defender back a little. */
function shove(s: FightState, attacker: Fighter, defender: Fighter, amount: number) {
  const a = s.stage.pos[attacker.index];
  const b = s.stage.pos[defender.index];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1;
  const push = amount * ringUnit(s);
  b.x += (dx / d) * push;
  b.y += (dy / d) * push;
  clampToRing(s);
}

export interface ButtonLayout {
  kind: ButtonKind;
  hand: HandIndex;
  x: number;
  y: number;
  r: number;
  /** Index into `s.drag[fighter]`. */
  slot: number;
  /** Where the button sits when nobody is dragging it. */
  homeX: number;
  homeY: number;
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
    const [hx, hy] = i === 0 ? [lx, s.h - z + ly] : [s.w - lx, z - ly];
    const d = s.drag[i][k];
    out.push({
      kind: b.kind,
      hand: b.hand,
      x: hx + d.x,
      y: hy + d.y,
      r: base * (b.kind === "guard" ? 0.92 : 1) * scale,
      slot: k,
      homeX: hx,
      homeY: hy,
    });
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
  kind: "jab",
  tapAt: -10,
  t: 0,
  windup: WINDUP_FRESH,
  power: 1,
  guard: false,
  guardSince: -1,
  guardDropped: -10,
  parryReady: false,
  outcome: null,
  combo: null,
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
      lift: 0,
      hands: [newHand(), newHand()],
      landed: 0,
      points: 0,
      knockdowns: 0,
      totalKnockdowns: 0,
      history: [] as Move[],
      flurry: 0,
      flurryCd: 0,
      press: 0,
      counterUntil: -1,
    })) as [Fighter, Fighter],
    phase: "intro",
    intro: INTRO,
    time: 0,
    winner: null,
    decision: null,
    round: 1,
    clock: config.roundTime,
    rest: 0,
    down: null,
    banners: [],
    texts: [],
    sparks: [],
    shake: 0,
    events: [{ type: "count" }],
    stage: { pos: [{ x: 0, y: 0 }, { x: 0, y: 0 }], dominance: 0, momentum: 0 },
    move: [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ],
    drag: [0, 1].map(() => [0, 1, 2, 3].map(() => ({ x: 0, y: 0 }))) as [Pt[], Pt[]],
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

/** Recovery time after this hand's punch. */
export const recoverTime = (hd: Hand) => (hd.kind === "upper" ? UPPER_RECOVER : RECOVER);

/**
 * A tap on a Punch button. A second tap soon after the first turns that jab
 * into an uppercut: still winding up, it loads up into one; already landed,
 * the uppercut follows straight after (a one-two).
 */
export function punch(s: FightState, i: number, hand: HandIndex): boolean {
  const f = s.fighters[i];
  if (s.phase !== "fight") return false;
  const hd0 = f.hands[hand];
  const double = s.time - hd0.tapAt <= DOUBLE_TAP && hd0.kind === "jab" && hd0.phase !== "idle";
  hd0.tapAt = s.time;
  if (double) return uppercut(s, f, hand);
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
  hd.kind = "jab";
  hd.outcome = null;
  hd.combo = spotJabCombo(s, f, hand);
  if (hd.combo === "oneTwo") hd.windup *= 0.7; // the second punch snaps out
  f.stamina = Math.max(0, f.stamina - PUNCH_COST);
  f.regenDelay = REGEN_DELAY;
  s.events.push({ type: "throw", power: hd.power });
  pressIn(s, f);
  remember(s, f, "J", hand);
  if (hd.combo === "oneTwo") f.history[f.history.length - 1].oneTwo = true;
  if (hd.combo) {
    announce(s, f, hd.combo);
    if (hd.combo === "flurry") {
      f.flurry = FLURRY_EXTRA;
      f.flurryCd = FLURRY_GAP;
    }
    if (hd.combo !== "oneTwo") f.history = []; // a finisher starts a fresh sequence
  }
  return true;
}

/** Note a press of Guard (for combos). Holding it does the actual guarding. */
export function tapGuard(s: FightState, i: number, hand: HandIndex) {
  if (s.phase === "fight") remember(s, s.fighters[i], "G", hand);
}

/**
 * Which combo (if any) a jab with this hand finishes, given what came before:
 * - Counter: straight after parrying.
 * - Body Blow: Guard, the other Guard, then a punch.
 * - Flurry: the fourth of four quick alternating punches.
 * - One-Two: a quick punch with the other hand straight after one.
 */
function spotJabCombo(s: FightState, f: Fighter, hand: HandIndex): ComboId | null {
  const now = s.time;
  if (now <= f.counterUntil) {
    f.counterUntil = -1;
    return "counter";
  }
  const h = f.history;
  const last = h[h.length - 1];
  const prev = h[h.length - 2];
  if (last?.move === "G" && prev?.move === "G" && last.hand !== prev.hand && now - prev.t <= BODY_WINDOW) {
    return "body";
  }
  if (h.length >= 3) {
    const [a, b, c] = h.slice(-3);
    const alternating =
      a.move === "J" && b.move === "J" && c.move === "J" && a.hand !== b.hand && b.hand !== c.hand && c.hand !== hand;
    if (alternating && now - a.t <= FLURRY_WINDOW) return "flurry";
  }
  if (last?.move === "J" && !last.oneTwo && last.hand !== hand && now - last.t <= ONE_TWO_GAP) return "oneTwo";
  return null;
}

function remember(s: FightState, f: Fighter, move: Move["move"], hand: HandIndex) {
  f.history.push({ move, hand, t: s.time });
  f.history = f.history.filter((m) => s.time - m.t <= 2).slice(-6);
}

/** Punching again straight after a punch steps in after the opponent. */
function pressIn(s: FightState, f: Fighter) {
  const lastPunch = [...f.history].reverse().find((m) => m.move !== "G");
  if (lastPunch && s.time - lastPunch.t <= PRESS_GAP) f.press = PRESS_TIME;
}

function announce(s: FightState, f: Fighter, id: ComboId) {
  s.banners = s.banners.filter((b) => b.fighter !== f.index);
  s.banners.push({ text: COMBOS[id].name, fighter: f.index, age: 0 });
  s.events.push({ type: "combo", id });
}

function uppercut(s: FightState, f: Fighter, hand: HandIndex): boolean {
  const hd = f.hands[hand];
  if (f.stun > 0 || hd.guard) return false;
  // Turning a jab that hasn't landed yet only costs the difference.
  const cost = hd.phase === "windup" ? UPPER_COST - PUNCH_COST : UPPER_COST;
  if (f.stamina < MIN_STAMINA_TO_PUNCH) {
    say(s, f.index, "Too tired!", "#ffd23d");
    s.events.push({ type: "tired" });
    return false;
  }
  const fresh = f.stamina / MAX_STAMINA;
  hd.phase = "windup";
  hd.kind = "upper";
  hd.t = 0;
  hd.windup = (WINDUP_FRESH + (WINDUP_TIRED - WINDUP_FRESH) * (1 - fresh)) * UPPER_WINDUP;
  hd.power = 0.4 + 0.6 * fresh;
  hd.outcome = null;
  hd.tapAt = -10; // a third tap starts a fresh jab, not another uppercut
  f.stamina = Math.max(0, f.stamina - cost);
  f.regenDelay = REGEN_DELAY;
  s.events.push({ type: "throw", power: hd.power, upper: true });

  // The double tap is one uppercut: it replaces the jab its first tap threw.
  const h = f.history;
  const last = h[h.length - 1];
  if (last?.move === "J" && last.hand === hand) h.pop();
  const [a, b] = h.slice(-2);
  const triple =
    a?.move === "J" && b?.move === "J" && a.hand !== b.hand && s.time - a.t <= CHAIN_WINDOW;
  if (triple) {
    hd.combo = "triple";
    announce(s, f, "triple");
    f.history = [];
  } else {
    if (hd.combo !== "counter") hd.combo = null; // a counter stays a counter
    pressIn(s, f);
    remember(s, f, "U", hand);
  }
  if (triple) f.press = PRESS_TIME;
  return true;
}

/** A downed fighter taps any of their buttons to get back up. */
export function getUpTap(s: FightState, i: number) {
  const d = s.down;
  if (s.phase !== "down" || !d || d.fighter !== i) return;
  const f = s.fighters[i];
  d.meter += GETUP_TAP / (1 + 0.5 * (f.totalKnockdowns - 1));
  s.events.push({ type: "mash" });
  if (d.meter >= 1) {
    // Back up, a bit shaky, with some health back (less each time).
    f.hp = f.maxHp * Math.max(0.2, 0.5 - 0.1 * (f.totalKnockdowns - 1));
    f.stamina = Math.max(f.stamina, 60);
    f.daze = 0.4;
    s.down = null;
    s.phase = "intro";
    s.intro = RESUME;
    s.events.push({ type: "getUp" });
    say(s, i, "BACK UP!", "#7dff6b");
  }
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
  if (hd.guard || (s.phase !== "fight" && s.phase !== "intro")) return;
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
    f.lift = Math.max(0, f.lift - dt * 2.2);
    f.stun = Math.max(0, f.stun - dt);
    if (s.phase === "fight") {
      if (f.hpDelay > 0) f.hpDelay -= dt;
      else f.hp = Math.min(f.maxHp, f.hp + HP_REGEN * f.maxHp * dt);
    }
    if (f.regenDelay > 0) f.regenDelay -= dt;
    // Recovers whether or not the guard is up (blocking a punch still costs stamina).
    else f.stamina = Math.min(MAX_STAMINA, f.stamina + STAMINA_REGEN * dt);
  }

  for (const b of s.banners) b.age += dt;
  s.banners = s.banners.filter((b) => b.age < BANNER_LIFE);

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

  if (s.phase === "down") stepCount(s, dt);
  else if (s.phase === "break") {
    s.rest -= dt;
    if (s.rest <= 0) startRound(s);
  } else if (s.phase === "fight") {
    s.clock = Math.max(0, s.clock - dt);
    for (const f of s.fighters) stepFlurry(s, f, dt);
    if (s.clock <= 0) endRound(s);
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
      } else if (hd.phase === "recover" && hd.t >= recoverTime(hd)) {
        hd.phase = "idle";
        hd.t = 0;
      }
    }
  }
  // Reach is judged before anyone gets shoved, so a trade stays a trade.
  const gap = boxerGap(s);
  for (const [f, hand] of landing) {
    if (s.phase === "fight") land(s, f, hand, gap);
  }
}

/** Throw a Flurry's free extra punches, alternating hands, while it lasts. */
function stepFlurry(s: FightState, f: Fighter, dt: number) {
  if (f.flurry <= 0) return;
  if (f.stun > 0) {
    f.flurry = 0; // knocked out of rhythm
    return;
  }
  f.flurryCd -= dt;
  if (f.flurryCd > 0) return;
  const hand = ([0, 1] as HandIndex[])
    .filter((h) => f.hands[h].phase === "idle" && !f.hands[h].guard)
    .sort((a, b) => f.hands[b].t - f.hands[a].t)[0];
  if (hand === undefined) return;
  const hd = f.hands[hand];
  hd.phase = "windup";
  hd.kind = "jab";
  hd.t = 0;
  hd.windup = 0.09;
  hd.power = 0.6;
  hd.outcome = null;
  hd.combo = "flurryHit";
  f.flurry -= 1;
  f.flurryCd = FLURRY_GAP;
  f.press = PRESS_TIME;
  s.events.push({ type: "throw", power: hd.power });
}

/** The referee's count over a downed fighter. */
function stepCount(s: FightState, dt: number) {
  const d = s.down!;
  const before = Math.floor(d.t / COUNT_BEAT);
  d.t += dt;
  d.meter = Math.max(0, d.meter - GETUP_DRAIN * dt);
  const n = Math.floor(d.t / COUNT_BEAT);
  if (n > before && n >= 1 && n < 10) s.events.push({ type: "countBeat", n });
  if (n >= 10) {
    say(s, d.fighter, "K.O.", "#ff4d6d");
    end(s, 1 - d.fighter, "KO");
  }
}

/** Stop everything mid-air: punches, flurries, stepping in. */
function freeze(s: FightState) {
  for (const f of s.fighters) {
    cancelWindups(f);
    f.flurry = 0;
    f.press = 0;
    f.history = [];
    for (const hd of f.hands) hd.guard = false;
  }
}

function endRound(s: FightState) {
  freeze(s);
  const [red, blue] = s.fighters;
  if (s.round >= s.config.rounds) {
    // Judges' decision on points.
    const winner = red.points === blue.points ? null : red.points > blue.points ? 0 : 1;
    end(s, winner, winner === null ? "draw" : "points");
    return;
  }
  s.phase = "break";
  s.rest = REST;
  s.events.push({ type: "roundEnd" });
  for (const f of s.fighters) {
    f.hp += (f.maxHp - f.hp) * REST_HEAL;
    f.stamina = MAX_STAMINA;
    f.daze = 0;
    f.stun = 0;
  }
}

function startRound(s: FightState) {
  s.round += 1;
  s.clock = s.config.roundTime;
  s.phase = "intro";
  s.intro = INTRO;
  s.events.push({ type: "count" });
  for (const f of s.fighters) f.knockdowns = 0;
}

function knockdown(s: FightState, attacker: Fighter, defender: Fighter) {
  defender.hp = 0;
  defender.knockdowns += 1;
  defender.totalKnockdowns += 1;
  attacker.points += PTS_KNOCKDOWN;
  freeze(s);
  s.shake = 1;
  if (defender.knockdowns >= KNOCKDOWNS_FOR_TKO) {
    // Three times in one round: the referee stops it.
    say(s, defender.index, "T.K.O.", "#ff4d6d");
    end(s, attacker.index, "TKO");
    return;
  }
  s.phase = "down";
  s.down = { fighter: defender.index, t: 0, meter: 0 };
  say(s, defender.index, "DOWN!", "#ff4d6d");
  s.events.push({ type: "knockdown" });
}

function end(s: FightState, winner: number | null, decision: NonNullable<FightState["decision"]>) {
  freeze(s);
  s.phase = "over";
  s.down = null;
  s.winner = winner;
  s.decision = decision;
  s.events.push({ type: decision === "KO" || decision === "TKO" ? "ko" : "decision" });
  if (winner !== null) say(s, winner, "WINNER!", s.fighters[winner].color);
}

function land(s: FightState, attacker: Fighter, hand: HandIndex, gap: number) {
  const defender = s.fighters[1 - attacker.index];
  const hd = attacker.hands[hand];
  // My left fist meets their right guard (same side of the screen).
  const guard = defender.hands[(1 - hand) as HandIndex];
  const target = fighterPos(s, defender.index);

  const upper = hd.kind === "upper";
  // Out of reach: the punch hits thin air.
  if (gap > REACH) {
    hd.outcome = "miss";
    say(s, attacker.index, "Miss", "#9a9aab");
    s.events.push({ type: "miss" });
    return;
  }

  if (hd.combo === "body") {
    // Goes in under the guard: it can't be blocked, and it takes their wind.
    defender.stamina = Math.max(0, defender.stamina - BODY_STAMINA_DRAIN);
    defender.regenDelay = REGEN_DELAY * 2;
    cleanHit(s, attacker, defender, hd, 0.8);
  } else if (guard.guard) {
    if (guard.parryReady && s.time - guard.guardSince <= PARRY_WINDOW) {
      hd.outcome = "parried";
      attacker.stun = PARRY_STUN;
      attacker.stamina = Math.max(0, attacker.stamina - PARRY_STAMINA_COST);
      attacker.flurry = 0;
      cancelWindups(attacker);
      defender.points += PTS_PARRY;
      defender.counterUntil = s.time + COUNTER_WINDOW;
      say(s, defender.index, "PARRY!", "#7dff6b");
      say(s, attacker.index, "Stunned!", "#ffd23d");
      s.sparks.push({ x: target.x, y: target.y, color: "#7dff6b", age: 0 });
      s.events.push({ type: "parry" });
      s.stage.momentum += (defender.index === 0 ? 1 : -1) * 0.15;
    } else if (hd.combo !== "counter" && defender.stamina >= BLOCK_STAMINA_COST * (upper ? 2 : 1)) {
      hd.outcome = "blocked";
      defender.hp -= BASE_DAMAGE * hd.power * CHIP_FACTOR * (upper ? UPPER_DAMAGE : 1);
      defender.hpDelay = HP_REGEN_DELAY;
      defender.stamina -= BLOCK_STAMINA_COST * (upper ? 2 : 1);
      shove(s, attacker, defender, upper ? 0.045 : 0.025);
      say(s, defender.index, "Blocked", "#c9c9d9");
      s.events.push({ type: "block" });
    } else {
      // Too tired to hold it (or a counter): the punch smashes through.
      guard.guard = false;
      guard.guardDropped = s.time;
      say(s, defender.index, "Guard broken!", "#ff9f43");
      s.events.push({ type: "guardBreak" });
      cleanHit(s, attacker, defender, hd, GUARD_BREAK_POWER);
    }
  } else {
    cleanHit(s, attacker, defender, hd, 1);
  }

  if (defender.hp <= 0 && s.phase === "fight") knockdown(s, attacker, defender);
}

function cleanHit(
  s: FightState,
  attacker: Fighter,
  defender: Fighter,
  hd: Hand,
  factor: number,
) {
  const target = fighterPos(s, defender.index);
  const upper = hd.kind === "upper";
  const comboBoost = hd.combo === "oneTwo" ? 1.25 : hd.combo === "counter" ? 1.5 : hd.combo === "triple" ? 1.3 : 1;
  const big = (upper ? UPPER_DAMAGE : 1) * comboBoost;
  hd.outcome = "hit";
  defender.hp -= BASE_DAMAGE * hd.power * factor * big;
  defender.hpDelay = HP_REGEN_DELAY;
  defender.daze = Math.min(1, defender.daze + DAZE_PER_HIT * (upper ? 1.75 : 1));
  defender.knock = 1;
  if (upper) defender.lift = 1;
  defender.stun = Math.max(defender.stun, HIT_STAGGER * (upper ? 2 : 1));
  cancelWindups(defender);
  shove(s, attacker, defender, 0.07 * factor * hd.power * (upper ? 1.6 : 1));
  attacker.landed += 1;
  s.stage.momentum = Math.max(
    -1,
    Math.min(1, s.stage.momentum + (attacker.index === 0 ? 1 : -1) * 0.3 * factor * big),
  );
  s.events.push({ type: "hit", power: hd.power * factor, upper });
  s.shake = Math.max(s.shake, (upper ? 0.9 : 0.6) * hd.power);
  s.sparks.push({ x: target.x, y: target.y, color: attacker.color, age: 0 });
  const combo = hd.combo && hd.combo !== "flurryHit" ? COMBOS[hd.combo] : null;
  const pts = (upper ? PTS_UPPER : PTS_JAB) + (combo?.points ?? 0);
  attacker.points += pts;
  if (combo) say(s, attacker.index, `+${pts}`, "#ffd23d");
  else if (upper) say(s, attacker.index, `UPPERCUT! +${pts}`, "#ffd23d");
  else if (hd.power < 0.6) say(s, attacker.index, "Weak…", "#ffd23d");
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
