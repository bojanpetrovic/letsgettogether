import {
  cueBall,
  groupOf,
  hudHeight,
  isStripe,
  JAWS,
  PLAYERS,
  POCKETS,
  predict,
  R,
  RAIL,
  remaining,
  headY,
  TABLE_L,
  TABLE_W,
  view,
  type Ball,
  type PoolState,
} from "./engine";

const BG = "#120d0a";

/** Standard pool ball colours (9–15 are the striped versions of 1–7). */
const BALL_COLORS: Record<number, string> = {
  1: "#f6c519",
  2: "#1f4fd1",
  3: "#e0262f",
  4: "#6b2fa8",
  5: "#f07a1a",
  6: "#14864a",
  7: "#8a1c24",
  8: "#141414",
};
const colorOf = (n: number) => BALL_COLORS[n > 8 ? n - 8 : n];

export function drawPool(ctx: CanvasRenderingContext2D, s: PoolState, now: number) {
  // Room: dark wood floor with a pool of light over the table.
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, s.w, s.h);
  const lamp = ctx.createRadialGradient(s.w / 2, s.h / 2, 0, s.w / 2, s.h / 2, s.h * 0.6);
  lamp.addColorStop(0, "rgba(255,220,160,0.12)");
  lamp.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = lamp;
  ctx.fillRect(0, 0, s.w, s.h);

  const v = view(s);
  ctx.save();
  ctx.translate(v.ox, v.oy);
  ctx.scale(v.k, v.k);
  drawTable(ctx, s);
  drawBalls(ctx, s, now);
  if (s.phase === "aim") drawAim(ctx, s, now);
  ctx.restore();

  drawHud(ctx, s, 0, now);
  drawHud(ctx, s, 1, now);
  drawMessage(ctx, s);
}

/* ------------------------------------------------------------------ */
/* Table (drawn in table units)                                        */
/* ------------------------------------------------------------------ */

