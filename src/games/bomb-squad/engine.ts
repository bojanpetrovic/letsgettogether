/**
 * Bomb Squad: a cooperative maths race against a bomb's timer.
 *
 * Everyone works at once. Each player solves a problem, picks the right
 * answer box and tosses it to the next player round the table, whose next
 * problem has a gap for exactly that number. The last answer of every chain
 * is tossed into the bomb, cutting that player's wire. Cut every wire before
 * the timer runs out (or the team makes three mistakes) to defuse it.
 *
 * Pure logic: no DOM, no canvas. Geometry lives in layout.ts.
 */

import { buildChains, type Difficulty, type Problem, type Rng } from "./problems";
import { seatsFor, type Seat } from "./layout";

export type PlayerCount = 2 | 3 | 4;

export interface BombConfig {
  players: PlayerCount;
  difficulty: Difficulty;
  /** Problems per player. */
  length: number;
  /** Seconds on the clock. */
  time: number;
}

export const MAX_STRIKES = 3;
/** Seconds knocked off the clock by a wrong answer. */
export const PENALTY = 5;
export const INTRO = 3;
/** How long a tossed box is in the air. */
export const FLIGHT = 0.6;
/** Time to enjoy the ending before the result screen. */
const OUTRO = 2.6;

/** Seconds of thinking each problem is worth, per difficulty. */
export const SECONDS_PER_PROBLEM: Record<Difficulty, number> = { easy: 10, medium: 15, hard: 20 };

/** Clock for a game, rounded to 5 seconds. */
export function fuseTime(difficulty: Difficulty, length: number, factor: number): number {
  const t = length * SECONDS_PER_PROBLEM[difficulty] * factor + 10;
  return Math.round(t / 5) * 5;
}

export const SEAT_STYLES: Record<Seat, { name: string; color: string }> = {
  bottom: { name: "Red", color: "#ff4d6d" },
  left: { name: "Yellow", color: "#ffd23d" },
  top: { name: "Blue", color: "#3d9bff" },
  right: { name: "Green", color: "#4fe08a" },
};

export interface Player {
  name: string;
  color: string;
  seat: Seat;
  /** Index of the problem being worked on (= length when finished). */
  stage: number;
  /** The gap in the current problem has been filled. */
  slotted: boolean;
  /** Boxes that have arrived from the previous player, oldest first. */
  inbox: number[];
  /** The right answer is picked and waiting to be tossed. */
  picked: boolean;
  /** Answer boxes already tried and found wrong. */
  wrong: boolean[];
  /** 1 → 0 after a mistake (shake + red flash). */
  shake: number;
  /** 1 → 0 after a right pick (glow). */
  glow: number;
  /** 1 → 0 when a box lands in the inbox. */
  bump: number;
  /** 1 → 0 when the gap is filled. */
  snap: number;
}

export interface Flight {
  from: number;
  /** A player index, or "bomb" for a chain's final answer. */
  to: number | "bomb";
  value: number;
  /** Seconds in the air so far. */
  t: number;
  /** Where the box left from on screen (set by the touch code). */
  start?: { x: number; y: number };
}

export type Phase = "intro" | "play" | "defused" | "boom";

export type BombEvent =
  | { type: "count"; n: number }
  | { type: "go" }
  | { type: "tick"; left: number }
  | { type: "right"; player: number }
  | { type: "wrong"; player: number }
  | { type: "slot"; player: number }
  | { type: "toss"; player: number }
  | { type: "land"; player: number }
  | { type: "cut"; player: number }
  | { type: "defused" }
  | { type: "boom" };

export interface BombState {
  config: BombConfig;
  players: Player[];
  chains: Problem[][];
  phase: Phase;
  /** Seconds in the current phase. */
  phaseT: number;
  /** Seconds left on the bomb. */
  time: number;
  strikes: number;
  /** 1 → 0 after a strike (bomb shudders). */
  jolt: number;
  /** Wires cut, by player. */
  cut: boolean[];
  flights: Flight[];
  /** Why it blew up. */
  cause: "time" | "strikes" | null;
  /** Seconds since the start of play. */
  elapsed: number;
  /** The result screen can be shown. */
  over: boolean;
  events: BombEvent[];
}

export function createBomb(config: BombConfig, rng: Rng = Math.random): BombState {
  const seats = seatsFor(config.players);
  const chains = buildChains(config.players, config.length, config.difficulty, rng);
  return {
    config,
    chains,
    players: seats.map((seat, i) => ({
      ...SEAT_STYLES[seat],
      seat,
      stage: 0,
      slotted: true,
      inbox: [],
      picked: false,
      wrong: chains[i][0].choices.map(() => false),
      shake: 0,
      glow: 0,
      bump: 0,
      snap: 0,
    })),
    phase: "intro",
    phaseT: 0,
    time: config.time,
    strikes: 0,
    jolt: 0,
    cut: seats.map(() => false),
    flights: [],
    cause: null,
    elapsed: 0,
    over: false,
    events: [],
  };
}

