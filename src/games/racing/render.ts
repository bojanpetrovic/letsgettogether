import {
  bestLap,
  boxPos,
  carElev,
  carLength,
  controlsFor,
  currentLap,
  lapClock,
  position,
  speedRatio,
  trackArea,
  wrongWay,
  zoneHeight,
  type Car,
  type ItemKind,
  type RaceState,
  type Rect,
} from "./engine";
import type { Track } from "./tracks";

const BG = "#0b0b1a";
const GRASS = "#1b4a2a";
const ASPHALT = "#3b3b47";
const GAS = "#7dff6b";
const BRAKE = "#ff9f43";

export function drawRace(ctx: CanvasRenderingContext2D, s: RaceState, now: number) {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, s.w, s.h);
  drawCircuit(ctx, s, now);
  drawStartGrid(ctx, s);
  updateSkids(s, now);
  drawSkids(ctx, s, now);
  drawDust(ctx, s);
  // Ground level first, then bridge decks, then whatever is up on them.
  drawBoxes(ctx, s, now);
  for (const o of s.oils) if (s.track.elev[o.idx] < 0.5) drawOil(ctx, s, o);
  for (const car of s.cars) if (carElev(s, car) === 0) drawCar(ctx, s, car, now);
  drawBridges(ctx, s);
  for (const o of s.oils) if (s.track.elev[o.idx] >= 0.5) drawOil(ctx, s, o);
  for (const car of s.cars) if (carElev(s, car) > 0) drawCar(ctx, s, car, now);
  drawRockets(ctx, s, now);
  drawSmoke(ctx, s, now);
  drawSparks(ctx, s);
  drawGantry(ctx, s);
  drawTreeTops(ctx, s);
  drawLights(ctx, s);
  for (const i of [0, 1]) drawZone(ctx, s, i, now);
  for (const i of [0, 1]) drawNotes(ctx, s, i, now);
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

