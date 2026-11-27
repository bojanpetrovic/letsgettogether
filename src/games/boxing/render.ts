import {
  buttonsFor,
  canPunch,
  fighterPos,
  healing,
  ringUnit,
  MAX_STAMINA,
  MIN_STAMINA_TO_PUNCH,
  ringRect,
  zoneHeight,
  type ButtonLayout,
  type Fighter,
  type FightState,
  type Hand,
  type HandIndex,
  RECOVER,
  REACH,
} from "./engine";

const BG = "#0b0b1a";
const STAMINA = "#ffd23d";
const TEXT_LIFE = 0.9;

export function drawFight(ctx: CanvasRenderingContext2D, s: FightState, now: number) {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, s.w, s.h);

  for (const f of s.fighters) drawZone(ctx, s, f, now);

  ctx.save();
  if (s.shake > 0) {
    const m = s.shake * s.w * 0.02;
    ctx.translate((Math.random() * 2 - 1) * m, (Math.random() * 2 - 1) * m);
  }
  drawRing(ctx, s, now);
  // Whoever is punching is drawn last, so their glove lands on top.
  const order = [...s.fighters].sort(
    (a, b) =>
      Math.max(extension(a.hands[0]), extension(a.hands[1])) -
      Math.max(extension(b.hands[0]), extension(b.hands[1])),
  );
  drawFootwork(ctx, s);
  for (const f of order) drawFighter(ctx, s, f, now);
  drawSparks(ctx, s);
  drawTexts(ctx, s);
  drawIntro(ctx, s);
  ctx.restore();

  for (const f of s.fighters) drawButtons(ctx, s, f);
}

/* ------------------------------------------------------------------ */
/* Ring + fighters                                                     */
/* ------------------------------------------------------------------ */

