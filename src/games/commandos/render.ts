import {
  carried,
  concealed,
  grenadePos,
  levelAt,
  shotLevel,
  MAX_ENERGY,
  RADIUS,
  tileAt,
  view,
  WEAPONS,
  zoneHeight,
  type BattleState,
  type Grenade,
  type Pickup,
  type PickupKind,
  type Soldier,
  type WeaponId,
} from "./engine";
import { COLS, ROWS, type Tile } from "./maps";
import { PALETTES, type Palette } from "./themes";

const BG = "#12121a";

/** One on-screen thumb stick, in screen px. */
export interface StickView {
  ox: number;
  oy: number;
  kx: number;
  ky: number;
}

export interface SticksView {
  move: StickView | null;
  aim: StickView | null;
}

/* ------------------------------------------------------------------ */
/* Stick layout (shared with the input code)                           */
/* ------------------------------------------------------------------ */

export const stickRadius = (s: { w: number; h: number }) => Math.min(zoneHeight(s) * 0.3, s.w * 0.17);

/** Resting spots of a player's two sticks (screen px). */
export function stickHomes(s: { w: number; h: number }, player: number) {
  const z = zoneHeight(s);
  const y = z * 0.64;
  const toScreen = (x: number) => (player === 0 ? { x, y: s.h - z + y } : { x: s.w - x, y: z - y });
  return { move: toScreen(s.w * 0.25), aim: toScreen(s.w * 0.75) };
}

/** The weapon button in a player's HUD (zone coordinates, then screen). */
function weaponButtonLocal(s: { w: number; h: number }) {
  const z = zoneHeight(s);
  return { x: s.w * 0.55, y: z * 0.03, w: s.w * 0.42, h: z * 0.3 };
}

export function weaponButton(s: { w: number; h: number }, player: number) {
  const r = weaponButtonLocal(s);
  const z = zoneHeight(s);
  return player === 0
    ? { x: r.x, y: s.h - z + r.y, w: r.w, h: r.h }
    : { x: s.w - r.x - r.w, y: z - r.y - r.h, w: r.w, h: r.h };
}

/* ------------------------------------------------------------------ */
/* Frame                                                               */
/* ------------------------------------------------------------------ */

export function drawBattle(
  ctx: CanvasRenderingContext2D,
  s: BattleState,
  sticks: SticksView[],
  now: number,
) {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, s.w, s.h);

  const v = view(s);
  ctx.save();
  if (s.shake > 0) {
    const m = s.shake * v.tile * 0.15;
    ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
  }
  ctx.translate(v.ox, v.oy);
  ctx.scale(v.tile, v.tile);
  drawField(ctx, s, now);
  ctx.restore();

  drawZone(ctx, s, 0, sticks[0]);
  drawZone(ctx, s, 1, sticks[1]);
  if (s.phase === "countdown") drawCountdown(ctx, s);
}

/* ------------------------------------------------------------------ */
/* Battlefield (drawn in tile units)                                   */
/* ------------------------------------------------------------------ */

function drawField(ctx: CanvasRenderingContext2D, s: BattleState, now: number) {
  const pal = PALETTES[s.theme];
  // Ground
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      ctx.fillStyle = pal.ground[hash(x, y) % pal.ground.length];
      ctx.fillRect(x, y, 1.01, 1.01);
      drawGroundDetail(ctx, s, pal, x, y);
    }
  }
  drawTerrain(ctx, s, pal);
  drawWaterAll(ctx, s, pal, now);
  for (const m of s.scorch) {
    const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r);
    g.addColorStop(0, "rgba(20,16,12,0.55)");
    g.addColorStop(1, "rgba(20,16,12,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) if (tile(s, x, y) === "H") drawLadder(ctx, s, x, y);
  }

  // Low cover and round things on the ground
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const t = tile(s, x, y);
      if (t === "s") drawSandbags(ctx, s, pal, x, y);
      else if (t === "c") drawCrate(ctx, x, y, s.crateHp[y * COLS + x]);
      else if (t === "x") drawBarrel(ctx, x, y);
      else if (t === "o") drawRock(ctx, s, pal, x, y);
      else if (t === "Y") drawTrunk(ctx, x, y);
      else if (t === "L") drawLampPost(ctx, x, y);
    }
  }

  const onTower = (o: { x: number; y: number }) => tileAt(s, o.x, o.y) === "T";
  for (const g of s.grenades) drawGrenadeShadow(ctx, g);
  for (const p of s.soldiers) if (p.z < 1.5) drawSoldier(ctx, s, p, now);

  // Bushes and tree crowns cover anyone under them; walls stand tall.
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const t = tile(s, x, y);
      if (t === "b") drawBush(ctx, s, pal, x, y, now);
    }
  }
  // Pickups sit on top of bushes so they're never lost in one.
  for (const k of s.pickups) if (!onTower(k)) drawPickup(ctx, k, now);
  drawWalls(ctx, s, pal);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) if (tile(s, x, y) === "Y") drawCanopy(ctx, s, pal, x, y, now);
  }
  drawTowers(ctx, s);
  for (const k of s.pickups) if (onTower(k)) drawPickup(ctx, k, now);
  for (const p of s.soldiers) if (p.z >= 1.5) drawSoldier(ctx, s, p, now);

  for (const p of s.soldiers) drawAimGuide(ctx, s, p);
  drawBullets(ctx, s);
  for (const g of s.grenades) drawGrenade(ctx, g, now);
  drawBlasts(ctx, s);
  for (const q of s.particles) {
    ctx.globalAlpha = Math.max(0, 1 - q.age / q.life);
    ctx.fillStyle = q.color;
    ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
  }
  ctx.globalAlpha = 1;
  if (s.night) drawNight(ctx, s, now);
  drawTexts(ctx, s);
}