function drawTable(ctx: CanvasRenderingContext2D, s: PoolState) {
  const rail = RAIL;
  // Shadow under the table
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.beginPath();
  ctx.roundRect(-rail + 0.02, -rail + 0.04, TABLE_W + rail * 2, TABLE_L + rail * 2, 0.06);
  ctx.fill();
  // Wooden rails
  const wood = ctx.createLinearGradient(-rail, 0, TABLE_W + rail, 0);
  wood.addColorStop(0, "#5a2f14");
  wood.addColorStop(0.5, "#7a4220");
  wood.addColorStop(1, "#4d2711");
  ctx.fillStyle = wood;
  ctx.beginPath();
  ctx.roundRect(-rail, -rail, TABLE_W + rail * 2, TABLE_L + rail * 2, 0.06);
  ctx.fill();
  // Wood grain
  ctx.strokeStyle = "rgba(0,0,0,0.12)";
  ctx.lineWidth = 0.004;
  for (let k = 0; k < 14; k++) {
    const off = (k / 14) * rail;
    ctx.beginPath();
    ctx.roundRect(-rail + off * 0.9, -rail + off * 0.9, TABLE_W + (rail - off * 0.9) * 2, TABLE_L + (rail - off * 0.9) * 2, 0.05);
    ctx.stroke();
  }
  // Diamonds (sights) on the rails
  ctx.fillStyle = "#f1e6c8";
  const dm = (x: number, y: number) => {
    ctx.beginPath();
    ctx.moveTo(x, y - 0.01);
    ctx.lineTo(x + 0.007, y);
    ctx.lineTo(x, y + 0.01);
    ctx.lineTo(x - 0.007, y);
    ctx.closePath();
    ctx.fill();
  };
  for (const k of [1, 2, 3]) {
    dm(k * 0.25, -rail / 2);
    dm(k * 0.25, TABLE_L + rail / 2);
  }
  for (const k of [1, 2, 3, 5, 6, 7]) {
    dm(-rail / 2, k * 0.25);
    dm(TABLE_W + rail / 2, k * 0.25);
  }

  // Cloth with a soft overhead light
  const cloth = ctx.createRadialGradient(0.5, 1, 0.1, 0.5, 1, 1.25);
  cloth.addColorStop(0, "#23905a");
  cloth.addColorStop(1, "#14603a");
  ctx.fillStyle = cloth;
  ctx.fillRect(-0.03, -0.03, TABLE_W + 0.06, TABLE_L + 0.06);
  // Cushions: darker rubber strip just inside the rails
  ctx.fillStyle = "#0f5232";
  const c = 0.03;
  ctx.fillRect(-c, -c, TABLE_W + c * 2, c);
  ctx.fillRect(-c, TABLE_L, TABLE_W + c * 2, c);
  ctx.fillRect(-c, -c, c, TABLE_L + c * 2);
  ctx.fillRect(TABLE_W, -c, c, TABLE_L + c * 2);
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 0.004;
  ctx.strokeRect(0, 0, TABLE_W, TABLE_L);

  // Head string (dashed, brighter on the break) and the foot spot
  ctx.strokeStyle = s.kitchen && s.ballInHand ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.1)";
  ctx.setLineDash([0.02, 0.02]);
  ctx.beginPath();
  ctx.moveTo(0, headY(s.breaker));
  ctx.lineTo(TABLE_W, headY(s.breaker));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  for (const y of [0.5, 1.5]) {
    ctx.beginPath();
    ctx.arc(0.5, y, 0.006, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pockets: dark holes with leather-lined rims
  for (const p of POCKETS) {
    ctx.fillStyle = "#2a1a10";
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r + 0.012, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
    g.addColorStop(0, "#000000");
    g.addColorStop(0.8, "#0b0b0b");
    g.addColorStop(1, "#262626");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Cushion noses at the mouths
  ctx.fillStyle = "#0f5232";
  for (const j of JAWS) {
    ctx.beginPath();
    ctx.arc(j.x, j.y, 0.008, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* ------------------------------------------------------------------ */
/* Balls                                                               */
/* ------------------------------------------------------------------ */

function drawBalls(ctx: CanvasRenderingContext2D, s: PoolState, now: number) {
  // Shadows first
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  for (const b of s.balls) {
    if (b.potted) continue;
    ctx.beginPath();
    ctx.ellipse(b.x + R * 0.25, b.y + R * 0.35, R * 0.95, R * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const b of s.balls) {
    if (b.potted) {
      // Dropping into the pocket
      if (b.sunk < 0.25) {
        ctx.save();
        ctx.globalAlpha = 1 - b.sunk / 0.25;
        drawBall(ctx, b, 1 - b.sunk * 2.5);
        ctx.restore();
      }
      continue;
    }
    drawBall(ctx, b, 1);
  }
  if (s.phase === "aim" && s.ballInHand) {
    const c = cueBall(s);
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);
    ctx.strokeStyle = `rgba(255,255,255,${0.4 + pulse * 0.5})`;
    ctx.lineWidth = 0.006;
    ctx.setLineDash([0.012, 0.01]);
    ctx.beginPath();
    ctx.arc(c.x, c.y, R * (1.7 + pulse * 0.3), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/** A shaded ball with stripe and number that roll as it moves. */
function drawBall(ctx: CanvasRenderingContext2D, b: Ball, scale: number) {
  const r = R * scale;
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.save();
  ctx.clip();
  const base = b.n === 0 ? "#f7f3e8" : isStripe(b.n) ? "#f7f3e8" : colorOf(b.n);
  ctx.fillStyle = base;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  if (b.n !== 0) {
    // The markings slide across the ball as it rolls, and wrap round.
    // 0 at rest (markings on top), wrapping within -2 … 2 ball radii.
    const phase = ((((b.roll / (Math.PI * 2 * R)) * 4 + 2) % 4) + 4) % 4 - 2;
    const ox = Math.cos(b.rollDir) * phase * r;
    const oy = Math.sin(b.rollDir) * phase * r;
    for (const wrap of [-4, 0, 4]) {
      const wx = ox + Math.cos(b.rollDir) * wrap * r;
      const wy = oy + Math.sin(b.rollDir) * wrap * r;
      if (isStripe(b.n)) {
        ctx.save();
        ctx.translate(wx, wy);
        ctx.rotate(b.rollDir + Math.PI / 2);
        ctx.fillStyle = colorOf(b.n);
        ctx.fillRect(-r * 3, -r * 0.62, r * 6, r * 1.24);
        ctx.restore();
      }
      // Number disc
      ctx.fillStyle = "#f7f3e8";
      ctx.beginPath();
      ctx.arc(wx, wy, r * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#151515";
      ctx.font = `900 ${r * 0.62}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(b.n), wx, wy + r * 0.04);
    }
  }
  // Round shading and a highlight from the lamp above
  const shade = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.05);
  shade.addColorStop(0, "rgba(255,255,255,0.35)");
  shade.addColorStop(0.45, "rgba(255,255,255,0)");
  shade.addColorStop(1, "rgba(0,0,0,0.45)");
  ctx.fillStyle = shade;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.beginPath();
  ctx.arc(-r * 0.38, -r * 0.42, r * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Aiming: guide line, ghost ball, cue stick, bridge                   */
/* ------------------------------------------------------------------ */

function drawAim(ctx: CanvasRenderingContext2D, s: PoolState, now: number) {
  const c = cueBall(s);
  const a = s.aim.angle + s.aim.fine;
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const color = PLAYERS[s.turn].color;

  if (s.aim.set) {
    const p = predict(s);
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = 0.004;
    ctx.setLineDash([0.015, 0.012]);
    ctx.beginPath();
    ctx.moveTo(c.x + dx * R, c.y + dy * R);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // Ghost ball where the cue ball will be at contact
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 0.004;
    ctx.beginPath();
    ctx.arc(p.x, p.y, R, 0, Math.PI * 2);
    ctx.stroke();
    if (p.kind === "ball" && p.dir) {
      const mine = s.groups[s.turn];
      const legal = mine ? groupOf(p.ball.n) === mine || (p.ball.n === 8 && remaining(s, s.turn) === 0) : p.ball.n !== 8;
      // Where the object ball goes
      ctx.strokeStyle = legal ? "rgba(255,255,255,0.85)" : "rgba(255,80,80,0.9)";
      ctx.lineWidth = 0.005;
      ctx.beginPath();
      ctx.moveTo(p.ball.x, p.ball.y);
      ctx.lineTo(p.ball.x + p.dir.x * 0.22, p.ball.y + p.dir.y * 0.22);
      ctx.stroke();
      if (!legal) {
        // Cross on a ball you mustn't hit first
        ctx.beginPath();
        ctx.moveTo(p.ball.x - R * 0.7, p.ball.y - R * 0.7);
        ctx.lineTo(p.ball.x + R * 0.7, p.ball.y + R * 0.7);
        ctx.moveTo(p.ball.x + R * 0.7, p.ball.y - R * 0.7);
        ctx.lineTo(p.ball.x - R * 0.7, p.ball.y + R * 0.7);
        ctx.stroke();
      }
      // Where the cue ball glances off (tangent line)
      const tx = -p.dir.y;
      const ty = p.dir.x;
      const side = tx * dx + ty * dy >= 0 ? 1 : -1;
      const cut = Math.abs(p.dir.x * dx + p.dir.y * dy);
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + tx * side * 0.14 * (1 - cut), p.y + ty * side * 0.14 * (1 - cut));
      ctx.stroke();
    }
  }

  // Cue stick, drawn back from the cue ball by how far it's pulled.
  const gap = R + 0.012 + s.aim.pull;
  const len = 1.25;
  ctx.save();
  ctx.translate(c.x - dx * gap, c.y - dy * gap);
  ctx.rotate(a + Math.PI);
  // Shadow
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.moveTo(0.01, 0.012);
  ctx.lineTo(len + 0.01, 0.012 - 0.011);
  ctx.lineTo(len + 0.01, 0.012 + 0.011);
  ctx.lineTo(0.01, 0.012 + 0.004);
  ctx.fill();
  const shaft = ctx.createLinearGradient(0, -0.01, 0, 0.01);
  shaft.addColorStop(0, "#f0d39a");
  shaft.addColorStop(1, "#b88a4e");
  ctx.fillStyle = shaft;
  ctx.beginPath();
  ctx.moveTo(0, -0.0045);
  ctx.lineTo(len * 0.62, -0.0075);
  ctx.lineTo(len * 0.62, 0.0075);
  ctx.lineTo(0, 0.0045);
  ctx.closePath();
  ctx.fill();
  // Butt in the shooter's colour
  ctx.fillStyle = "#1c1410";
  ctx.beginPath();
  ctx.moveTo(len * 0.62, -0.0075);
  ctx.lineTo(len, -0.011);
  ctx.lineTo(len, 0.011);
  ctx.lineTo(len * 0.62, 0.0075);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(len * 0.66, -0.0085, 0.06, 0.017);
  ctx.fillRect(len * 0.9, -0.0105, 0.03, 0.021);
  // Ferrule and tip
  ctx.fillStyle = "#f4f4f4";
  ctx.fillRect(0.004, -0.0045, 0.018, 0.009);
  ctx.fillStyle = "#3a6ea8";
  ctx.fillRect(0, -0.0045, 0.004, 0.009);
  ctx.restore();

  // The bridge hand
  if (s.aim.bridge) {
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.01);
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.006;
    ctx.beginPath();
    ctx.arc(s.aim.bridge.x, s.aim.bridge.y, 0.035 + pulse * 0.006, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/* ------------------------------------------------------------------ */
/* HUD                                                                 */
/* ------------------------------------------------------------------ */

function drawHud(ctx: CanvasRenderingContext2D, s: PoolState, i: number, now: number) {
  const hud = hudHeight(s);
  const p = PLAYERS[i];
  const mine = s.turn === i && s.phase !== "over";
  ctx.save();
  if (i === 0) ctx.translate(0, s.h - hud);
  else {
    ctx.translate(s.w, hud);
    ctx.rotate(Math.PI);
  }
  const g = ctx.createLinearGradient(0, hud, 0, 0);
  g.addColorStop(0, hexAlpha(p.color, mine ? 0.35 : 0.1));
  g.addColorStop(1, hexAlpha(p.color, mine ? 0.12 : 0.02));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s.w, hud);
  if (mine) {
    ctx.fillStyle = hexAlpha(p.color, 0.6 + 0.4 * Math.sin(now * 0.006));
    ctx.fillRect(0, 0, s.w, 3);
  }

  const fs = Math.max(11, hud * 0.3);
  const midY = hud * 0.55;
  ctx.textBaseline = "middle";
  ctx.font = `900 ${fs}px system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.fillStyle = p.color;
  const left = s.w * 0.04;
  ctx.fillText(mine ? `▶ ${p.name.toUpperCase()}` : p.name.toUpperCase(), left, midY);

  // Frames won
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.font = `800 ${fs * 0.85}px system-ui, sans-serif`;
  const frames = s.config.frames > 1 ? `${s.frameWins[i]}/${s.config.frames}` : "";
  ctx.fillText(frames, s.w * 0.96, midY);

  // Group: the balls still to pot (or "open table")
  const group = s.groups[i];
  const right = s.w * (s.config.frames > 1 ? 0.84 : 0.96);
  if (!group) {
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.font = `700 ${fs * 0.8}px system-ui, sans-serif`;
    ctx.fillText(s.breakShot ? "BREAK" : "OPEN TABLE", right, midY);
  } else {
    const nums = group === "solids" ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15];
    const r = Math.min(hud * 0.2, s.w * 0.022);
    const all = [...nums, 8];
    all.forEach((n, k) => {
      const b = s.balls.find((b) => b.n === n)!;
      const x = right - (all.length - 1 - k) * r * 2.3 - r;
      ctx.save();
      ctx.translate(x, midY);
      ctx.scale(r / R, r / R);
      ctx.globalAlpha = b.potted ? 0.2 : n === 8 && remaining(s, i) !== 0 ? 0.45 : 1;
      drawBall(ctx, { ...b, x: 0, y: 0, roll: 0, rollDir: 0 }, 1);
      ctx.restore();
    });
  }
  ctx.restore();
}

/** Messages (fouls, whose turn, results), shown upright for both players. */
function drawMessage(ctx: CanvasRenderingContext2D, s: PoolState) {
  const m = s.message;
  if (!m || (m.age > 2.6 && s.phase !== "over")) return;
  const v = view(s);
  const fs = Math.max(13, s.w * 0.05);
  const alpha = s.phase === "over" ? 1 : Math.min(1, (2.6 - m.age) * 2);
  for (const flip of [false, true]) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(s.w / 2, flip ? v.oy + TABLE_L * v.k * 0.3 : v.oy + TABLE_L * v.k * 0.7);
    if (flip) ctx.rotate(Math.PI);
    ctx.font = `900 ${fs}px system-ui, sans-serif`;
    const lines = wrap(ctx, m.text, s.w * 0.8);
    const h = lines.length * fs * 1.25 + fs * 0.6;
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + fs * 1.4;
    ctx.fillStyle = "rgba(10,10,15,0.78)";
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, fs * 0.6);
    ctx.fill();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = m.color;
    lines.forEach((l, k) => ctx.fillText(l, 0, -h / 2 + fs * 0.3 + fs * 1.25 * (k + 0.5)));
    ctx.restore();
  }
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > max && line) {
      lines.push(line);
      line = w;
    } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

function hexAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}