function drawRing(ctx: CanvasRenderingContext2D, s: FightState, now: number) {
  const r = ringRect(s);
  const pad = s.w * 0.025;
  const mx = r.x + pad;
  const my = r.y + pad;
  const mw = r.w - 2 * pad;
  const mh = r.h - 2 * pad;
  const round = s.w * 0.03;
  ctx.save();

  // Apron round the ring, with the event name printed down both sides.
  ctx.fillStyle = "#1a1030";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = "rgba(255,255,255,0.05)";
  for (let y = r.y; y < r.y + r.h; y += s.w * 0.03) ctx.fillRect(r.x, y, r.w, s.w * 0.012);
  ctx.font = `900 ${pad * 0.62}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,210,61,0.45)";
  for (const [x, a] of [
    [r.x + pad * 0.5, -Math.PI / 2],
    [r.x + r.w - pad * 0.5, Math.PI / 2],
  ] as const) {
    ctx.save();
    ctx.translate(x, r.y + r.h / 2);
    ctx.rotate(a);
    ctx.fillText("★  CHAMPIONSHIP BOUT  ★", 0, 0);
    ctx.restore();
  }
  drawFlashes(ctx, now, r, pad);

  // Canvas mat lit by an overhead spotlight.
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const light = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(mw, mh) * 0.6);
  light.addColorStop(0, "#34346a");
  light.addColorStop(0.6, "#212148");
  light.addColorStop(1, "#141430");
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.roundRect(mx, my, mw, mh, round);
  ctx.fill();
  // Woven canvas texture
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = "rgba(255,255,255,0.025)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  const weave = s.w * 0.018;
  for (let x = mx; x < mx + mw; x += weave) {
    ctx.moveTo(x, my);
    ctx.lineTo(x, my + mh);
  }
  for (let y = my; y < my + mh; y += weave) {
    ctx.moveTo(mx, y);
    ctx.lineTo(mx + mw, y);
  }
  ctx.stroke();
  // Scuffs
  ctx.fillStyle = "rgba(0,0,0,0.06)";
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.ellipse(
      mx + mw * (0.15 + 0.7 * noise(i * 3.3)),
      my + mh * (0.15 + 0.7 * noise(i * 5.1)),
      s.w * (0.02 + 0.025 * noise(i)),
      s.w * (0.01 + 0.012 * noise(i * 2)),
      noise(i * 7) * Math.PI,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.restore();

  // Logo in the middle of the canvas.
  const lr = Math.min(mw, mh) * 0.2;
  ctx.strokeStyle = "rgba(255,255,255,0.07)";
  ctx.lineWidth = Math.max(2, s.w * 0.008);
  ctx.beginPath();
  ctx.arc(cx, cy, lr, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = Math.max(1, s.w * 0.003);
  ctx.beginPath();
  ctx.arc(cx, cy, lr * 0.82, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  drawStarShape(ctx, cx, cy, lr * 0.55, lr * 0.23);
  ctx.fillStyle = "rgba(255,77,109,0.08)";
  ctx.beginPath();
  ctx.arc(cx, cy, lr, Math.PI / 2, Math.PI * 1.5);
  ctx.arc(cx, cy, lr * 0.82, Math.PI * 1.5, Math.PI / 2, true);
  ctx.fill();
  ctx.fillStyle = "rgba(61,155,255,0.08)";
  ctx.beginPath();
  ctx.arc(cx, cy, lr, -Math.PI / 2, Math.PI / 2);
  ctx.arc(cx, cy, lr * 0.82, Math.PI / 2, -Math.PI / 2, true);
  ctx.fill();

  // Ropes: shadow on the canvas, the rope, then a shine along the top.
  const ropes = ["#f2f2f7", "#ff4d6d", "#3d9bff"];
  const ropeW = Math.max(2.5, s.w * 0.008);
  ropes.forEach((c, i) => {
    const inset = pad + i * s.w * 0.014;
    const path = () => {
      ctx.beginPath();
      ctx.roundRect(r.x + inset, r.y + inset, r.w - 2 * inset, r.h - 2 * inset, round);
    };
    ctx.save();
    ctx.translate(ropeW * 0.5, ropeW * 0.9);
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = ropeW;
    path();
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = c;
    ctx.lineWidth = ropeW;
    path();
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = ropeW * 0.3;
    ctx.save();
    ctx.translate(-ropeW * 0.2, -ropeW * 0.2);
    path();
    ctx.stroke();
    ctx.restore();
  });
  // Rope ties binding the three ropes together along each side.
  const tieSpan = 2 * s.w * 0.014 + ropeW;
  ctx.fillStyle = "#d8d8e4";
  for (const t of [1 / 3, 2 / 3]) {
    for (const [x, y, horiz] of [
      [r.x + r.w * t, r.y + pad - ropeW / 2, false],
      [r.x + r.w * t, r.y + r.h - pad - tieSpan + ropeW / 2, false],
      [r.x + pad - ropeW / 2, r.y + r.h * t, true],
      [r.x + r.w - pad - tieSpan + ropeW / 2, r.y + r.h * t, true],
    ] as const) {
      if (horiz) ctx.fillRect(x, y - ropeW * 0.6, tieSpan, ropeW * 1.2);
      else ctx.fillRect(x - ropeW * 0.6, y, ropeW * 1.2, tieSpan);
    }
  }

  // Corner posts with padded turnbuckle covers: Red's corner bottom-left,
  // Blue's top-right, the other two neutral (white).
  const post = s.w * 0.034;
  for (const [x, y, c] of [
    [r.x + pad, r.y + pad, "#e8e8f0"],
    [r.x + r.w - pad, r.y + pad, "#3d9bff"],
    [r.x + pad, r.y + r.h - pad, "#ff4d6d"],
    [r.x + r.w - pad, r.y + r.h - pad, "#e8e8f0"],
  ] as const) {
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.beginPath();
    ctx.roundRect(x - post + post * 0.25, y - post + post * 0.35, post * 2, post * 2, post * 0.5);
    ctx.fill();
    const g = ctx.createLinearGradient(x - post, y - post, x + post, y + post);
    g.addColorStop(0, shade(c, 0.35));
    g.addColorStop(1, shade(c, -0.35));
    ctx.fillStyle = g;
    ctx.strokeStyle = "#14141f";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - post, y - post, post * 2, post * 2, post * 0.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.roundRect(x - post * 0.7, y - post * 0.75, post * 0.9, post * 0.35, post * 0.15);
    ctx.fill();
  }
  ctx.restore();
}

/** A faint arrow on the canvas showing which way each boxer is stepping. */
function drawFootwork(ctx: CanvasRenderingContext2D, s: FightState) {
  if (s.phase !== "fight") return;
  const u = ringUnit(s);
  for (const f of s.fighters) {
    const m = s.move[f.index];
    const k = Math.min(1, Math.hypot(m.x, m.y));
    if (k < 0.1) continue;
    const a = Math.atan2(m.y, m.x);
    const p = s.stage.pos[f.index];
    ctx.save();
    ctx.translate(p.x + Math.cos(a) * u * 0.17, p.y + Math.sin(a) * u * 0.17);
    ctx.rotate(a);
    ctx.globalAlpha = 0.25 + 0.35 * k;
    ctx.fillStyle = f.color;
    for (const off of [0, u * 0.045]) {
      ctx.beginPath();
      ctx.moveTo(off + u * 0.035, 0);
      ctx.lineTo(off - u * 0.02, -u * 0.035);
      ctx.lineTo(off - u * 0.005, 0);
      ctx.lineTo(off - u * 0.02, u * 0.035);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

/** Photographers' flashes popping round the apron. */
function drawFlashes(
  ctx: CanvasRenderingContext2D,
  now: number,
  r: { x: number; y: number; w: number; h: number },
  pad: number,
) {
  const slot = Math.floor(now / 140);
  for (let k = 0; k < 3; k++) {
    const seed = slot * 3 + k;
    if (noise(seed * 1.7) > 0.25) continue;
    const age = (now % 140) / 140;
    const side = Math.floor(noise(seed * 2.3) * 4);
    const t = noise(seed * 4.1);
    const [x, y] =
      side === 0
        ? [r.x + pad * 0.5, r.y + r.h * t]
        : side === 1
          ? [r.x + r.w - pad * 0.5, r.y + r.h * t]
          : side === 2
            ? [r.x + r.w * t, r.y + pad * 0.4]
            : [r.x + r.w * t, r.y + r.h - pad * 0.4];
    const rad = pad * (1.6 - age);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(255,255,255,${0.9 * (1 - age)})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawStarShape(ctx: CanvasRenderingContext2D, x: number, y: number, ro: number, ri: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? ri : ro;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

/** Deterministic 0–1 noise. */
function noise(n: number) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k);
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

const ease = (t: number) => 1 - (1 - t) * (1 - t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const OUTLINE = "#16161f";
/** Skin, hair and trunks for each boxer. */
const LOOKS = [
  { skin: "#f0b48a", hair: "#4a2a16", trunks: "#ff4d6d" },
  { skin: "#9a6440", hair: "#15151c", trunks: "#3d9bff" },
];

/**
 * Glove position in the boxer's sprite frame: x to their right, −y forward
 * (towards the opponent). `reach` is the distance to the opponent's face.
 */
function glovePos(
  s: FightState,
  f: Fighter,
  hand: HandIndex,
  hd: Hand,
  reach: number,
  u: number,
): [number, number] {
  const side = hand === 0 ? -1 : 1;
  const bob = Math.sin(s.time * 7 + f.index * 2 + hand * 1.4) * u * 0.008;
  const idle: [number, number] = [side * u * 0.12, -u * 0.105 + bob];
  const guard: [number, number] = [side * u * 0.045, -u * 0.14];
  const back: [number, number] = [side * u * 0.15, -u * 0.05];
  const target: [number, number] = [side * u * 0.03, -reach];
  const mix = (a: [number, number], b: [number, number], t: number): [number, number] => [
    lerp(a[0], b[0], t),
    lerp(a[1], b[1], t),
  ];

  if (s.phase === "over" && s.winner === f.index) {
    // Victory: both gloves up and pumping.
    return [side * u * 0.2, -u * 0.02 + Math.abs(Math.sin(s.time * 6 + hand)) * -u * 0.05];
  }
  if (hd.guard) return guard;
  if (hd.phase === "windup") {
    const p = hd.t / hd.windup;
    // Pull back (the tell), then snap forward at the very end.
    return p < 0.7 ? mix(idle, back, ease(p / 0.7)) : mix(back, target, ease((p - 0.7) / 0.3));
  }
  if (hd.phase === "recover") {
    const p = Math.min(1, hd.t / RECOVER);
    const from: [number, number] =
      hd.outcome === "hit" || hd.outcome === "miss" ? target : [target[0], target[1] + u * 0.07];
    return mix(from, idle, ease(p));
  }
  return idle;
}

/** How far forward this punch is (0–1), for leaning into it. */
function extension(hd: Hand) {
  if (hd.phase === "windup") {
    const p = hd.t / hd.windup;
    return p < 0.7 ? -0.3 * (p / 0.7) : -0.3 + 1.3 * ((p - 0.7) / 0.3);
  }
  if (hd.phase === "recover") return 1 - Math.min(1, hd.t / RECOVER);
  return 0;
}

function drawFighter(ctx: CanvasRenderingContext2D, s: FightState, f: Fighter, now: number) {
  const u = ringUnit(s);
  const look = LOOKS[f.index];
  const pos = fighterPos(s, f.index);
  const other = fighterPos(s, 1 - f.index);
  const ko = s.phase === "over" && s.winner !== null && s.winner !== f.index;
  // Gloves stretch to the opponent's face, or as far as the arm goes.
  const reach = Math.min(Math.hypot(other.x - pos.x, other.y - pos.y), REACH * u) - u * 0.1;

  const ext = [extension(f.hands[0]), extension(f.hands[1])];
  const lean = Math.max(0, ext[0], ext[1]);
  const twist = (ext[1] - ext[0]) * 0.14; // turn shoulders into the punch
  const knock = f.knock * u * 0.05;
  const hop = Math.abs(Math.sin(s.time * 5 + f.index)) * u * 0.006;

  ctx.save();
  ctx.translate(pos.x, pos.y);
  // Sprite frame: forward = −y, the boxer's right = +x.
  ctx.rotate(pos.angle + Math.PI / 2);
  if (ko) {
    // Flat on the canvas where they stood (not over the ropes).
    ctx.translate(0, u * 0.02);
    ctx.rotate(1.35);
  }
  ctx.translate(0, -lean * u * 0.03 + knock - hop);
  ctx.rotate(twist);
  const lw = Math.max(1.5, u * 0.011);
  ctx.lineWidth = lw;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = OUTLINE;

  // Shadow
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(u * 0.02, u * 0.03, u * 0.2, u * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();

  // Trunks peeking out behind the body, with a white waistband.
  ctx.fillStyle = look.trunks;
  ctx.beginPath();
  ctx.ellipse(0, u * 0.065, u * 0.09, u * 0.055, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.ellipse(0, u * 0.035, u * 0.085, u * 0.018, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const gloves = ([0, 1] as HandIndex[]).map((h) => glovePos(s, f, h, f.hands[h], reach, u));
  if (ko) {
    gloves[0] = [-u * 0.2, -u * 0.06];
    gloves[1] = [u * 0.21, u * 0.02];
  }

  // Arms: shoulder to glove, drawn as outlined skin-coloured tubes.
  for (const h of [0, 1]) {
    const side = h === 0 ? -1 : 1;
    const [gx, gy] = gloves[h];
    const sx = side * u * 0.12;
    const sy = -u * 0.01;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = u * 0.06 + lw * 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(gx, gy + u * 0.03);
    ctx.stroke();
    ctx.strokeStyle = look.skin;
    ctx.lineWidth = u * 0.06;
    ctx.stroke();
  }
  ctx.lineWidth = lw;
  ctx.strokeStyle = OUTLINE;

  // Upper body: chest/back plus a round shoulder muscle on each side.
  ctx.fillStyle = look.skin;
  ctx.beginPath();
  ctx.ellipse(0, u * 0.005, u * 0.115, u * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(side * u * 0.115, -u * 0.005, u * 0.048, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  // Shoulder-blade shading on the back
  ctx.strokeStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath();
  ctx.moveTo(-u * 0.05, u * 0.045);
  ctx.quadraticCurveTo(0, u * 0.025, u * 0.05, u * 0.045);
  ctx.stroke();
  ctx.strokeStyle = OUTLINE;

  // Head
  const hx = 0;
  const hy = -u * 0.025 + knock * 0.4;
  const hr = u * 0.075;
  ctx.fillStyle = look.skin;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(hx + side * hr * 0.98, hy + hr * 0.1, hr * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(hx, hy, hr, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Hair on the back of the head
  ctx.save();
  ctx.beginPath();
  ctx.arc(hx, hy, hr - lw / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = look.hair;
  ctx.beginPath();
  ctx.ellipse(hx, hy + hr * 0.45, hr * 1.05, hr * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (f.knock > 0.05) {
    ctx.fillStyle = `rgba(255,255,255,${f.knock * 0.6})`;
    ctx.beginPath();
    ctx.arc(hx, hy, hr, 0, Math.PI * 2);
    ctx.fill();
  }
  drawFace(ctx, f, hx, hy, hr, ko, now);

  // Gloves on top
  for (const h of [0, 1] as HandIndex[]) {
    const [gx, gy] = gloves[h];
    drawGlove(ctx, gx, gy, u * 0.064, h === 0 ? -1 : 1, f.color, f.hands[h].guard, lw);
  }
  ctx.restore();

  // Effects in screen space, around the head.
  const head = {
    x: pos.x + Math.cos(pos.angle) * u * 0.03,
    y: pos.y + Math.sin(pos.angle) * u * 0.03,
  };
  if (!ko && (f.stun > 0.25 || f.daze > 0.45)) {
    for (let i = 0; i < 3; i++) {
      const a = now * 0.006 + (i * Math.PI * 2) / 3;
      drawStar(ctx, head.x + Math.cos(a) * hr * 1.6, head.y + Math.sin(a) * hr * 0.9, u * 0.022);
    }
  }
  if (!ko && f.stamina < 25) {
    // Sweat flying off a tired boxer.
    for (let i = 0; i < 2; i++) {
      const t = ((now / 700 + i * 0.5) % 1 + 1) % 1;
      const side = i === 0 ? -1 : 1;
      const dx = side * (hr * 1.1 + t * u * 0.08);
      const dy = -hr * 0.6 - t * u * 0.04;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = "#8fd8ff";
      ctx.beginPath();
      ctx.ellipse(head.x + dx, head.y + dy, u * 0.011, u * 0.017, side * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

/** Eyes, brows and nose on the front of the head; expression follows the fight. */
function drawFace(
  ctx: CanvasRenderingContext2D,
  f: Fighter,
  hx: number,
  hy: number,
  hr: number,
  ko: boolean,
  now: number,
) {
  const eyeY = hy - hr * 0.58;
  const eyeX = hr * 0.4;
  ctx.save();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = Math.max(1.2, hr * 0.13);
  if (ko) {
    // X eyes
    for (const side of [-1, 1]) {
      const cx = hx + side * eyeX;
      const k = hr * 0.17;
      ctx.beginPath();
      ctx.moveTo(cx - k, eyeY - k);
      ctx.lineTo(cx + k, eyeY + k);
      ctx.moveTo(cx + k, eyeY - k);
      ctx.lineTo(cx - k, eyeY + k);
      ctx.stroke();
    }
  } else if (f.stun > 0.25) {
    // Swirly, stunned eyes
    for (const side of [-1, 1]) {
      const cx = hx + side * eyeX;
      ctx.beginPath();
      for (let a = 0; a < Math.PI * 4; a += 0.4) {
        const rr = (a / (Math.PI * 4)) * hr * 0.22;
        const ang = a + now * 0.01 * side;
        ctx.lineTo(cx + Math.cos(ang) * rr, eyeY + Math.sin(ang) * rr);
      }
      ctx.stroke();
    }
  } else if (f.knock > 0.3) {
    // Squeezed shut: > <
    for (const side of [-1, 1]) {
      const cx = hx + side * eyeX;
      const k = hr * 0.16;
      ctx.beginPath();
      ctx.moveTo(cx - side * k, eyeY - k);
      ctx.lineTo(cx + side * k, eyeY);
      ctx.lineTo(cx - side * k, eyeY + k);
      ctx.stroke();
    }
  } else {
    // Normal: white eyes looking ahead, angry brows.
    for (const side of [-1, 1]) {
      const cx = hx + side * eyeX;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(cx, eyeY, hr * 0.2, hr * 0.17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = Math.max(1, hr * 0.07);
      ctx.stroke();
      ctx.fillStyle = OUTLINE;
      ctx.beginPath();
      ctx.arc(cx, eyeY - hr * 0.05, hr * 0.09, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = Math.max(1.4, hr * 0.12);
      ctx.beginPath();
      ctx.moveTo(cx - side * hr * 0.22, eyeY + hr * 0.2);
      ctx.lineTo(cx + side * hr * 0.2, eyeY + hr * 0.32);
      ctx.stroke();
    }
  }
  // Nose
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath();
  ctx.arc(hx, hy - hr * 0.86, hr * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Cartoon boxing glove: puffy mitt, thumb on the inside, white cuff. */
function drawGlove(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  side: number,
  color: string,
  guarding: boolean,
  lw: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineWidth = lw;
  ctx.strokeStyle = OUTLINE;
  if (guarding) {
    ctx.shadowColor = "#ffffff";
    ctx.shadowBlur = r * 0.8;
  }
  // Cuff
  ctx.fillStyle = "#f4f4f4";
  ctx.beginPath();
  ctx.roundRect(-r * 0.62, r * 0.45, r * 1.24, r * 0.55, r * 0.2);
  ctx.fill();
  ctx.stroke();
  // Thumb (on the inside, towards the body's centre line)
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(-side * r * 0.85, r * 0.05, r * 0.34, r * 0.45, -side * 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Mitt
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.05, r, r * 0.92, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.stroke();
  // Shine
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.beginPath();
  ctx.ellipse(side * r * 0.3, -r * 0.42, r * 0.28, r * 0.16, side * -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.fillStyle = "#ffd23d";
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.45;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawSparks(ctx: CanvasRenderingContext2D, s: FightState) {
  ctx.save();
  for (const p of s.sparks) {
    const k = p.age / 0.35;
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = p.color;
    ctx.lineWidth = s.w * 0.01 * (1 - k) + 1;
    ctx.lineCap = "round";
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + 0.3;
      const r0 = s.w * (0.04 + 0.05 * k);
      const r1 = r0 + s.w * 0.05 * (1 - k);
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * r0, p.y + Math.sin(a) * r0);
      ctx.lineTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Callouts appear behind each fighter, facing that fighter's player. */
function drawTexts(ctx: CanvasRenderingContext2D, s: FightState) {
  for (const t of s.texts) {
    const f = s.fighters[t.fighter];
    const k = t.age / TEXT_LIFE;
    const p = fighterPos(s, f.index);
    const u = ringUnit(s);
    const away = (f.index === 0 ? 1 : -1) * u * (0.2 + 0.05 * k);
    const x = p.x;
    const y = p.y + away;
    ctx.save();
    ctx.translate(x, y);
    if (f.index === 1) ctx.rotate(Math.PI);
    const pop = Math.min(1, t.age / 0.08);
    ctx.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
    ctx.globalAlpha = k > 0.6 ? (1 - k) / 0.4 : 1;
    ctx.font = `900 ${Math.min(s.w * 0.065, u * 0.1)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = s.w * 0.014;
    ctx.strokeStyle = BG;
    ctx.strokeText(t.text, 0, 0);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, 0, 0);
    ctx.restore();
  }
}

