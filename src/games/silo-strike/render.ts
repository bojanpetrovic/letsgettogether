import {
  BLAST_GROW,
  BLAST_HOLD,
  FACING,
  MAX_AMMO,
  PACKAGE_R,
  RELOAD,
  SILO_R,
  nextBlastRadius,
  siloAlive,
  unit,
  type Blast,
  type Missile,
  type Player,
  type Seat,
  type Silo,
  type SiloState,
} from "./engine";
import { drawBadge, drawPackage } from "./icons";

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const BG = "#090b14";
const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";

/** Smoke trail behind each missile (render-only). */
const trails = new WeakMap<Missile, { x: number; y: number }[]>();

export function drawFrame(
  ctx: CanvasRenderingContext2D,
  s: SiloState,
  view: Rect,
  screenW: number,
  screenH: number,
  now: number,
) {
  const t = now / 1000;
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, screenW, screenH);
  drawRooms(ctx, s, view, screenW, screenH);

  ctx.save();
  ctx.translate(view.x, view.y);
  if (s.shake > 0) {
    const m = s.shake * unit(s) * 0.02;
    ctx.translate(Math.sin(t * 93) * m, Math.cos(t * 71) * m);
  }
  ctx.beginPath();
  ctx.rect(-4, -4, s.w + 8, s.h + 8);
  ctx.clip();

  drawGround(ctx, s, t);
  s.players.forEach((p) => drawBase(ctx, s, p));
  for (const m of s.missiles) drawTrail(ctx, s, m);
  for (const pkg of s.packages) drawPackage(ctx, pkg.kind, pkg.x, pkg.y, unit(s) * PACKAGE_R, t + pkg.vx);
  s.players.forEach((p, i) => p.silos.forEach((silo) => drawSilo(ctx, s, p, i, silo, t)));
  s.players.forEach((p) => {
    if (p.shield > 0) drawShield(ctx, s, p, t);
  });
  for (const m of s.missiles) drawTarget(ctx, s, m, t);
  for (const m of s.missiles) drawMissile(ctx, s, m, t);
  for (const b of s.blasts) drawBlast(ctx, s, b);
  for (const pop of s.pops) drawPop(ctx, s, pop);
  s.players.forEach((p, i) => p.silos.forEach((silo) => silo.aim && drawAim(ctx, s, p, i, silo, t)));
  s.players.forEach((p) => drawStatus(ctx, s, p, t));
  drawToasts(ctx, s);
  if (s.phase === "intro") drawCountdown(ctx, s);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Seat frames                                                         */

/**
 * Run `fn` in a seat's own frame: origin at the middle of that player's
 * edge, x along the edge (their left → right), negative y pointing into the
 * arena. Returns the edge length.
 */
function inSeat(ctx: CanvasRenderingContext2D, s: SiloState, seat: Seat, fn: (len: number) => void) {
  ctx.save();
  if (seat === "bottom") ctx.translate(s.w / 2, s.h);
  else if (seat === "top") ctx.translate(s.w / 2, 0);
  else if (seat === "left") ctx.translate(0, s.h / 2);
  else ctx.translate(s.w, s.h / 2);
  ctx.rotate(FACING[seat]);
  fn(seat === "bottom" || seat === "top" ? s.w : s.h);
  ctx.restore();
}

/** With 3–4 players the space above and below the square is extra touch room. */
function drawRooms(ctx: CanvasRenderingContext2D, s: SiloState, view: Rect, sw: number, sh: number) {
  if (view.y <= 0) return;
  const rooms: [Seat, Rect][] = [
    ["top", { x: 0, y: 0, w: sw, h: view.y }],
    ["bottom", { x: 0, y: view.y + view.h, w: sw, h: sh - view.y - view.h }],
  ];
  for (const [seat, r] of rooms) {
    const p = s.players.find((q) => q.seat === seat);
    if (!p) continue;
    ctx.fillStyle = hexAlpha(p.color, p.alive ? 0.08 : 0.03);
    ctx.fillRect(r.x, r.y, r.w, r.h);
  }
}

/* ------------------------------------------------------------------ */
/* Ground                                                              */

