import {
  field,
  goalMouth,
  playerRadius,
  posts,
  postRadius,
  TEAMS,
  type MatchState,
} from "./engine";

const BG = "#0b0b1a";
const GRASS = ["#14562b", "#176131"];
const LINE = "rgba(255,255,255,0.75)";

export function drawMatch(ctx: CanvasRenderingContext2D, s: MatchState, now: number) {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, s.w, s.h);
  drawPitch(ctx, s);
  drawGoals(ctx, s);
  drawPlayers(ctx, s);
  drawBall(ctx, s);
  drawConfetti(ctx, s);
  drawScores(ctx, s);
  drawBanner(ctx, s, now);
}

function drawPitch(ctx: CanvasRenderingContext2D, s: MatchState) {
  const f = field(s);
  const g = goalMouth(s);
  // Mowing stripes
  const stripes = 10;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = GRASS[i % 2];
    ctx.fillRect(f.x, f.y + (f.h / stripes) * i, f.w, f.h / stripes + 1);
  }
  ctx.save();
  ctx.strokeStyle = LINE;
  ctx.fillStyle = LINE;
  ctx.lineWidth = Math.max(1.5, s.w * 0.006);
  ctx.strokeRect(f.x, f.y, f.w, f.h);
  // Halfway line, centre circle and spot
  ctx.beginPath();
  ctx.moveTo(f.x, s.h / 2);
  ctx.lineTo(f.x + f.w, s.h / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(s.w / 2, s.h / 2, f.w * 0.17, 0, Math.PI * 2);
  ctx.stroke();
  dot(ctx, s.w / 2, s.h / 2, s.w * 0.01);
  // Penalty areas, goal areas, spots and arcs at both ends
  const boxW = f.w * 0.62;
  const boxH = f.h * 0.15;
  const smallW = (g.right - g.left) * 1.5;
  const smallH = f.h * 0.055;
  for (const end of [-1, 1]) {
    const lineY = end === -1 ? f.y : f.y + f.h;
    const into = -end; // direction into the pitch
    ctx.strokeRect(s.w / 2 - boxW / 2, Math.min(lineY, lineY + into * boxH), boxW, boxH);
    ctx.strokeRect(s.w / 2 - smallW / 2, Math.min(lineY, lineY + into * smallH), smallW, smallH);
    const spotY = lineY + into * boxH * 0.72;
    dot(ctx, s.w / 2, spotY, s.w * 0.008);
    ctx.beginPath();
    const r = f.w * 0.17;
    const a = Math.acos((boxH * 0.28) / r);
    if (end === -1) ctx.arc(s.w / 2, spotY, r, Math.PI / 2 - a, Math.PI / 2 + a);
    else ctx.arc(s.w / 2, spotY, r, -Math.PI / 2 - a, -Math.PI / 2 + a);
    ctx.stroke();
  }
  // Corner arcs
  const cr = s.w * 0.03;
  for (const [cx, cy, a0] of [
    [f.x, f.y, 0],
    [f.x + f.w, f.y, Math.PI / 2],
    [f.x + f.w, f.y + f.h, Math.PI],
    [f.x, f.y + f.h, (3 * Math.PI) / 2],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, cr, a0, a0 + Math.PI / 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGoals(ctx: CanvasRenderingContext2D, s: MatchState) {
  const g = goalMouth(s);
  const w = g.right - g.left;
  ctx.save();
  for (const [end, team] of [
    [-1, 1],
    [1, 0],
  ] as const) {
    // Net, shaking after a goal
    const shake = s.netShake[team] * Math.sin(s.time * 60) * s.w * 0.006;
    const y0 = end === -1 ? 0 : g.bottom;
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fillRect(g.left, y0, w, g.depth);
    ctx.strokeStyle = "rgba(255,255,255,0.25)";
    ctx.lineWidth = 1;
    const cell = s.w * 0.025;
    ctx.beginPath();
    for (let x = g.left; x <= g.right + 0.5; x += cell) {
      ctx.moveTo(x + shake, y0);
      ctx.lineTo(x - shake, y0 + g.depth);
    }
    for (let y = y0; y <= y0 + g.depth + 0.5; y += cell) {
      ctx.moveTo(g.left, y + shake);
      ctx.lineTo(g.right, y + shake);
    }
    ctx.stroke();
    // Frame in the defending team's colour
    ctx.strokeStyle = TEAMS[team].color;
    ctx.lineWidth = Math.max(2, s.w * 0.008);
    ctx.beginPath();
    if (end === -1) {
      ctx.moveTo(g.left, g.top);
      ctx.lineTo(g.left, 1);
      ctx.lineTo(g.right, 1);
      ctx.lineTo(g.right, g.top);
    } else {
      ctx.moveTo(g.left, g.bottom);
      ctx.lineTo(g.left, s.h - 1);
      ctx.lineTo(g.right, s.h - 1);
      ctx.lineTo(g.right, g.bottom);
    }
    ctx.stroke();
  }
  ctx.fillStyle = "#ffffff";
  for (const p of posts(s)) dot(ctx, p.x, p.y, postRadius(s));
  ctx.restore();
}

function drawPlayers(ctx: CanvasRenderingContext2D, s: MatchState) {
  const r = playerRadius(s);
  // Where each steered player is heading (when it isn't there yet).
  for (const p of s.players) {
    if (p.holder === null) continue;
    const d = Math.hypot(p.tx - p.x, p.ty - p.y);
    if (d < r * 1.5) continue;
    const color = TEAMS[p.team].color;
    ctx.save();
    ctx.strokeStyle = hexAlpha(color, 0.5);
    ctx.lineWidth = Math.max(1.5, s.w * 0.005);
    ctx.setLineDash([s.w * 0.015, s.w * 0.015]);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.tx, p.ty);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(p.tx, p.ty, r * 0.6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  for (const p of s.players) {
    const color = TEAMS[p.team].color;
    ctx.save();
    // Shadow
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath();
    ctx.ellipse(p.x + r * 0.2, p.y + r * 0.3, r, r * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(p.x, p.y);
    if (p.holder !== null) {
      // Being steered: glowing ring.
      ctx.shadowColor = color;
      ctx.shadowBlur = r * 0.9;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(2, r * 0.12);
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    if (p.pulse > 0) {
      ctx.globalAlpha = p.pulse;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r * (1.2 + 0.7 * (1 - p.pulse)), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Top-down footballer: shoulders, head and two boots, turned to face
    // where they run.
    ctx.save();
    ctx.rotate(p.facing + Math.PI / 2);
    ctx.fillStyle = "#111118";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * r * 0.38, -r * 0.62, r * 0.2, r * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.stroke();
    ctx.fillStyle = "#2a1d14";
    ctx.beginPath();
    ctx.arc(0, -r * 0.05, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }
}

function drawBall(ctx: CanvasRenderingContext2D, s: MatchState) {
  const b = s.ball;
  const kickoffDim = s.phase === "kickoff";
  ctx.save();
  // Shadow
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(b.x + b.r * 0.25, b.y + b.r * 0.35, b.r, b.r * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = kickoffDim ? 0.6 : 1;
  ctx.translate(b.x, b.y);
  ctx.fillStyle = "#f8f8f8";
  ctx.beginPath();
  ctx.arc(0, 0, b.r, 0, Math.PI * 2);
  ctx.fill();
  // Patches, rotating as it rolls
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, b.r, 0, Math.PI * 2);
  ctx.clip();
  ctx.rotate(b.roll);
  ctx.fillStyle = "#1b1b26";
  pentagon(ctx, 0, 0, b.r * 0.38, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5 - Math.PI / 2;
    pentagon(ctx, Math.cos(a) * b.r * 0.95, Math.sin(a) * b.r * 0.95, b.r * 0.3, a + Math.PI / 2);
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, b.r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function pentagon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number) {
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = rot + (i * 2 * Math.PI) / 5 - Math.PI / 2;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
}

function drawConfetti(ctx: CanvasRenderingContext2D, s: MatchState) {
  const size = s.w * 0.012;
  for (const c of s.confetti) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - c.age / 1.6);
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.fillRect(-size, -size / 2, size * 2, size);
    ctx.restore();
  }
}

/** Each player sees the score by their own goal, upright for them: "mine : theirs". */
function drawScores(ctx: CanvasRenderingContext2D, s: MatchState) {
  const g = goalMouth(s);
  for (const team of [0, 1]) {
    ctx.save();
    if (team === 1) {
      ctx.translate(s.w, s.h);
      ctx.rotate(Math.PI);
    }
    const x = (g.right + s.w) / 2;
    const y = s.h - g.depth / 2;
    const fs = Math.min(g.depth * 0.8, s.w * 0.07);
    ctx.font = `900 ${fs}px system-ui, sans-serif`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    ctx.fillStyle = TEAMS[team].color;
    ctx.fillText(String(s.score[team]), x - fs * 0.35, y);
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.fillText(":", x, y);
    ctx.textAlign = "left";
    ctx.fillStyle = TEAMS[1 - team].color;
    ctx.fillText(String(s.score[1 - team]), x + fs * 0.35, y);
    ctx.restore();
  }
}

/** Kick-off countdown and GOAL! — shown upright for both players. */
function drawBanner(ctx: CanvasRenderingContext2D, s: MatchState, now: number) {
  let text: string | null = null;
  let color = "#ffffff";
  let size = s.w * 0.14;
  if (s.phase === "kickoff") {
    text = String(Math.max(1, Math.ceil((s.timer / 2.4) * 3)));
  } else if ((s.phase === "goal" || s.phase === "over") && s.scorer !== null) {
    text = "GOAL!";
    color = TEAMS[s.scorer].color;
    size = s.w * (0.16 + 0.01 * Math.sin(now * 0.02));
  }
  if (!text) return;
  ctx.save();
  ctx.font = `900 ${size}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = s.w * 0.02;
  ctx.strokeStyle = BG;
  for (const team of [0, 1]) {
    ctx.save();
    ctx.translate(s.w / 2, s.h / 2 + (team === 0 ? 1 : -1) * s.h * 0.13);
    if (team === 1) ctx.rotate(Math.PI);
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function hexAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