function drawIntro(ctx: CanvasRenderingContext2D, s: FightState) {
  if (s.phase !== "intro") return;
  const step = 2.6 / 3;
  const n = Math.ceil(s.intro / step);
  const frac = (s.intro % step) / step;
  const r = ringRect(s);
  ctx.save();
  ctx.globalAlpha = 0.3 + 0.7 * frac;
  ctx.fillStyle = "#f1f1f7";
  ctx.font = `900 ${s.w * 0.16}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const i of [0, 1]) {
    ctx.save();
    ctx.translate(s.w * (i === 0 ? 0.82 : 0.18), r.y + r.h / 2);
    if (i === 1) ctx.rotate(Math.PI);
    ctx.fillText(String(n), 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Control zones                                                       */
/* ------------------------------------------------------------------ */

/** Run `draw` in a fighter's own zone coordinates (x across, y from ring → player). */
function inZone(
  ctx: CanvasRenderingContext2D,
  s: FightState,
  f: Fighter,
  draw: () => void,
) {
  const z = zoneHeight(s);
  ctx.save();
  if (f.index === 0) ctx.translate(0, s.h - z);
  else {
    ctx.translate(s.w, z);
    ctx.rotate(Math.PI);
  }
  draw();
  ctx.restore();
}

function drawZone(
  ctx: CanvasRenderingContext2D,
  s: FightState,
  f: Fighter,
  now: number,
) {
  const z = zoneHeight(s);
  inZone(ctx, s, f, () => {
    const g = ctx.createLinearGradient(0, z, 0, 0);
    g.addColorStop(0, hexAlpha(f.color, 0.16));
    g.addColorStop(1, hexAlpha(f.color, 0.02));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s.w, z);

    // Health + stamina bars along the ring side of the zone.
    const x0 = s.w * 0.06;
    const bw = s.w * 0.88;
    const hpH = Math.max(8, z * 0.045);
    const y0 = z * 0.06;
    ctx.font = `800 ${Math.max(11, z * 0.055)}px system-ui, sans-serif`;
    ctx.textBaseline = "bottom";
    ctx.fillStyle = f.color;
    ctx.textAlign = "left";

    const hpFrac = Math.max(0, f.hp) / f.maxHp;
    bar(ctx, x0, y0, bw, hpH, hpFrac, hpFrac < 0.25 ? "#ff4d4d" : f.color);
    if (healing(f) && s.phase === "fight") {
      // Pulsing tip on the health bar while it recovers.
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);
      const tipX = x0 + Math.max(hpH, bw * hpFrac);
      ctx.save();
      ctx.shadowColor = "#ffffff";
      ctx.shadowBlur = hpH * 1.5 * pulse;
      ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.5 * pulse})`;
      ctx.beginPath();
      ctx.roundRect(tipX - hpH * 1.2, y0, hpH * 1.2, hpH, hpH / 2);
      ctx.fill();
      ctx.restore();
    }

    const stY = y0 + hpH + z * 0.025;
    const stH = Math.max(5, z * 0.026);
    const st = f.stamina / MAX_STAMINA;
    const tired = f.stamina < MIN_STAMINA_TO_PUNCH;
    bar(ctx, x0, stY, bw, stH, st, tired ? "#ff9f43" : STAMINA);
    // Tick showing the stamina one punch costs.
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.fillRect(x0 + bw * (MIN_STAMINA_TO_PUNCH / MAX_STAMINA), stY, 1.5, stH);

    ctx.font = `700 ${Math.max(9, z * 0.04)}px system-ui, sans-serif`;
    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fillText(`${f.name.toUpperCase()}`, x0, stY + stH + 3);
    ctx.textAlign = "right";
    ctx.fillText(tired ? "TIRED" : "STAMINA", x0 + bw, stY + stH + 3);
  });
}