function drawGround(ctx: CanvasRenderingContext2D, s: SiloState, t: number) {
  const u = unit(s);
  const cx = s.w / 2;
  const cy = s.h / 2;
  const far = Math.hypot(cx, cy);
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, far);
  g.addColorStop(0, "#16203a");
  g.addColorStop(0.6, "#0e1426");
  g.addColorStop(1, "#070a14");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s.w, s.h);

  // Map grid.
  const step = u * 0.1;
  ctx.strokeStyle = "rgba(90,140,255,0.06)";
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

  // Radar rings and a slow sweep from the middle.
  ctx.strokeStyle = "rgba(90,200,255,0.08)";
  for (let k = 1; k <= 4; k++) {
    ctx.beginPath();
    ctx.arc(cx, cy, u * 0.12 * k, 0, Math.PI * 2);
    ctx.stroke();
  }
  const a = (t * 0.6) % (Math.PI * 2);
  const sweep = ctx.createConicGradient(a - 0.6, cx, cy);
  sweep.addColorStop(0, "rgba(90,220,255,0)");
  sweep.addColorStop(0.095, "rgba(90,220,255,0.1)");
  sweep.addColorStop(0.1, "rgba(90,220,255,0)");
  ctx.fillStyle = sweep;
  ctx.beginPath();
  ctx.arc(cx, cy, u * 0.48, 0, Math.PI * 2);
  ctx.fill();
}

/** Each player's base: a tinted strip along their edge. */
function drawBase(ctx: CanvasRenderingContext2D, s: SiloState, p: Player) {
  const u = unit(s);
  inSeat(ctx, s, p.seat, (len) => {
    const depth = u * 0.16;
    const g = ctx.createLinearGradient(0, 0, 0, -depth);
    g.addColorStop(0, hexAlpha(p.alive ? p.color : "#555a6e", 0.22));
    g.addColorStop(1, hexAlpha(p.alive ? p.color : "#555a6e", 0));
    ctx.fillStyle = g;
    ctx.fillRect(-len / 2, -depth, len, depth);
    // Perimeter line.
    ctx.setLineDash([u * 0.02, u * 0.015]);
    ctx.strokeStyle = hexAlpha(p.alive ? p.color : "#555a6e", 0.35);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-len / 2, -depth);
    ctx.lineTo(len / 2, -depth);
    ctx.stroke();
    ctx.setLineDash([]);
  });
}

/* ------------------------------------------------------------------ */
/* Silos                                                               */