export const next = (s: BombState, i: number) => (i + 1) % s.players.length;
export const prev = (s: BombState, i: number) => (i - 1 + s.players.length) % s.players.length;

/** The problem player i is working on (null once their chain is done). */
export function problemOf(s: BombState, i: number): Problem | null {
  const p = s.players[i];
  return p.stage < s.config.length ? s.chains[i][p.stage] : null;
}

/** Can player i pick an answer right now? */
export function canPick(s: BombState, i: number): boolean {
  const p = s.players[i];
  return s.phase === "play" && p.stage < s.config.length && p.slotted && !p.picked;
}

/** Can player i drag their incoming box into the gap? */
export function canSlot(s: BombState, i: number): boolean {
  const p = s.players[i];
  return s.phase === "play" && p.stage < s.config.length && !p.slotted && p.inbox.length > 0;
}

/** Is this the last problem of player i's chain (the toss goes into the bomb)? */
export const isLast = (s: BombState, i: number) => s.players[i].stage === s.config.length - 1;

/**
 * Player i picks answer box c. Returns true for the right answer; a wrong
 * one costs a strike and time.
 */
export function pick(s: BombState, i: number, c: number): boolean {
  if (!canPick(s, i)) return false;
  const p = s.players[i];
  const problem = problemOf(s, i)!;
  if (problem.choices[c] === problem.answer) {
    p.picked = true;
    p.glow = 1;
    s.events.push({ type: "right", player: i });
    return true;
  }
  if (p.wrong[c]) return false;
  p.wrong[c] = true;
  p.shake = 1;
  s.strikes++;
  s.jolt = 1;
  s.time = Math.max(0, s.time - PENALTY);
  s.events.push({ type: "wrong", player: i });
  if (s.strikes >= MAX_STRIKES) explode(s, "strikes");
  else if (s.time <= 0) explode(s, "time");
  return false;
}

/** Player i drops the box from their inbox into the gap. */
export function slot(s: BombState, i: number): boolean {
  if (!canSlot(s, i)) return false;
  const p = s.players[i];
  p.inbox.shift();
  p.slotted = true;
  p.snap = 1;
  s.events.push({ type: "slot", player: i });
  return true;
}

/** Player i tosses their picked answer on (or into the bomb on their last problem). */
export function toss(s: BombState, i: number, start?: { x: number; y: number }): boolean {
  const p = s.players[i];
  if (s.phase !== "play" || !p.picked) return false;
  const problem = problemOf(s, i)!;
  s.flights.push({
    from: i,
    to: isLast(s, i) ? "bomb" : next(s, i),
    value: problem.answer,
    t: 0,
    start,
  });
  p.stage++;
  p.picked = false;
  p.slotted = false;
  const upcoming = problemOf(s, i);
  p.wrong = upcoming ? upcoming.choices.map(() => false) : [];
  s.events.push({ type: "toss", player: i });
  return true;
}

function explode(s: BombState, cause: "time" | "strikes") {
  s.phase = "boom";
  s.phaseT = 0;
  s.cause = cause;
  s.events.push({ type: "boom" });
}

export function step(s: BombState, dt: number) {
  s.phaseT += dt;
  s.jolt = Math.max(0, s.jolt - dt * 2.5);
  for (const p of s.players) {
    p.shake = Math.max(0, p.shake - dt * 2.2);
    p.glow = Math.max(0, p.glow - dt * 1.5);
    p.bump = Math.max(0, p.bump - dt * 3);
    p.snap = Math.max(0, p.snap - dt * 3);
  }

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

  if (s.phase === "play") {
    s.elapsed += dt;
    const before = Math.ceil(s.time);
    s.time = Math.max(0, s.time - dt);
    const now = Math.ceil(s.time);
    if (now < before) s.events.push({ type: "tick", left: now });
    stepFlights(s, dt);
    if (s.phase === "play" && s.time <= 0) explode(s, "time");
    return;
  }

  // Ending: finish any boxes still in the air, then hand over to the result screen.
  if (s.phase === "defused") stepFlights(s, dt);
  if (s.phaseT >= OUTRO) s.over = true;
}

function stepFlights(s: BombState, dt: number) {
  for (const f of s.flights) f.t += dt;
  const landed = s.flights.filter((f) => f.t >= FLIGHT);
  if (!landed.length) return;
  s.flights = s.flights.filter((f) => f.t < FLIGHT);
  for (const f of landed) {
    if (f.to === "bomb") {
      s.cut[f.from] = true;
      s.events.push({ type: "cut", player: f.from });
      if (s.phase === "play" && s.cut.every(Boolean)) {
        s.phase = "defused";
        s.phaseT = 0;
        s.events.push({ type: "defused" });
      }
    } else {
      s.players[f.to].inbox.push(f.value);
      s.players[f.to].bump = 1;
      s.events.push({ type: "land", player: f.to });
    }
  }
}
