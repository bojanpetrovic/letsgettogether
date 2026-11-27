import {
  buttonsFor,
  canPunch,
  fighterPos,
  healing,
  MAX_STAMINA,
  MIN_STAMINA_TO_PUNCH,
  ringRect,
  zoneHeight,
  type ButtonLayout,
  type Fighter,
  type FightState,
  type Hand,
  type HandIndex,
} from "./engine";

const BG = "#0b0b1a";
const MAT = "#15152b";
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
  drawRing(ctx, s);
  // The fighter being hit is drawn first so the attacker's glove is on top.
  for (const f of s.fighters) drawFighter(ctx, s, f, now);
  drawSparks(ctx, s);
  drawTexts(ctx, s);
  drawIntro(ctx, s);
  ctx.restore();

  for (const f of s.fighters) drawButtons(ctx, s, f);
}

/* ------------------------------------------------------------------ */
/* Ring + fighters                                                     */
/* ------------------------------------------------------------------ */

function drawRing(ctx: CanvasRenderingContext2D, s: FightState) {
  const r = ringRect(s);
  const pad = s.w * 0.025;
  ctx.save();
  ctx.fillStyle = MAT;
  ctx.beginPath();
  ctx.roundRect(r.x + pad, r.y + pad, r.w - 2 * pad, r.h - 2 * pad, s.w * 0.03);
  ctx.fill();
  // Ropes
  ctx.lineWidth = Math.max(1.5, s.w * 0.004);
  ["rgba(255,255,255,0.18)", "rgba(255,77,109,0.35)", "rgba(61,155,255,0.35)"].forEach(
    (c, i) => {
      const inset = pad + i * s.w * 0.012;
      ctx.strokeStyle = c;
      ctx.beginPath();
      ctx.roundRect(r.x + inset, r.y + inset, r.w - 2 * inset, r.h - 2 * inset, s.w * 0.03);
      ctx.stroke();
    },
  );
  // Corner posts: red near the bottom fighter, blue near the top.
  const post = s.w * 0.018;
  for (const [x, y, c] of [
    [r.x + pad, r.y + pad, "#3d9bff"],
    [r.x + r.w - pad, r.y + pad, "#3d9bff"],
    [r.x + pad, r.y + r.h - pad, "#ff4d6d"],
    [r.x + r.w - pad, r.y + r.h - pad, "#ff4d6d"],
  ] as const) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(x, y, post, 0, Math.PI * 2);
    ctx.fill();
  }
  // Centre line
  ctx.strokeStyle = "rgba(255,255,255,0.05)";
  ctx.setLineDash([s.w * 0.02, s.w * 0.02]);
  ctx.beginPath();
  ctx.moveTo(r.x + pad * 2, r.y + r.h / 2);
  ctx.lineTo(r.x + r.w - pad * 2, r.y + r.h / 2);
  ctx.stroke();
  ctx.restore();
}

/** Fighter-local → screen: +lx is the fighter's right, +ly is forward. */
function local(s: FightState, f: Fighter) {
  const p = fighterPos(s, f.index);
  return (lx: number, ly: number): [number, number] =>
    f.index === 0 ? [p.x + lx, p.y - ly] : [p.x - lx, p.y + ly];
}

const ease = (t: number) => 1 - (1 - t) * (1 - t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function gloveLocal(s: FightState, f: Fighter, hand: HandIndex, hd: Hand): [number, number] {
  const u = s.w;
  const side = hand === 0 ? -1 : 1;
  const idle: [number, number] = [side * u * 0.12, u * 0.075];
  const guard: [number, number] = [side * u * 0.05, u * 0.12];
  const back: [number, number] = [side * u * 0.14, u * 0.035];
  const reach = Math.abs(fighterPos(s, 1).y - fighterPos(s, 0).y) - u * 0.11;
  const target: [number, number] = [side * u * 0.035, reach];
  const mix = (a: [number, number], b: [number, number], t: number): [number, number] => [
    lerp(a[0], b[0], t),
    lerp(a[1], b[1], t),
  ];

  if (hd.guard) return guard;
  if (hd.phase === "windup") {
    const p = hd.t / hd.windup;
    // Pull back (the tell), then snap forward at the very end.
    return p < 0.7 ? mix(idle, back, ease(p / 0.7)) : mix(back, target, ease((p - 0.7) / 0.3));
  }
  if (hd.phase === "recover") {
    const p = Math.min(1, hd.t / 0.22);
    const from: [number, number] =
      hd.outcome === "hit" ? target : [target[0], target[1] - u * 0.06];
    return mix(from, idle, ease(p));
  }
  return idle;
}

function drawFighter(ctx: CanvasRenderingContext2D, s: FightState, f: Fighter, now: number) {
  const u = s.w;
  const to = local(s, f);
  const knockBack = f.knock * u * 0.035;

  ctx.save();
  // Shoulders / body
  const [bx, by] = to(0, -knockBack * 0.4);
  ctx.fillStyle = shade(f.color, -0.45);
  ctx.beginPath();
  ctx.ellipse(bx, by, u * 0.16, u * 0.055, 0, 0, Math.PI * 2);
  ctx.fill();

  // Head
  const [hx, hy] = to(0, u * 0.02 - knockBack);
  const headR = u * 0.058;
  ctx.fillStyle = shade(f.color, -0.2);
  ctx.beginPath();
  ctx.arc(hx, hy, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = u * 0.008;
  ctx.strokeStyle = shade(f.color, 0.25);
  ctx.stroke();
  if (f.knock > 0) {
    ctx.fillStyle = `rgba(255,255,255,${f.knock * 0.7})`;
    ctx.beginPath();
    ctx.arc(hx, hy, headR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Gloves
  for (const hand of [0, 1] as HandIndex[]) {
    const hd = f.hands[hand];
    const [gx, gy] = to(...gloveLocal(s, f, hand, hd));
    ctx.save();
    if (hd.guard) {
      ctx.shadowColor = "#ffffff";
      ctx.shadowBlur = u * 0.04;
    }
    ctx.fillStyle = f.color;
    ctx.beginPath();
    ctx.arc(gx, gy, u * 0.045, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = u * 0.007;
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.stroke();
    ctx.restore();
  }

  // Seeing stars when stunned or badly dazed.
  if (f.stun > 0.25 || f.daze > 0.45) {
    const n = 3;
    for (let i = 0; i < n; i++) {
      const a = now * 0.006 + (i * Math.PI * 2) / n;
      drawStar(ctx, hx + Math.cos(a) * headR * 1.5, hy + Math.sin(a) * headR * 0.8, u * 0.016);
    }
  }
  ctx.restore();
}

function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.fillStyle = "#ffd23d";
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.45;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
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
    const [x, y] = local(s, f)(0, -s.w * (0.11 + 0.03 * k));
    ctx.save();
    ctx.translate(x, y);
    if (f.index === 1) ctx.rotate(Math.PI);
    const pop = Math.min(1, t.age / 0.08);
    ctx.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
    ctx.globalAlpha = k > 0.6 ? (1 - k) / 0.4 : 1;
    ctx.font = `900 ${s.w * 0.065}px system-ui, sans-serif`;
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

/** Lighten (amt > 0) or darken (amt < 0) a hex colour. */
function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) =>
    Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt));
  return `rgb(${ch((n >> 16) & 255)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}