/** Little touches on each ground tile, in the map's style. */
function drawGroundDetail(ctx: CanvasRenderingContext2D, s: BattleState, pal: Palette, x: number, y: number) {
  const h = hash(x * 7, y * 3);
  ctx.fillStyle = pal.speck;
  switch (s.theme) {
    case "city":
      // Paving joints and the odd manhole
      ctx.strokeStyle = "rgba(0,0,0,0.12)";
      ctx.lineWidth = 0.02;
      ctx.strokeRect(x + 0.02, y + 0.02, 0.96, 0.96);
      if (h % 9 === 0) {
        ctx.fillStyle = "rgba(20,20,25,0.45)";
        ctx.beginPath();
        ctx.arc(x + 0.5, y + 0.5, 0.18, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case "snow":
      if (h % 3 === 0) {
        ctx.beginPath();
        ctx.ellipse(x + 0.2 + (h % 5) * 0.12, y + 0.4 + (h % 3) * 0.15, 0.22, 0.06, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (h % 4 === 1) {
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.fillRect(x + (h % 7) * 0.13, y + (h % 5) * 0.18, 0.04, 0.04);
      }
      break;
    case "desert":
      // Wind ripples in the sand
      ctx.strokeStyle = pal.speck;
      ctx.lineWidth = 0.03;
      for (let k = 0; k < 2; k++) {
        const yy = y + 0.3 + k * 0.4 + (h % 3) * 0.04;
        ctx.beginPath();
        ctx.moveTo(x + 0.05, yy);
        ctx.quadraticCurveTo(x + 0.5, yy - 0.08, x + 0.95, yy);
        ctx.stroke();
      }
      break;
    default:
      if (h % 5 === 0) {
        ctx.beginPath();
        ctx.ellipse(x + 0.3 + (hash(x, y * 5) % 5) * 0.1, y + 0.6, 0.18, 0.1, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (h % 4 === 1) {
        // grass tuft
        ctx.strokeStyle = "rgba(20,50,10,0.35)";
        ctx.lineWidth = 0.025;
        const bx = x + 0.2 + (h % 6) * 0.1;
        const by = y + 0.3 + (h % 4) * 0.12;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx - 0.05, by - 0.12);
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + 0.05, by - 0.12);
        ctx.moveTo(bx, by);
        ctx.lineTo(bx, by - 0.14);
        ctx.stroke();
      }
  }
}

/**
 * Fill a set of tiles as one shape with rounded outside corners, so regions
 * (hills, trenches, water) read as natural blobs rather than grids.
 */
function regionPath(ctx: CanvasRenderingContext2D, inside: (x: number, y: number) => boolean, r = 0.4) {
  ctx.beginPath();
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!inside(x, y)) continue;
      const out = (dx: number, dy: number) => !inside(x + dx, y + dy);
      const tl = out(-1, 0) && out(0, -1) ? r : 0;
      const tr = out(1, 0) && out(0, -1) ? r : 0;
      const br = out(1, 0) && out(0, 1) ? r : 0;
      const bl = out(-1, 0) && out(0, 1) ? r : 0;
      ctx.roundRect(x - 0.005, y - 0.005, 1.01, 1.01, [tl, tr, br, bl]);
    }
  }
}

/** High ground (with a cliff face and shadow), low ground and ramps. */
function drawTerrain(ctx: CanvasRenderingContext2D, s: BattleState, pal: Palette) {
  const g = (x: number, y: number) =>
    x < 0 || y < 0 || x >= COLS || y >= ROWS ? 0 : s.ground[y * COLS + x];
  const high = (x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS && g(x, y) >= 0.75;
  const low = (x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS && g(x, y) <= -0.75;
  const city = s.theme === "city";

  // Low ground: sunken floor, darker at the top-left lip where the light can't reach.
  if (s.ground.some((v) => v <= -0.75)) {
    regionPath(ctx, low, city ? 0.1 : 0.4);
    ctx.fillStyle = pal.low;
    ctx.fill();
    ctx.save();
    ctx.clip();
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (!low(x, y)) continue;
        if (!low(x, y - 1)) {
          const gr = ctx.createLinearGradient(0, y, 0, y + 0.35);
          gr.addColorStop(0, "rgba(0,0,0,0.45)");
          gr.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = gr;
          ctx.fillRect(x, y, 1, 0.35);
        }
        if (!low(x - 1, y)) {
          const gr = ctx.createLinearGradient(x, 0, x + 0.3, 0);
          gr.addColorStop(0, "rgba(0,0,0,0.35)");
          gr.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = gr;
          ctx.fillRect(x, y, 0.3, 1);
        }
        if (!city && hash(x, y * 3) % 3 === 0) {
          // Duckboards along the trench floor
          ctx.fillStyle = "rgba(120,85,45,0.55)";
          for (let k = 0; k < 4; k++) ctx.fillRect(x + 0.12 + k * 0.2, y + 0.35, 0.12, 0.3);
        }
      }
    }
    ctx.restore();
  }

  if (s.ground.some((v) => v >= 0.75)) {
    // Shadow thrown onto the ground, then the cliff face, then the top.
    ctx.save();
    ctx.translate(0.14, 0.3);
    regionPath(ctx, high, city ? 0.06 : 0.45);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(0, 0.2);
    regionPath(ctx, high, city ? 0.06 : 0.45);
    ctx.fillStyle = pal.cliff;
    ctx.fill();
    ctx.restore();
    regionPath(ctx, high, city ? 0.06 : 0.45);
    ctx.fillStyle = pal.high;
    ctx.fill();
    ctx.save();
    ctx.clip();
    if (city) {
      // Rooftop: tar paper, a parapet and some air-con units
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 0.08;
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          if (!high(x, y)) continue;
          if (!high(x, y - 1)) line(ctx, x, y + 0.04, x + 1, y + 0.04);
          if (!high(x, y + 1)) line(ctx, x, y + 0.96, x + 1, y + 0.96);
          if (!high(x - 1, y)) line(ctx, x + 0.04, y, x + 0.04, y + 1);
          if (!high(x + 1, y)) line(ctx, x + 0.96, y, x + 0.96, y + 1);
          if (hash(x, y) % 4 === 0 && tile(s, x, y) === ".") {
            ctx.fillStyle = "#8a8e9c";
            ctx.fillRect(x + 0.3, y + 0.3, 0.4, 0.3);
            ctx.strokeStyle = "rgba(0,0,0,0.3)";
            ctx.lineWidth = 0.03;
            ctx.beginPath();
            ctx.arc(x + 0.5, y + 0.45, 0.1, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = "rgba(255,255,255,0.18)";
            ctx.lineWidth = 0.08;
          }
        }
      }
    } else {
      // Sunlit rim along the top-left edges
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 0.1;
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          if (!high(x, y)) continue;
          if (!high(x, y - 1)) line(ctx, x + 0.1, y + 0.06, x + 0.9, y + 0.06);
          if (!high(x - 1, y)) line(ctx, x + 0.06, y + 0.1, x + 0.06, y + 0.9);
        }
      }
    }
    ctx.restore();
  }

  // Ramps and stairs: a slope from one level to the other.
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const v = g(x, y);
      if (v !== 0.5 && v !== -0.5) continue;
      const target = v > 0 ? 1 : -1;
      const dirs: [number, number][] = [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ];
      const [dx, dy] = dirs.find(([a, b]) => g(x + a, y + b) === target) ?? [0, -1];
      const top = v > 0 ? pal.high : pal.low;
      const bottom = pal.ground[0];
      const gr = ctx.createLinearGradient(
        x + 0.5 - dx * 0.5,
        y + 0.5 - dy * 0.5,
        x + 0.5 + dx * 0.5,
        y + 0.5 + dy * 0.5,
      );
      gr.addColorStop(0, bottom);
      gr.addColorStop(1, top);
      ctx.fillStyle = gr;
      ctx.fillRect(x, y, 1.01, 1.01);
      // Steps across the slope
      ctx.strokeStyle = city ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.18)";
      ctx.lineWidth = city ? 0.04 : 0.03;
      for (let k = 1; k < 5; k++) {
        const t = k / 5;
        if (dx === 0) line(ctx, x + 0.08, y + t, x + 0.92, y + t);
        else line(ctx, x + t, y + 0.08, x + t, y + 0.92);
      }
      // Chevron pointing uphill
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      const cx = x + 0.5;
      const cy = y + 0.5;
      ctx.moveTo(cx - dy * 0.18 - dx * 0.08, cy + dx * 0.18 - dy * 0.08);
      ctx.lineTo(cx + dx * 0.12, cy + dy * 0.12);
      ctx.lineTo(cx + dy * 0.18 - dx * 0.08, cy - dx * 0.18 - dy * 0.08);
      ctx.stroke();
    }
  }
}

function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

