import {
  BALL_R,
  FIELD_L,
  forward,
  manPose,
  GOAL_HALF,
  TEAMS,
  view,
  zoneHeight,
  type FoosState,
  type Rod,
} from "./engine";

const BG = "#0d0c12";

/** `held`: rods that have a finger on them right now. */
export function drawFoos(ctx: CanvasRenderingContext2D, s: FoosState, held: Set<number>, now: number) {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, s.w, s.h);
  const v = view(s);

  ctx.save();
  ctx.translate(v.ox, v.oy);
  ctx.scale(v.k, v.k);
  drawCabinet(ctx, s, v.ox / v.k);
  drawField(ctx);
  drawGoals(ctx);
  // Ball under the rods; men on top.
  drawBall(ctx, s);
  s.rods.forEach((r, i) => drawRod(ctx, r, v.ox / v.k, held.has(i)));
  ctx.restore();

  drawZone(ctx, s, 0);
  drawZone(ctx, s, 1);
  drawBanner(ctx, s, now);
}

/* ------------------------------------------------------------------ */
/* Table (in field units)                                              */
/* ------------------------------------------------------------------ */

function drawCabinet(ctx: CanvasRenderingContext2D, s: FoosState, side: number) {
  const rim = Math.min(side, 0.09);
  // Cabinet body
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.beginPath();
  ctx.roundRect(-rim + 0.01, -0.08 + 0.02, 1 + rim * 2, FIELD_L + 0.16, 0.04);
  ctx.fill();
  const wood = ctx.createLinearGradient(-rim, 0, 1 + rim, 0);
  wood.addColorStop(0, "#1d1a24");
  wood.addColorStop(0.5, "#2b2735");
  wood.addColorStop(1, "#1a1720");
  ctx.fillStyle = wood;
  ctx.beginPath();
  ctx.roundRect(-rim, -0.08, 1 + rim * 2, FIELD_L + 0.16, 0.04);
  ctx.fill();
  // Score beads on the sides (an abacus for each team)
  for (const team of [0, 1]) {
    const x = team === 0 ? -rim * 0.5 : 1 + rim * 0.5;
    const y0 = team === 0 ? FIELD_L * 0.62 : FIELD_L * 0.08;
    ctx.strokeStyle = "rgba(255,255,255,0.25)";
    ctx.lineWidth = 0.004;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y0 + FIELD_L * 0.3);
    ctx.stroke();
    for (let k = 0; k < s.config.goals; k++) {
      const scored = k < s.score[team];
      const y = team === 0 ? y0 + FIELD_L * 0.3 - k * 0.032 - 0.02 : y0 + k * 0.032 + 0.02;
      ctx.fillStyle = scored ? TEAMS[team].color : "rgba(255,255,255,0.15)";
      ctx.beginPath();
      ctx.arc(x, y, 0.011, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawField(ctx: CanvasRenderingContext2D) {
  // Playfield: green with a soft light in the middle and printed lines.
  const g = ctx.createRadialGradient(0.5, FIELD_L / 2, 0.1, 0.5, FIELD_L / 2, FIELD_L * 0.75);
  g.addColorStop(0, "#2f9a55");
  g.addColorStop(1, "#1d6e3a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1, FIELD_L);
  ctx.fillStyle = "rgba(255,255,255,0.035)";
  for (let i = 0; i < 10; i += 2) ctx.fillRect(0, (FIELD_L / 10) * i, 1, FIELD_L / 10);
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 0.006;
  ctx.strokeRect(0.01, 0.01, 0.98, FIELD_L - 0.02);
  ctx.beginPath();
  ctx.moveTo(0.01, FIELD_L / 2);
  ctx.lineTo(0.99, FIELD_L / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0.5, FIELD_L / 2, 0.13, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath();
  ctx.arc(0.5, FIELD_L / 2, 0.012, 0, Math.PI * 2);
  ctx.fill();
  for (const end of [0, 1]) {
    const y = end === 0 ? 0.01 : FIELD_L - 0.01;
    const d = end === 0 ? 1 : -1;
    ctx.strokeRect(0.5 - 0.27, Math.min(y, y + d * 0.2), 0.54, 0.2);
    ctx.strokeRect(0.5 - 0.17, Math.min(y, y + d * 0.08), 0.34, 0.08);
  }
  // Walls
  ctx.strokeStyle = "#0f0e14";
  ctx.lineWidth = 0.012;
  ctx.strokeRect(-0.006, -0.006, 1.012, FIELD_L + 0.012);
}

function drawGoals(ctx: CanvasRenderingContext2D) {
  for (const end of [0, 1]) {
    const team = end === 0 ? 1 : 0; // the goal Blue defends is at the top
    const y = end === 0 ? -0.07 : FIELD_L;
    // Dark slot with a net inside
    ctx.fillStyle = "#050507";
    ctx.fillRect(0.5 - GOAL_HALF, y, GOAL_HALF * 2, 0.07);
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 0.002;
    ctx.beginPath();
    for (let x = 0.5 - GOAL_HALF; x <= 0.5 + GOAL_HALF + 1e-6; x += 0.02) {
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 0.07);
    }
    for (let k = 0; k <= 3; k++) {
      ctx.moveTo(0.5 - GOAL_HALF, y + k * 0.023);
      ctx.lineTo(0.5 + GOAL_HALF, y + k * 0.023);
    }
    ctx.stroke();
    // Posts in the defending team's colour
    ctx.fillStyle = TEAMS[team].color;
    for (const x of [0.5 - GOAL_HALF, 0.5 + GOAL_HALF]) {
      ctx.beginPath();
      ctx.arc(x, end === 0 ? 0 : FIELD_L, 0.012, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawBall(ctx: CanvasRenderingContext2D, s: FoosState) {
  const b = s.ball;
  if (s.phase === "countdown" && Math.floor(s.time * 4) % 2 === 0) return; // blinks while waiting
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(b.x + 0.006, b.y + 0.008, BALL_R, BALL_R * 0.9, 0, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(b.x - BALL_R * 0.35, b.y - BALL_R * 0.4, BALL_R * 0.1, b.x, b.y, BALL_R);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(1, "#c9c9d2");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
  ctx.fill();
  // Rolling dimples
  ctx.save();
  ctx.beginPath();
  ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  const ph = (b.spin / (BALL_R * 2)) % (Math.PI * 2);
  for (let k = 0; k < 3; k++) {
    const a = ph + (k * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(b.x + Math.cos(a) * BALL_R * 0.55, b.y + Math.sin(a) * BALL_R * 0.55, BALL_R * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** A steel rod across the table with its men. */
/**
 * A steel rod across the table with its men. The rod slides through the
 * cabinet; its handle sticks out on the owner's side only (Red right, Blue
 * left), and turns with the rod.
 */
function drawRod(ctx: CanvasRenderingContext2D, r: Rod, side: number, held: boolean) {
  const color = TEAMS[r.team].color;
  const shift = r.offset - 0.5;
  const right = r.team === 0;
  // From a short stub on the far side to the handle on the owner's side.
  const x0 = right ? -0.05 + shift : -side - 0.3 + shift;
  const x1 = right ? 1 + side + 0.3 + shift : 1.05 + shift;
  if (held) {
    ctx.strokeStyle = hexAlpha(color, 0.35);
    ctx.lineWidth = 0.055;
    ctx.beginPath();
    ctx.moveTo(x0, r.y);
    ctx.lineTo(x1, r.y);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = 0.012;
  ctx.beginPath();
  ctx.moveTo(x0, r.y + 0.008);
  ctx.lineTo(x1, r.y + 0.008);
  ctx.stroke();
  const steel = ctx.createLinearGradient(0, r.y - 0.006, 0, r.y + 0.006);
  steel.addColorStop(0, "#f2f2f6");
  steel.addColorStop(0.5, "#9a9aa6");
  steel.addColorStop(1, "#5a5a66");
  ctx.strokeStyle = steel;
  ctx.lineWidth = 0.012;
  ctx.beginPath();
  ctx.moveTo(x0, r.y);
  ctx.lineTo(x1, r.y);
  ctx.stroke();
  // Bumpers where the rod meets the walls
  ctx.fillStyle = "#111117";
  for (const bx of [-0.02 + Math.min(0, shift), 1.02 + Math.max(0, shift)]) {
    ctx.beginPath();
    ctx.arc(bx, r.y, 0.012, 0, Math.PI * 2);
    ctx.fill();
  }
  // The handle: a fat grip that visibly rolls (its stripe moves round).
  const hl = 0.22;
  const hr = 0.03;
  const hx = right ? 1 + side - hl - 0.01 + shift : -side + 0.01 + shift;
  const g = ctx.createLinearGradient(0, r.y - hr, 0, r.y + hr);
  g.addColorStop(0, shade(color, 0.3));
  g.addColorStop(0.5, color);
  g.addColorStop(1, shade(color, -0.45));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(hx, r.y - hr, hl, hr * 2, hr);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(hx, r.y - hr, hl, hr * 2, hr);
  ctx.clip();
  for (let k = 0; k < 3; k++) {
    const a = r.angle * forward(r.team) * -1 + (k * Math.PI * 2) / 3;
    if (Math.cos(a) < 0) continue; // round the back of the grip
    ctx.fillStyle = `rgba(0,0,0,${0.15 + 0.25 * Math.cos(a)})`;
    ctx.fillRect(hx, r.y + Math.sin(a) * hr - 0.004, hl, 0.008);
  }
  ctx.restore();

  for (let m = 0; m < r.men.length; m++) drawMan(ctx, r, m, color);
}

/**
 * A foosball man seen from above as the rod turns: hanging straight down you
 * see his head and shoulders; tilted, his body and legs stretch out towards
 * his feet; lifted flat he lies along the table.
 */
function drawMan(ctx: CanvasRenderingContext2D, r: Rod, m: number, color: string) {
  const p = manPose(r, m);
  const x = p.x;
  const lift = Math.abs(Math.sin(r.angle));
  const upright = p.cos >= 0;
  // Shadow under him on the table (longer when he's swung up)
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(x + 0.01, (p.footY + p.headY) / 2 + 0.012, 0.04, 0.022 + lift * 0.05, 0, 0, Math.PI * 2);
  ctx.fill();
  // Legs from the rod to his feet
  if (Math.abs(p.footY - r.y) > 0.006) {
    ctx.strokeStyle = shade(color, -0.4);
    ctx.lineCap = "round";
    ctx.lineWidth = 0.02;
    for (const lx of [-0.012, 0.012]) {
      ctx.beginPath();
      ctx.moveTo(x + lx, r.y);
      ctx.lineTo(x + lx * 0.8, p.footY);
      ctx.stroke();
    }
    // Feet: black boots, on the table only when he's down at ball height
    ctx.fillStyle = p.low ? "#111118" : "#2a2a33";
    ctx.beginPath();
    ctx.ellipse(x, p.footY, 0.026, 0.012, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Body: shoulders across the rod, stretching as he tilts
  const bodyLen = 0.03 + lift * 0.035;
  const towardsHead = Math.sign(p.headY - r.y) || -1;
  const bodyY = r.y + towardsHead * lift * 0.012;
  const body = ctx.createLinearGradient(x - 0.04, 0, x + 0.04, 0);
  body.addColorStop(0, shade(color, upright ? -0.25 : -0.5));
  body.addColorStop(0.5, upright ? color : shade(color, -0.3));
  body.addColorStop(1, shade(color, upright ? -0.25 : -0.5));
  ctx.fillStyle = body;
  ctx.strokeStyle = "rgba(0,0,0,0.5)";
  ctx.lineWidth = 0.003;
  ctx.beginPath();
  ctx.roundRect(x - 0.036, bodyY - bodyLen / 2, 0.072, bodyLen, 0.014);
  ctx.fill();
  ctx.stroke();
  // Head: the top of it (hair) when hanging, his face as he tilts back
  const hy = p.headY;
  ctx.fillStyle = "#e0b48a";
  ctx.beginPath();
  ctx.arc(x, hy, 0.015, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2a1d14";
  ctx.beginPath();
  if (lift < 0.35) ctx.arc(x, hy, 0.013, 0, Math.PI * 2);
  else ctx.arc(x, hy - towardsHead * -0.006, 0.013, 0, Math.PI * 2);
  ctx.fill();
  // The rod passes through his shoulders
  ctx.strokeStyle = "rgba(220,220,230,0.85)";
  ctx.lineWidth = 0.005;
  ctx.beginPath();
  ctx.moveTo(x - 0.036, r.y);
  ctx.lineTo(x + 0.036, r.y);
  ctx.stroke();
}

/* ------------------------------------------------------------------ */
/* Control zones and banners (screen px)                               */
/* ------------------------------------------------------------------ */

/** Score strip at each player's end: "mine : theirs", upright for them. */
function drawZone(ctx: CanvasRenderingContext2D, s: FoosState, team: number) {
  const z = zoneHeight(s);
  const p = TEAMS[team];
  ctx.save();
  if (team === 0) ctx.translate(0, s.h - z);
  else {
    ctx.translate(s.w, z);
    ctx.rotate(Math.PI);
  }
  const g = ctx.createLinearGradient(0, z, 0, 0);
  g.addColorStop(0, hexAlpha(p.color, 0.2));
  g.addColorStop(1, hexAlpha(p.color, 0.04));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s.w, z);
  const fs = Math.max(14, z * 0.55);
  ctx.font = `900 ${fs}px system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  const y = z * 0.52;
  const sx = s.w * 0.84;
  ctx.fillStyle = p.color;
  ctx.fillText(String(s.score[team]), sx - fs * 0.6, y);
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.fillText(":", sx, y);
  ctx.fillStyle = TEAMS[1 - team].color;
  ctx.fillText(String(s.score[1 - team]), sx + fs * 0.6, y);
  ctx.font = `700 ${Math.max(9, fs * 0.4)}px system-ui, sans-serif`;
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.textAlign = "left";
  ctx.fillText("Grab your handles · slide · roll to kick", s.w * 0.04, y, s.w * 0.45);
  ctx.restore();
}

function drawBanner(ctx: CanvasRenderingContext2D, s: FoosState, now: number) {
  let text: string | null = null;
  let color = "#ffffff";
  if (s.phase === "countdown") text = String(Math.max(1, Math.ceil(s.timer / 0.8)));
  else if (s.phase === "goal" || s.phase === "over") {
    const scorer = s.lastScorer ?? 0;
    text = s.phase === "over" ? `${TEAMS[scorer].name} wins!` : "GOAL!";
    color = TEAMS[scorer].color;
  }
  if (!text) return;
  const v = view(s);
  const fs = Math.min(s.w * 0.15, 64) * (s.phase === "goal" ? 1 + 0.05 * Math.sin(now * 0.02) : 1);
  for (const flip of [false, true]) {
    ctx.save();
    ctx.translate(s.w / 2, v.oy + FIELD_L * v.k * (flip ? 0.3 : 0.7));
    if (flip) ctx.rotate(Math.PI);
    ctx.font = `900 ${fs}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = fs * 0.12;
    ctx.strokeStyle = "rgba(0,0,0,0.7)";
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k);
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function hexAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
