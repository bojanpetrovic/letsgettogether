import {
  carLength,
  controlsFor,
  currentLap,
  position,
  trackArea,
  wrongWay,
  zoneHeight,
  type Car,
  type RaceState,
  type Rect,
} from "./engine";

const BG = "#0b0b1a";
const GRASS = "#1b4a2a";
const ASPHALT = "#3b3b47";
const GAS = "#7dff6b";
const BRAKE = "#ff9f43";

export function drawRace(ctx: CanvasRenderingContext2D, s: RaceState, now: number) {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, s.w, s.h);
  drawCircuit(ctx, s);
  drawDust(ctx, s);
  for (const car of s.cars) drawCar(ctx, s, car);
  drawLights(ctx, s);
  for (const i of [0, 1]) drawZone(ctx, s, i, now);
}

/* ------------------------------------------------------------------ */
/* Circuit                                                             */
/* ------------------------------------------------------------------ */

function tracePath(ctx: CanvasRenderingContext2D, s: RaceState) {
  const t = s.track;
  ctx.beginPath();
  ctx.moveTo(t.x[0], t.y[0]);
  for (let i = 1; i < t.x.length; i++) ctx.lineTo(t.x[i], t.y[i]);
  ctx.closePath();
}

function drawCircuit(ctx: CanvasRenderingContext2D, s: RaceState) {
  const a = trackArea(s);
  const t = s.track;
  ctx.save();
  ctx.fillStyle = GRASS;
  ctx.fillRect(a.x, a.y, a.w, a.h);
  // Subtle mowing stripes
  ctx.fillStyle = "rgba(255,255,255,0.025)";
  const stripe = a.h / 12;
  for (let i = 0; i < 12; i += 2) ctx.fillRect(a.x, a.y + i * stripe, a.w, stripe);

  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  // Kerbs: red and white stripes along both edges.
  const kerb = t.width * 0.16;
  tracePath(ctx, s);
  ctx.lineWidth = t.width + kerb * 2;
  ctx.strokeStyle = "#f4f4f4";
  ctx.stroke();
  ctx.setLineDash([kerb * 1.6, kerb * 1.6]);
  ctx.strokeStyle = "#e0303f";
  ctx.stroke();
  ctx.setLineDash([]);
  // Tarmac
  ctx.lineWidth = t.width;
  ctx.strokeStyle = ASPHALT;
  ctx.stroke();
  // Centre line
  ctx.lineWidth = Math.max(1, t.width * 0.04);
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.setLineDash([t.width * 0.3, t.width * 0.35]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Checkered start/finish line across the road at sample 0.
  const nx = -t.dy[0];
  const ny = t.dx[0];
  const cols = 6;
  const sq = t.width / cols;
  for (let row = 0; row < 2; row++) {
    for (let c = 0; c < cols; c++) {
      const off = -t.width / 2 + (c + 0.5) * sq;
      const along = (row - 0.5) * sq;
      const cx = t.x[0] + nx * off + t.dx[0] * along;
      const cy = t.y[0] + ny * off + t.dy[0] * along;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.atan2(t.dy[0], t.dx[0]));
      ctx.fillStyle = (row + c) % 2 ? "#111" : "#fff";
      ctx.fillRect(-sq / 2, -sq / 2, sq, sq);
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawDust(ctx: CanvasRenderingContext2D, s: RaceState) {
  const r = carLength(s) * 0.35;
  for (const d of s.dust) {
    ctx.fillStyle = `rgba(160,130,90,${0.45 * (1 - d.age / 0.6)})`;
    ctx.beginPath();
    ctx.arc(d.x, d.y, r * (1 + d.age * 2), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCar(ctx: CanvasRenderingContext2D, s: RaceState, car: Car) {
  const L = carLength(s);
  const W = L * 0.56;
  const ctl = s.controls[car.index];
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.heading);
  // Shadow
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.roundRect(-L / 2 + 1.5, -W / 2 + 2, L, W, W * 0.3);
  ctx.fill();
  // Wheels
  ctx.fillStyle = "#0d0d12";
  for (const [wx, wy] of [
    [L * 0.28, -W * 0.55],
    [L * 0.28, W * 0.55],
    [-L * 0.3, -W * 0.55],
    [-L * 0.3, W * 0.55],
  ]) {
    ctx.fillRect(wx - L * 0.1, wy - W * 0.12, L * 0.2, W * 0.24);
  }
  // Body
  ctx.fillStyle = car.color;
  ctx.beginPath();
  ctx.roundRect(-L / 2, -W / 2, L, W, W * 0.35);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  ctx.lineWidth = Math.max(1, L * 0.05);
  ctx.stroke();
  // Windscreen + roof
  ctx.fillStyle = "rgba(10,10,25,0.85)";
  ctx.beginPath();
  ctx.roundRect(L * 0.02, -W * 0.32, L * 0.2, W * 0.64, W * 0.12);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.fillRect(-L * 0.22, -W * 0.28, L * 0.22, W * 0.56);
  // Brake lights
  if (ctl.brake && s.phase !== "countdown") {
    ctx.fillStyle = "#ff2a2a";
    ctx.shadowColor = "#ff2a2a";
    ctx.shadowBlur = L * 0.4;
    ctx.fillRect(-L / 2 - 0.5, -W * 0.4, L * 0.07, W * 0.22);
    ctx.fillRect(-L / 2 - 0.5, W * 0.18, L * 0.07, W * 0.22);
  }
  ctx.restore();
}

/** Start lights: three reds come on one by one, then all green with GO! */
function drawLights(ctx: CanvasRenderingContext2D, s: RaceState) {
  const a = trackArea(s);
  const sinceGo = s.time;
  if (s.phase === "race" && sinceGo > 1) return;
  if (s.phase === "over") return;
  const lit = s.phase === "countdown" ? Math.min(3, 4 - Math.ceil(s.countdown)) : 3;
  const green = s.phase === "race";
  const r = Math.min(a.w, a.h) * 0.045;
  const cx = s.track.infield.x;
  const cy = s.track.infield.y;
  ctx.save();
  ctx.globalAlpha = green ? Math.max(0, 1 - sinceGo) : 1;
  ctx.fillStyle = "rgba(10,10,20,0.85)";
  ctx.beginPath();
  ctx.roundRect(cx - r * 4.2, cy - r * 1.5, r * 8.4, r * 3, r);
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    const on = i < lit;
    const color = green ? "#3dff7a" : "#ff3344";
    ctx.fillStyle = on ? color : "#2a2a36";
    if (on) {
      ctx.shadowColor = color;
      ctx.shadowBlur = r;
    }
    ctx.beginPath();
    ctx.arc(cx + (i - 1) * r * 2.7, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  if (green) {
    ctx.font = `900 ${r * 2.2}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#3dff7a";
    for (const flip of [false, true]) {
      ctx.save();
      ctx.translate(cx, cy + (flip ? -r * 3.2 : r * 3.2));
      if (flip) ctx.rotate(Math.PI);
      ctx.fillText("GO!", 0, 0);
      ctx.restore();
    }
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Control zones                                                       */
/* ------------------------------------------------------------------ */

function drawZone(ctx: CanvasRenderingContext2D, s: RaceState, i: number, now: number) {
  const car = s.cars[i];
  const ctl = s.controls[i];
  const z = zoneHeight(s);
  const c = controlsFor(s, i);

  // Tinted zone + HUD, drawn in the player's own orientation.
  ctx.save();
  if (i === 0) ctx.translate(0, s.h - z);
  else {
    ctx.translate(s.w, z);
    ctx.rotate(Math.PI);
  }
  const g = ctx.createLinearGradient(0, z, 0, 0);
  g.addColorStop(0, hexAlpha(car.color, 0.16));
  g.addColorStop(1, hexAlpha(car.color, 0.03));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s.w, z);

  const fs = Math.max(11, z * 0.085);
  ctx.textBaseline = "middle";
  ctx.font = `800 ${fs}px system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  const lapText = car.finished ? "FINISHED" : `LAP ${currentLap(s, car)}/${s.config.laps}`;
  ctx.fillText(lapText, s.w * 0.05, z * 0.1);
  ctx.textAlign = "right";
  ctx.fillStyle = car.color;
  ctx.font = `900 ${fs * 1.25}px system-ui, sans-serif`;
  const pos = position(s, car);
  ctx.fillText(pos === 1 ? "1st" : "2nd", s.w * 0.95, z * 0.1);

  // Warnings in the middle of the HUD row.
  let note: string | null = null;
  let noteColor = "#ffffff";
  if (s.phase === "race" && wrongWay(car)) {
    note = "WRONG WAY";
    noteColor = "#ff4d4d";
  } else if (s.phase === "race" && !car.finished && currentLap(s, car) === s.config.laps && s.config.laps > 1) {
    note = "FINAL LAP";
    noteColor = "#ffd23d";
  }
  if (note && (note !== "WRONG WAY" || Math.floor(now / 250) % 2 === 0)) {
    ctx.textAlign = "center";
    ctx.font = `900 ${fs}px system-ui, sans-serif`;
    ctx.fillStyle = noteColor;
    ctx.fillText(note, s.w * 0.5, z * 0.1);
  }
  ctx.restore();

  drawWheel(ctx, c.wheel, ctl.wheel + (i === 1 ? Math.PI : 0), ctl.wheelHeld, car.color);
  drawPedal(ctx, c.brake, "BRAKE", BRAKE, ctl.brake ? 1 : 0, i === 1, car.color);
  drawPedal(ctx, c.gas, "GAS", GAS, ctl.gas, i === 1, car.color, true);
}

function drawWheel(
  ctx: CanvasRenderingContext2D,
  w: { x: number; y: number; r: number },
  angle: number,
  held: boolean,
  color: string,
) {
  ctx.save();
  ctx.translate(w.x, w.y);
  ctx.rotate(angle);
  if (held) {
    ctx.shadowColor = color;
    ctx.shadowBlur = w.r * 0.35;
  }
  // Rim
  ctx.lineWidth = w.r * 0.2;
  ctx.strokeStyle = "#20202c";
  ctx.beginPath();
  ctx.arc(0, 0, w.r * 0.88, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.lineWidth = w.r * 0.05;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, w.r * 0.98, 0, Math.PI * 2);
  ctx.stroke();
  // Spokes: left, right and down (a classic three-spoke wheel).
  ctx.strokeStyle = "#2c2c3a";
  ctx.lineWidth = w.r * 0.16;
  ctx.lineCap = "round";
  for (const a of [Math.PI, 0, Math.PI / 2]) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * w.r * 0.8, Math.sin(a) * w.r * 0.8);
    ctx.stroke();
  }
  // Hub
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, w.r * 0.22, 0, Math.PI * 2);
  ctx.fill();
  // Top-centre marker shows how far it is turned.
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(-w.r * 0.07, -w.r * 1.0, w.r * 0.14, w.r * 0.24, w.r * 0.04);
  ctx.fill();
  ctx.restore();
}

function drawPedal(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  label: string,
  accent: string,
  /** 0 = released … 1 = fully pressed. */
  level: number,
  flipped: boolean,
  color: string,
  /** Show how far it is pushed as a fill from the player's end. */
  meter = false,
) {
  const pressed = level > 0;
  const inset = pressed ? Math.min(r.w, r.h) * 0.05 : 0;
  const x = r.x + inset;
  const y = r.y + inset;
  const w = r.w - inset * 2;
  const h = r.h - inset * 2;
  ctx.save();
  if (pressed) {
    ctx.shadowColor = accent;
    ctx.shadowBlur = w * 0.4;
  }
  const solid = pressed && !meter;
  ctx.fillStyle = solid ? accent : "#24242f";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, w * 0.18);
  ctx.fill();
  ctx.shadowBlur = 0;
  if (meter) {
    // Fill from the player's end up to the throttle level.
    ctx.save();
    ctx.clip();
    if (pressed) {
      const fh = h * level;
      ctx.fillStyle = accent;
      ctx.fillRect(x, flipped ? y : y + h - fh, w, fh);
    }
    // Faint hint that the pedal goes further: an arrow at the far end.
    ctx.fillStyle = pressed ? "rgba(255,255,255,0.35)" : hexAlpha(accent, 0.45);
    const ay = flipped ? y + h * 0.9 : y + h * 0.1;
    const dir = flipped ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(x + w / 2, ay + dir * h * 0.05);
    ctx.lineTo(x + w * 0.3, ay - dir * h * 0.03);
    ctx.lineTo(x + w * 0.7, ay - dir * h * 0.03);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.lineWidth = 2;
  ctx.strokeStyle = pressed ? "#ffffff" : hexAlpha(color, 0.7);
  ctx.stroke();
  // Grip ridges
  ctx.strokeStyle = solid ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.12)";
  ctx.lineWidth = Math.max(1.5, h * 0.02);
  for (let k = 1; k <= 5; k++) {
    const ly = y + h * (0.12 + k * 0.1);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.2, ly);
    ctx.lineTo(x + w * 0.8, ly);
    ctx.stroke();
  }
  // Label at the end nearest the player.
  ctx.translate(x + w / 2, flipped ? y + h * 0.13 : y + h * 0.87);
  if (flipped) ctx.rotate(Math.PI);
  ctx.font = `900 ${Math.max(10, w * 0.2)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = pressed ? BG : accent;
  ctx.fillText(label, 0, 0);
  ctx.restore();
}

function hexAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