function drawSilo(ctx: CanvasRenderingContext2D, s: SiloState, p: Player, i: number, silo: Silo, t: number) {
  const u = unit(s);
  const r = u * SILO_R;
  ctx.save();
  ctx.translate(silo.x, silo.y);

  if (!siloAlive(silo)) {
    // Crater, smouldering.
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.3);
    g.addColorStop(0, "#050505");
    g.addColorStop(0.6, "#1d1a1c");
    g.addColorStop(1, "rgba(29,26,28,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.3, 0, Math.PI * 2);
    ctx.fill();
    for (let k = 0; k < 5; k++) {
      const a = k * 1.3 + 0.4;
      ctx.fillStyle = "#3a3438";
      ctx.fillRect(Math.cos(a) * r * 0.8 - 2, Math.sin(a) * r * 0.8 - 2, 4 + (k % 3), 3);
    }
    for (let k = 0; k < 3; k++) {
      const ph = (t * 0.5 + k / 3) % 1;
      ctx.beginPath();
      ctx.arc(Math.sin(k * 2 + t) * r * 0.3, -ph * r * 1.6, r * (0.25 + ph * 0.5), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(70,66,72,${0.4 * (1 - ph)})`;
      ctx.fill();
    }
    const ember = 0.5 + 0.5 * Math.sin(t * 9 + i);
    ctx.fillStyle = `rgba(255,120,40,${0.35 + ember * 0.4})`;
    ctx.beginPath();
    ctx.arc(r * 0.15, r * 0.1, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Concrete pad.
  ctx.fillStyle = "#3b3f4e";
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#232633";
  ctx.lineWidth = 2;
  ctx.stroke();
  // Health ring: one arc per hit point left.
  const max = s.config.armor;
  const gap = 0.25;
  for (let k = 0; k < max; k++) {
    const a0 = -Math.PI / 2 + (k / max) * Math.PI * 2 + gap / 2;
    const a1 = -Math.PI / 2 + ((k + 1) / max) * Math.PI * 2 - gap / 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.05, max === 1 ? 0 : a0, max === 1 ? Math.PI * 2 : a1);
    ctx.strokeStyle = k < silo.hp ? p.color : "rgba(255,255,255,0.12)";
    ctx.lineWidth = r * 0.16;
    ctx.stroke();
  }

  // Barrel, with recoil.
  ctx.save();
  ctx.rotate(silo.angle);
  const back = silo.kick * r * 0.3;
  ctx.fillStyle = "#c9ccd8";
  roundRect(ctx, r * 0.2 - back, -r * 0.2, r * 1.05, r * 0.4, r * 0.1);
  ctx.fill();
  ctx.fillStyle = "#6c7186";
  ctx.fillRect(r * 1.0 - back, -r * 0.22, r * 0.25, r * 0.44);
  if (silo.kick > 0.6) {
    ctx.fillStyle = `rgba(255,220,120,${(silo.kick - 0.6) * 2.5})`;
    ctx.beginPath();
    ctx.arc(r * 1.4, 0, r * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Dome.
  const dome = ctx.createRadialGradient(-r * 0.25, -r * 0.3, 0, 0, 0, r * 0.75);
  dome.addColorStop(0, shade(p.color, 0.45));
  dome.addColorStop(1, shade(p.color, -0.25));
  ctx.fillStyle = dome;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.7, 0, Math.PI * 2);
  ctx.fill();
  if (silo.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${silo.flash * 0.8})`;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Damage smoke.
  if (silo.hp < max) {
    for (let k = 0; k < 2; k++) {
      const ph = (t * 0.7 + k / 2) % 1;
      ctx.beginPath();
      ctx.arc(r * 0.3, -r * 0.2 - ph * r * 1.2, r * (0.15 + ph * 0.35), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(90,90,100,${0.45 * (1 - ph)})`;
      ctx.fill();
    }
  }
  ctx.restore();

  drawAmmo(ctx, s, p, silo);
}

/** Loaded missiles as little pips on the player's side of the silo, plus reload progress. */
function drawAmmo(ctx: CanvasRenderingContext2D, s: SiloState, p: Player, silo: Silo) {
  const u = unit(s);
  const r = u * SILO_R;
  ctx.save();
  ctx.translate(silo.x, silo.y);
  ctx.rotate(FACING[p.seat]);
  // Local: +y is towards the player's edge. Pips go beside the silo.
  const pipW = r * 0.22;
  const pipH = r * 0.55;
  for (let k = 0; k < MAX_AMMO; k++) {
    const x = r * 1.45 + k * pipW * 1.6;
    const loaded = k < silo.ammo;
    ctx.fillStyle = loaded ? (p.rapid > 0 ? "#ff4dc4" : "#f1f1f7") : "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.moveTo(x, -pipH / 2);
    ctx.lineTo(x + pipW / 2, -pipH / 2 + pipW * 0.6);
    ctx.lineTo(x + pipW / 2, pipH / 2);
    ctx.lineTo(x - pipW / 2, pipH / 2);
    ctx.lineTo(x - pipW / 2, -pipH / 2 + pipW * 0.6);
    ctx.closePath();
    ctx.fill();
    // The next one filling up.
    if (k === silo.ammo && silo.reload > 0) {
      const f = Math.min(1, silo.reload / RELOAD);
      ctx.fillStyle = hexAlpha(p.color, 0.8);
      ctx.fillRect(x - pipW / 2, pipH / 2 - pipH * f, pipW, pipH * f);
    }
  }
  ctx.restore();
}

function drawShield(ctx: CanvasRenderingContext2D, s: SiloState, p: Player, t: number) {
  const u = unit(s);
  const fading = p.shield < 2 && Math.sin(t * 20) > 0;
  inSeat(ctx, s, p.seat, (len) => {
    const depth = u * 0.17;
    ctx.beginPath();
    ctx.moveTo(-len / 2, 0);
    ctx.bezierCurveTo(-len / 2, -depth * 1.4, len / 2, -depth * 1.4, len / 2, 0);
    const g = ctx.createLinearGradient(0, 0, 0, -depth);
    g.addColorStop(0, "rgba(61,214,255,0.04)");
    g.addColorStop(1, `rgba(61,214,255,${fading ? 0.05 : 0.18})`);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = `rgba(61,214,255,${fading ? 0.3 : 0.8})`;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  });
}

/* ------------------------------------------------------------------ */
/* Missiles                                                            */

function drawTarget(ctx: CanvasRenderingContext2D, s: SiloState, m: Missile, t: number) {
  if (m.kind === "bomblet") return;
  const color = s.players[m.owner].color;
  const k = unit(s) * 0.018;
  ctx.globalAlpha = 0.5 + 0.4 * Math.sin(t * 10);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(m.tx - k, m.ty - k);
  ctx.lineTo(m.tx + k, m.ty + k);
  ctx.moveTo(m.tx + k, m.ty - k);
  ctx.lineTo(m.tx - k, m.ty + k);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawTrail(ctx: CanvasRenderingContext2D, s: SiloState, m: Missile) {
  let trail = trails.get(m);
  if (!trail) {
    trail = [];
    trails.set(m, trail);
  }
  const last = trail[trail.length - 1];
  if (!last || Math.hypot(last.x - m.x, last.y - m.y) > 3) trail.push({ x: m.x, y: m.y });
  if (trail.length > 40) trail.shift();
  const color = s.players[m.owner].color;
  for (let k = 1; k < trail.length; k++) {
    const f = k / trail.length;
    ctx.strokeStyle = hexAlpha(color, f * 0.55);
    ctx.lineWidth = (m.kind === "bomblet" ? 1.5 : 3) * f + 0.5;
    ctx.beginPath();
    ctx.moveTo(trail[k - 1].x, trail[k - 1].y);
    ctx.lineTo(trail[k].x, trail[k].y);
    ctx.stroke();
  }
}

function drawMissile(ctx: CanvasRenderingContext2D, s: SiloState, m: Missile, t: number) {
  const u = unit(s);
  const color = s.players[m.owner].color;
  const a = Math.atan2(m.ty - m.sy, m.tx - m.sx);
  const len = u * (m.kind === "mega" ? 0.05 : m.kind === "bomblet" ? 0.018 : 0.036);
  const wid = len * (m.kind === "mega" ? 0.34 : 0.28);
  ctx.save();
  ctx.translate(m.x, m.y);
  ctx.rotate(a);
  // Flame.
  const flick = 0.75 + 0.25 * Math.sin(t * 60 + m.sx);
  ctx.fillStyle = "rgba(255,170,60,0.9)";
  ctx.beginPath();
  ctx.moveTo(-len * 0.5, -wid * 0.35);
  ctx.lineTo(-len * (0.5 + 0.55 * flick), 0);
  ctx.lineTo(-len * 0.5, wid * 0.35);
  ctx.fill();
  // Body and nose.
  ctx.fillStyle = "#eef0f6";
  ctx.beginPath();
  ctx.moveTo(len * 0.5, 0);
  ctx.lineTo(len * 0.22, -wid / 2);
  ctx.lineTo(-len * 0.5, -wid / 2);
  ctx.lineTo(-len * 0.5, wid / 2);
  ctx.lineTo(len * 0.22, wid / 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(-len * 0.5, -wid / 2, len * 0.3, wid);
  // Fins.
  ctx.beginPath();
  ctx.moveTo(-len * 0.3, -wid / 2);
  ctx.lineTo(-len * 0.55, -wid);
  ctx.lineTo(-len * 0.5, -wid / 2);
  ctx.moveTo(-len * 0.3, wid / 2);
  ctx.lineTo(-len * 0.55, wid);
  ctx.lineTo(-len * 0.5, wid / 2);
  ctx.fill();
  if (m.kind === "cluster" || m.kind === "mega") {
    ctx.fillStyle = m.kind === "mega" ? "#ff7a3d" : "#c77dff";
    ctx.fillRect(len * 0.05, -wid / 2, len * 0.12, wid);
  }
  ctx.restore();
}

function drawBlast(ctx: CanvasRenderingContext2D, s: SiloState, b: Blast) {
  const color = s.players[b.owner].color;
  const hot = b.t < BLAST_GROW + BLAST_HOLD;
  const fade = hot ? 1 : Math.max(0, 1 - (b.t - BLAST_GROW - BLAST_HOLD) / 0.4);
  const r = Math.max(1, b.r);
  const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, r);
  g.addColorStop(0, `rgba(255,255,235,${fade})`);
  g.addColorStop(0.35, `rgba(255,210,90,${fade * 0.95})`);
  g.addColorStop(0.75, hexAlpha(color, fade * 0.7));
  g.addColorStop(1, hexAlpha(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(255,255,255,${fade * (hot ? 0.7 : 0.3)})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
  ctx.stroke();
}

function drawPop(ctx: CanvasRenderingContext2D, s: SiloState, pop: { x: number; y: number; color: string; t: number }) {
  const u = unit(s);
  const f = pop.t / 0.5;
  ctx.strokeStyle = hexAlpha(pop.color, 1 - f);
  ctx.lineWidth = 2;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const r0 = u * 0.01 + f * u * 0.03;
    const r1 = r0 + u * 0.015;
    ctx.beginPath();
    ctx.moveTo(pop.x + Math.cos(a) * r0, pop.y + Math.sin(a) * r0);
    ctx.lineTo(pop.x + Math.cos(a) * r1, pop.y + Math.sin(a) * r1);
    ctx.stroke();
  }
}

/* ------------------------------------------------------------------ */
/* Aiming and HUD                                                      */

function drawAim(ctx: CanvasRenderingContext2D, s: SiloState, p: Player, i: number, silo: Silo, t: number) {
  const target = silo.aim!;
  const empty = silo.ammo <= 0;
  const color = empty ? "#8a8fa3" : p.color;
  ctx.save();
  ctx.setLineDash([6, 6]);
  ctx.lineDashOffset = -t * 30;
  ctx.strokeStyle = hexAlpha(color, 0.7);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(silo.x, silo.y);
  ctx.lineTo(target.x, target.y);
  ctx.stroke();
  ctx.setLineDash([]);
  // Crosshair the size of the blast.
  const r = nextBlastRadius(s, i);
  ctx.fillStyle = hexAlpha(color, 0.12);
  ctx.beginPath();
  ctx.arc(target.x, target.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    ctx.moveTo(target.x + dx * r * 0.35, target.y + dy * r * 0.35);
    ctx.lineTo(target.x + dx * r * 1.25, target.y + dy * r * 1.25);
  }
  ctx.stroke();
  if (empty) {
    ctx.translate(target.x, target.y);
    ctx.rotate(FACING[p.seat]);
    ctx.fillStyle = "#f1f1f7";
    ctx.font = `800 ${unit(s) * 0.035}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("RELOADING", 0, -r - unit(s) * 0.03);
  }
  ctx.restore();
}

/** Active power-ups as badges along the player's edge. */
function drawStatus(ctx: CanvasRenderingContext2D, s: SiloState, p: Player, t: number) {
  if (!p.alive) return;
  const items: { kind: "mega" | "cluster" | "rapid" | "shield"; text: string; urgent: boolean }[] = [];
  if (p.mega > 0) items.push({ kind: "mega", text: `×${p.mega}`, urgent: false });
  if (p.cluster > 0) items.push({ kind: "cluster", text: `×${p.cluster}`, urgent: false });
  if (p.rapid > 0) items.push({ kind: "rapid", text: `${Math.ceil(p.rapid)}s`, urgent: p.rapid < 2 });
  if (p.shield > 0) items.push({ kind: "shield", text: `${Math.ceil(p.shield)}s`, urgent: p.shield < 2 });
  if (!items.length) return;
  const u = unit(s);
  inSeat(ctx, s, p.seat, (len) => {
    const r = u * 0.03;
    // Between the silos, close to the edge.
    const spots = [-0.14, 0.14, -0.36, 0.36].map((f) => f * len);
    items.forEach((it, k) => {
      const x = spots[k];
      const y = -u * 0.03;
      if (it.urgent && Math.sin(t * 16) > 0) ctx.globalAlpha = 0.4;
      drawBadge(ctx, it.kind, x - r * 0.9, y, r);
      ctx.fillStyle = "#f1f1f7";
      ctx.font = `800 ${r * 1.1}px ${FONT}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(it.text, x + r * 0.35, y + 1);
      ctx.globalAlpha = 1;
    });
  });
}

function drawToasts(ctx: CanvasRenderingContext2D, s: SiloState) {
  const u = unit(s);
  for (const toast of s.toasts) {
    const f = toast.t / 1.4;
    ctx.save();
    ctx.translate(toast.x, toast.y);
    ctx.rotate(FACING[toast.seat]);
    ctx.globalAlpha = Math.min(1, (1 - f) * 2.5);
    ctx.fillStyle = toast.color;
    ctx.strokeStyle = "rgba(0,0,0,0.6)";
    ctx.lineWidth = 4;
    ctx.font = `900 ${u * 0.055 * (1 + Math.max(0, 0.2 - toast.t) * 2)}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const y = -f * u * 0.1;
    ctx.strokeText(toast.text, 0, y);
    ctx.fillText(toast.text, 0, y);
    ctx.restore();
  }
}

function drawCountdown(ctx: CanvasRenderingContext2D, s: SiloState) {
  const u = unit(s);
  const left = 3 - s.phaseT;
  const n = Math.max(1, Math.ceil(left));
  const frac = left - Math.floor(left);
  for (const p of s.players) {
    inSeat(ctx, s, p.seat, () => {
      ctx.globalAlpha = 0.35 + 0.65 * frac;
      ctx.fillStyle = p.color;
      ctx.font = `900 ${u * 0.16}px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(n), 0, -u * 0.3);
      ctx.globalAlpha = 1;
    });
  }
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function hexAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  const alpha = Math.max(0, Math.min(1, a));
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
