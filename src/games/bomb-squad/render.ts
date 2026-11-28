import {
  FLIGHT,
  INTRO,
  MAX_STRIKES,
  isLast,
  next,
  prev,
  problemOf,
  type BombState,
  type Flight,
} from "./engine";
import { centre, toScreen, type Layout, type Rect, type Zone } from "./layout";
import type { Token } from "./problems";

/** A box being dragged by a player, in that player's local coordinates. */
export interface Grab {
  kind: "inbox" | "answer";
  x: number;
  y: number;
  /** Answer box index (for "answer"). */
  choice: number;
}

const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";
const MONO = "ui-monospace, 'SF Mono', Menlo, Consolas, monospace";
const BG = "#0c0e18";
const TILE = "#f4ecd8";
const TILE_EDGE = "#c9bd9f";
const INK = "#1b1d2a";

export function drawFrame(
  ctx: CanvasRenderingContext2D,
  s: BombState,
  L: Layout,
  grabs: Map<number, Grab>,
  now: number,
) {
  const t = now / 1000;
  ctx.save();
  // The whole table shakes when the bomb goes off, and a little on a strike.
  const quake = s.phase === "boom" ? Math.max(0, 1 - s.phaseT / 1.2) * 14 : s.jolt * 4;
  if (quake > 0) ctx.translate(Math.sin(t * 91) * quake, Math.cos(t * 77) * quake);

  ctx.fillStyle = BG;
  ctx.fillRect(-20, -20, L.w + 40, L.h + 40);
  drawBombBay(ctx, s, L, t);

  L.zones.forEach((z, i) => {
    ctx.save();
    const c = centre(z.rect);
    ctx.translate(c.x, c.y);
    ctx.rotate(z.angle);
    ctx.translate(-z.lw / 2, -z.lh / 2);
    drawZone(ctx, s, i, z, grabs.get(i) ?? null, t);
    ctx.restore();
  });

  for (const f of s.flights) drawFlight(ctx, s, L, f);
  if (s.phase === "boom") drawExplosion(ctx, s, L);
  if (s.phase === "defused") drawCelebration(ctx, s, L);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Player zones                                                        */

function drawZone(
  ctx: CanvasRenderingContext2D,
  s: BombState,
  i: number,
  z: Zone,
  grab: Grab | null,
  t: number,
) {
  const p = s.players[i];
  const done = p.stage >= s.config.length;
  const shakeX = Math.sin(t * 70) * p.shake * 7;
  ctx.translate(shakeX, 0);

  // Panel in the player's colour, flashing red on a mistake.
  roundRect(ctx, 0, 0, z.lw, z.lh, 16);
  ctx.fillStyle = hexAlpha(p.color, done ? 0.06 : 0.1);
  ctx.fill();
  if (p.shake > 0) {
    ctx.fillStyle = `rgba(255,40,40,${p.shake * 0.35})`;
    ctx.fill();
  }
  ctx.lineWidth = 2;
  ctx.strokeStyle = hexAlpha(p.color, 0.45 + p.glow * 0.5);
  ctx.stroke();

  drawCard(ctx, s, i, z, grab, t);
  drawInbox(ctx, s, i, z, grab, t);
  drawChoices(ctx, s, i, z, grab, t);
  drawStrip(ctx, s, i, z, t);

  // Dragged boxes go on top of everything in the zone.
  if (grab?.kind === "inbox" && p.inbox.length) {
    const size = z.inbox.w * 1.08;
    drawTile(ctx, grab.x - size / 2, grab.y - size / 2, size, String(p.inbox[0]), s.players[prev(s, i)].color, INK, 1, true);
  }
  if (grab?.kind === "answer" && p.picked) {
    const problem = problemOf(s, i)!;
    const size = z.choices[0].w * 1.12;
    drawTile(ctx, grab.x - size / 2, grab.y - size / 2, size, String(problem.answer), TILE, INK, 1, true, p.color);
  }

  if (s.phase === "intro") drawCountdown(ctx, s, z);
}

function drawCard(
  ctx: CanvasRenderingContext2D,
  s: BombState,
  i: number,
  z: Zone,
  grab: Grab | null,
  t: number,
) {
  const p = s.players[i];
  const c = z.card;
  roundRect(ctx, c.x, c.y, c.w, c.h, 12);
  const g = ctx.createLinearGradient(0, c.y, 0, c.y + c.h);
  g.addColorStop(0, "#151a2a");
  g.addColorStop(1, "#0a0d17");
  ctx.fillStyle = g;
  ctx.fill();
  // Hovering a box over the card lights it up: drop it here.
  const hovering = grab?.kind === "inbox" && grab.y < c.y + c.h + z.inbox.h * 0.3;
  ctx.lineWidth = hovering ? 3 : 1.5;
  ctx.strokeStyle = hovering ? hexAlpha(s.players[prev(s, i)].color, 0.9) : "rgba(255,255,255,0.12)";
  ctx.stroke();

  const problem = problemOf(s, i);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const mid = c.y + c.h / 2;

  if (s.phase === "intro") {
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.font = `700 ${Math.min(c.h * 0.32, 22)}px ${FONT}`;
    ctx.fillText("Get ready…", c.x + c.w / 2, mid);
    return;
  }
  if (!problem) {
    const cut = s.cut[i];
    ctx.fillStyle = cut ? "#7dffa8" : "rgba(255,255,255,0.6)";
    ctx.font = `800 ${Math.min(c.h * 0.36, 30)}px ${FONT}`;
    ctx.fillText(cut ? "✂  Wire cut!" : "In the bomb…", c.x + c.w / 2, mid);
    return;
  }

  // Lay the tokens out in a row, shrinking the font until it fits.
  const tokens: (Token | { kind: "eq" } | { kind: "result" })[] = [
    ...problem.tokens,
    { kind: "eq" },
    { kind: "result" },
  ];
  let fs = Math.min(c.h * 0.46, 46);
  const widthOf = (tk: (typeof tokens)[number], f: number) => {
    if (tk.kind === "slot" || tk.kind === "result") return f * 1.45;
    if (tk.kind === "op" || tk.kind === "eq") return f * 0.95;
    ctx.font = `800 ${f}px ${FONT}`;
    return ctx.measureText(String(tk.value)).width + f * 0.12;
  };
  let total = tokens.reduce((a, tk) => a + widthOf(tk, fs), 0);
  if (total > c.w * 0.92) {
    fs *= (c.w * 0.92) / total;
    total = tokens.reduce((a, tk) => a + widthOf(tk, fs), 0);
  }
  let x = c.x + (c.w - total) / 2;
  const from = s.players[prev(s, i)];
  for (const tk of tokens) {
    const w = widthOf(tk, fs);
    const cx = x + w / 2;
    if (tk.kind === "num") {
      ctx.fillStyle = "#f1f1f7";
      ctx.font = `800 ${fs}px ${FONT}`;
      ctx.fillText(String(tk.value), cx, mid);
    } else if (tk.kind === "op" || tk.kind === "eq") {
      ctx.fillStyle = "rgba(241,241,247,0.65)";
      ctx.font = `700 ${fs}px ${FONT}`;
      ctx.fillText(tk.kind === "eq" ? "=" : tk.op, cx, mid);
    } else if (tk.kind === "slot") {
      const size = fs * 1.3;
      if (p.slotted) {
        const k = 1 + p.snap * 0.25;
        drawTile(ctx, cx - (size * k) / 2, mid - (size * k) / 2, size * k, String(tk.value), from.color, INK, 1.15);
      } else {
        // An empty gap: dashed, pulsing when there's a box waiting for it.
        const ready = p.inbox.length > 0;
        const pulse = ready ? 0.5 + 0.5 * Math.sin(t * 7) : 0;
        roundRect(ctx, cx - size / 2, mid - size / 2, size, size, size * 0.18);
        ctx.fillStyle = hexAlpha(from.color, 0.08 + pulse * 0.15);
        ctx.fill();
        ctx.setLineDash([size * 0.14, size * 0.1]);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = hexAlpha(from.color, 0.55 + pulse * 0.45);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = hexAlpha(from.color, 0.7);
        ctx.font = `800 ${fs * 0.6}px ${FONT}`;
        ctx.fillText("?", cx, mid + fs * 0.03);
      }
    } else {
      // The answer: a question mark until it's picked.
      const size = fs * 1.3;
      if (p.picked) {
        drawTile(ctx, cx - size / 2, mid - size / 2, size, String(problem.answer), "#7dffa8", INK, 1.15);
      } else {
        ctx.fillStyle = "rgba(255,255,255,0.3)";
        ctx.font = `800 ${fs}px ${FONT}`;
        ctx.fillText("?", cx, mid);
      }
    }
    x += w;
  }
}

function drawInbox(
  ctx: CanvasRenderingContext2D,
  s: BombState,
  i: number,
  z: Zone,
  grab: Grab | null,
  t: number,
) {
  const p = s.players[i];
  const from = s.players[prev(s, i)];
  const r = z.inbox;
  const active = p.stage > 0 && p.stage < s.config.length;
  // Tray outlined in the colour of the player who sends to it.
  roundRect(ctx, r.x, r.y, r.w, r.h, r.w * 0.18);
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.fill();
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = hexAlpha(from.color, active || p.inbox.length ? 0.7 : 0.25);
  ctx.stroke();
  ctx.setLineDash([]);

  const showBox = p.inbox.length > 0 && grab?.kind !== "inbox";
  if (showBox) {
    const k = 1 + p.bump * 0.3;
    const wobble = !p.slotted && active ? Math.sin(t * 6) * 0.04 : 0;
    ctx.save();
    ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
    ctx.rotate(wobble);
    const size = r.w * 0.92 * k;
    drawTile(ctx, -size / 2, -size / 2, size, String(p.inbox[0]), from.color, INK);
    ctx.restore();
  } else if (p.inbox.length === 0) {
    ctx.fillStyle = hexAlpha(from.color, 0.55);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `700 ${r.w * 0.2}px ${FONT}`;
    ctx.fillText(from.name, r.x + r.w / 2, r.y + r.h * 0.42);
    ctx.font = `700 ${r.w * 0.3}px ${FONT}`;
    ctx.fillText("↓", r.x + r.w / 2, r.y + r.h * 0.72);
  }
  // More boxes queued behind it.
  if (p.inbox.length > (grab?.kind === "inbox" ? 0 : 1)) {
    const extra = p.inbox.length - (grab?.kind === "inbox" ? 0 : 1);
    const bx = r.x + r.w - 2;
    const by = r.y + 2;
    ctx.beginPath();
    ctx.arc(bx, by, r.w * 0.17, 0, Math.PI * 2);
    ctx.fillStyle = "#f1f1f7";
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.font = `800 ${r.w * 0.2}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`+${extra}`, bx, by + 1);
  }

  // Divider between the tray and the answers.
  const dx = r.x + r.w + (z.choices[0]?.x - r.x - r.w) / 2;
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(dx, r.y + 4);
  ctx.lineTo(dx, r.y + r.h - 4);
  ctx.stroke();
}

function drawChoices(
  ctx: CanvasRenderingContext2D,
  s: BombState,
  i: number,
  z: Zone,
  grab: Grab | null,
  t: number,
) {
  const p = s.players[i];
  const problem = problemOf(s, i);
  if (!problem || s.phase === "intro") {
    for (const r of z.choices) ghostTile(ctx, r);
    return;
  }
  // No answers until the gap is filled: you need that number first.
  if (!p.slotted) {
    for (const r of z.choices) ghostTile(ctx, r, "?");
    return;
  }
  problem.choices.forEach((v, c) => {
    const r = z.choices[c];
    if (!r) return;
    const right = v === problem.answer;
    if (p.picked && right) {
      if (grab?.kind === "answer") {
        ghostTile(ctx, r);
        return;
      }
      // Raised and glowing, with chevrons showing which way to swipe.
      const lift = r.h * 0.12 + Math.sin(t * 5) * r.h * 0.04;
      ctx.save();
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 18;
      drawTile(ctx, r.x - r.w * 0.06, r.y - lift - r.h * 0.06, r.w * 1.12, String(v), TILE, INK, 1, true, p.color);
      ctx.restore();
      const up = isLast(s, i) ? "#ff6a3d" : s.players[next(s, i)].color;
      for (let k = 0; k < 3; k++) {
        const ph = (t * 1.6 + k / 3) % 1;
        ctx.globalAlpha = Math.sin(ph * Math.PI) * 0.9;
        chevron(ctx, r.x + r.w / 2, r.y - lift - r.h * 0.12 - ph * r.h * 0.55, r.w * 0.22, up);
      }
      ctx.globalAlpha = 1;
      return;
    }
    if (p.picked) {
      ctx.globalAlpha = 0.18;
      drawTile(ctx, r.x, r.y, r.w, String(v), TILE, INK);
      ctx.globalAlpha = 1;
      return;
    }
    if (p.wrong[c]) {
      drawTile(ctx, r.x, r.y, r.w, String(v), "#3a3d4c", "rgba(255,255,255,0.35)");
      ctx.strokeStyle = "#ff3b3b";
      ctx.lineWidth = Math.max(3, r.w * 0.07);
      ctx.lineCap = "round";
      const m = r.w * 0.24;
      ctx.beginPath();
      ctx.moveTo(r.x + m, r.y + m);
      ctx.lineTo(r.x + r.w - m, r.y + r.h - m);
      ctx.moveTo(r.x + r.w - m, r.y + m);
      ctx.lineTo(r.x + m, r.y + r.h - m);
      ctx.stroke();
      ctx.lineCap = "butt";
      return;
    }
    drawTile(ctx, r.x, r.y, r.w, String(v), TILE, INK);
  });
}

function drawStrip(ctx: CanvasRenderingContext2D, s: BombState, i: number, z: Zone, t: number) {
  const p = s.players[i];
  const r = z.strip;
  const fs = Math.min(r.h * 0.62, 16);
  const mid = r.y + r.h / 2;

  // Right: strikes, then the clock (everyone can read the time from their seat).
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";
  const secs = Math.ceil(s.time);
  const urgent = s.phase === "play" && secs <= 10;
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  ctx.font = `800 ${fs * 1.15}px ${MONO}`;
  ctx.fillStyle = urgent ? (Math.sin(t * 12) > 0 ? "#ff3b3b" : "#ffb3b3") : "#ff5e5e";
  if (s.phase === "defused") ctx.fillStyle = "#7dffa8";
  ctx.fillText(clock, r.x + r.w, mid);
  const clockW = ctx.measureText("0:00").width + fs * 0.5;
  let x = r.x + r.w - clockW;
  for (let k = MAX_STRIKES - 1; k >= 0; k--) {
    const on = k < s.strikes;
    ctx.fillStyle = on ? "#ff3b3b" : "rgba(255,255,255,0.18)";
    ctx.font = `900 ${fs}px ${FONT}`;
    ctx.fillText("✕", x, mid);
    x -= fs * 0.95;
  }

  // Left: progress dots (one per problem), then the hint.
  let lx = r.x + 2;
  const dot = Math.min(fs * 0.32, 5);
  for (let k = 0; k < s.config.length; k++) {
    ctx.beginPath();
    ctx.arc(lx + dot, mid, dot, 0, Math.PI * 2);
    ctx.fillStyle = k < p.stage ? p.color : "rgba(255,255,255,0.18)";
    ctx.fill();
    lx += dot * 2.6;
  }
  lx += fs * 0.4;
  const room = x - fs * 0.6 - lx;
  if (room < 30) return;
  ctx.textAlign = "left";
  let hfs = fs;
  const text = hintFor(s, i);
  ctx.font = `600 ${hfs}px ${FONT}`;
  const w = ctx.measureText(text).width;
  if (w > room) {
    hfs = Math.max(8, (hfs * room) / w);
    ctx.font = `600 ${hfs}px ${FONT}`;
  }
  ctx.fillStyle = p.picked ? "#ffffff" : "rgba(255,255,255,0.7)";
  ctx.fillText(text, lx, mid);
}

/** What the player should do next. */
export function hintFor(s: BombState, i: number): string {
  const p = s.players[i];
  if (s.phase === "intro") return "Get ready…";
  if (s.phase === "boom") return "BOOM!";
  if (s.phase === "defused") return "Defused!";
  if (p.stage >= s.config.length) return s.cut[i] ? "Your wire is cut ✓" : "Cutting your wire…";
  const before = s.players[prev(s, i)].name;
  if (p.picked) return isLast(s, i) ? "Swipe it up into the bomb!" : `Swipe it up to ${s.players[next(s, i)].name}!`;
  if (!p.slotted) return p.inbox.length ? `Drag ${before}'s box into the gap` : `Waiting for ${before}…`;
  return p.stage === 0 ? "Pick the right answer" : "Now pick the answer";
}

function drawCountdown(ctx: CanvasRenderingContext2D, s: BombState, z: Zone) {
  const left = INTRO - s.phaseT;
  const n = Math.ceil(left);
  const frac = left - Math.floor(left);
  ctx.fillStyle = "rgba(12,14,24,0.55)";
  roundRect(ctx, 0, 0, z.lw, z.lh, 16);
  ctx.fill();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const size = Math.min(z.lh * 0.5, 90) * (0.8 + frac * 0.4);
  ctx.globalAlpha = 0.4 + frac * 0.6;
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 ${size}px ${FONT}`;
  ctx.fillText(String(Math.max(1, n)), z.lw / 2, z.lh * 0.45);
  ctx.globalAlpha = 1;
}

/* ------------------------------------------------------------------ */
/* Boxes in flight                                                     */

function flightEnds(s: BombState, L: Layout, f: Flight) {
  const fromZone = L.zones[f.from];
  const c0 = fromZone.choices[0];
  const startLocal = { x: fromZone.lw / 2, y: c0 ? c0.y : fromZone.lh / 2 };
  const a = f.start ?? toScreen(fromZone, startLocal.x, startLocal.y);
  if (f.to === "bomb") {
    return { a, b: centre(L.bombArt), a0: fromZone.angle, a1: fromZone.angle, size0: c0?.w ?? 50, size1: 18 };
  }
  const toZone = L.zones[f.to];
  const inbox = toZone.inbox;
  const b = toScreen(toZone, inbox.x + inbox.w / 2, inbox.y + inbox.h / 2);
  return { a, b, a0: fromZone.angle, a1: toZone.angle, size0: c0?.w ?? 50, size1: inbox.w * 0.92 };
}

function drawFlight(ctx: CanvasRenderingContext2D, s: BombState, L: Layout, f: Flight) {
  const { a, b, a0, a1, size0, size1 } = flightEnds(s, L, f);
  const mid = centre(L.bombArt);
  // Curve through the middle of the table, over the bomb.
  const cx = (a.x + b.x) / 2 * 0.4 + mid.x * 0.6;
  const cy = (a.y + b.y) / 2 * 0.4 + mid.y * 0.6;
  let da = a1 - a0;
  while (da > Math.PI) da -= Math.PI * 2;
  while (da < -Math.PI) da += Math.PI * 2;
  const color = s.players[f.from].color;
  const pos = (u: number) => ({
    x: (1 - u) * (1 - u) * a.x + 2 * (1 - u) * u * cx + u * u * b.x,
    y: (1 - u) * (1 - u) * a.y + 2 * (1 - u) * u * cy + u * u * b.y,
  });
  const u = Math.min(1, f.t / FLIGHT);
  const ease = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
  // Trail.
  for (let k = 4; k >= 1; k--) {
    const e = Math.max(0, ease - k * 0.05);
    const q = pos(e);
    ctx.beginPath();
    ctx.arc(q.x, q.y, (size0 + (size1 - size0) * e) * 0.22, 0, Math.PI * 2);
    ctx.fillStyle = hexAlpha(color, 0.12 * (5 - k) * 0.5);
    ctx.fill();
  }
  const q = pos(ease);
  const size = (size0 + (size1 - size0) * ease) * (1 + Math.sin(u * Math.PI) * 0.35);
  ctx.save();
  ctx.translate(q.x, q.y);
  ctx.rotate(a0 + da * ease + (f.to === "bomb" ? u * Math.PI * 2 : 0));
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  drawTile(ctx, -size / 2, -size / 2, size, String(f.value), color, INK);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* The bomb                                                            */

function drawBombBay(ctx: CanvasRenderingContext2D, s: BombState, L: Layout, t: number) {
  const r = L.bomb;
  // Hazard stripes along the edges of the bomb's patch.
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  ctx.fillStyle = "#11131f";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  const band = 7;
  ctx.fillStyle = "rgba(255,200,40,0.16)";
  const wide = r.w >= r.h;
  for (let k = -r.h; k < r.w + r.h; k += 18) {
    ctx.beginPath();
    if (wide) {
      for (const y0 of [r.y, r.y + r.h - band]) {
        ctx.moveTo(r.x + k, y0);
        ctx.lineTo(r.x + k + 9, y0);
        ctx.lineTo(r.x + k + 9 - band, y0 + band);
        ctx.lineTo(r.x + k - band, y0 + band);
      }
    } else {
      for (const x0 of [r.x, r.x + r.w - band]) {
        ctx.moveTo(x0, r.y + k);
        ctx.lineTo(x0, r.y + k + 9);
        ctx.lineTo(x0 + band, r.y + k + 9 - band);
        ctx.lineTo(x0 + band, r.y + k - band);
      }
    }
    ctx.fill();
  }
  ctx.restore();

  if (s.phase === "boom" && s.phaseT > 0.12) {
    drawScorch(ctx, L);
    return;
  }
  const a = L.bombArt;
  const c = centre(a);
  const tall = a.h > a.w;
  const bw = tall ? a.h : a.w;
  const bh = tall ? a.w : a.h;
  const k = Math.min(bw / 220, bh / 124) * 0.94;
  ctx.save();
  const jolt = s.jolt * 5;
  ctx.translate(c.x + Math.sin(t * 80) * jolt, c.y);
  if (tall) ctx.rotate(-Math.PI / 2);
  ctx.scale(k, k);
  drawBomb(ctx, s, t);
  ctx.restore();
}

/** The bomb, drawn about (0, 0) in a 220 × 124 box. */
function drawBomb(ctx: CanvasRenderingContext2D, s: BombState, t: number) {
  // Three sticks of dynamite.
  for (const y of [-30, 0, 30]) {
    const g = ctx.createLinearGradient(0, y - 14, 0, y + 14);
    g.addColorStop(0, "#e8453c");
    g.addColorStop(0.35, "#c62828");
    g.addColorStop(1, "#6d0f0f");
    ctx.fillStyle = g;
    roundRect(ctx, -100, y - 14, 200, 28, 6);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(-96, y - 10, 192, 3);
    // End caps with a fuse stub.
    for (const ex of [-100, 100]) {
      ctx.beginPath();
      ctx.ellipse(ex, y, 4, 13, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#8a1a1a";
      ctx.fill();
    }
  }
  // Tape.
  for (const x of [-72, 72]) {
    ctx.fillStyle = "#2b2b33";
    ctx.fillRect(x - 7, -47, 14, 94);
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(x - 7, -47, 3, 94);
  }

  // Timer box.
  ctx.fillStyle = "#1c1e26";
  roundRect(ctx, -50, -40, 100, 80, 9);
  ctx.fill();
  ctx.strokeStyle = "#3a3d4c";
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const [sx, sy] of [[-43, -33], [43, -33], [-43, 33], [43, 33]]) {
    ctx.beginPath();
    ctx.arc(sx, sy, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = "#5a5e70";
    ctx.fill();
  }

  // Wires: one per player, from the box out to the dynamite.
  const n = s.players.length;
  s.players.forEach((p, i) => {
    const x0 = -30 + (60 / Math.max(1, n - 1)) * i;
    const side = i % 2 === 0 ? -1 : 1;
    const x1 = side * (88 - (i >> 1) * 22);
    const y1 = side < 0 ? -44 : 44;
    const y0 = side < 0 ? -40 : 40;
    const cy = side < 0 ? -66 : 66;
    const path = (u0: number, u1: number) => {
      ctx.beginPath();
      for (let k = 0; k <= 16; k++) {
        const u = u0 + ((u1 - u0) * k) / 16;
        const x = (1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * ((x0 + x1) / 2) + u * u * x1;
        const y = (1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * cy + u * u * y1;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    };
    ctx.lineCap = "round";
    ctx.lineWidth = 5;
    ctx.strokeStyle = p.color;
    if (s.cut[i]) {
      // Snipped in the middle, copper showing.
      path(0, 0.42);
      ctx.stroke();
      path(0.58, 1);
      ctx.stroke();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#e6a15a";
      path(0.4, 0.44);
      ctx.stroke();
      path(0.56, 0.6);
      ctx.stroke();
    } else {
      path(0, 1);
      ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      path(0.05, 0.95);
      ctx.stroke();
    }
    ctx.lineCap = "butt";
  });

  // Display.
  ctx.fillStyle = s.phase === "defused" ? "#04140a" : "#170404";
  roundRect(ctx, -40, -30, 80, 34, 5);
  ctx.fill();
  const secs = Math.ceil(s.time);
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const urgent = s.phase === "play" && secs <= 10;
  const blinkOff = urgent && Math.sin(t * 14) < -0.3;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 26px ${MONO}`;
  // Faint unlit segments behind the digits.
  ctx.fillStyle = s.phase === "defused" ? "rgba(125,255,168,0.08)" : "rgba(255,59,59,0.1)";
  ctx.fillText("8:88", 0, -12);
  if (!blinkOff) {
    ctx.save();
    ctx.shadowColor = s.phase === "defused" ? "#7dffa8" : "#ff3b3b";
    ctx.shadowBlur = 10;
    ctx.fillStyle = s.phase === "defused" ? "#7dffa8" : "#ff4040";
    ctx.fillText(s.phase === "defused" ? "SAFE" : clock, 0, -12);
    ctx.restore();
  }

  // Strike lamps.
  for (let k = 0; k < MAX_STRIKES; k++) {
    const x = -20 + k * 20;
    ctx.beginPath();
    ctx.arc(x, 21, 6, 0, Math.PI * 2);
    const on = k < s.strikes;
    ctx.fillStyle = on ? "#ff3b3b" : "#2c2f3a";
    if (on) {
      ctx.save();
      ctx.shadowColor = "#ff3b3b";
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.restore();
    } else ctx.fill();
    ctx.strokeStyle = "#0d0e13";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Armed light, blinking with the seconds.
  const blink = s.phase === "play" ? (s.time % 1) > 0.75 : s.phase === "defused";
  ctx.beginPath();
  ctx.arc(40, 21, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = s.phase === "defused" ? "#7dffa8" : blink ? "#ffdf5a" : "#4a4320";
  ctx.fill();
}

function drawScorch(ctx: CanvasRenderingContext2D, L: Layout) {
  const c = centre(L.bombArt);
  const r = Math.min(L.bombArt.w, L.bombArt.h) * 0.6;
  const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
  g.addColorStop(0, "rgba(0,0,0,0.9)");
  g.addColorStop(0.6, "rgba(30,20,15,0.6)");
  g.addColorStop(1, "rgba(30,20,15,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
  ctx.fill();
}

/* ------------------------------------------------------------------ */
/* Endings                                                             */

function drawExplosion(ctx: CanvasRenderingContext2D, s: BombState, L: Layout) {
  const t = s.phaseT;
  const c = centre(L.bombArt);
  const big = Math.hypot(L.w, L.h);
  // Debris.
  for (let k = 0; k < 36; k++) {
    const a = rand(k) * Math.PI * 2;
    const v = (0.25 + rand(k + 50) * 0.75) * big * 0.7;
    const d = v * (1 - Math.exp(-t * 3));
    const x = c.x + Math.cos(a) * d;
    const y = c.y + Math.sin(a) * d;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * (3 + rand(k + 9) * 8));
    ctx.fillStyle = k % 3 === 0 ? "#c62828" : k % 3 === 1 ? "#2b2b33" : "#ffb03b";
    ctx.globalAlpha = Math.max(0, 1 - t / 2.2);
    ctx.fillRect(-4, -2, 8 + rand(k + 3) * 6, 4);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  // Fireball.
  const grow = 1 - Math.exp(-t * 4);
  const fade = Math.max(0, 1 - t / 1.8);
  const r = big * 0.55 * grow;
  if (fade > 0) {
    const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r + 1);
    g.addColorStop(0, `rgba(255,250,210,${fade})`);
    g.addColorStop(0.3, `rgba(255,190,60,${fade})`);
    g.addColorStop(0.65, `rgba(230,70,20,${fade * 0.85})`);
    g.addColorStop(1, "rgba(120,20,10,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r + 1, 0, Math.PI * 2);
    ctx.fill();
  }
  // Smoke rolling out.
  for (let k = 0; k < 14; k++) {
    const a = rand(k + 200) * Math.PI * 2;
    const d = big * 0.3 * grow * (0.4 + rand(k + 300) * 0.8);
    const rr = big * (0.08 + rand(k + 400) * 0.08) * (0.5 + t);
    const sx = c.x + Math.cos(a) * d;
    const sy = c.y + Math.sin(a) * d;
    const alpha = Math.min(0.55, t * 0.8) * Math.max(0, 1 - t / 2.6);
    const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, rr);
    sg.addColorStop(0, `rgba(40,36,40,${alpha})`);
    sg.addColorStop(1, "rgba(40,36,40,0)");
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(sx, sy, rr, 0, Math.PI * 2);
    ctx.fill();
  }
  // White flash.
  const flash = Math.max(0, 1 - t * 4);
  if (flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${flash})`;
    ctx.fillRect(-20, -20, L.w + 40, L.h + 40);
  }
}

function drawCelebration(ctx: CanvasRenderingContext2D, s: BombState, L: Layout) {
  const t = s.phaseT;
  const c = centre(L.bombArt);
  // Green rings rolling out from the bomb.
  for (let k = 0; k < 3; k++) {
    const u = (t * 0.9 - k * 0.25) % 1;
    if (u < 0) continue;
    ctx.beginPath();
    ctx.arc(c.x, c.y, u * Math.hypot(L.w, L.h) * 0.45, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(125,255,168,${(1 - u) * 0.6})`;
    ctx.lineWidth = 6 * (1 - u) + 1;
    ctx.stroke();
  }
  // Confetti in the team's colours.
  for (let k = 0; k < 70; k++) {
    const a = rand(k) * Math.PI * 2;
    const v = (0.3 + rand(k + 70) * 0.7) * Math.hypot(L.w, L.h) * 0.5;
    const x = c.x + Math.cos(a) * v * (1 - Math.exp(-t * 3)) + Math.sin(t * 3 + k) * 6;
    const y = c.y + Math.sin(a) * v * (1 - Math.exp(-t * 3)) + t * t * 40;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * 6 + k);
    ctx.fillStyle = s.players[k % s.players.length].color;
    ctx.globalAlpha = Math.max(0, 1 - t / 2.6);
    ctx.fillRect(-4, -2, 8, 4);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */

/** A chunky number box with a bevel. */
function drawTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  label: string,
  fill: string,
  ink: string,
  textScale = 1,
  lifted = false,
  ring?: string,
) {
  const r = size * 0.2;
  if (lifted) {
    roundRect(ctx, x + size * 0.04, y + size * 0.1, size, size, r);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fill();
  }
  // Bottom edge (depth).
  roundRect(ctx, x, y + size * 0.06, size, size * 0.94, r);
  ctx.fillStyle = fill === TILE ? TILE_EDGE : shade(fill, -0.35);
  ctx.fill();
  roundRect(ctx, x, y, size, size * 0.92, r);
  const g = ctx.createLinearGradient(0, y, 0, y + size);
  g.addColorStop(0, shade(fill, 0.18));
  g.addColorStop(1, fill);
  ctx.fillStyle = g;
  ctx.fill();
  if (ring) {
    ctx.lineWidth = Math.max(2, size * 0.06);
    ctx.strokeStyle = ring;
    ctx.stroke();
  }
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const fs = size * (label.length > 2 ? 0.36 : label.length > 1 ? 0.48 : 0.56) * Math.min(1.25, textScale);
  ctx.font = `800 ${fs}px ${FONT}`;
  ctx.fillText(label, x + size / 2, y + size * 0.48);
}

function ghostTile(ctx: CanvasRenderingContext2D, r: Rect, label?: string) {
  roundRect(ctx, r.x, r.y, r.w, r.h, r.w * 0.2);
  ctx.fillStyle = "rgba(255,255,255,0.04)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (label) {
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `800 ${r.w * 0.45}px ${FONT}`;
    ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2);
  }
}

function chevron(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2.5, w * 0.28);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x - w, y + w * 0.6);
  ctx.lineTo(x, y);
  ctx.lineTo(x + w, y + w * 0.6);
  ctx.stroke();
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

/** Deterministic 0..1 noise for particles. */
function rand(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function hexAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  const alpha = Math.max(0, Math.min(1, a));
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** Lighten (amt > 0) or darken (amt < 0) a #rrggbb colour. */
function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