/** Water as one rounded pool (ice with cracks on snow maps). */
function drawWaterAll(ctx: CanvasRenderingContext2D, s: BattleState, pal: Palette, now: number) {
  const wet = (x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS && tile(s, x, y) === "~";
  if (!s.tiles.includes("~")) return;
  const ice = s.theme === "snow";
  regionPath(ctx, wet, 0.45);
  ctx.fillStyle = ice ? "rgba(255,255,255,0.6)" : "rgba(0,0,0,0.2)";
  ctx.save();
  ctx.translate(0, 0.06);
  ctx.fill();
  ctx.restore();
  regionPath(ctx, wet, 0.45);
  ctx.fillStyle = pal.water;
  ctx.fill();
  ctx.save();
  ctx.clip();
  if (ice) {
    // Sheen and cracks
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 0.03;
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (!wet(x, y)) continue;
        const h = hash(x, y);
        ctx.beginPath();
        ctx.moveTo(x + (h % 5) * 0.2, y);
        ctx.lineTo(x + 0.5, y + 0.45 + (h % 3) * 0.1);
        ctx.lineTo(x + 1, y + 0.3 + (h % 4) * 0.15);
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,0.25)";
        ctx.fillRect(x + 0.1, y + 0.15, 0.5, 0.06);
      }
    }
  } else {
    ctx.strokeStyle = pal.waterLine;
    ctx.lineWidth = 0.04;
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (!wet(x, y)) continue;
        for (let k = 0; k < 2; k++) {
          const yy = y + 0.3 + k * 0.4;
          const ph = now / 600 + x * 1.3 + k;
          ctx.beginPath();
          ctx.moveTo(x + 0.15, yy + Math.sin(ph) * 0.04);
          ctx.quadraticCurveTo(x + 0.5, yy - 0.08 + Math.sin(ph + 1) * 0.04, x + 0.85, yy + Math.sin(ph + 2) * 0.04);
          ctx.stroke();
        }
      }
    }
  }
  ctx.restore();
}

