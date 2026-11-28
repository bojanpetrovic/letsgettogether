/**
 * Maths problems for Bomb Squad, and the linked chains the team solves.
 *
 * Every player gets one chain. The first problem of each chain is plain
 * ("2 + 2"); every later one has a gap ("4 + 5 − [ ]") that is filled with
 * the answer the previous player round the table just tossed over.
 */

export type Difficulty = "easy" | "medium" | "hard";
export type Op = "+" | "−" | "×";

export type Token =
  | { kind: "num"; value: number }
  | { kind: "op"; op: Op }
  | { kind: "slot"; value: number };

export interface Problem {
  tokens: Token[];
  answer: number;
  /** Answer boxes to pick from (shuffled, exactly one is right). */
  choices: number[];
  /** The value that goes in the gap (null for the first problem). */
  slot: number | null;
}

export type Rng = () => number;

interface Rules {
  /** Largest allowed answer (and gap value). */
  max: number;
  /** Largest number written in a problem (for + and −). */
  operand: number;
  ops: Op[];
  /** How many numbers (including the gap) a problem can have. */
  terms: number[];
  /** Number of answer boxes. */
  choices: number;
}

export const RULES: Record<Difficulty, Rules> = {
  easy: { max: 10, operand: 10, ops: ["+", "−"], terms: [2], choices: 3 },
  medium: { max: 20, operand: 12, ops: ["+", "−"], terms: [2, 3, 3], choices: 4 },
  hard: { max: 50, operand: 20, ops: ["+", "−", "×"], terms: [2, 3, 3], choices: 4 },
};

const int = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)];

/**
 * Evaluate a problem the way it's taught at school (× before + and −), or
 * null if any step along the way goes negative (no negative numbers for kids).
 */
export function evaluate(tokens: Token[]): number | null {
  const nums: number[] = [];
  const ops: Op[] = [];
  for (const t of tokens) {
    if (t.kind === "op") ops.push(t.op);
    else nums.push(t.value);
  }
  // Multiplications first.
  const terms = [nums[0]];
  const addOps: Op[] = [];
  for (let i = 0; i < ops.length; i++) {
    if (ops[i] === "×") terms[terms.length - 1] *= nums[i + 1];
    else {
      terms.push(nums[i + 1]);
      addOps.push(ops[i]);
    }
  }
  let total = terms[0];
  for (let i = 0; i < addOps.length; i++) {
    total = addOps[i] === "+" ? total + terms[i + 1] : total - terms[i + 1];
    if (total < 0) return null;
  }
  return total;
}

/** A random problem, optionally with a gap holding `slot`. */
export function makeProblem(difficulty: Difficulty, slot: number | null, rng: Rng = Math.random): Problem {
  const r = RULES[difficulty];
  for (let attempt = 0; attempt < 400; attempt++) {
    const n = pick(rng, r.terms);
    const ops: Op[] = [];
    for (let i = 0; i < n - 1; i++) ops.push(pick(rng, r.ops));
    // At most one × per problem, so the numbers stay friendly.
    if (ops.filter((o) => o === "×").length > 1) continue;
    const gapAt = slot === null ? -1 : int(rng, 0, n - 1);
    const nums: number[] = [];
    for (let i = 0; i < n; i++) {
      const timesNeighbour = ops[i - 1] === "×" || ops[i] === "×";
      nums.push(timesNeighbour ? int(rng, 2, 9) : int(rng, 1, r.operand));
    }
    if (gapAt >= 0) {
      nums[gapAt] = slot!;
      // Keep "×" with the gap to small tables.
      const timesNeighbour = ops[gapAt - 1] === "×" || ops[gapAt] === "×";
      if (timesNeighbour && slot! > 12) continue;
    }
    const tokens: Token[] = [];
    nums.forEach((v, i) => {
      if (i > 0) tokens.push({ kind: "op", op: ops[i - 1] });
      tokens.push(i === gapAt ? { kind: "slot", value: v } : { kind: "num", value: v });
    });
    const answer = evaluate(tokens);
    if (answer === null || answer > r.max) continue;
    // "[ ] + 0"-style problems would be no fun.
    if (slot !== null && answer === slot && n === 2) continue;
    return { tokens, answer, choices: choicesFor(answer, tokens, r, rng), slot };
  }
  // Fallback that always works: nudge the gap value a little.
  const v = slot ?? int(rng, 1, Math.min(9, r.max - 1));
  const up = v < r.max;
  const d = up ? int(rng, 1, Math.min(r.operand, r.max - v)) : int(rng, 1, Math.min(r.operand, v));
  const tokens: Token[] = [
    slot === null ? { kind: "num", value: v } : { kind: "slot", value: v },
    { kind: "op", op: up ? "+" : "−" },
    { kind: "num", value: d },
  ];
  const answer = up ? v + d : v - d;
  return { tokens, answer, choices: choicesFor(answer, tokens, r, rng), slot };
}

/** The right answer plus believable wrong ones (off by one, wrong sign, ...). */
function choicesFor(answer: number, tokens: Token[], r: Rules, rng: Rng): number[] {
  const wrong = new Set<number>();
  const add = (v: number | null) => {
    if (v !== null && v !== answer && v >= 0 && v <= r.max + 10) wrong.add(v);
  };
  // Classic slips: + and − mixed up, × read as +.
  tokens.forEach((t, i) => {
    if (t.kind !== "op") return;
    const swapped: Op = t.op === "+" ? "−" : t.op === "−" ? "+" : "+";
    add(evaluate(tokens.map((u, j): Token => (j === i ? { kind: "op", op: swapped } : u))));
  });
  const near = [1, -1, 2, -2, 10, -10, 3, -3];
  const order = [...near].sort(() => rng() - 0.5);
  for (const d of order) {
    if (wrong.size >= r.choices + 2) break;
    if (Math.abs(d) === 10 && r.max <= 10) continue;
    add(answer + d);
  }
  while (wrong.size < r.choices - 1) add(int(rng, 0, r.max));
  const picked = [...wrong].sort(() => rng() - 0.5).slice(0, r.choices - 1);
  const all = [...picked, answer];
  // Fisher–Yates so the right box can be anywhere.
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all;
}

/**
 * One chain of `length` problems for each of `players` players. Player i's
 * answer to problem k fills the gap in problem k + 1 of player i + 1 (round
 * the table, wrapping back to player 0).
 */
export function buildChains(players: number, length: number, difficulty: Difficulty, rng: Rng = Math.random): Problem[][] {
  const chains: Problem[][] = Array.from({ length: players }, () => []);
  for (let k = 0; k < length; k++) {
    for (let i = 0; i < players; i++) {
      const from = (i - 1 + players) % players;
      const slot = k === 0 ? null : chains[from][k - 1].answer;
      chains[i].push(makeProblem(difficulty, slot, rng));
    }
  }
  return chains;
}