function bar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  frac: number,
  color: string,
) {
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();
  if (frac <= 0) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(h, w * frac), h, h / 2);
  ctx.fill();
}

function drawButtons(ctx: CanvasRenderingContext2D, s: FightState, f: Fighter) {
  for (const b of buttonsFor(s, f.index)) drawButton(ctx, s, f, b);
}

function drawButton(
  ctx: CanvasRenderingContext2D,
  s: FightState,
  f: Fighter,
  b: ButtonLayout,
) {
  const hd = f.hands[b.hand];
  const ready = b.kind === "punch" ? canPunch(f, b.hand) && s.phase === "fight" : f.stun <= 0;
  const active = b.kind === "guard" ? hd.guard : hd.phase === "windup";

  ctx.save();
  ctx.translate(b.x, b.y);
  if (f.index === 1) ctx.rotate(Math.PI);

  ctx.globalAlpha = ready || active ? 1 : 0.35;
  if (active) {
    ctx.shadowColor = f.color;
    ctx.shadowBlur = b.r * 0.6;
  }
  ctx.fillStyle = active ? f.color : hexAlpha(f.color, 0.18);
  ctx.beginPath();
  ctx.arc(0, 0, b.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = Math.max(2, b.r * 0.07);
  ctx.strokeStyle = f.color;
  ctx.stroke();

  const ink = active ? BG : f.color;
  if (b.kind === "punch") drawFist(ctx, b.r * 0.42, ink, b.hand);
  else drawShield(ctx, b.r * 0.42, ink);

  // Label only while the button is big enough to fit it.
  if (b.r >= 28) {
    ctx.font = `800 ${b.r * 0.22}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = ink;
    ctx.fillText(b.kind === "punch" ? "PUNCH" : "GUARD", 0, b.r * 0.6);
  }

  // Little pulse while the punch is winding up.
  if (b.kind === "punch" && hd.phase === "windup") {
    const p = hd.t / hd.windup;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, b.r * (1 + 0.25 * p), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Simple boxing glove: rounded mitt + cuff. Mirrored for the left hand. */
function drawFist(ctx: CanvasRenderingContext2D, r: number, color: string, hand: HandIndex) {
  ctx.save();
  if (hand === 0) ctx.scale(-1, 1);
  ctx.fillStyle = color;
  ctx.translate(0, -r * 0.25);
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.15, r * 0.72, r * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  // Thumb
  ctx.beginPath();
  ctx.ellipse(-r * 0.62, r * 0.05, r * 0.25, r * 0.35, -0.4, 0, Math.PI * 2);
  ctx.fill();
  // Cuff
  ctx.beginPath();
  ctx.roundRect(-r * 0.5, r * 0.4, r, r * 0.38, r * 0.1);
  ctx.fill();
  ctx.restore();
}

function drawShield(ctx: CanvasRenderingContext2D, r: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.translate(0, -r * 0.3);
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.85);
  ctx.lineTo(r * 0.75, -r * 0.55);
  ctx.lineTo(r * 0.7, r * 0.05);
  ctx.quadraticCurveTo(r * 0.55, r * 0.65, 0, r * 0.95);
  ctx.quadraticCurveTo(-r * 0.55, r * 0.65, -r * 0.7, r * 0.05);
  ctx.lineTo(-r * 0.75, -r * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/* ------------------------------------------------------------------ */

function hexAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a))})`;
}