function drawRock(ctx: CanvasRenderingContext2D, s: BattleState, pal: Palette, x: number, y: number) {
  const cx = x + 0.5;
  const cy = y + 0.5;
  const h = hash(x, y);
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(cx + 0.08, cy + 0.12, 0.42, 0.36, 0, 0, Math.PI * 2);
  ctx.fill();
  // Lumpy boulder
  ctx.beginPath();
  for (let k = 0; k <= 9; k++) {
    const a = (k / 9) * Math.PI * 2;
    const r = 0.36 + ((hash(h, k) % 7) / 7) * 0.08;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r * 0.9;
    if (k === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  const gr = ctx.createRadialGradient(cx - 0.12, cy - 0.15, 0.05, cx, cy, 0.45);
  gr.addColorStop(0, pal.rock[0]);
  gr.addColorStop(1, pal.rock[1]);
  ctx.fillStyle = gr;
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = 0.03;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 0.1, cy - 0.05);
  ctx.lineTo(cx + 0.05, cy + 0.1);
  ctx.stroke();
  if (s.theme === "snow") {
    ctx.fillStyle = "#f6f9fc";
    ctx.beginPath();
    ctx.ellipse(cx - 0.05, cy - 0.12, 0.26, 0.17, -0.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTrunk(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.arc(x + 0.58, y + 0.6, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#6b4423";
  ctx.beginPath();
  ctx.arc(x + 0.5, y + 0.5, 0.26, 0, Math.PI * 2);
  ctx.fill();
}

/** Tree crowns, drawn over soldiers walking underneath. */
function drawCanopy(ctx: CanvasRenderingContext2D, s: BattleState, pal: Palette, x: number, y: number, now: number) {
  const cx = x + 0.5;
  const cy = y + 0.5;
  const sway = Math.sin(now / 900 + x * 1.7 + y) * 0.03;
  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath();
  ctx.arc(cx + 0.25, cy + 0.35, 0.78, 0, Math.PI * 2);
  ctx.fill();
  if (s.theme === "snow") {
    // Pine seen from above: a star of layered branches with snow on top
    for (let layer = 0; layer < 3; layer++) {
      const r = 0.82 - layer * 0.24;
      ctx.fillStyle = layer % 2 ? pal.tree[1] : pal.tree[0];
      ctx.beginPath();
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2 + layer * 0.2 + sway;
        const rr = k % 2 ? r * 0.62 : r;
        ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + layer * 0.5;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6, 0.06, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (s.theme === "desert") {
    // Palm: fronds radiating out
    ctx.strokeStyle = pal.tree[0];
    ctx.lineCap = "round";
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + sway;
      ctx.lineWidth = 0.16;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.quadraticCurveTo(
        cx + Math.cos(a) * 0.5 - Math.sin(a) * 0.1,
        cy + Math.sin(a) * 0.5 + Math.cos(a) * 0.1,
        cx + Math.cos(a) * 0.85,
        cy + Math.sin(a) * 0.85,
      );
      ctx.stroke();
      ctx.strokeStyle = k % 2 ? pal.tree[1] : pal.tree[0];
    }
    ctx.fillStyle = "#8a5a2b";
    ctx.beginPath();
    ctx.arc(cx, cy, 0.12, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Leafy crown: a cluster of blobs
    const blobs = [
      [0, 0, 0.5],
      [-0.35, -0.2, 0.38],
      [0.35, -0.22, 0.36],
      [-0.3, 0.3, 0.36],
      [0.32, 0.28, 0.38],
    ];
    blobs.forEach(([bx, by, r], k) => {
      ctx.fillStyle = k % 2 ? pal.tree[1] : pal.tree[0];
      ctx.beginPath();
      ctx.arc(cx + bx + sway, cy + by, r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.arc(cx - 0.2, cy - 0.25, 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawLampPost(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const cx = x + 0.5;
  const cy = y + 0.5;
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(cx + 0.25, cy + 0.12, 0.3, 0.08, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#3a3a44";
  ctx.beginPath();
  ctx.arc(cx, cy, 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff3b0";
  ctx.beginPath();
  ctx.arc(cx, cy, 0.08, 0, Math.PI * 2);
  ctx.fill();
}

let darkness: HTMLCanvasElement | null = null;

/**
 * Night: everything is dark except pools of light around lamps, a little
 * glow round each soldier, muzzle flashes, explosions and rockets.
 */
function drawNight(ctx: CanvasRenderingContext2D, s: BattleState, now: number) {
  const px = 18; // darkness map resolution: px per tile (it's soft anyway)
  const W = COLS * px;
  const H = ROWS * px;
  if (!darkness) {
    darkness = document.createElement("canvas");
    darkness.width = W;
    darkness.height = H;
  }
  const d = darkness.getContext("2d");
  if (!d) return;
  d.setTransform(1, 0, 0, 1, 0, 0);
  d.globalCompositeOperation = "source-over";
  d.clearRect(0, 0, W, H);
  d.fillStyle = "rgba(4,6,24,0.86)";
  d.fillRect(0, 0, W, H);
  d.globalCompositeOperation = "destination-out";
  d.scale(px, px);
  const light = (x: number, y: number, r: number, a: number) => {
    const g = d.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(0,0,0,${a})`);
    g.addColorStop(0.6, `rgba(0,0,0,${a * 0.6})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    d.fillStyle = g;
    d.beginPath();
    d.arc(x, y, r, 0, Math.PI * 2);
    d.fill();
  };
  const flicker = (k: number) => 0.92 + 0.08 * Math.sin(now / 90 + k * 3);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) if (tile(s, x, y) === "L") light(x + 0.5, y + 0.5, 2.7 * flicker(x + y), 0.95);
  }
  for (const p of s.soldiers) {
    if (p.out) continue;
    light(p.x, p.y, p.duck ? 0.9 : 1.3, 0.7);
    if (s.time - p.firedAt < 0.12) light(p.x + Math.cos(p.facing) * 0.5, p.y + Math.sin(p.facing) * 0.5, 3, 1);
  }
  for (const b of s.blasts) light(b.x, b.y, b.r * 2.6 * (1 - b.age / 0.6) + 0.5, 1);
  for (const b of s.bullets) light(b.x, b.y, b.weapon === "rocket" ? 1.6 : 0.5, 0.8);
  for (const k of s.pickups) light(k.x, k.y, 0.7, 0.5);
  ctx.drawImage(darkness, 0, 0, COLS, ROWS);
  // Warm glow round the lamps
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (tile(s, x, y) !== "L") continue;
      const g = ctx.createRadialGradient(x + 0.5, y + 0.5, 0, x + 0.5, y + 0.5, 1.6);
      g.addColorStop(0, "rgba(255,200,110,0.22)");
      g.addColorStop(1, "rgba(255,200,110,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x + 0.5, y + 0.5, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

const tile = (s: BattleState, x: number, y: number): Tile => s.tiles[y * COLS + x];

function hash(x: number, y: number) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return Math.abs(h ^ (h >>> 16));
}


function drawLadder(ctx: CanvasRenderingContext2D, s: BattleState, x: number, y: number) {
  // Rungs run across the direction of the tower next to it.
  const vertical = tileAt(s, x + 0.5, y - 0.5) === "T" || tileAt(s, x + 0.5, y + 1.5) === "T";
  ctx.save();
  ctx.translate(x + 0.5, y + 0.5);
  if (!vertical) ctx.rotate(Math.PI / 2);
  ctx.strokeStyle = "#8a5a2b";
  ctx.lineWidth = 0.08;
  ctx.beginPath();
  ctx.moveTo(-0.25, -0.5);
  ctx.lineTo(-0.25, 0.45);
  ctx.moveTo(0.25, -0.5);
  ctx.lineTo(0.25, 0.45);
  ctx.stroke();
  ctx.lineWidth = 0.06;
  ctx.strokeStyle = "#b07a40";
  for (let k = 0; k < 5; k++) {
    const yy = -0.4 + k * 0.2;
    ctx.beginPath();
    ctx.moveTo(-0.25, yy);
    ctx.lineTo(0.25, yy);
    ctx.stroke();
  }
  ctx.restore();
}

function shadowRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 0.1) {
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.roundRect(x + 0.08, y + 0.1, w, h, r);
  ctx.fill();
}

function drawSandbags(ctx: CanvasRenderingContext2D, s: BattleState, pal: Palette, x: number, y: number) {
  if (s.theme === "city") {
    // Concrete barriers with hazard stripes
    shadowRect(ctx, x + 0.08, y + 0.25, 0.84, 0.5, 0.08);
    ctx.fillStyle = pal.bags[0];
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.roundRect(x + 0.08, y + 0.25, 0.84, 0.5, 0.08);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "#e0a42b";
    for (let k = -1; k < 5; k++) {
      ctx.beginPath();
      ctx.moveTo(x + 0.08 + k * 0.22, y + 0.75);
      ctx.lineTo(x + 0.19 + k * 0.22, y + 0.75);
      ctx.lineTo(x + 0.33 + k * 0.22, y + 0.25);
      ctx.lineTo(x + 0.22 + k * 0.22, y + 0.25);
      ctx.fill();
    }
    ctx.restore();
    return;
  }
  shadowRect(ctx, x + 0.05, y + 0.1, 0.9, 0.8, 0.2);
  for (let row = 0; row < 3; row++) {
    const yy = y + 0.12 + row * 0.27;
    const off = row % 2 ? 0.17 : 0;
    for (let k = 0; k < 3; k++) {
      const xx = x + 0.06 + off + k * 0.32;
      if (xx + 0.3 > x + 1) continue;
      ctx.fillStyle = row === 0 ? pal.bags[0] : pal.bags[1];
      ctx.strokeStyle = "#8f7a4a";
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.roundRect(xx, yy, 0.3, 0.24, 0.1);
      ctx.fill();
      ctx.stroke();
    }
  }
}

function drawCrate(ctx: CanvasRenderingContext2D, x: number, y: number, hp: number) {
  const i = 0.08;
  shadowRect(ctx, x + i, y + i, 1 - i * 2, 1 - i * 2, 0.04);
  ctx.fillStyle = "#b07a40";
  ctx.fillRect(x + i, y + i, 1 - i * 2, 1 - i * 2);
  ctx.strokeStyle = "#6e4520";
  ctx.lineWidth = 0.07;
  ctx.strokeRect(x + i, y + i, 1 - i * 2, 1 - i * 2);
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  ctx.moveTo(x + i, y + i);
  ctx.lineTo(x + 1 - i, y + 1 - i);
  ctx.moveTo(x + 1 - i, y + i);
  ctx.lineTo(x + i, y + 1 - i);
  ctx.stroke();
  if (hp < 40) {
    // Splintered
    ctx.strokeStyle = "rgba(30,15,5,0.8)";
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    ctx.moveTo(x + 0.3, y + 0.15);
    ctx.lineTo(x + 0.42, y + 0.4);
    ctx.lineTo(x + 0.35, y + 0.55);
    if (hp < 22) {
      ctx.moveTo(x + 0.75, y + 0.6);
      ctx.lineTo(x + 0.6, y + 0.75);
      ctx.lineTo(x + 0.66, y + 0.88);
    }
    ctx.stroke();
  }
}

function drawBarrel(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const cx = x + 0.5;
  const cy = y + 0.5;
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.arc(cx + 0.07, cy + 0.09, 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#c0322b";
  ctx.strokeStyle = "#6b1410";
  ctx.lineWidth = 0.05;
  ctx.beginPath();
  ctx.arc(cx, cy, 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 0.24, 0, Math.PI * 2);
  ctx.stroke();
  // Hazard mark
  ctx.fillStyle = "#ffd23d";
  ctx.beginPath();
  ctx.moveTo(cx, cy - 0.15);
  ctx.lineTo(cx + 0.14, cy + 0.1);
  ctx.lineTo(cx - 0.14, cy + 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#222";
  ctx.fillRect(cx - 0.015, cy - 0.06, 0.03, 0.09);
}

function drawBush(ctx: CanvasRenderingContext2D, s: BattleState, pal: Palette, x: number, y: number, now: number) {
  // Rustle when someone moves through it.
  const inside = s.soldiers.find((p) => !p.out && p.down <= 0 && Math.floor(p.x) === x && Math.floor(p.y) === y);
  const moving = inside && Math.hypot(s.controls[inside.index].move.x, s.controls[inside.index].move.y) > 0.2;
  const wob = moving ? Math.sin(now / 50) * 0.03 : 0;
  const blobs = [
    [0.3, 0.32, 0.3],
    [0.7, 0.3, 0.28],
    [0.28, 0.7, 0.28],
    [0.72, 0.7, 0.3],
    [0.5, 0.5, 0.32],
  ];
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath();
  for (const [bx, by, r] of blobs) {
    ctx.moveTo(x + bx + 0.07 + r, y + by + 0.09);
    ctx.arc(x + bx + 0.07, y + by + 0.09, r, 0, Math.PI * 2);
  }
  ctx.fill();
  blobs.forEach(([bx, by, r], k) => {
    ctx.fillStyle = k % 2 ? pal.bush[0] : shade(pal.bush[0], 0.12);
    ctx.beginPath();
    ctx.arc(x + bx + (k % 2 ? wob : -wob), y + by, r, 0, Math.PI * 2);
    ctx.fill();
  });
  // Highlights: snow caps on snow maps, sunlit leaves elsewhere
  ctx.fillStyle = s.theme === "snow" ? "rgba(255,255,255,0.85)" : s.theme === "desert" ? "rgba(230,210,140,0.35)" : "rgba(160,230,120,0.35)";
  for (const [bx, by, r] of blobs.slice(0, 4)) {
    ctx.beginPath();
    ctx.arc(x + bx - r * 0.3, y + by - r * 0.3, r * (s.theme === "snow" ? 0.55 : 0.35), 0, Math.PI * 2);
    ctx.fill();
  }
  if (s.theme === "desert") {
    // Dry twigs poking out
    ctx.strokeStyle = "rgba(90,60,30,0.6)";
    ctx.lineWidth = 0.025;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + x;
      line(ctx, x + 0.5, y + 0.5, x + 0.5 + Math.cos(a) * 0.5, y + 0.5 + Math.sin(a) * 0.5);
    }
  }
}

function drawWalls(ctx: CanvasRenderingContext2D, s: BattleState, pal: Palette) {
  const isWall = (x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS && tile(s, x, y) === "#";
  if (!s.tiles.includes("#")) return;
  const r = s.theme === "city" ? 0.04 : s.theme === "desert" ? 0.25 : 0.14;
  // Shadow, then the walls as one shape with softened outside corners.
  ctx.save();
  ctx.translate(0.14, 0.2);
  regionPath(ctx, isWall, r);
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.fill();
  ctx.restore();
  regionPath(ctx, isWall, r);
  ctx.fillStyle = pal.wall;
  ctx.fill();
  ctx.save();
  ctx.clip();
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!isWall(x, y)) continue;
      const h = hash(x, y);
      if (s.theme === "city") {
        // Building: a grid of windows, some lit at night
        for (let wy = 0; wy < 2; wy++) {
          for (let wx = 0; wx < 2; wx++) {
            const lit = s.night && hash(x * 3 + wx, y * 5 + wy) % 3 === 0;
            ctx.fillStyle = lit ? "#ffe08a" : "rgba(20,30,50,0.6)";
            ctx.fillRect(x + 0.15 + wx * 0.42, y + 0.15 + wy * 0.42, 0.28, 0.28);
          }
        }
      } else if (s.theme === "desert") {
        // Adobe: smooth with the odd crack
        if (h % 3 === 0) {
          ctx.strokeStyle = "rgba(90,55,20,0.35)";
          ctx.lineWidth = 0.03;
          ctx.beginPath();
          ctx.moveTo(x + 0.2, y + 0.3);
          ctx.lineTo(x + 0.4, y + 0.5);
          ctx.lineTo(x + 0.35, y + 0.75);
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = "rgba(0,0,0,0.2)";
        ctx.lineWidth = 0.03;
        for (let row = 0; row < 3; row++) {
          const yy = y + row / 3;
          const off = row % 2 ? 0.25 : 0.75;
          line(ctx, x, yy, x + 1, yy);
          line(ctx, x + off, yy, x + off, yy + 1 / 3);
        }
      }
      // Lit top / left edges, darker bottom / right where the wall ends.
      ctx.fillStyle = pal.wallTop;
      if (!isWall(x, y - 1)) ctx.fillRect(x, y, 1.01, s.theme === "snow" ? 0.22 : 0.1);
      if (!isWall(x - 1, y)) ctx.fillRect(x, y, 0.08, 1.01);
      ctx.fillStyle = pal.wallDark;
      if (!isWall(x, y + 1)) ctx.fillRect(x, y + 0.9, 1.01, 0.1);
      if (!isWall(x + 1, y)) ctx.fillRect(x + 0.92, y, 0.08, 1.01);
    }
  }
  ctx.restore();
}

function drawTowers(ctx: CanvasRenderingContext2D, s: BattleState) {
  const isDeck = (x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS && tile(s, x, y) === "T";
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (isDeck(x, y)) ctx.fillRect(x + 0.2, y + 0.26, 1, 1);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!isDeck(x, y)) continue;
      ctx.fillStyle = "#9c6b38";
      ctx.fillRect(x, y, 1.01, 1.01);
      ctx.strokeStyle = "rgba(60,35,15,0.55)";
      ctx.lineWidth = 0.03;
      for (let k = 1; k < 5; k++) {
        ctx.beginPath();
        ctx.moveTo(x, y + k * 0.2);
        ctx.lineTo(x + 1, y + k * 0.2);
        ctx.stroke();
      }
      // Railing on open edges (not towards the ladder).
      ctx.strokeStyle = "#5e3b1a";
      ctx.lineWidth = 0.09;
      const rail = (nx: number, ny: number, x0: number, y0: number, x1: number, y1: number) => {
        if (isDeck(nx, ny)) return;
        if (nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS && tile(s, nx, ny) === "H") return;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      };
      rail(x, y - 1, x, y + 0.05, x + 1, y + 0.05);
      rail(x, y + 1, x, y + 0.95, x + 1, y + 0.95);
      rail(x - 1, y, x + 0.05, y, x + 0.05, y + 1);
      rail(x + 1, y, x + 0.95, y, x + 0.95, y + 1);
      // Corner posts
      ctx.fillStyle = "#4a2d12";
      for (const [px, py] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ]) {
        const cornerOpen = !isDeck(x + (px ? 1 : -1), y) || !isDeck(x, y + (py ? 1 : -1));
        if (cornerOpen) ctx.fillRect(x + px * 0.88, y + py * 0.88, 0.12, 0.12);
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Soldiers                                                            */
/* ------------------------------------------------------------------ */

const GUN: Record<WeaponId, { len: number; wid: number; color: string }> = {
  pistol: { len: 0.2, wid: 0.07, color: "#2b2b2b" },
  mg: { len: 0.42, wid: 0.09, color: "#1f1f1f" },
  shotgun: { len: 0.38, wid: 0.1, color: "#5a3a1c" },
  sniper: { len: 0.58, wid: 0.06, color: "#2d3a2a" },
  rocket: { len: 0.48, wid: 0.15, color: "#4b5b2c" },
  grenade: { len: 0.08, wid: 0.12, color: "#3c4a24" },
};

function drawSoldier(ctx: CanvasRenderingContext2D, s: BattleState, p: Soldier, now: number) {
  if (p.out && p.down <= 0) return;
  const R = RADIUS;
  // Drawn a bit larger than the hit circle so they read well on a phone;
  // bigger the higher they are (towers, hills, mid-jump), smaller ducking.
  const hop = p.air > 0 ? Math.sin(Math.PI * (1 - p.air / 0.5)) : 0;
  const up =
    (p.z >= 1.5 ? 1.18 : p.z >= 0.75 ? 1.1 : p.z <= -0.75 ? 0.94 : 1) * 1.25 * (1 + 0.32 * hop) * (p.duck ? 0.8 : 1);
  ctx.save();
  ctx.translate(p.x, p.y);

  if (p.down > 0 || p.out) {
    // Knocked out: flat on the ground, fading.
    ctx.globalAlpha = Math.max(0.25, Math.min(1, p.down));
    ctx.rotate(p.facing + Math.PI / 2);
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath();
    ctx.ellipse(0.05, 0.05, R * 0.9, R * 1.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shade(p.color, -0.35);
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 0.8, R * 1.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#4b5530";
    ctx.beginPath();
    ctx.arc(0, -R * 1.1, R * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  const hidden = concealed(s, p);
  const sinceFire = s.time - p.firedAt;
  if (hidden) ctx.globalAlpha = 0.28;
  else if (p.shield > 0 && Math.floor(now / 90) % 2 === 0) ctx.globalAlpha = 0.45;

  ctx.scale(up, up);
  // Shadow (longer when up a tower)
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  const lift = (p.z >= 1.5 ? 0.12 : p.z >= 0.75 ? 0.05 : 0) + hop * 0.28;
  ctx.ellipse(0.06 + lift, 0.08 + lift * 1.2, R * 1.05 * (1 - hop * 0.3), R * 0.95 * (1 - hop * 0.3), 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(p.facing);
  // Feet, stepping
  const step = Math.sin(p.stride * Math.PI);
  ctx.fillStyle = "#2a2a22";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(step * side * 0.12, side * R * 0.45, R * 0.32, R * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Body: shoulders in team colour with a backpack
  ctx.fillStyle = shade(p.color, -0.15);
  ctx.strokeStyle = "rgba(0,0,0,0.6)";
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.ellipse(0, 0, R * 0.72, R * 1.0, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#5a5a3a";
  ctx.beginPath();
  ctx.roundRect(-R * 0.85, -R * 0.45, R * 0.4, R * 0.9, R * 0.12);
  ctx.fill();
  // Gun
  const gun = GUN[p.weapon];
  ctx.fillStyle = gun.color;
  ctx.fillRect(R * 0.25, -gun.wid / 2 + R * 0.15, gun.len + R * 0.4, gun.wid);
  if (p.weapon === "sniper") {
    ctx.fillStyle = "#111";
    ctx.fillRect(R * 0.55, R * 0.15 - 0.06, 0.16, 0.05);
  }
  if (p.weapon === "grenade") {
    ctx.fillStyle = "#3c4a24";
    ctx.beginPath();
    ctx.arc(R * 0.75, R * 0.35, 0.09, 0, Math.PI * 2);
    ctx.fill();
  }
  // Hands on the gun
  ctx.fillStyle = "#e0b48a";
  ctx.beginPath();
  ctx.arc(R * 0.45, R * 0.4, R * 0.18, 0, Math.PI * 2);
  ctx.arc(R * 0.75, R * 0.1, R * 0.16, 0, Math.PI * 2);
  ctx.fill();
  // Helmet with a team band
  ctx.fillStyle = "#4b5530";
  ctx.strokeStyle = "rgba(0,0,0,0.6)";
  ctx.beginPath();
  ctx.arc(R * 0.05, 0, R * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = p.color;
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  ctx.arc(R * 0.05, 0, R * 0.38, 0, Math.PI * 2);
  ctx.stroke();
  // Muzzle flash
  if (sinceFire < 0.05 && p.weapon !== "grenade") {
    ctx.fillStyle = "#fff3a0";
    ctx.beginPath();
    const mx = R * 0.65 + gun.len;
    ctx.moveTo(mx, R * 0.15 - 0.1);
    ctx.lineTo(mx + 0.22, R * 0.15);
    ctx.lineTo(mx, R * 0.15 + 0.1);
    ctx.closePath();
    ctx.fill();
  }
  // Hit flash
  if (s.time - p.hitAt < 0.1) {
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 0.8, R * 1.05, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  if (!hidden) {
    // Energy bar under the soldier.
    const bw = 0.62;
    const by = p.y + R * up + 0.1;
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(p.x - bw / 2 - 0.02, by - 0.02, bw + 0.04, 0.1);
    const e = p.energy / MAX_ENERGY;
    ctx.fillStyle = e > 0.5 ? "#7dff6b" : e > 0.25 ? "#ffd23d" : "#ff4d4d";
    ctx.fillRect(p.x - bw / 2, by, bw * e, 0.06);
  }
  if (p.shield > 0) {
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.arc(p.x, p.y, R * up * 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Aiming line; a laser for the sniper, a landing circle for bombs. */
function drawAimGuide(ctx: CanvasRenderingContext2D, s: BattleState, p: Soldier) {
  if (p.down > 0 || p.out || s.phase === "over") return;
  const c = s.controls[p.index];
  const mag = Math.min(1, Math.hypot(c.aim.x, c.aim.y));
  if (!c.aiming || mag < 0.15 || concealed(s, p)) return;
  const dx = Math.cos(p.facing);
  const dy = Math.sin(p.facing);
  if (p.weapon === "grenade") {
    const w = WEAPONS.grenade;
    const dist = Math.max(1.2, mag * w.range * (p.z >= 0.75 ? 1.3 : 1));
    const tx = p.x + dx * dist;
    const ty = p.y + dy * dist;
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    for (let k = 1; k < 8; k++) {
      const t = k / 8;
      const lift = Math.sin(Math.PI * t) * dist * 0.18;
      ctx.beginPath();
      ctx.arc(p.x + dx * dist * t, p.y + dy * dist * t - lift, 0.04, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = hexAlpha(p.color, 0.9);
    ctx.fillStyle = hexAlpha(p.color, 0.15);
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.arc(tx, ty, w.radius!, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    return;
  }
  // Ray-march to the first wall.
  const level = shotLevel(p.z);
  const range = WEAPONS[p.weapon].range * (level >= 1 ? 1.3 : 1);
  let len = 0;
  while (len < range) {
    const t = tileAt(s, p.x + dx * len, p.y + dy * len);
    const px = p.x + dx * len;
    const py = p.y + dy * len;
    const low = t === "c" || t === "s" || t === "x" || t === "o";
    if (t === "#" || (low && len > 0.4 && level <= levelAt(s, px, py))) break;
    if (t === "Y" && Math.hypot(px - Math.floor(px) - 0.5, py - Math.floor(py) - 0.5) < 0.3) break;
    len += 0.1;
  }
  if (p.weapon === "sniper") {
    ctx.strokeStyle = "rgba(255,40,40,0.75)";
    ctx.lineWidth = 0.03;
  } else {
    ctx.strokeStyle = hexAlpha(p.color, 0.45);
    ctx.lineWidth = 0.035;
    ctx.setLineDash([0.12, 0.12]);
    len = Math.min(len, 2.2);
  }
  ctx.beginPath();
  ctx.moveTo(p.x + dx * 0.35, p.y + dy * 0.35);
  ctx.lineTo(p.x + dx * len, p.y + dy * len);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawBullets(ctx: CanvasRenderingContext2D, s: BattleState) {
  ctx.lineCap = "round";
  for (const b of s.bullets) {
    if (b.weapon === "rocket") {
      const a = Math.atan2(b.vy, b.vx);
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(a);
      ctx.fillStyle = "rgba(200,200,200,0.35)";
      ctx.beginPath();
      ctx.arc(-0.35, 0, 0.12, 0, Math.PI * 2);
      ctx.arc(-0.55, 0, 0.09, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ff9f1c";
      ctx.beginPath();
      ctx.arc(-0.2, 0, 0.07, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#4b5b2c";
      ctx.fillRect(-0.18, -0.06, 0.32, 0.12);
      ctx.fillStyle = "#c0322b";
      ctx.beginPath();
      ctx.moveTo(0.14, -0.06);
      ctx.lineTo(0.24, 0);
      ctx.lineTo(0.14, 0.06);
      ctx.fill();
      ctx.restore();
      continue;
    }
    const sniper = b.weapon === "sniper";
    ctx.strokeStyle = sniper ? "rgba(255,255,255,0.9)" : "#ffe08a";
    ctx.lineWidth = sniper ? 0.05 : 0.07;
    const tail = sniper ? 1 : 0.35;
    const sp = Math.hypot(b.vx, b.vy);
    ctx.beginPath();
    ctx.moveTo(b.x - (b.vx / sp) * tail, b.y - (b.vy / sp) * tail);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.lineCap = "butt";
}

function drawGrenadeShadow(ctx: CanvasRenderingContext2D, g: Grenade) {
  const q = grenadePos(g);
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(q.x, q.y, 0.1, 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawGrenade(ctx: CanvasRenderingContext2D, g: Grenade, now: number) {
  const q = grenadePos(g);
  const lift = q.h * 0.6;
  const r = 0.1 * (1 + q.h * 0.5);
  ctx.fillStyle = "#3c4a24";
  ctx.strokeStyle = "#1c2410";
  ctx.lineWidth = 0.03;
  ctx.beginPath();
  ctx.arc(q.x, q.y - lift, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (g.t >= g.dur && Math.floor(now / 80) % 2 === 0) {
    // Fizzing fuse
    ctx.fillStyle = "#ff4d4d";
    ctx.beginPath();
    ctx.arc(q.x, q.y, 0.05, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBlasts(ctx: CanvasRenderingContext2D, s: BattleState) {
  for (const b of s.blasts) {
    const k = b.age / 0.6;
    const r = b.r * (0.35 + 0.75 * Math.sqrt(k));
    const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, r);
    g.addColorStop(0, `rgba(255,250,200,${0.95 * (1 - k)})`);
    g.addColorStop(0.4, `rgba(255,160,40,${0.85 * (1 - k)})`);
    g.addColorStop(1, "rgba(120,40,10,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${0.5 * (1 - k)})`;
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r * (0.5 + k * 0.7), 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawTexts(ctx: CanvasRenderingContext2D, s: BattleState) {
  for (const t of s.texts) {
    const p = s.soldiers[t.player];
    const k = t.age / 1.6;
    ctx.save();
    // Face the player it's for, and float away from them.
    const dir = t.player === 0 ? -1 : 1;
    ctx.translate(p.x, p.y + dir * (0.7 + k * 0.5));
    if (t.player === 1) ctx.rotate(Math.PI);
    ctx.globalAlpha = Math.min(1, (1 - k) * 2);
    ctx.font = "900 0.42px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 0.09;
    ctx.strokeStyle = "rgba(0,0,0,0.85)";
    ctx.strokeText(t.text, 0, 0);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, 0, 0);
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Pickups                                                             */
/* ------------------------------------------------------------------ */

const PICKUP_COLOR: Record<PickupKind, string> = {
  mg: "#ffd23d",
  shotgun: "#ff9f43",
  sniper: "#7dd3ff",
  rocket: "#ff6b6b",
  grenade: "#9be36b",
  medkit: "#ffffff",
};

function drawPickup(ctx: CanvasRenderingContext2D, k: Pickup, now: number) {
  const pop = Math.min(1, k.age / 0.3);
  const bob = Math.sin(now / 300 + k.id) * 0.04;
  ctx.save();
  ctx.translate(k.x, k.y);
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(0.04, 0.3, 0.3 * pop, 0.08 * pop, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(0, bob - 0.04);
  ctx.scale(pop, pop);
  // Glowing ring so it stands out on the grass.
  const glow = 0.5 + 0.5 * Math.sin(now / 200 + k.id);
  ctx.strokeStyle = hexAlpha(PICKUP_COLOR[k.kind], 0.4 + glow * 0.4);
  ctx.lineWidth = 0.05;
  ctx.beginPath();
  ctx.arc(0, 0, 0.4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "rgba(20,20,28,0.85)";
  ctx.beginPath();
  ctx.arc(0, 0, 0.34, 0, Math.PI * 2);
  ctx.fill();
  drawPickupIcon(ctx, k.kind, 0.3);
  ctx.restore();
}

/** Icon for a pickup / weapon, centred at 0,0, roughly `r` in radius. */
export function drawPickupIcon(ctx: CanvasRenderingContext2D, kind: PickupKind | "pistol", r: number) {
  ctx.save();
  ctx.scale(r / 0.3, r / 0.3);
  const c = kind === "pistol" ? "#dddddd" : PICKUP_COLOR[kind];
  ctx.fillStyle = c;
  ctx.strokeStyle = c;
  switch (kind) {
    case "medkit":
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.roundRect(-0.2, -0.16, 0.4, 0.32, 0.05);
      ctx.fill();
      ctx.fillStyle = "#e23b3b";
      ctx.fillRect(-0.04, -0.12, 0.08, 0.24);
      ctx.fillRect(-0.12, -0.04, 0.24, 0.08);
      break;
    case "pistol":
      ctx.fillRect(-0.16, -0.08, 0.3, 0.08);
      ctx.fillRect(-0.16, -0.02, 0.09, 0.16);
      break;
    case "mg":
      ctx.fillRect(-0.24, -0.06, 0.48, 0.08);
      ctx.fillRect(-0.12, 0.0, 0.07, 0.16);
      ctx.fillRect(0.0, 0.0, 0.05, 0.1);
      ctx.fillRect(-0.26, -0.08, 0.08, 0.12);
      break;
    case "shotgun":
      ctx.fillRect(-0.24, -0.07, 0.48, 0.06);
      ctx.fillRect(-0.24, -0.01, 0.4, 0.04);
      ctx.fillRect(-0.26, -0.07, 0.1, 0.14);
      break;
    case "sniper":
      ctx.fillRect(-0.26, -0.03, 0.52, 0.05);
      ctx.fillRect(-0.08, -0.1, 0.14, 0.05);
      ctx.fillRect(-0.26, -0.03, 0.08, 0.12);
      break;
    case "rocket":
      ctx.fillRect(-0.24, -0.06, 0.4, 0.12);
      ctx.beginPath();
      ctx.moveTo(0.16, -0.08);
      ctx.lineTo(0.27, 0);
      ctx.lineTo(0.16, 0.08);
      ctx.fill();
      break;
    case "grenade":
      ctx.beginPath();
      ctx.arc(0, 0.03, 0.13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-0.04, -0.15, 0.08, 0.06);
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.arc(0.07, -0.15, 0.05, Math.PI, Math.PI * 2);
      ctx.stroke();
      break;
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Control zones (screen px)                                           */
/* ------------------------------------------------------------------ */

function drawZone(ctx: CanvasRenderingContext2D, s: BattleState, i: number, sticks: SticksView) {
  const p = s.soldiers[i];
  const z = zoneHeight(s);
  ctx.save();
  if (i === 0) ctx.translate(0, s.h - z);
  else {
    ctx.translate(s.w, z);
    ctx.rotate(Math.PI);
  }
  const g = ctx.createLinearGradient(0, z, 0, 0);
  g.addColorStop(0, hexAlpha(p.color, 0.16));
  g.addColorStop(1, hexAlpha(p.color, 0.04));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s.w, z);

  // HUD: lives and energy on the left, the weapon button on the right.
  const row = z * 0.11;
  const fs = Math.max(10, Math.min(z * 0.095, s.w * 0.038));
  const hr = fs * 0.5;
  for (let k = 0; k < s.config.lives; k++) {
    drawHeart(ctx, s.w * 0.04 + hr + k * hr * 2.3, row, hr, k < p.lives ? p.color : "rgba(255,255,255,0.15)");
  }
  const bx = s.w * 0.04;
  const bw = s.w * 0.46;
  const by = row + fs * 0.95;
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.beginPath();
  ctx.roundRect(bx, by - fs * 0.28, bw, fs * 0.56, fs * 0.28);
  ctx.fill();
  const e = Math.max(0, p.energy) / MAX_ENERGY;
  if (e > 0) {
    ctx.fillStyle = e > 0.5 ? "#7dff6b" : e > 0.25 ? "#ffd23d" : "#ff4d4d";
    ctx.beginPath();
    ctx.roundRect(bx, by - fs * 0.28, Math.max(fs * 0.56, bw * e), fs * 0.56, fs * 0.28);
    ctx.fill();
  }

  // Weapon button: what's in hand, plus everything carried (tap to switch).
  const wb = weaponButtonLocal(s);
  const list = carried(p);
  ctx.fillStyle = "rgba(255,255,255,0.07)";
  ctx.strokeStyle = list.length > 1 ? hexAlpha(p.color, 0.8) : "rgba(255,255,255,0.15)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(wb.x, wb.y, wb.w, wb.h, fs * 0.6);
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.translate(wb.x + fs * 1.2, wb.y + wb.h * 0.33);
  drawPickupIcon(ctx, p.weapon === "pistol" ? "pistol" : p.weapon, fs * 0.75);
  ctx.restore();
  ctx.font = `800 ${fs}px system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  const ammo = p.ammo === Infinity ? "∞" : String(p.ammo);
  ctx.fillText(`${WEAPONS[p.weapon].name.toUpperCase()} ${ammo}`, wb.x + fs * 2.2, wb.y + wb.h * 0.33);
  // Carried weapons as little icons, the one in hand highlighted.
  list.forEach((w, k) => {
    const cx = wb.x + fs * 1.2 + k * fs * 1.75;
    const cy = wb.y + wb.h * 0.74;
    if (w === p.weapon) {
      ctx.fillStyle = hexAlpha(p.color, 0.45);
      ctx.beginPath();
      ctx.arc(cx, cy, fs * 0.75, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = w === p.weapon ? 1 : 0.6;
    drawPickupIcon(ctx, w === "pistol" ? "pistol" : w, fs * 0.55);
    ctx.restore();
  });
  if (list.length > 1) {
    ctx.textAlign = "right";
    ctx.font = `900 ${fs * 1.2}px system-ui, sans-serif`;
    ctx.fillStyle = p.color;
    ctx.fillText("⇄", wb.x + wb.w - fs * 0.5, wb.y + wb.h * 0.72);
  }
  if (p.duck && p.down <= 0) {
    ctx.textAlign = "center";
    ctx.font = `900 ${fs * 0.85}px system-ui, sans-serif`;
    ctx.fillStyle = "#ffd23d";
    ctx.fillText("▼ DUCKING", s.w * 0.25, z * 0.33);
  }

  if (p.down > 0 && !p.out) {
    ctx.textAlign = "center";
    ctx.font = `900 ${fs * 1.3}px system-ui, sans-serif`;
    ctx.fillStyle = "#ffd23d";
    ctx.fillText(`Back in ${Math.ceil(p.down)}…`, s.w / 2, z * 0.6);
  }
  ctx.restore();

  // Sticks (screen space; the same for both players).
  if (p.down > 0 || p.out) return;
  const homes = stickHomes(s, i);
  const R = stickRadius(s);
  drawStick(ctx, sticks.move, homes.move, R, p.color, "MOVE", i === 1, "2× JUMP · 3× DUCK");
  drawStick(ctx, sticks.aim, homes.aim, R, p.color, p.weapon === "grenade" ? "AIM · LET GO" : "AIM + FIRE", i === 1);
}

function drawStick(
  ctx: CanvasRenderingContext2D,
  st: StickView | null,
  home: { x: number; y: number },
  R: number,
  color: string,
  label: string,
  flipped = false,
  hint?: string,
) {
  const ox = st ? st.ox : home.x;
  const oy = st ? st.oy : home.y;
  ctx.fillStyle = st ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.04)";
  ctx.strokeStyle = st ? hexAlpha(color, 0.9) : "rgba(255,255,255,0.18)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ox, oy, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const kx = st ? st.kx : ox;
  const ky = st ? st.ky : oy;
  ctx.fillStyle = st ? color : hexAlpha(color, 0.45);
  ctx.beginPath();
  ctx.arc(kx, ky, R * 0.42, 0, Math.PI * 2);
  ctx.fill();
  if (!st) {
    ctx.save();
    ctx.translate(ox, oy);
    if (flipped) ctx.rotate(Math.PI);
    ctx.font = `800 ${Math.max(9, R * 0.2)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.fillText(label, 0, R * 0.7);
    if (hint) {
      ctx.font = `700 ${Math.max(8, R * 0.15)}px system-ui, sans-serif`;
      ctx.fillStyle = "rgba(255,255,255,0.4)";
      ctx.fillText(hint, 0, -R * 0.68);
    }
    ctx.restore();
  }
}

function drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + r * 0.9);
  ctx.bezierCurveTo(x - r * 1.4, y - r * 0.1, x - r * 0.7, y - r * 1.1, x, y - r * 0.4);
  ctx.bezierCurveTo(x + r * 0.7, y - r * 1.1, x + r * 1.4, y - r * 0.1, x, y + r * 0.9);
  ctx.fill();
}

function drawCountdown(ctx: CanvasRenderingContext2D, s: BattleState) {
  const n = Math.ceil(s.countdown);
  const text = n > 0 ? String(n) : "FIGHT!";
  const fs = Math.min(s.w * 0.22, s.h * 0.12);
  for (const flip of [false, true]) {
    ctx.save();
    ctx.translate(s.w / 2, s.h / 2 + (flip ? -fs * 0.7 : fs * 0.7));
    if (flip) ctx.rotate(Math.PI);
    ctx.font = `900 ${fs}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = fs * 0.08;
    ctx.strokeStyle = "rgba(0,0,0,0.7)";
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Colour helpers                                                      */
/* ------------------------------------------------------------------ */

function hexAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k);
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