function drawCircuit(ctx: CanvasRenderingContext2D, s: RaceState, now: number) {
  const a = trackArea(s);
  const t = s.track;
  const sc = sceneryFor(s);
  ctx.save();
  ctx.fillStyle = GRASS;
  ctx.fillRect(a.x, a.y, a.w, a.h);
  // Subtle mowing stripes
  ctx.fillStyle = "rgba(255,255,255,0.025)";
  const stripe = a.h / 12;
  for (let i = 0; i < 12; i += 2) ctx.fillRect(a.x, a.y + i * stripe, a.w, stripe);
  // Grass tufts and flowers
  for (const d of sc.tufts) {
    ctx.fillStyle = d.flower ? d.color : "rgba(0,0,0,0.12)";
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
  if (sc.pond) drawPond(ctx, sc.pond, now);
  // Run-off sand on the outside of the sharpest corners
  ctx.fillStyle = "#b9a46e";
  for (const g of sc.gravel) {
    ctx.beginPath();
    ctx.ellipse(g.x, g.y, g.rx, g.ry, g.a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(0,0,0,0.08)";
  for (const g of sc.gravel) {
    for (let k = 0; k < 10; k++) {
      const u = noise(g.x + k * 3.7) * 2 - 1;
      const v = noise(g.y + k * 5.3) * 2 - 1;
      ctx.fillRect(g.x + u * g.rx * 0.7, g.y + v * g.ry * 0.6, 1.5, 1.5);
    }
  }
  for (const b of sc.trees) drawTreeShadow(ctx, b);
  if (sc.stand) drawGrandstand(ctx, sc.stand, now);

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
  // White edge lines, then the tarmac
  ctx.lineWidth = t.width;
  ctx.strokeStyle = "#e8e8ee";
  ctx.stroke();
  ctx.lineWidth = t.width * 0.9;
  ctx.strokeStyle = ASPHALT;
  ctx.stroke();
  // Darker racing line worn in by tyres
  ctx.lineWidth = t.width * 0.35;
  ctx.strokeStyle = "rgba(0,0,0,0.12)";
  ctx.stroke();
  // Grain in the tarmac
  for (const g of sc.grain) {
    ctx.fillStyle = g.light ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.16)";
    ctx.fillRect(g.x, g.y, 1.2, 1.2);
  }
  // Skid marks into the corners
  ctx.strokeStyle = "rgba(10,10,14,0.35)";
  ctx.lineWidth = Math.max(1, t.width * 0.05);
  for (const m of sc.skids) {
    ctx.beginPath();
    for (let k = 0; k < m.n; k++) {
      const i = (m.i + k) % t.x.length;
      const x = t.x[i] - t.dy[i] * m.off;
      const y = t.y[i] + t.dx[i] * m.off;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  for (const w of sc.tyres) drawTyreStack(ctx, w);
  for (const b of sc.boards) drawBoard(ctx, b, t.width);
  tracePath(ctx, s);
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

/**
 * The car's outline seen from above (x forward): a long pointed nose, the
 * cockpit, sidepods bulging out, then tapering in to the gearbox.
 */
function bodyPath(ctx: CanvasRenderingContext2D, L: number, W: number) {
  const h = W / 2;
  ctx.beginPath();
  ctx.moveTo(L * 0.76, 0);
  for (const s of [-1, 1]) {
    // Down one side from the nose to the tail, then back up the other.
    const pts =
      s === -1
        ? [
            [L * 0.74, -h * 0.2, L * 0.52, -h * 0.26],
            [L * 0.26, -h * 0.4, L * 0.2, -h * 0.42],
            [L * 0.12, -h * 0.92, L * 0.0, -h * 0.9],
            [-L * 0.3, -h * 0.84, -L * 0.42, -h * 0.55],
            [-L * 0.5, -h * 0.34, -L * 0.54, -h * 0.3],
          ]
        : [
            [-L * 0.56, 0, -L * 0.54, h * 0.3],
            [-L * 0.5, h * 0.34, -L * 0.42, h * 0.55],
            [-L * 0.3, h * 0.84, L * 0.0, h * 0.9],
            [L * 0.12, h * 0.92, L * 0.2, h * 0.42],
            [L * 0.26, h * 0.4, L * 0.52, h * 0.26],
          ];
    for (const [cx, cy, x, y] of pts) ctx.quadraticCurveTo(cx, cy, x, y);
  }
  ctx.quadraticCurveTo(L * 0.74, h * 0.2, L * 0.76, 0);
  ctx.closePath();
}

function drawCar(ctx: CanvasRenderingContext2D, s: RaceState, car: Car, now: number) {
  const L = carLength(s);
  const W = L * 0.56;
  const h = W / 2;
  const ctl = s.controls[car.index];
  const e = carElev(s, car);
  const racing = s.phase !== "countdown";
  ctx.save();
  ctx.translate(car.x, car.y);
  // Nearer the camera up on a bridge.
  ctx.scale(1 + 0.15 * e, 1 + 0.15 * e);
  if (car.shield > 0) {
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.012);
    const blink = car.shield < 1.5 && Math.floor(now / 100) % 2 === 0;
    if (!blink) {
      ctx.fillStyle = `rgba(125,211,255,${0.12 + pulse * 0.08})`;
      ctx.strokeStyle = `rgba(160,225,255,${0.6 + pulse * 0.3})`;
      ctx.lineWidth = Math.max(1.5, L * 0.07);
      ctx.beginPath();
      ctx.arc(L * 0.08, 0, L * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.rotate(car.heading);
  ctx.lineJoin = "round";

  // Shadow (further off when up on a bridge)
  ctx.save();
  ctx.translate(1.5 + e * L * 0.3, 2 + e * L * 0.3);
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  bodyPath(ctx, L, W);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(-L * 0.46, -h * 1.3, L * 0.98, W * 1.3, W * 0.2);
  ctx.fill();
  ctx.restore();

  if (car.boost > 0) {
    // Nitro flame out of the exhaust
    const flick = 0.8 + Math.random() * 0.4;
    const g = ctx.createLinearGradient(-L * 0.56, 0, -L * 0.56 - L * 0.95 * flick, 0);
    g.addColorStop(0, "rgba(255,255,255,0.95)");
    g.addColorStop(0.3, "rgba(80,180,255,0.9)");
    g.addColorStop(1, "rgba(80,120,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-L * 0.56, -W * 0.22);
    ctx.lineTo(-L * 0.56 - L * 0.95 * flick, 0);
    ctx.lineTo(-L * 0.56, W * 0.22);
    ctx.closePath();
    ctx.fill();
  } else if (racing && ctl.pedal > 0.3) {
    // Hot exhaust on the throttle
    const flick = 0.6 + Math.random() * 0.4;
    ctx.fillStyle = `rgba(255,${150 + Math.random() * 60},60,${0.5 * ctl.pedal * flick})`;
    ctx.beginPath();
    ctx.ellipse(-L * 0.62, 0, L * 0.09 * flick, W * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Suspension arms out to the wheels
  ctx.strokeStyle = "#2a2a33";
  ctx.lineWidth = Math.max(1, L * 0.03);
  for (const sy of [-1, 1]) {
    line(ctx, L * 0.3, sy * h * 0.3, L * 0.42, sy * h * 1.05);
    line(ctx, L * 0.5, sy * h * 0.25, L * 0.42, sy * h * 1.05);
    line(ctx, -L * 0.2, sy * h * 0.6, -L * 0.32, sy * h * 1.1);
    line(ctx, -L * 0.42, sy * h * 0.4, -L * 0.32, sy * h * 1.1);
  }

  // Wheels: slim fronts that turn with the steering, fat rears; tread rolls.
  const steer = Math.max(-1, Math.min(1, ctl.wheel / (Math.PI / 2))) * 0.45;
  const roll = (((car.progress / (L * 0.12)) % 1) + 1) % 1;
  for (const [wx, wy, front] of [
    [L * 0.42, -h * 1.05, true],
    [L * 0.42, h * 1.05, true],
    [-L * 0.32, -h * 1.1, false],
    [-L * 0.32, h * 1.1, false],
  ] as const) {
    const tl = front ? L * 0.21 : L * 0.27;
    const tw = front ? W * 0.21 : W * 0.3;
    ctx.save();
    ctx.translate(wx, wy);
    if (front) ctx.rotate(steer);
    ctx.fillStyle = "#101015";
    ctx.beginPath();
    ctx.roundRect(-tl / 2, -tw / 2, tl, tw, tw * 0.25);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    for (let k = 0; k < 3; k++) {
      const x = -tl / 2 + ((k + roll) / 3) * tl;
      ctx.fillRect(x, -tw / 2, Math.max(0.6, tl * 0.06), tw);
    }
    // Coloured sidewall stripe on the outside
    ctx.fillStyle = front ? "#ffd23d" : "#e8e8ee";
    ctx.fillRect(-tl * 0.35, wy < 0 ? -tw / 2 : tw / 2 - Math.max(0.6, tw * 0.12), tl * 0.7, Math.max(0.6, tw * 0.12));
    ctx.restore();
  }

  // Rear wing: wide, with end plates and a pillar
  const dark = shade(car.color, -0.55);
  ctx.fillStyle = "#1c1c24";
  ctx.fillRect(-L * 0.6, -h * 0.12, L * 0.12, h * 0.24);
  ctx.fillStyle = dark;
  ctx.fillRect(-L * 0.66, -h * 1.2, L * 0.13, W * 1.2);
  ctx.fillStyle = car.color;
  ctx.fillRect(-L * 0.6, -h * 1.2, L * 0.04, W * 1.2);
  ctx.fillStyle = "#1c1c24";
  ctx.fillRect(-L * 0.68, -h * 1.28, L * 0.17, h * 0.14);
  ctx.fillRect(-L * 0.68, h * 1.14, L * 0.17, h * 0.14);

  // Body, shaded across so the top catches the light
  const body = ctx.createLinearGradient(0, -h, 0, h);
  body.addColorStop(0, shade(car.color, -0.3));
  body.addColorStop(0.35, shade(car.color, 0.25));
  body.addColorStop(0.65, car.color);
  body.addColorStop(1, shade(car.color, -0.4));
  ctx.fillStyle = body;
  bodyPath(ctx, L, W);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.45)";
  ctx.lineWidth = Math.max(0.8, L * 0.025);
  ctx.stroke();

  // Livery: white stripe down the spine, the nose tip painted white
  ctx.save();
  bodyPath(ctx, L, W);
  ctx.clip();
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.fillRect(-L * 0.5, -W * 0.06, L * 1.3, W * 0.12);
  ctx.fillStyle = "#f4f4f4";
  ctx.fillRect(L * 0.6, -h, L * 0.3, W);
  ctx.fillStyle = car.color;
  ctx.fillRect(L * 0.58, -h, L * 0.03, W);
  ctx.restore();

  // Sidepod air intakes and the engine air box behind the driver
  ctx.fillStyle = "rgba(10,10,18,0.85)";
  for (const sy of [-1, 1]) {
    ctx.beginPath();
    ctx.roundRect(L * 0.02, sy * h * 0.7 - h * 0.1, L * 0.08, h * 0.2, h * 0.08);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(-L * 0.08, 0, L * 0.07, h * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  // Number roundel on the engine cover
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(-L * 0.3, 0, h * 0.26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#111";
  ctx.font = `900 ${h * 0.38}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.save();
  ctx.translate(-L * 0.3, 0);
  ctx.rotate(Math.PI / 2);
  ctx.fillText(String(car.index + 1), 0, h * 0.02);
  ctx.restore();

  // Front wing, ahead of the front wheels
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.roundRect(L * 0.6, -h * 1.22, L * 0.09, W * 1.22, L * 0.03);
  ctx.fill();
  ctx.fillStyle = car.color;
  ctx.fillRect(L * 0.66, -h * 1.22, L * 0.03, W * 1.22);
  ctx.fillStyle = "#1c1c24";
  ctx.fillRect(L * 0.58, -h * 1.3, L * 0.14, h * 0.12);
  ctx.fillRect(L * 0.58, h * 1.18, L * 0.14, h * 0.12);

  // Cockpit, the halo round it, and the driver's helmet with the visor forward
  ctx.fillStyle = "#121218";
  ctx.beginPath();
  ctx.ellipse(L * 0.15, 0, L * 0.13, h * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#cfd2da";
  ctx.lineWidth = Math.max(0.8, L * 0.03);
  ctx.beginPath();
  ctx.ellipse(L * 0.15, 0, L * 0.15, h * 0.4, 0, -Math.PI * 0.55, Math.PI * 0.55);
  ctx.stroke();
  ctx.fillStyle = "#ffd23d";
  ctx.beginPath();
  ctx.arc(L * 0.12, 0, h * 0.27, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1b2a4a";
  ctx.beginPath();
  ctx.arc(L * 0.12, 0, h * 0.27, -Math.PI * 0.38, Math.PI * 0.38);
  ctx.lineTo(L * 0.12 + h * 0.1, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.beginPath();
  ctx.arc(L * 0.1, -h * 0.1, h * 0.07, 0, Math.PI * 2);
  ctx.fill();

  // Rain light on the gearbox: glows red under braking
  const braking = ctl.pedal < 0 && racing;
  ctx.fillStyle = braking ? "#ff2a2a" : "#5a1010";
  if (braking) {
    ctx.shadowColor = "#ff2a2a";
    ctx.shadowBlur = L * 0.5;
  }
  ctx.fillRect(-L * 0.58, -h * 0.14, L * 0.05, h * 0.28);
  ctx.shadowBlur = 0;
  ctx.restore();
  if (car.spin > 0) {
    // Dizzy stars circling a spun-out car
    for (let k = 0; k < 3; k++) {
      const a = now * 0.012 + (k * Math.PI * 2) / 3;
      drawStar(ctx, car.x + Math.cos(a) * L * 0.75, car.y + Math.sin(a) * L * 0.45 - L * 0.3, L * 0.18, "#ffd23d");
    }
  }
}

function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

/* ------------------------------------------------------------------ */
/* Skid marks and tyre smoke (remembered per race, drawing only)       */
/* ------------------------------------------------------------------ */

interface Skid {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
}
interface Puff {
  x: number;
  y: number;
  t: number;
  r: number;
}
const skidsOf = new WeakMap<RaceState, { marks: Skid[]; puffs: Puff[]; last: ({ x: number; y: number }[] | null)[] }>();
const SKID_LIFE = 9000;
const PUFF_LIFE = 700;

/** Cars sliding (hard cornering at speed, heavy braking, spinning) lay rubber and smoke. */
function updateSkids(s: RaceState, now: number) {
  let m = skidsOf.get(s);
  if (!m) {
    m = { marks: [], puffs: [], last: s.cars.map(() => null) };
    skidsOf.set(s, m);
  }
  const L = carLength(s);
  const W = L * 0.56;
  for (const car of s.cars) {
    const ctl = s.controls[car.index];
    const sp = speedRatio(s, car);
    const turning = Math.abs(ctl.wheel) / (Math.PI / 2);
    const sliding =
      s.phase === "race" &&
      carElev(s, car) === 0 &&
      !car.offTrack &&
      (car.spin > 0 || (turning > 0.6 && sp > 0.5) || (ctl.pedal < -0.6 && sp > 0.45));
    if (!sliding) {
      m.last[car.index] = null;
      continue;
    }
    const c = Math.cos(car.heading);
    const sn = Math.sin(car.heading);
    const wheels = [-1, 1].map((side) => ({
      x: car.x - c * L * 0.32 - sn * side * W * 0.55,
      y: car.y - sn * L * 0.32 + c * side * W * 0.55,
    }));
    const prev = m.last[car.index];
    if (prev) {
      wheels.forEach((w, k) => m.marks.push({ x0: prev[k].x, y0: prev[k].y, x1: w.x, y1: w.y, t: now }));
      if (Math.random() < 0.5) {
        const w = wheels[Math.random() < 0.5 ? 0 : 1];
        m.puffs.push({ x: w.x, y: w.y, t: now, r: L * (0.25 + Math.random() * 0.2) });
      }
    }
    m.last[car.index] = wheels;
  }
  m.marks = m.marks.filter((k) => now - k.t < SKID_LIFE).slice(-700);
  m.puffs = m.puffs.filter((p) => now - p.t < PUFF_LIFE).slice(-80);
}

function drawSkids(ctx: CanvasRenderingContext2D, s: RaceState, now: number) {
  const m = skidsOf.get(s);
  if (!m) return;
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(1, carLength(s) * 0.14);
  for (const k of m.marks) {
    ctx.strokeStyle = `rgba(12,12,16,${0.4 * (1 - (now - k.t) / SKID_LIFE)})`;
    line(ctx, k.x0, k.y0, k.x1, k.y1);
  }
}

function drawSmoke(ctx: CanvasRenderingContext2D, s: RaceState, now: number) {
  const m = skidsOf.get(s);
  if (!m) return;
  for (const p of m.puffs) {
    const k = (now - p.t) / PUFF_LIFE;
    ctx.fillStyle = `rgba(225,225,232,${0.35 * (1 - k)})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * (0.6 + k), 0, Math.PI * 2);
    ctx.fill();
  }
}

/* ------------------------------------------------------------------ */
/* Start, bridges, items                                               */
/* ------------------------------------------------------------------ */

/** Painted grid slots behind the line, where the cars line up. */
function drawStartGrid(ctx: CanvasRenderingContext2D, s: RaceState) {
  const t = s.track;
  const n = t.x.length;
  const L = carLength(s);
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = Math.max(1, t.width * 0.035);
  for (const row of [0, 1]) {
    const back = Math.round((L * (1.4 + row * 2.2)) / t.step);
    const i = (n - back) % n;
    const nx = -t.dy[i];
    const ny = t.dx[i];
    for (const side of [1, -1]) {
      const off = side * t.width * 0.22;
      const cx = t.x[i] + nx * off;
      const cy = t.y[i] + ny * off;
      const fx = t.dx[i] * L * 0.75;
      const fy = t.dy[i] * L * 0.75;
      const hx = nx * t.width * 0.17;
      const hy = ny * t.width * 0.17;
      // A bracket: front bar across the slot plus two short sides.
      ctx.beginPath();
      ctx.moveTo(cx + fx - hx - t.dx[i] * L * 0.5, cy + fy - hy - t.dy[i] * L * 0.5);
      ctx.lineTo(cx + fx - hx, cy + fy - hy);
      ctx.lineTo(cx + fx + hx, cy + fy + hy);
      ctx.lineTo(cx + fx + hx - t.dx[i] * L * 0.5, cy + fy + hy - t.dy[i] * L * 0.5);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** START/FINISH gantry over the line, with its own row of lights. */
function drawGantry(ctx: CanvasRenderingContext2D, s: RaceState) {
  const t = s.track;
  const span = t.width * 1.45;
  const thick = t.width * 0.16;
  ctx.save();
  ctx.translate(t.x[0], t.y[0]);
  ctx.rotate(Math.atan2(t.dy[0], t.dx[0]) + Math.PI / 2);
  // Shadow, beam, posts
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.fillRect(-span / 2 + thick * 0.6, -thick / 2 + thick * 0.8, span, thick);
  ctx.fillStyle = "#2c2c38";
  ctx.fillRect(-span / 2, -thick / 2, span, thick);
  const sq = thick / 2;
  for (let k = 0; k * sq < span; k++) {
    for (const r of [0, 1]) {
      if ((k + r) % 2) continue;
      ctx.fillStyle = "#f4f4f4";
      ctx.fillRect(-span / 2 + k * sq, -thick / 2 + r * sq, Math.min(sq, span - k * sq), sq);
    }
  }
  ctx.fillStyle = "#5a5a68";
  for (const x of [-span / 2, span / 2]) {
    ctx.beginPath();
    ctx.arc(x, 0, thick * 0.75, 0, Math.PI * 2);
    ctx.fill();
  }
  // Little lights mirroring the big start lights
  const lit = s.phase === "countdown" ? Math.min(3, 4 - Math.ceil(s.countdown)) : 3;
  const green = s.phase !== "countdown";
  for (let k = 0; k < 3; k++) {
    const on = green ? s.time < 1.5 : k < lit;
    ctx.fillStyle = on ? (green ? "#3dff7a" : "#ff3344") : "#15151c";
    ctx.beginPath();
    ctx.arc((k - 1) * thick * 1.2, 0, thick * 0.32, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Bridge decks: drawn over the road they cross, with a shadow beneath. */
function drawBridges(ctx: CanvasRenderingContext2D, s: RaceState) {
  const t = s.track;
  const n = t.x.length;
  const W = t.width;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "butt";
  for (const b of t.bridges) {
    const idx: number[] = [];
    for (let i = b.from; ; i = (i + 1) % n) {
      idx.push(i);
      if (i === b.to) break;
    }
    const path = (ox: number, oy: number) => {
      ctx.beginPath();
      idx.forEach((i, k) => {
        const e = t.elev[i];
        const x = t.x[i] + ox * e;
        const y = t.y[i] + oy * e;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
    };
    // Shadow cast on the road below
    ctx.strokeStyle = "rgba(0,0,0,0.38)";
    ctx.lineWidth = W * 1.25;
    path(W * 0.35, W * 0.45);
    ctx.stroke();
    // Concrete deck with railings
    path(0, 0);
    ctx.strokeStyle = "#4a4a56";
    ctx.lineWidth = W * 1.36;
    ctx.stroke();
    ctx.strokeStyle = "#b4b4c0";
    ctx.lineWidth = W * 1.24;
    ctx.stroke();
    ctx.strokeStyle = "#7b7b88";
    ctx.lineWidth = W * 1.08;
    ctx.setLineDash([W * 0.08, W * 0.14]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = ASPHALT;
    ctx.lineWidth = W * 0.94;
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = Math.max(1, W * 0.04);
    ctx.setLineDash([W * 0.3, W * 0.35]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

const ITEM_COLORS = ["#ff4d6d", "#ffd23d", "#7dff6b", "#3d9bff", "#c77dff"];

function drawBoxes(ctx: CanvasRenderingContext2D, s: RaceState, now: number) {
  const size = s.track.width * 0.26;
  for (const [k, b] of s.boxes.entries()) {
    const grow = b.respawn > 0 ? Math.max(0, 1 - b.respawn / 0.35) : 1;
    if (b.respawn > 0.35) continue;
    const p = boxPos(s, b);
    const c = ITEM_COLORS[(Math.floor(now / 200) + k) % ITEM_COLORS.length];
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.fillRect(-size / 2 + 2, -size / 2 + 3, size, size);
    ctx.rotate(now * 0.002 + k);
    ctx.scale(grow, grow);
    ctx.shadowColor = c;
    ctx.shadowBlur = size * 0.6;
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.roundRect(-size / 2, -size / 2, size, size, size * 0.2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = Math.max(1, size * 0.08);
    ctx.stroke();
    ctx.rotate(-(now * 0.002 + k));
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${size * 0.75}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("?", 0, size * 0.04);
    ctx.restore();
  }
}

function drawOil(ctx: CanvasRenderingContext2D, s: RaceState, o: { x: number; y: number; age: number }) {
  const r = s.track.width * 0.3 * Math.min(1, o.age / 0.25);
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.globalAlpha = Math.min(1, (25 - o.age) / 2);
  ctx.fillStyle = "#0b0b0e";
  ctx.beginPath();
  for (let k = 0; k <= 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    const rr = r * (0.8 + 0.25 * noise(k * 3.1 + o.x));
    if (k === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  // Rainbow sheen
  const g = ctx.createRadialGradient(-r * 0.2, -r * 0.25, 0, 0, 0, r * 0.8);
  g.addColorStop(0, "rgba(255,255,255,0.35)");
  g.addColorStop(0.35, "rgba(120,80,255,0.25)");
  g.addColorStop(0.65, "rgba(60,220,200,0.18)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
}

function drawRockets(ctx: CanvasRenderingContext2D, s: RaceState, now: number) {
  const L = carLength(s);
  for (const r of s.rockets) {
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(r.heading);
    // Smoke trail
    for (let k = 1; k <= 4; k++) {
      ctx.fillStyle = `rgba(200,200,210,${0.35 - k * 0.07})`;
      ctx.beginPath();
      ctx.arc(-L * 0.35 * k - L * 0.2, Math.sin(now * 0.03 + k) * L * 0.06, L * (0.12 + k * 0.04), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = Math.random() < 0.5 ? "#ffd23d" : "#ff9f1c";
    ctx.beginPath();
    ctx.moveTo(-L * 0.25, -L * 0.1);
    ctx.lineTo(-L * 0.55, 0);
    ctx.lineTo(-L * 0.25, L * 0.1);
    ctx.fill();
    ctx.fillStyle = "#dcdce6";
    ctx.beginPath();
    ctx.roundRect(-L * 0.28, -L * 0.1, L * 0.5, L * 0.2, L * 0.08);
    ctx.fill();
    ctx.fillStyle = "#e0303f";
    ctx.beginPath();
    ctx.moveTo(L * 0.22, -L * 0.1);
    ctx.lineTo(L * 0.38, 0);
    ctx.lineTo(L * 0.22, L * 0.1);
    ctx.fill();
    ctx.restore();
  }
}

function drawSparks(ctx: CanvasRenderingContext2D, s: RaceState) {
  const r = carLength(s) * 0.09;
  for (const p of s.sparks) {
    ctx.globalAlpha = Math.max(0, 1 - p.age / 0.6);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

/** Icon for an item, centred at 0,0, about `r` in radius. */
function drawItemIcon(ctx: CanvasRenderingContext2D, kind: ItemKind, r: number) {
  ctx.save();
  switch (kind) {
    case "oil":
      ctx.fillStyle = "#15151a";
      ctx.strokeStyle = "#c77dff";
      ctx.lineWidth = r * 0.12;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.8);
      ctx.bezierCurveTo(r * 0.7, -r * 0.05, r * 0.6, r * 0.75, 0, r * 0.75);
      ctx.bezierCurveTo(-r * 0.6, r * 0.75, -r * 0.7, -r * 0.05, 0, -r * 0.8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.beginPath();
      ctx.arc(-r * 0.18, r * 0.2, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "nitro":
      ctx.fillStyle = "#3d9bff";
      ctx.beginPath();
      ctx.roundRect(-r * 0.32, -r * 0.45, r * 0.64, r * 1.15, r * 0.2);
      ctx.fill();
      ctx.fillStyle = "#dcdce6";
      ctx.fillRect(-r * 0.15, -r * 0.75, r * 0.3, r * 0.3);
      ctx.fillStyle = "#ffffff";
      ctx.font = `900 ${r * 0.55}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("N", 0, r * 0.15);
      break;
    case "rocket":
      ctx.rotate(-Math.PI / 4);
      ctx.fillStyle = "#ff9f1c";
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, -r * 0.2);
      ctx.lineTo(-r * 0.9, 0);
      ctx.lineTo(-r * 0.5, r * 0.2);
      ctx.fill();
      ctx.fillStyle = "#dcdce6";
      ctx.beginPath();
      ctx.roundRect(-r * 0.55, -r * 0.22, r * 1.0, r * 0.44, r * 0.15);
      ctx.fill();
      ctx.fillStyle = "#e0303f";
      ctx.beginPath();
      ctx.moveTo(r * 0.45, -r * 0.22);
      ctx.lineTo(r * 0.85, 0);
      ctx.lineTo(r * 0.45, r * 0.22);
      ctx.fill();
      break;
    case "shield":
      ctx.fillStyle = "#7dd3ff";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = r * 0.1;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.8);
      ctx.lineTo(r * 0.65, -r * 0.5);
      ctx.quadraticCurveTo(r * 0.6, r * 0.45, 0, r * 0.82);
      ctx.quadraticCurveTo(-r * 0.6, r * 0.45, -r * 0.65, -r * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
  }
  ctx.restore();
}

const ITEM_KINDS: ItemKind[] = ["oil", "nitro", "rocket", "shield"];
const ITEM_NAMES: Record<ItemKind, string> = { oil: "OIL", nitro: "NITRO", rocket: "ROCKET", shield: "SHIELD" };

function drawItemButton(
  ctx: CanvasRenderingContext2D,
  b: { x: number; y: number; r: number },
  car: Car,
  flipped: boolean,
  now: number,
) {
  ctx.save();
  ctx.translate(b.x, b.y);
  if (flipped) ctx.rotate(Math.PI);
  const ready = car.item !== null && car.rolling <= 0;
  if (ready) {
    ctx.shadowColor = car.color;
    ctx.shadowBlur = b.r * (0.6 + 0.3 * Math.sin(now * 0.01));
  }
  ctx.fillStyle = ready ? "#2a2a38" : "#1c1c26";
  ctx.strokeStyle = ready ? "#ffffff" : hexAlpha(car.color, 0.5);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, b.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;
  if (car.item) {
    // While it rolls, flick through the items like a slot machine.
    const shown = car.rolling > 0 ? ITEM_KINDS[Math.floor(now / 70) % ITEM_KINDS.length] : car.item;
    drawItemIcon(ctx, shown, b.r * 0.55);
    if (ready) {
      ctx.font = `900 ${Math.max(8, b.r * 0.3)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(ITEM_NAMES[car.item], 0, b.r * 1.35);
    }
  } else {
    ctx.fillStyle = "rgba(255,255,255,0.2)";
    ctx.font = `900 ${b.r * 0.9}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("?", 0, b.r * 0.05);
  }
  ctx.restore();
}

/** m:ss.t */
function fmtTime(t: number) {
  const m = Math.floor(t / 60);
  const sec = t - m * 60;
  return `${m}:${sec.toFixed(1).padStart(4, "0")}`;
}

/** Big messages on the track edge in front of each player: lap times, warnings. */
function drawNotes(ctx: CanvasRenderingContext2D, s: RaceState, i: number, now: number) {
  const car = s.cars[i];
  const a = trackArea(s);
  let text: string | null = null;
  let color = "#ffffff";
  const f = car.lapFlash;
  if (s.phase === "race" && wrongWay(car)) {
    if (Math.floor(now / 250) % 2 === 0) {
      text = "WRONG WAY";
      color = "#ff4d4d";
    }
  } else if (f && f.age < 2.4) {
    const finalNext = !car.finished && currentLap(s, car) === s.config.laps && s.config.laps > 1;
    text = `${f.best && car.lapTimes.length > 1 ? "BEST LAP" : "LAP"} ${fmtTime(f.time)}${finalNext ? " · FINAL LAP" : ""}`;
    color = f.best && car.lapTimes.length > 1 ? "#ffd23d" : "#ffffff";
  }
  if (!text) return;
  const fs = Math.max(12, Math.min(s.w * 0.05, a.h * 0.05));
  ctx.save();
  if (i === 0) ctx.translate(s.w / 2, a.y + a.h - fs * 1.2);
  else {
    ctx.translate(s.w / 2, a.y + fs * 1.2);
    ctx.rotate(Math.PI);
  }
  ctx.font = `900 ${fs}px system-ui, sans-serif`;
  const tw = ctx.measureText(text).width;
  ctx.fillStyle = "rgba(10,10,20,0.75)";
  ctx.beginPath();
  ctx.roundRect(-tw / 2 - fs * 0.6, -fs * 0.75, tw + fs * 1.2, fs * 1.5, fs * 0.75);
  ctx.fill();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(text, 0, fs * 0.05);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Scenery (placed once per track, clear of the road)                  */
/* ------------------------------------------------------------------ */

interface Tree {
  x: number;
  y: number;
  r: number;
  tone: number;
}
interface Scenery {
  trees: Tree[];
  tufts: { x: number; y: number; r: number; flower: boolean; color: string }[];
  gravel: { x: number; y: number; rx: number; ry: number; a: number }[];
  tyres: { x: number; y: number; a: number; n: number; r: number }[];
  skids: { i: number; n: number; off: number }[];
  stand: { x: number; y: number; a: number; len: number; depth: number } | null;
  /** Advertising boards beside the straights. */
  boards: { x: number; y: number; a: number; len: number; color: string; text: string }[];
  /** A pond in the biggest empty patch of grass (not where the lights are). */
  pond: { x: number; y: number; r: number } | null;
  /** Grain in the tarmac: light and dark specks along the road. */
  grain: { x: number; y: number; light: boolean }[];
}

const scenery = new WeakMap<Track, Scenery>();

function sceneryFor(s: RaceState): Scenery {
  const t = s.track;
  const cached = scenery.get(t);
  if (cached) return cached;
  const a = trackArea(s);
  const n = t.x.length;
  /** Distance from a point to the nearest centre-line sample. */
  const clearance = (x: number, y: number) => {
    let best = Infinity;
    for (let i = 0; i < n; i += 2) best = Math.min(best, Math.hypot(t.x[i] - x, t.y[i] - y));
    return best;
  };
  const inside = (x: number, y: number, m: number) =>
    x > a.x + m && x < a.x + a.w - m && y > a.y + m && y < a.y + a.h - m;
  const nearLights = (x: number, y: number, m: number) =>
    Math.hypot(x - t.infield.x, y - t.infield.y) < m;
  const W = t.width;
  let seed = 1;
  const rnd = () => noise(seed++ * 1.618 + t.length * 0.001);

  // Curvature at each sample: sharp corners get gravel, tyres and skid marks.
  const turn = (i: number) => {
    const a0 = Math.atan2(t.dy[(i - 6 + n) % n], t.dx[(i - 6 + n) % n]);
    const a1 = Math.atan2(t.dy[(i + 6) % n], t.dx[(i + 6) % n]);
    return Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
  };
  const corners: number[] = [];
  const curv = Array.from({ length: n }, (_, i) => turn(i));
  for (let i = 0; i < n; i++) {
    const c = Math.abs(curv[i]);
    if (c < 0.5) continue;
    let peak = true;
    for (let k = -15; k <= 15 && peak; k++) if (Math.abs(curv[(i + k + n) % n]) > c) peak = false;
    if (peak && corners.every((j) => Math.min(Math.abs(j - i), n - Math.abs(j - i)) > 30)) corners.push(i);
  }
  const gravel: Scenery["gravel"] = [];
  const tyres: Scenery["tyres"] = [];
  const skids: Scenery["skids"] = [];
  for (const i of corners) {
    // Outside of the corner is opposite to the way it turns.
    const side = curv[i] > 0 ? -1 : 1;
    const nx = -t.dy[i] * side;
    const ny = t.dx[i] * side;
    const gx = t.x[i] + nx * W * 1.25;
    const gy = t.y[i] + ny * W * 1.25;
    const lightsR = Math.min(a.w, a.h) * 0.26;
    if (inside(gx, gy, W * 0.4) && clearance(gx, gy) > W * 1.0 && !nearLights(gx, gy, lightsR + W))
      gravel.push({ x: gx, y: gy, rx: W * 1.1, ry: W * 0.45, a: Math.atan2(t.dy[i], t.dx[i]) });
    const tx = t.x[i] + nx * W * 1.9;
    const ty = t.y[i] + ny * W * 1.9;
    if (inside(tx, ty, W * 0.3) && clearance(tx, ty) > W * 1.4 && !nearLights(tx, ty, lightsR + W))
      tyres.push({ x: tx, y: ty, a: Math.atan2(t.dy[i], t.dx[i]), n: 5, r: W * 0.13 });
    const len = 26;
    skids.push({ i: (i - 18 + n) % n, n: len, off: side * W * 0.18 });
    skids.push({ i: (i - 14 + n) % n, n: len - 6, off: side * W * 0.3 });
  }

  // Grandstand along the outside of the start straight, if there's room.
  let stand: Scenery["stand"] = null;
  const len = W * 3.6;
  const depth = W * 0.9;
  for (const side of [1, -1]) {
    const nx = -t.dy[0] * side;
    const ny = t.dx[0] * side;
    const cx = t.x[0] + nx * (W * 1.05 + depth / 2);
    const cy = t.y[0] + ny * (W * 1.05 + depth / 2);
    const ok = [-0.5, 0, 0.5].every((u) =>
      [-0.5, 0.5].every((v) => {
        const x = cx + t.dx[0] * len * u + nx * depth * v;
        const y = cy + t.dy[0] * len * u + ny * depth * v;
        return inside(x, y, 2) && clearance(x, y) > W * 0.75 && !nearLights(x, y, W * 1.5);
      }),
    );
    if (ok) {
      stand = { x: cx, y: cy, a: Math.atan2(t.dy[0], t.dx[0]) + (side === 1 ? 0 : Math.PI), len, depth };
      break;
    }
  }
  const inStand = (x: number, y: number, m: number) => {
    if (!stand) return false;
    const dx = x - stand.x;
    const dy = y - stand.y;
    const u = dx * Math.cos(stand.a) + dy * Math.sin(stand.a);
    const v = -dx * Math.sin(stand.a) + dy * Math.cos(stand.a);
    return Math.abs(u) < stand.len / 2 + m && Math.abs(v) < stand.depth / 2 + m;
  };
  // Pond: the emptiest patch of grass away from the start lights.
  let pond: Scenery["pond"] = null;
  {
    let bestR = 0;
    const grid = 20;
    for (let gx = 1; gx < grid; gx++) {
      for (let gy = 1; gy < grid; gy++) {
        const x = a.x + (a.w * gx) / grid;
        const y = a.y + (a.h * gy) / grid;
        if (nearLights(x, y, W * 3.5) || inStand(x, y, W)) continue;
        const r = Math.min(clearance(x, y) - W * 1.1, x - a.x, a.x + a.w - x, y - a.y, a.y + a.h - y) * 0.8;
        if (r > bestR) {
          bestR = r;
          pond = { x, y, r: Math.min(r, W * 1.6) };
        }
      }
    }
    if (bestR < W * 0.7) pond = null;
  }

  // Billboards along the outside of the straights.
  const boards: Scenery["boards"] = [];
  const brands = [
    ["#ff4d6d", "TURBO"],
    ["#3d9bff", "MINI GP"],
    ["#ffd23d", "ZOOM"],
    ["#7dff6b", "GO GO"],
    ["#c77dff", "NITRO"],
  ];
  for (let i = 0; i < n && boards.length < 5; i += 6) {
    let straight = true;
    for (let k = -14; k <= 14 && straight; k += 2) if (Math.abs(curv[(i + k + n) % n]) > 0.08) straight = false;
    if (!straight) continue;
    if (Math.min(i, n - i) < 30) continue; // not on the start straight (the grandstand's there)
    for (const side of [1, -1]) {
      const nx = -t.dy[i] * side;
      const ny = t.dx[i] * side;
      const x = t.x[i] + nx * W * 1.0;
      const y = t.y[i] + ny * W * 1.0;
      const blen = W * 1.7;
      const ends = [-0.5, 0.5].map((u) => [x + t.dx[i] * blen * u, y + t.dy[i] * blen * u]);
      const ok =
        ends.every(([ex, ey]) => inside(ex, ey, 2) && clearance(ex, ey) > W * 0.85) &&
        !nearLights(x, y, W * 2) &&
        !inStand(x, y, W * 0.5) &&
        !(pond && Math.hypot(pond.x - x, pond.y - y) < pond.r + blen) &&
        boards.every((b) => Math.hypot(b.x - x, b.y - y) > W * 4);
      if (ok) {
        const [color, text] = brands[boards.length % brands.length];
        boards.push({ x, y, a: Math.atan2(t.dy[i], t.dx[i]), len: blen, color, text });
        break;
      }
    }
  }

  const grain: Scenery["grain"] = [];
  for (let k = 0; k < 700; k++) {
    const i = Math.floor(rnd() * n);
    const off = (rnd() - 0.5) * W * 0.85;
    grain.push({ x: t.x[i] - t.dy[i] * off, y: t.y[i] + t.dx[i] * off, light: rnd() < 0.5 });
  }

  const blocked = (x: number, y: number, r: number) =>
    inStand(x, y, r) ||
    (pond !== null && Math.hypot(pond.x - x, pond.y - y) < pond.r * 1.2 + r) ||
    boards.some((b) => Math.hypot(b.x - x, b.y - y) < b.len * 0.6 + r) ||
    gravel.some((g) => Math.hypot(g.x - x, g.y - y) < g.rx + r) ||
    tyres.some((w) => Math.hypot(w.x - x, w.y - y) < w.r * 6 + r);

  const trees: Tree[] = [];
  for (let k = 0; k < 220 && trees.length < 28; k++) {
    const r = W * (0.35 + rnd() * 0.35);
    const x = a.x + rnd() * a.w;
    const y = a.y + rnd() * a.h;
    if (!inside(x, y, r * 0.5)) continue;
    if (clearance(x, y) < W * 0.85 + r) continue;
    if (nearLights(x, y, W * 2.2) || blocked(x, y, r)) continue;
    if (trees.some((o) => Math.hypot(o.x - x, o.y - y) < (o.r + r) * 0.8)) continue;
    trees.push({ x, y, r, tone: rnd() });
  }
  const tufts: Scenery["tufts"] = [];
  const flowers = ["#ffd23d", "#ffffff", "#ff9fd0"];
  for (let k = 0; k < 160; k++) {
    const x = a.x + rnd() * a.w;
    const y = a.y + rnd() * a.h;
    if (clearance(x, y) < W * 0.75) continue;
    const flower = rnd() < 0.3;
    tufts.push({ x, y, r: flower ? 1.6 : W * 0.06, flower, color: flowers[k % 3] });
  }
  const sc: Scenery = { trees, tufts, gravel, tyres, skids, stand, boards, pond, grain };
  scenery.set(t, sc);
  return sc;
}

function drawTreeShadow(ctx: CanvasRenderingContext2D, b: Tree) {
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath();
  ctx.arc(b.x + b.r * 0.3, b.y + b.r * 0.35, b.r, 0, Math.PI * 2);
  ctx.fill();
}

/** Tree crowns are drawn over everything on the ground. */
function drawTreeTops(ctx: CanvasRenderingContext2D, s: RaceState) {
  for (const b of sceneryFor(s).trees) {
    const dark = b.tone < 0.5 ? "#1f5a2c" : "#25632f";
    const light = b.tone < 0.5 ? "#3f8a45" : "#4c9a3f";
    ctx.fillStyle = dark;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + b.tone * 6;
      ctx.moveTo(b.x + Math.cos(a) * b.r * 0.45 + b.r * 0.55, b.y + Math.sin(a) * b.r * 0.45);
      ctx.arc(b.x + Math.cos(a) * b.r * 0.45, b.y + Math.sin(a) * b.r * 0.45, b.r * 0.55, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(b.x - b.r * 0.2, b.y - b.r * 0.2, b.r * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTyreStack(ctx: CanvasRenderingContext2D, w: Scenery["tyres"][number]) {
  ctx.save();
  ctx.translate(w.x, w.y);
  ctx.rotate(w.a);
  for (let k = 0; k < w.n; k++) {
    const x = (k - (w.n - 1) / 2) * w.r * 2.05;
    ctx.fillStyle = "#15151a";
    ctx.beginPath();
    ctx.arc(x, 0, w.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = k % 2 ? "#e0303f" : "#f4f4f4";
    ctx.lineWidth = w.r * 0.35;
    ctx.beginPath();
    ctx.arc(x, 0, w.r * 0.62, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Covered grandstand full of fans, who jump about a bit. */
function drawGrandstand(ctx: CanvasRenderingContext2D, g: NonNullable<Scenery["stand"]>, now: number) {
  ctx.save();
  ctx.translate(g.x, g.y);
  ctx.rotate(g.a);
  const L = g.len;
  const D = g.depth;
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.fillRect(-L / 2 + 3, -D / 2 + 4, L, D);
  ctx.fillStyle = "#5c5c6c";
  ctx.fillRect(-L / 2, -D / 2, L, D);
  // Tiers of seats with fans in them
  const rows = 3;
  const fans = ["#ff4d6d", "#3d9bff", "#ffd23d", "#ffffff", "#7dff6b", "#ff9f43"];
  for (let r = 0; r < rows; r++) {
    const y = -D / 2 + D * 0.12 + (r * D * 0.76) / rows;
    ctx.fillStyle = r % 2 ? "#6c6c7e" : "#77778a";
    ctx.fillRect(-L / 2 + D * 0.05, y, L - D * 0.1, (D * 0.76) / rows - 1);
    const count = Math.floor(L / (D * 0.16));
    for (let k = 0; k < count; k++) {
      const x = -L / 2 + D * 0.12 + (k * (L - D * 0.24)) / (count - 1);
      const hop = Math.max(0, Math.sin(now * 0.012 + k * 1.7 + r)) * D * 0.025;
      ctx.fillStyle = fans[(k * 7 + r * 3) % fans.length];
      ctx.beginPath();
      ctx.arc(x, y + (D * 0.76) / rows / 2 - hop, D * 0.06, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Striped roof edge on the far side
  for (let k = 0; k < 8; k++) {
    ctx.fillStyle = k % 2 ? "#e0303f" : "#f4f4f4";
    ctx.fillRect(-L / 2 + (k * L) / 8, D / 2 - D * 0.1, L / 8, D * 0.1);
  }
  ctx.restore();
}

function drawPond(ctx: CanvasRenderingContext2D, p: NonNullable<Scenery["pond"]>, now: number) {
  const blob = (r: number) => {
    ctx.beginPath();
    for (let k = 0; k <= 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const rr = r * (0.85 + 0.15 * Math.sin(a * 3 + p.x) + 0.08 * Math.cos(a * 5 + p.y));
      const x = p.x + Math.cos(a) * rr * 1.25;
      const y = p.y + Math.sin(a) * rr * 0.85;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };
  ctx.fillStyle = "#c9b27a"; // sandy shore
  blob(p.r * 1.12);
  ctx.fill();
  const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 1.2);
  g.addColorStop(0, "#1f5f86");
  g.addColorStop(1, "#3a8fb5");
  ctx.fillStyle = g;
  blob(p.r);
  ctx.fill();
  // Ripples spreading out, and a lily pad or two
  for (let k = 0; k < 2; k++) {
    const ph = (now / 2600 + k * 0.5) % 1;
    ctx.strokeStyle = `rgba(255,255,255,${0.35 * (1 - ph)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(p.x - p.r * 0.2, p.y + p.r * 0.1, p.r * 0.6 * ph * 1.25, p.r * 0.6 * ph * 0.85, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#4f8a3a";
  for (const [dx, dy] of [
    [0.45, -0.3],
    [0.3, 0.4],
  ]) {
    ctx.beginPath();
    ctx.moveTo(p.x + dx * p.r, p.y + dy * p.r);
    ctx.arc(p.x + dx * p.r, p.y + dy * p.r, p.r * 0.13, 0.5, Math.PI * 1.8 + 0.5);
    ctx.closePath();
    ctx.fill();
  }
}

/** A trackside advertising board on two legs, facing the road. */
function drawBoard(ctx: CanvasRenderingContext2D, b: Scenery["boards"][number], W: number) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.a);
  const d = W * 0.22;
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.fillRect(-b.len / 2 + 2, -d / 2 + 3, b.len, d);
  ctx.fillStyle = "#f4f4f4";
  ctx.fillRect(-b.len / 2, -d / 2, b.len, d);
  ctx.fillStyle = b.color;
  ctx.fillRect(-b.len / 2 + d * 0.12, -d / 2 + d * 0.12, b.len - d * 0.24, d * 0.76);
  ctx.fillStyle = "#111";
  ctx.font = `900 ${d * 0.6}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(b.text, 0, d * 0.04);
  ctx.restore();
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

  // Lap clock in the middle, best lap under the lap counter.
  ctx.textAlign = "center";
  ctx.font = `800 ${fs * 1.1}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = car.finished ? "#ffd23d" : "#ffffff";
  ctx.fillText(fmtTime(s.phase === "countdown" ? 0 : lapClock(s, car)), s.w * 0.5, z * 0.1);
  const best = bestLap(car);
  if (best !== null) {
    ctx.textAlign = "left";
    ctx.font = `700 ${fs * 0.78}px system-ui, sans-serif`;
    ctx.fillStyle = "rgba(255,210,61,0.85)";
    ctx.fillText(`BEST ${fmtTime(best)}`, s.w * 0.05, z * 0.1 + fs * 1.15);
  }
  ctx.restore();

  drawWheel(ctx, c.wheel, ctl.wheel + (i === 1 ? Math.PI : 0), ctl.wheelHeld, car.color);
  drawLever(ctx, c.lever, ctl.pedal, i === 1, car.color, car.speed < 0);
  if (s.config.items) drawItemButton(ctx, c.item, car, i === 1, now);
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

/**
 * The single throttle/brake lever, drawn from its player's point of view
 * (up = towards the track): green above the neutral line, orange below.
 */
function drawLever(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  value: number,
  flipped: boolean,
  color: string,
  reversing: boolean,
) {
  const W = r.w;
  const H = r.h;
  const half = H / 2;
  ctx.save();
  ctx.translate(r.x + W / 2, r.y + H / 2);
  if (flipped) ctx.rotate(Math.PI);

  // Slot
  ctx.beginPath();
  ctx.roundRect(-W / 2, -half, W, H, W * 0.18);
  ctx.fillStyle = "#24242f";
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = hexAlpha(GAS, 0.1);
  ctx.fillRect(-W / 2, -half, W, half);
  ctx.fillStyle = hexAlpha(BRAKE, 0.1);
  ctx.fillRect(-W / 2, 0, W, half);
  // Fill from neutral to the current position.
  const ky = -value * half * 0.88;
  if (value > 0) {
    ctx.fillStyle = GAS;
    ctx.fillRect(-W / 2, ky, W, -ky);
  } else if (value < 0) {
    ctx.fillStyle = BRAKE;
    ctx.fillRect(-W / 2, 0, W, ky);
  }
  ctx.restore();
  ctx.lineWidth = 2;
  ctx.strokeStyle = value !== 0 ? "#ffffff" : hexAlpha(color, 0.7);
  ctx.stroke();

  // Neutral line
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(-W * 0.42, 0);
  ctx.lineTo(W * 0.42, 0);
  ctx.stroke();
  ctx.setLineDash([]);

  // Knob
  ctx.shadowColor = value > 0 ? GAS : value < 0 ? BRAKE : "transparent";
  ctx.shadowBlur = value !== 0 ? W * 0.25 : 0;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(-W * 0.4, ky - H * 0.045, W * 0.8, H * 0.09, H * 0.045);
  ctx.fill();
  ctx.shadowBlur = 0;
  // Labels with up/down arrows; dark over the fill or the knob.
  const fs = Math.max(10, Math.min(W * 0.15, H * 0.11));
  ctx.font = `900 ${fs}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const label = (text: string, y: number, accent: string, covered: boolean) => {
    ctx.fillStyle = covered ? BG : accent;
    ctx.fillText(text, 0, y);
  };
  const gasY = -half * 0.7;
  const brakeY = half * 0.7;
  label("▲ GAS", gasY, GAS, ky <= gasY + fs * 0.5);
  label(reversing && value < 0 ? "▼ REVERSE" : "▼ BRAKE", brakeY, BRAKE, ky >= brakeY - fs * 0.5);

  ctx.restore();
}

function hexAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
