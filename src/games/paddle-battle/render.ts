import {
  cornerRects,
  ownerOf,
  paddleInset,
  paddleRect,
  type Ball,
  type GameState,
  type Player,
  type PowerUpItem,
  type Rect,
  type Side,
  SIDES,
  unit,
} from "./engine";
import { drawPowerUpToken, POWERUPS } from "./powerups";

const BG = "#0b0b1a";
const WALL = "#2a2a4a";
const CORNER = "#16162c";
const BALL = "#f8f8ff";

/** Rotation that makes text upright for the player sitting at `side`. */
const FACING: Record<Side, number> = {
  bottom: 0,
  top: Math.PI,
  left: Math.PI / 2,
  right: -Math.PI / 2,
};

/**
 * Draw the whole screen: touch-room tints outside the arena (3–4 players),
 * then the arena itself at `view`.
 */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  s: GameState,
  view: Rect,
  screenW: number,
  screenH: number,
  time: number,
) {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, screenW, screenH);
  const room: Record<Side, Rect> = {
    top: { x: 0, y: 0, w: screenW, h: view.y },
    bottom: { x: 0, y: view.y + view.h, w: screenW, h: screenH - view.y - view.h },
    left: { x: 0, y: view.y, w: view.x, h: view.h },
    right: { x: view.x + view.w, y: view.y, w: screenW - view.x - view.w, h: view.h },
  };
  for (const side of SIDES) {
    const r = room[side];
    if (r.w <= 0 || r.h <= 0) continue;
    const owner = ownerOf(s, side);
    if (!owner) continue;
    ctx.fillStyle = hexAlpha(owner.color, 0.07 + owner.flash * 0.25);
    ctx.fillRect(r.x, r.y, r.w, r.h);
  }
  ctx.save();
  ctx.translate(view.x, view.y);
  draw(ctx, s, time);
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: GameState, time: number) {
  const u = unit(s);
  ctx.save();
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, s.w, s.h);

  if (s.shake > 0) {
    const m = s.shake * u * 0.015;
    ctx.translate((Math.random() * 2 - 1) * m, (Math.random() * 2 - 1) * m);
  }

  drawBackdrop(ctx, s, u, time);
  drawCentre(ctx, s, u, time);

  for (const side of SIDES) {
    const owner = ownerOf(s, side);
    if (owner) drawEdgeGlow(ctx, s, owner, u);
    else drawWall(ctx, s, side, u);
  }

  for (const r of cornerRects(s)) {
    ctx.fillStyle = CORNER;
    roundRect(ctx, r, u * 0.02);
    ctx.fill();
  }

  for (const p of s.players) {
    drawLives(ctx, s, p, u);
    if (!p.alive) continue;
    if (p.effects.shield > 0) drawShield(ctx, s, p, u, time);
    drawPaddle(ctx, s, p, u, time);
  }

  drawFrameLines(ctx, s, u, time);

  for (const it of s.items) drawItem(ctx, it, time);
  for (const b of s.balls) drawBall(ctx, s, b, u);
  if (s.phase === "countdown") drawServe(ctx, s, u, time);
  drawBursts(ctx, s, u);
  drawToasts(ctx, s, u);

  if (s.phase === "countdown" && s.firstServe) {
    const n = Math.ceil(s.countdown);
    const frac = s.countdown - Math.floor(s.countdown);
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.65 * frac;
    ctx.fillStyle = "#f1f1f7";
    ctx.font = `800 ${u * 0.2}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(n), s.w / 2, s.h / 2 + u * 0.26);
    ctx.save();
    ctx.translate(s.w / 2, s.h / 2 - u * 0.26);
    ctx.rotate(Math.PI); // the player across the table reads it too
    ctx.fillText(String(n), 0, 0);
    ctx.restore();
    ctx.restore();
  }

  ctx.restore();
}

/** Arcade floor: soft centre light, a faint grid, drifting specks, vignette. */
function drawBackdrop(ctx: CanvasRenderingContext2D, s: GameState, u: number, time: number) {
  const cx = s.w / 2;
  const cy = s.h / 2;
  const far = Math.hypot(cx, cy);
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, far);
  glow.addColorStop(0, "#1c1c3e");
  glow.addColorStop(0.55, "#111127");
  glow.addColorStop(1, "#07070f");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, s.w, s.h);

  // Grid, centred so it looks the same from every seat.
  const step = u * 0.09;
  ctx.strokeStyle = "rgba(120,130,255,0.06)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = cx % step; x < s.w; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, s.h);
  }
  for (let y = cy % step; y < s.h; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(s.w, y);
  }
  ctx.stroke();
  // Brighter dots where grid lines cross.
  ctx.fillStyle = "rgba(150,160,255,0.12)";
  for (let x = cx % step; x < s.w; x += step) {
    for (let y = cy % step; y < s.h; y += step) ctx.fillRect(x - 1, y - 1, 2, 2);
  }

  // Slowly drifting specks of light.
  for (let i = 0; i < 26; i++) {
    const sx = rand(i * 3.1);
    const sy = rand(i * 7.7);
    const sp = 0.004 + rand(i * 1.3) * 0.008;
    const x = (sx * s.w + time * sp * u * 0.02) % s.w;
    const y = (sy * s.h + Math.sin(time * 0.0006 + i) * u * 0.03 + s.h) % s.h;
    const tw = 0.5 + 0.5 * Math.sin(time * 0.003 + i * 2.1);
    ctx.fillStyle = `rgba(190,200,255,${0.08 + tw * 0.18})`;
    ctx.beginPath();
    ctx.arc(x, y, u * (0.003 + rand(i * 5.3) * 0.004), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Glowing emblem in the middle, with a slowly turning dashed ring. */
function drawCentre(ctx: CanvasRenderingContext2D, s: GameState, u: number, time: number) {
  const cx = s.w / 2;
  const cy = s.h / 2;
  ctx.save();
  const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, u * 0.24);
  halo.addColorStop(0, "rgba(130,120,255,0.12)");
  halo.addColorStop(1, "rgba(130,120,255,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, u * 0.24, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255,0.09)";
  ctx.lineWidth = u * 0.006;
  ctx.beginPath();
  ctx.arc(cx, cy, u * 0.16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(170,160,255,0.22)";
  ctx.lineWidth = u * 0.004;
  ctx.setLineDash([u * 0.03, u * 0.02]);
  ctx.lineDashOffset = -time * 0.01 * u * 0.01;
  ctx.beginPath();
  ctx.arc(cx, cy, u * 0.185, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.beginPath();
  ctx.arc(cx, cy, u * 0.05, 0, Math.PI * 2);
  ctx.stroke();
  // Cross-hair ticks
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + Math.PI / 4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * u * 0.08, cy + Math.sin(a) * u * 0.08);
    ctx.lineTo(cx + Math.cos(a) * u * 0.12, cy + Math.sin(a) * u * 0.12);
    ctx.stroke();
  }
  ctx.restore();
}

/** Neon outline round the arena with bracket corners. */
function drawFrameLines(ctx: CanvasRenderingContext2D, s: GameState, u: number, time: number) {
  const inset = u * 0.006;
  ctx.save();
  ctx.strokeStyle = "rgba(150,140,255,0.18)";
  ctx.lineWidth = u * 0.004;
  ctx.strokeRect(inset, inset, s.w - inset * 2, s.h - inset * 2);
  const L = u * 0.07;
  const pulse = 0.55 + 0.25 * Math.sin(time * 0.003);
  ctx.strokeStyle = `rgba(200,190,255,${pulse})`;
  ctx.lineWidth = u * 0.008;
  ctx.lineCap = "round";
  ctx.shadowColor = "#8f7dff";
  ctx.shadowBlur = u * 0.025;
  const c = inset * 2;
  for (const [x, y, dx, dy] of [
    [c, c, 1, 1],
    [s.w - c, c, -1, 1],
    [c, s.h - c, 1, -1],
    [s.w - c, s.h - c, -1, -1],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x + dx * L, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + dy * L);
    ctx.stroke();
  }
  ctx.restore();
}

/** Cheap deterministic 0–1 noise. */
function rand(n: number) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function edgeStrip(s: GameState, side: Side, depth: number): Rect {
  switch (side) {
    case "bottom":
      return { x: 0, y: s.h - depth, w: s.w, h: depth };
    case "top":
      return { x: 0, y: 0, w: s.w, h: depth };
    case "left":
      return { x: 0, y: 0, w: depth, h: s.h };
    case "right":
      return { x: s.w - depth, y: 0, w: depth, h: s.h };
  }
}

function drawEdgeGlow(
  ctx: CanvasRenderingContext2D,
  s: GameState,
  p: Player,
  u: number,
) {
  const depth = u * 0.22;
  const r = edgeStrip(s, p.side, depth);
  const [x0, y0, x1, y1] =
    p.side === "bottom"
      ? [0, s.h, 0, s.h - depth]
      : p.side === "top"
        ? [0, 0, 0, depth]
        : p.side === "left"
          ? [0, 0, depth, 0]
          : [s.w, 0, s.w - depth, 0];
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, hexAlpha(p.color, 0.22 + p.flash * 0.6));
  g.addColorStop(1, hexAlpha(p.color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  // The goal line itself: a thin bright strip with a soft glow.
  const line = edgeStrip(s, p.side, u * 0.006);
  ctx.save();
  ctx.shadowColor = p.color;
  ctx.shadowBlur = u * 0.03;
  ctx.fillStyle = hexAlpha(p.color, 0.55 + p.flash * 0.45);
  ctx.fillRect(line.x, line.y, line.w, line.h);
  ctx.restore();
}

function drawWall(
  ctx: CanvasRenderingContext2D,
  s: GameState,
  side: Side,
  u: number,
) {
  const out = s.players.find((p) => p.side === side);
  const r = edgeStrip(s, side, u * 0.014);
  ctx.fillStyle = out ? hexAlpha(out.color, 0.35) : WALL;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  if (out && out.flash > 0) {
    const g = edgeStrip(s, side, u * 0.22);
    ctx.fillStyle = hexAlpha(out.color, out.flash * 0.5);
    ctx.fillRect(g.x, g.y, g.w, g.h);
  }
}

function drawLives(
  ctx: CanvasRenderingContext2D,
  s: GameState,
  p: Player,
  u: number,
) {
  // Extra-life power-ups can push lives above the starting count.
  const total = Math.max(s.config.lives, p.lives);
  const gap = u * 0.04;
  const rad = u * 0.011;
  const inset = paddleInset(s) * 0.45;
  const span = (total - 1) * gap;
  const horizontal = p.side === "bottom" || p.side === "top";
  const mid = horizontal ? s.w / 2 : s.h / 2;
  ctx.save();
  ctx.lineWidth = u * 0.004;
  for (let i = 0; i < total; i++) {
    const a = mid - span / 2 + i * gap;
    const [x, y] =
      p.side === "bottom"
        ? [a, s.h - inset]
        : p.side === "top"
          ? [a, inset]
          : p.side === "left"
            ? [inset, a]
            : [s.w - inset, a];
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    if (i < p.lives) {
      ctx.fillStyle = p.color;
      ctx.fill();
    } else {
      ctx.strokeStyle = hexAlpha(p.color, 0.35);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Glowing barrier along the very edge, behind the paddle. */
function drawShield(
  ctx: CanvasRenderingContext2D,
  s: GameState,
  p: Player,
  u: number,
  time: number,
) {
  const color = POWERUPS.shield.color;
  const r = edgeStrip(s, p.side, u * 0.012);
  // Blink in the last 2 seconds so players know it is running out.
  const fading = p.effects.shield < 2 && Math.floor(time / 120) % 2 === 0;
  ctx.save();
  ctx.globalAlpha = fading ? 0.35 : 1;
  ctx.shadowColor = color;
  ctx.shadowBlur = u * 0.04;
  ctx.fillStyle = color;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.restore();
}

function drawPaddle(
  ctx: CanvasRenderingContext2D,
  s: GameState,
  p: Player,
  u: number,
  time: number,
) {
  const r = paddleRect(s, p);
  const radius = Math.min(r.w, r.h) / 2;
  const iced = p.effects.ice > 0;
  const horizontal = r.w >= r.h;
  ctx.save();
  ctx.shadowColor = iced ? POWERUPS.ice.color : p.color;
  ctx.shadowBlur = u * 0.05;
  // Glossy body: lit on one side, shaded on the other.
  const g = horizontal
    ? ctx.createLinearGradient(0, r.y, 0, r.y + r.h)
    : ctx.createLinearGradient(r.x, 0, r.x + r.w, 0);
  g.addColorStop(0, mix(p.color, "#ffffff", 0.45));
  g.addColorStop(0.45, p.color);
  g.addColorStop(1, mix(p.color, "#000000", 0.35));
  ctx.fillStyle = g;
  roundRect(ctx, r, radius);
  ctx.fill();
  ctx.shadowBlur = 0;
  // Darker end caps
  ctx.fillStyle = mix(p.color, "#000000", 0.3);
  const cap = Math.min(Math.max(r.w, r.h) * 0.12, radius * 2.2);
  ctx.save();
  roundRect(ctx, r, radius);
  ctx.clip();
  if (horizontal) {
    ctx.fillRect(r.x, r.y, cap, r.h);
    ctx.fillRect(r.x + r.w - cap, r.y, cap, r.h);
  } else {
    ctx.fillRect(r.x, r.y, r.w, cap);
    ctx.fillRect(r.x, r.y + r.h - cap, r.w, cap);
  }
  ctx.restore();
  // Light strip running along it
  ctx.strokeStyle = "rgba(255,255,255,0.65)";
  ctx.lineWidth = Math.max(1, Math.min(r.w, r.h) * 0.18);
  ctx.lineCap = "round";
  ctx.beginPath();
  if (horizontal) {
    ctx.moveTo(r.x + cap + radius * 0.4, r.y + r.h * 0.32);
    ctx.lineTo(r.x + r.w - cap - radius * 0.4, r.y + r.h * 0.32);
  } else {
    ctx.moveTo(r.x + r.w * 0.32, r.y + cap + radius * 0.4);
    ctx.lineTo(r.x + r.w * 0.32, r.y + r.h - cap - radius * 0.4);
  }
  ctx.stroke();
  if (iced) {
    // Frosted over: pale overlay with a shimmering outline.
    ctx.shadowBlur = 0;
    ctx.fillStyle = hexAlpha(POWERUPS.ice.color, 0.55);
    roundRect(ctx, r, radius);
    ctx.fill();
    ctx.strokeStyle = hexAlpha("#ffffff", 0.6 + 0.4 * Math.sin(time * 0.01));
    ctx.lineWidth = u * 0.005;
    ctx.stroke();
  }
  ctx.restore();
}

function drawItem(
  ctx: CanvasRenderingContext2D,
  it: PowerUpItem,
  time: number,
) {
  const popIn = Math.min(1, it.age / 0.25);
  const left = it.life - it.age;
  // Blink while about to vanish.
  if (left < 2 && Math.floor(time / 110) % 2 === 0) return;
  const bob = 1 + 0.06 * Math.sin(time * 0.005 + it.x);
  drawPowerUpToken(ctx, it.kind, it.x, it.y, it.r * popIn * bob);
}

/** Balls glow in the colour of whoever hit them last. */
function drawBall(ctx: CanvasRenderingContext2D, s: GameState, b: Ball, u: number) {
  const owner = b.lastHitter === null ? null : s.players[b.lastHitter];
  const tint = owner?.color ?? "#ffffff";
  ctx.save();
  b.trail.forEach((t, i) => {
    const k = (i + 1) / b.trail.length;
    ctx.globalAlpha = k * 0.3;
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.arc(t.x, t.y, b.r * (0.4 + 0.6 * k), 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  const halo = ctx.createRadialGradient(b.x, b.y, b.r * 0.5, b.x, b.y, b.r * 3);
  halo.addColorStop(0, hexAlpha(tint, 0.35));
  halo.addColorStop(1, hexAlpha(tint, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r * 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = tint;
  ctx.shadowBlur = u * 0.05;
  ctx.fillStyle = BALL;
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
  ctx.fill();
  if (owner) {
    ctx.shadowBlur = 0;
    ctx.strokeStyle = tint;
    ctx.lineWidth = b.r * 0.45;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r * 0.78, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Specular glint
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath();
  ctx.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Pulsing ball in the centre plus an arrow towards who receives the serve. */
function drawServe(
  ctx: CanvasRenderingContext2D,
  s: GameState,
  u: number,
  time: number,
) {
  const to = s.players[s.servingTo];
  const dir: Record<Side, [number, number]> = {
    bottom: [0, 1],
    top: [0, -1],
    left: [-1, 0],
    right: [1, 0],
  };
  const [dx, dy] = dir[to.side];
  const d0 = u * 0.07;
  const d1 = u * 0.13;
  ctx.save();
  ctx.strokeStyle = hexAlpha(to.color, 0.8);
  ctx.lineWidth = u * 0.012;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const cx = s.w / 2 + dx * d1;
  const cy = s.h / 2 + dy * d1;
  const bx = s.w / 2 + dx * d0;
  const by = s.h / 2 + dy * d0;
  const w = u * 0.04;
  ctx.beginPath();
  ctx.moveTo(bx - dy * w, by + dx * w);
  ctx.lineTo(cx, cy);
  ctx.lineTo(bx + dy * w, by - dx * w);
  ctx.stroke();

  const r = u * 0.028 * (1 + 0.15 * Math.sin(time * 0.012));
  ctx.shadowColor = "#ffffff";
  ctx.shadowBlur = u * 0.04;
  ctx.fillStyle = BALL;
  ctx.beginPath();
  ctx.arc(s.w / 2, s.h / 2, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBursts(ctx: CanvasRenderingContext2D, s: GameState, u: number) {
  ctx.save();
  for (const b of s.bursts) {
    const k = b.age / 0.5;
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = b.color;
    ctx.lineWidth = u * 0.012 * (1 - k) + 1;
    ctx.beginPath();
    ctx.arc(b.x, b.y, u * (0.05 + 0.18 * k), 0, Math.PI * 2);
    ctx.stroke();
    // Spark rays flying out
    ctx.lineWidth = u * 0.006 * (1 - k) + 0.5;
    ctx.lineCap = "round";
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + b.x;
      const r0 = u * (0.03 + 0.2 * k);
      const r1 = r0 + u * 0.04 * (1 - k);
      ctx.beginPath();
      ctx.moveTo(b.x + Math.cos(a) * r0, b.y + Math.sin(a) * r0);
      ctx.lineTo(b.x + Math.cos(a) * r1, b.y + Math.sin(a) * r1);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Power-up names pop up in front of the player who got them, facing them. */
function drawToasts(ctx: CanvasRenderingContext2D, s: GameState, u: number) {
  for (const t of s.toasts) {
    const p = s.players[t.player];
    const k = t.age / 1.6;
    const fromEdge = u * (0.26 + 0.05 * k);
    const [x, y] =
      p.side === "bottom"
        ? [s.w / 2, s.h - fromEdge]
        : p.side === "top"
          ? [s.w / 2, fromEdge]
          : p.side === "left"
            ? [fromEdge, s.h / 2]
            : [s.w - fromEdge, s.h / 2];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(FACING[p.side]);
    const pop = Math.min(1, t.age / 0.12);
    ctx.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
    ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
    ctx.font = `800 ${u * 0.07}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = u * 0.016;
    ctx.strokeStyle = BG;
    ctx.strokeText(t.text, 0, 0);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, 0, 0);
    ctx.restore();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, r: Rect, radius: number) {
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, radius);
}

/** Blend two #rrggbb colours. */
function mix(a: string, b: string, t: number): string {
  const na = parseInt(a.slice(1), 16);
  const nb = parseInt(b.slice(1), 16);
  const c = (sh: number) => Math.round(((na >> sh) & 255) * (1 - t) + ((nb >> sh) & 255) * t);
  return `rgb(${c(16)},${c(8)},${c(0)})`;
}

function hexAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  const alpha = Math.max(0, Math.min(1, a));
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
