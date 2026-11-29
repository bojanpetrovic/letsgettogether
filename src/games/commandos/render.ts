import {
  carried,
  concealed,
  grenadePos,
  levelAt,
  shotLevel,
  MAX_ARMOR,
  MAX_ENERGY,
  RADIUS,
  RESPAWN_TIME,
  tileAt,
  isThin,
  layout,
  toScreen,
  view,
  WEAPONS,
  type BattleState,
  type Death,
  type Grenade,
  type Pickup,
  type PickupKind,
  type Soldier,
  type WeaponId,
  type Zone,
} from "./engine";
import { COLS, ROWS, type Theme, type Tile } from "./maps";
import { PALETTES, type Palette } from "./themes";
import { LEAVE_FADE, vehicleOf, VEHICLES, WAIT, WRECK_TIME, type Vehicle } from "./vehicles";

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

/** The same size for every seat, so the sticks feel the same wherever you sit. */
export const stickRadius = (s: { w: number; h: number }) => Math.min(s.h * 0.057, s.w * 0.17);

/** Resting spots of a player's two sticks (zone coordinates). */
function stickHomesLocal(z: Zone) {
  if (isThin(z)) return { move: { x: z.len * 0.17, y: z.depth * 0.5 }, aim: { x: z.len * 0.83, y: z.depth * 0.5 } };
  return { move: { x: z.len * 0.25, y: z.depth * 0.64 }, aim: { x: z.len * 0.75, y: z.depth * 0.64 } };
}

/** How deep the HUD rows of a wide zone are drawn (a very deep zone keeps them compact). */
const hudDepth = (z: Zone) => Math.min(z.depth, z.len * 0.4);

/** The middle stretch of a side strip, between the sticks, that holds its HUD. */
const thinHud = (z: Zone) => ({ x0: z.len * 0.33, x1: z.len * 0.67 });

/** The weapon button in a player's HUD (zone coordinates). */
export function weaponButtonLocal(z: Zone) {
  if (isThin(z)) {
    const { x0, x1 } = thinHud(z);
    return { x: x0, y: z.depth * 0.4, w: x1 - x0, h: z.depth * 0.5 };
  }
  const d = hudDepth(z);
  return { x: z.len * 0.55, y: d * 0.03, w: z.len * 0.42, h: d * 0.3 };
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
  updatePrints(s);
  drawField(ctx, s, now);
  drawFrame(ctx, s);
  for (const p of s.soldiers) drawScope(ctx, s, p, now);
  ctx.restore();

  const zones = layout(s).zones;
  zones.forEach((z, i) => drawZone(ctx, s, i, z, sticks[i]));
  if (s.phase === "countdown") drawCountdown(ctx, s, zones);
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
  drawPrints(ctx, s);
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
  for (const v of s.vehicles) if (v.phase === "arriving") drawDropZone(ctx, v, now);

  // Low cover and round things on the ground
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const t = tile(s, x, y);
      if (t === "s") drawSandbags(ctx, s, pal, x, y);
      else if (t === "w") drawLowWall(ctx, s, pal, x, y);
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
  for (const v of s.vehicles) if (!airborne(v)) drawVehicle(ctx, s, v, now);
  drawWalls(ctx, s, pal);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) if (tile(s, x, y) === "Y") drawCanopy(ctx, s, pal, x, y, now);
  }
  drawTowers(ctx, s);
  for (const k of s.pickups) if (onTower(k)) drawPickup(ctx, k, now);
  for (const p of s.soldiers) if (p.z >= 1.5) drawSoldier(ctx, s, p, now);

  for (const p of s.soldiers) drawAimGuide(ctx, s, p);
  drawBullets(ctx, s);
  for (const v of s.vehicles) if (airborne(v)) drawVehicle(ctx, s, v, now);
  for (const g of s.grenades) drawGrenade(ctx, g, now);
  drawBlasts(ctx, s);
  for (const q of s.particles) {
    ctx.globalAlpha = Math.max(0, 1 - q.age / q.life);
    ctx.fillStyle = q.color;
    ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
  }
  ctx.globalAlpha = 1;
  drawClouds(ctx, s, now);
  if (s.night) drawNight(ctx, s, now);
  if (s.night && s.theme === "city") drawNeon(ctx, s, now);
  drawWeather(ctx, s, now);
  drawTexts(ctx, s, layout(s).zones);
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
    case "swamp":
      // Mud puddles and reeds sprouting out of the bog
      if (h % 4 === 0) {
        ctx.fillStyle = "rgba(35,28,12,0.4)";
        ctx.beginPath();
        ctx.ellipse(x + 0.3 + (h % 5) * 0.08, y + 0.55, 0.28, 0.15, (h % 3) * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(180,200,140,0.15)";
        ctx.beginPath();
        ctx.ellipse(x + 0.25 + (h % 5) * 0.08, y + 0.5, 0.1, 0.04, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (h % 3 === 1) {
        ctx.strokeStyle = "rgba(130,150,70,0.75)";
        ctx.lineWidth = 0.025;
        const bx = x + 0.2 + (h % 6) * 0.11;
        const by = y + 0.35 + (h % 4) * 0.12;
        for (let k = -1; k <= 1; k++) line(ctx, bx, by, bx + k * 0.07, by - 0.2 + Math.abs(k) * 0.05);
      }
      break;
    case "volcano":
      // Ash, cinders and cracks, a few still glowing
      if (h % 2 === 0) {
        ctx.fillRect(x + (h % 7) * 0.13, y + (h % 5) * 0.18, 0.06, 0.06);
        ctx.fillRect(x + ((h >> 3) % 7) * 0.13, y + ((h >> 2) % 5) * 0.18, 0.04, 0.04);
      }
      if (h % 3 === 0) {
        const glow = h % 9 === 0;
        ctx.strokeStyle = glow ? "rgba(255,110,30,0.6)" : "rgba(0,0,0,0.45)";
        ctx.lineWidth = glow ? 0.035 : 0.03;
        ctx.beginPath();
        ctx.moveTo(x + 0.1, y + 0.2 + (h % 4) * 0.1);
        ctx.lineTo(x + 0.4, y + 0.5);
        ctx.lineTo(x + 0.55, y + 0.4);
        ctx.lineTo(x + 0.9, y + 0.75);
        ctx.stroke();
      }
      break;
    case "autumn": {
      // Fallen leaves in reds, oranges and golds, and the odd toadstool
      const leaf = ["#c2481f", "#e0902c", "#d9b23a", "#9a3a1a"];
      for (let k = 0; k < 3; k++) {
        const q = hash(x * 11 + k, y * 13 - k);
        if (q % 3 === 0) continue;
        ctx.save();
        ctx.translate(x + (q % 10) * 0.1, y + ((q >> 4) % 10) * 0.1);
        ctx.rotate((q % 628) / 100);
        ctx.fillStyle = leaf[q % leaf.length];
        ctx.beginPath();
        ctx.ellipse(0, 0, 0.08, 0.04, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      if (h % 23 === 0) {
        ctx.fillStyle = "#f1e6d2";
        ctx.fillRect(x + 0.47, y + 0.5, 0.06, 0.1);
        ctx.fillStyle = "#d33a2c";
        ctx.beginPath();
        ctx.arc(x + 0.5, y + 0.5, 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.fillRect(x + 0.45, y + 0.46, 0.03, 0.03);
        ctx.fillRect(x + 0.53, y + 0.52, 0.03, 0.03);
      }
      break;
    }
    case "ruins":
      // Old flagstones, cracked and mossy
      ctx.strokeStyle = "rgba(0,0,0,0.14)";
      ctx.lineWidth = 0.025;
      ctx.strokeRect(x + 0.02, y + 0.02, 0.96, 0.46);
      ctx.strokeRect(x + 0.02 + (y % 2) * 0.3, y + 0.5, 0.66, 0.48);
      if (h % 5 === 0) {
        ctx.fillStyle = "rgba(70,115,40,0.38)";
        ctx.beginPath();
        ctx.ellipse(x + 0.3 + (h % 4) * 0.12, y + 0.5, 0.2, 0.1, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      if (h % 7 === 0) {
        ctx.strokeStyle = "rgba(0,0,0,0.3)";
        ctx.beginPath();
        ctx.moveTo(x + 0.6, y + 0.1);
        ctx.lineTo(x + 0.5, y + 0.3);
        ctx.lineTo(x + 0.62, y + 0.45);
        ctx.stroke();
      }
      break;
    case "beach":
      // Shells, the odd starfish, faint ripples
      ctx.strokeStyle = pal.speck;
      ctx.lineWidth = 0.025;
      ctx.beginPath();
      ctx.moveTo(x + 0.1, y + 0.55);
      ctx.quadraticCurveTo(x + 0.5, y + 0.48, x + 0.9, y + 0.55);
      ctx.stroke();
      if (h % 6 === 0) {
        const sx = x + 0.25 + (h % 5) * 0.1;
        const sy = y + 0.3 + (h % 3) * 0.15;
        ctx.fillStyle = "#f7ead6";
        ctx.beginPath();
        ctx.arc(sx, sy, 0.06, Math.PI, 0);
        ctx.lineTo(sx, sy + 0.05);
        ctx.closePath();
        ctx.fill();
      }
      if (h % 19 === 0) {
        ctx.fillStyle = "#e06d3a";
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          const r = k % 2 ? 0.04 : 0.1;
          ctx.lineTo(x + 0.6 + Math.cos(a) * r, y + 0.6 + Math.sin(a) * r);
        }
        ctx.fill();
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

  // High ground, then the level above it on top (same look, lighter top).
  for (const [min, topColor] of [
    [0.75, pal.high],
    [1.75, shade(pal.high, 0.22)],
  ] as const) {
    if (!s.ground.some((v) => v >= min)) continue;
    const high = (x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS && g(x, y) >= min;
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
    ctx.fillStyle = topColor;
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
      if (v !== 0.5 && v !== -0.5 && v !== 1.5) continue;
      const target = v === 1.5 ? 2 : v > 0 ? 1 : -1;
      const dirs: [number, number][] = [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ];
      const [dx, dy] = dirs.find(([a, b]) => g(x + a, y + b) === target) ?? [0, -1];
      const top = v === 1.5 ? shade(pal.high, 0.22) : v > 0 ? pal.high : pal.low;
      const bottom = v === 1.5 ? pal.high : pal.ground[0];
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
  if (s.theme === "volcano") return drawLava(ctx, s, pal, now, wet);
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
    if (s.theme === "beach") {
      // Deeper water further from the shore.
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          if (!wet(x, y)) continue;
          const deep = [-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => wet(x + dx, y + dy) || x + dx < 0 || y + dy < 0 || x + dx >= COLS || y + dy >= ROWS));
          if (deep) {
            ctx.fillStyle = "rgba(10,50,110,0.35)";
            ctx.fillRect(x, y, 1.01, 1.01);
          }
        }
      }
    }
    if (s.theme === "swamp") {
      // Lily pads bobbing on the murk
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          if (!wet(x, y)) continue;
          const h = hash(x * 5, y * 9);
          if (h % 2) continue;
          const bob = Math.sin(now / 1300 + h) * 0.03;
          const lx = x + 0.3 + (h % 5) * 0.1;
          const ly = y + 0.3 + ((h >> 3) % 5) * 0.1 + bob;
          ctx.fillStyle = h % 4 === 0 ? "#6f9a3a" : "#5a8530";
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.arc(lx, ly, 0.17, 0.4 + (h % 6), 0.4 + (h % 6) + Math.PI * 1.75);
          ctx.closePath();
          ctx.fill();
          if (h % 8 === 0) {
            ctx.fillStyle = "#f3c6dc";
            ctx.beginPath();
            ctx.arc(lx + 0.05, ly - 0.04, 0.06, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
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
  if (s.theme === "beach") {
    // Surf: foam lapping along the shoreline
    const lap = 0.5 + 0.5 * Math.sin(now / 650);
    shoreEdges(wet, (x0, y0, x1, y1, nx, ny) => {
      ctx.strokeStyle = `rgba(255,255,255,${0.55 + 0.3 * lap})`;
      ctx.lineWidth = 0.1 + 0.06 * lap;
      ctx.lineCap = "round";
      const o = 0.04 + 0.1 * lap;
      line(ctx, x0 + nx * o, y0 + ny * o, x1 + nx * o, y1 + ny * o);
      ctx.strokeStyle = "rgba(120,90,50,0.18)"; // wet sand
      ctx.lineWidth = 0.16;
      line(ctx, x0 - nx * 0.12, y0 - ny * 0.12, x1 - nx * 0.12, y1 - ny * 0.12);
    });
  }
}

/**
 * Call `edge` for every side of a region's tiles that faces dry land, with
 * the edge's ends and its outward normal (into the region).
 */
function shoreEdges(
  inside: (x: number, y: number) => boolean,
  edge: (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) => void,
) {
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!inside(x, y)) continue;
      const land = (dx: number, dy: number) => {
        const nx = x + dx;
        const ny = y + dy;
        return nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS && !inside(nx, ny);
      };
      if (land(0, -1)) edge(x + 0.15, y, x + 0.85, y, 0, 1);
      if (land(0, 1)) edge(x + 0.15, y + 1, x + 0.85, y + 1, 0, -1);
      if (land(-1, 0)) edge(x, y + 0.15, x, y + 0.85, 1, 0);
      if (land(1, 0)) edge(x + 1, y + 0.15, x + 1, y + 0.85, -1, 0);
    }
  }
}

/** Lava: glowing, crusted, bubbling. */
function drawLava(
  ctx: CanvasRenderingContext2D,
  s: BattleState,
  pal: Palette,
  now: number,
  hot: (x: number, y: number) => boolean,
) {
  // Heat glow spilling onto the rock around it.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!hot(x, y)) continue;
      const g = ctx.createRadialGradient(x + 0.5, y + 0.5, 0.2, x + 0.5, y + 0.5, 1.3);
      g.addColorStop(0, "rgba(255,90,20,0.22)");
      g.addColorStop(1, "rgba(255,90,20,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - 1, y - 1, 3, 3);
    }
  }
  ctx.restore();
  regionPath(ctx, hot, 0.45);
  const pulse = 0.5 + 0.5 * Math.sin(now / 500);
  ctx.fillStyle = pal.water;
  ctx.fill();
  ctx.save();
  ctx.clip();
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!hot(x, y)) continue;
      const h = hash(x, y);
      // Bright core
      const g = ctx.createRadialGradient(x + 0.5, y + 0.5, 0, x + 0.5, y + 0.5, 0.7);
      g.addColorStop(0, `rgba(255,230,120,${0.5 + 0.3 * pulse})`);
      g.addColorStop(1, "rgba(255,230,120,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x, y, 1, 1);
      // Dark crust plates: irregular, drifting slowly
      for (let k = 0; k < 2; k++) {
        const q = hash(h + k * 7, k);
        const drift = Math.sin(now / 3000 + q) * 0.08;
        const px = x + 0.3 + (q % 5) * 0.1 + drift;
        const py = y + 0.3 + ((q >> 3) % 5) * 0.1 - drift;
        const r = 0.1 + (q % 4) * 0.03;
        ctx.fillStyle = "rgba(80,22,8,0.55)";
        ctx.beginPath();
        for (let v = 0; v < 6; v++) {
          const a = (v / 6) * Math.PI * 2 + q;
          const rr = r * (0.6 + ((hash(q, v) % 10) / 10) * 0.6);
          ctx.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
      }
      // A bubble swelling and popping
      const b = (now / 1400 + (h % 17) / 17) % 1;
      ctx.strokeStyle = `rgba(255,240,170,${1 - b})`;
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.arc(x + 0.3 + (h % 5) * 0.1, y + 0.3 + ((h >> 3) % 5) * 0.1, 0.03 + b * 0.12, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
  // Cooled, glowing rim
  shoreEdges(hot, (x0, y0, x1, y1) => {
    ctx.strokeStyle = `rgba(255,190,80,${0.6 + 0.3 * pulse})`;
    ctx.lineWidth = 0.06;
    ctx.lineCap = "round";
    line(ctx, x0, y0, x1, y1);
  });
}

function drawRock(ctx: CanvasRenderingContext2D, s: BattleState, pal: Palette, x: number, y: number) {
  const cx = x + 0.5;
  const cy = y + 0.5;
  const h = hash(x, y);
  if (s.theme === "ruins") return drawColumn(ctx, pal, cx, cy, h);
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
  } else if (s.theme === "volcano") {
    // Molten veins in the basalt
    ctx.strokeStyle = "rgba(255,120,40,0.75)";
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.moveTo(cx - 0.25, cy + 0.05);
    ctx.lineTo(cx - 0.05, cy - 0.02);
    ctx.lineTo(cx + 0.08, cy + 0.15);
    ctx.lineTo(cx + 0.25, cy + 0.1);
    ctx.stroke();
  } else if (s.theme === "swamp" || s.theme === "jungle") {
    ctx.fillStyle = "rgba(90,130,50,0.55)"; // moss
    ctx.beginPath();
    ctx.ellipse(cx - 0.08, cy - 0.12, 0.2, 0.12, -0.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Ruins: a broken stone column, seen from above. */
function drawColumn(ctx: CanvasRenderingContext2D, pal: Palette, cx: number, cy: number, h: number) {
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.arc(cx + 0.1, cy + 0.14, 0.4, 0, Math.PI * 2);
  ctx.fill();
  // Square plinth, then the round drum on top
  ctx.fillStyle = pal.rock[1];
  ctx.fillRect(cx - 0.42, cy - 0.42, 0.84, 0.84);
  const g = ctx.createRadialGradient(cx - 0.1, cy - 0.12, 0.05, cx, cy, 0.36);
  g.addColorStop(0, "#e2dabc");
  g.addColorStop(1, pal.rock[0]);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, 0.34, 0, Math.PI * 2);
  ctx.fill();
  // Fluting
  ctx.strokeStyle = "rgba(0,0,0,0.18)";
  ctx.lineWidth = 0.02;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    line(ctx, cx + Math.cos(a) * 0.2, cy + Math.sin(a) * 0.2, cx + Math.cos(a) * 0.33, cy + Math.sin(a) * 0.33);
  }
  // Broken top: a jagged break, and sometimes moss
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.moveTo(cx - 0.15, cy - 0.1);
  ctx.lineTo(cx - 0.02, cy + 0.04);
  ctx.lineTo(cx + 0.12, cy - 0.06);
  ctx.stroke();
  if (h % 2 === 0) {
    ctx.fillStyle = "rgba(80,130,50,0.6)";
    ctx.beginPath();
    ctx.ellipse(cx + 0.12, cy + 0.18, 0.13, 0.08, 0.4, 0, Math.PI * 2);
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
  } else if (s.theme === "volcano") {
    // Dead, charred tree: bare branches with embers smouldering at the tips
    ctx.strokeStyle = "#1c1614";
    ctx.lineCap = "round";
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + (hash(x, y) % 10) * 0.1;
      const ex = cx + Math.cos(a) * 0.7;
      const ey = cy + Math.sin(a) * 0.7;
      ctx.lineWidth = 0.08;
      line(ctx, cx, cy, ex, ey);
      ctx.lineWidth = 0.04;
      line(ctx, cx + Math.cos(a) * 0.4, cy + Math.sin(a) * 0.4, cx + Math.cos(a + 0.5) * 0.65, cy + Math.sin(a + 0.5) * 0.65);
      const glow = 0.5 + 0.5 * Math.sin(now / 300 + k * 2 + x);
      ctx.fillStyle = `rgba(255,${120 + 80 * glow},40,${0.4 + 0.5 * glow})`;
      ctx.beginPath();
      ctx.arc(ex, ey, 0.05, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#2a201c";
    ctx.beginPath();
    ctx.arc(cx, cy, 0.14, 0, Math.PI * 2);
    ctx.fill();
  } else if (s.theme === "swamp") {
    // Cypress: dark crown dripping with Spanish moss
    const blobs = [
      [0, 0, 0.48],
      [-0.32, -0.18, 0.34],
      [0.33, -0.2, 0.33],
      [-0.28, 0.28, 0.33],
      [0.3, 0.26, 0.35],
    ];
    blobs.forEach(([bx, by, r], k) => {
      ctx.fillStyle = k % 2 ? pal.tree[1] : pal.tree[0];
      ctx.beginPath();
      ctx.arc(cx + bx + sway, cy + by, r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.strokeStyle = "rgba(170,180,150,0.75)";
    ctx.lineWidth = 0.035;
    ctx.lineCap = "round";
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + 0.3;
      const sx = cx + Math.cos(a) * 0.45 + sway;
      const sy = cy + Math.sin(a) * 0.45;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx + 0.05 + sway * 2, sy + 0.12, sx - 0.02, sy + 0.25 + (k % 3) * 0.05);
      ctx.stroke();
    }
  } else if (s.theme === "desert" || s.theme === "beach") {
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
    // Leafy crown: a cluster of blobs (autumn mixes in gold)
    const blobs = [
      [0, 0, 0.5],
      [-0.35, -0.2, 0.38],
      [0.35, -0.22, 0.36],
      [-0.3, 0.3, 0.36],
      [0.32, 0.28, 0.38],
    ];
    const autumnGold = s.theme === "autumn" && hash(x, y) % 3 === 0;
    blobs.forEach(([bx, by, r], k) => {
      ctx.fillStyle = autumnGold && k % 2 === 0 ? "#d9a83a" : k % 2 ? pal.tree[1] : pal.tree[0];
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
  for (const b of s.bullets) light(b.x, b.y, b.weapon === "rocket" || b.weapon === "cannon" ? 1.6 : 0.5, 0.8);
  for (const v of s.vehicles) {
    if (v.phase === "wreck") light(v.x, v.y, 1.8 * flicker(v.id), 0.9);
    else {
      light(v.x, v.y, 1.4, 0.7);
      // Headlights / searchlight ahead of the gun
      light(v.x + Math.cos(v.turret) * 1.6, v.y + Math.sin(v.turret) * 1.6, 1.5, 0.75);
    }
  }
  for (const k of s.pickups) light(k.x, k.y, 0.7, 0.5);
  if (s.theme === "city") {
    for (const n of neonSigns(s)) light((n.x0 + n.x1) / 2 + n.nx * 0.5, (n.y0 + n.y1) / 2 + n.ny * 0.5, 1.7, 0.7);
  }
  if (s.theme === "volcano") {
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (tile(s, x, y) === "~") light(x + 0.5, y + 0.5, 1.6, 0.9);
  }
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

/* ------------------------------------------------------------------ */
/* Atmosphere: weather, wildlife, cloud shadows, footprints, neon      */
/* ------------------------------------------------------------------ */

/** A stable pseudo-random 0–1 for ambient thing `i`, property `k`. */
const frac = (i: number, k: number) => (hash(i * 13 + 5, k * 7 + 3) % 1000) / 1000;
const wrap = (v: number, m: number) => ((v % m) + m) % m;

function glowDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, a: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Things in the air over each kind of battlefield. */
function drawWeather(ctx: CanvasRenderingContext2D, s: BattleState, now: number) {
  const t = now / 1000;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, COLS, ROWS);
  ctx.clip();
  switch (s.theme) {
    case "snow":
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      for (let i = 0; i < 70; i++) {
        const x = wrap(frac(i, 1) * COLS + t * 0.35 + Math.sin(t * 0.9 + i) * 0.25, COLS);
        const y = wrap(frac(i, 2) * ROWS + t * (0.7 + frac(i, 3) * 0.6), ROWS);
        ctx.beginPath();
        ctx.arc(x, y, 0.025 + frac(i, 4) * 0.035, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case "autumn":
    case "jungle": {
      const colors = s.theme === "autumn" ? ["#c2481f", "#e0902c", "#d9b23a", "#a8361a"] : ["#4a9a45", "#3a8a36", "#6fae4a"];
      const n = s.theme === "autumn" ? 16 : 8;
      for (let i = 0; i < n; i++) {
        const x = wrap(frac(i, 1) * COLS + t * 0.5 + Math.sin(t * 1.3 + i) * 0.4, COLS);
        const y = wrap(frac(i, 2) * ROWS + t * (0.45 + frac(i, 3) * 0.3), ROWS);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(t * (1.5 + frac(i, 5) * 2) + i);
        ctx.scale(1, 0.5 + 0.5 * Math.abs(Math.sin(t * 3 + i)));
        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath();
        ctx.ellipse(0, 0, 0.1, 0.05, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      break;
    }
    case "desert":
    case "beach":
      ctx.strokeStyle = "rgba(255,240,205,0.28)";
      ctx.lineWidth = 0.02;
      for (let i = 0; i < 22; i++) {
        const x = wrap(frac(i, 1) * (COLS + 2) + t * (3 + frac(i, 2) * 2), COLS + 2) - 1;
        const y = frac(i, 3) * ROWS + Math.sin(t + i) * 0.2;
        line(ctx, x, y, x - 0.5, y + 0.03);
      }
      if (s.theme === "beach") {
        // Gulls wheeling over the shore
        for (let i = 0; i < 3; i++) {
          const a = t * (0.25 + i * 0.05) + i * 2;
          const gx = COLS * 0.5 + Math.cos(a) * (3 + i);
          const gy = ROWS * 0.5 + Math.sin(a * 1.3) * (5 + i);
          const flap = Math.sin(t * 9 + i) * 0.08;
          const head = a + Math.PI / 2;
          for (const [ox, oy, col] of [
            [0.7, 1.1, "rgba(0,0,0,0.18)"],
            [0, 0, "#ffffff"],
          ] as const) {
            ctx.save();
            ctx.translate(gx + ox, gy + oy);
            ctx.rotate(head);
            ctx.strokeStyle = col;
            ctx.lineWidth = 0.05;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(-0.22, flap);
            ctx.quadraticCurveTo(-0.1, -0.08, 0, 0);
            ctx.quadraticCurveTo(0.1, -0.08, 0.22, flap);
            ctx.stroke();
            ctx.restore();
          }
        }
      }
      break;
    case "volcano":
      for (let i = 0; i < 40; i++) {
        const x = wrap(frac(i, 1) * COLS + Math.sin(t * 2 + i) * 0.3, COLS);
        const y = wrap(frac(i, 2) * ROWS - t * (0.6 + frac(i, 3) * 0.8), ROWS);
        const f = 0.5 + 0.5 * Math.sin(t * 9 + i * 3);
        ctx.fillStyle = `rgba(255,${120 + 100 * f},40,${0.5 + 0.5 * f})`;
        ctx.fillRect(x, y, 0.045, 0.045);
      }
      ctx.fillStyle = "rgba(160,150,145,0.5)";
      for (let i = 0; i < 25; i++) {
        const x = wrap(frac(i, 6) * COLS + t * 0.2 + Math.sin(t + i) * 0.4, COLS);
        const y = wrap(frac(i, 7) * ROWS + t * 0.35, ROWS);
        ctx.fillRect(x, y, 0.05, 0.05);
      }
      break;
    case "swamp":
      // Fog banks drifting through, fireflies over the water
      for (let i = 0; i < 6; i++) {
        const x = wrap(frac(i, 1) * (COLS + 6) + t * 0.15, COLS + 6) - 3;
        const y = frac(i, 2) * ROWS + Math.sin(t * 0.2 + i) * 0.6;
        glowDot(ctx, x, y, 2 + frac(i, 3) * 1.5, "225,232,215", 0.18);
      }
      fireflies(ctx, t, 14);
      break;
    case "grass":
    case "ruins":
      if (s.night) fireflies(ctx, t, 16);
      else butterflies(ctx, t, s.theme === "ruins" ? 5 : 4);
      break;
    case "city":
      if (s.night) {
        // Rain, and the splashes it makes
        ctx.strokeStyle = "rgba(170,200,255,0.35)";
        ctx.lineWidth = 0.02;
        for (let i = 0; i < 100; i++) {
          const x = wrap(frac(i, 1) * (COLS + 3) + t * 2.5, COLS + 3) - 1.5;
          const y = wrap(frac(i, 2) * ROWS + t * (14 + frac(i, 3) * 4), ROWS + 1);
          line(ctx, x, y, x - 0.12, y - 0.6);
        }
        ctx.lineWidth = 0.02;
        for (let i = 0; i < 16; i++) {
          const ph = t * 1.6 + frac(i, 4);
          const cycle = Math.floor(ph);
          const k = ph - cycle;
          const x = frac(i + cycle * 31, 5) * COLS;
          const y = frac(i + cycle * 31, 6) * ROWS;
          ctx.strokeStyle = `rgba(190,215,255,${(1 - k) * 0.5})`;
          ctx.beginPath();
          ctx.ellipse(x, y, 0.05 + k * 0.22, 0.03 + k * 0.12, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      break;
  }
  ctx.restore();
}

function fireflies(ctx: CanvasRenderingContext2D, t: number, n: number) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < n; i++) {
    const x = wrap(frac(i, 8) * COLS + Math.sin(t * 0.5 + i) * 0.8, COLS);
    const y = wrap(frac(i, 9) * ROWS + Math.cos(t * 0.4 + i * 1.3) * 0.8, ROWS);
    const blink = Math.max(0, Math.sin(t * 2 + i * 1.7));
    if (blink <= 0) continue;
    glowDot(ctx, x, y, 0.3, "210,255,110", 0.5 * blink);
    ctx.fillStyle = `rgba(240,255,190,${blink})`;
    ctx.fillRect(x - 0.025, y - 0.025, 0.05, 0.05);
  }
  ctx.restore();
}

function butterflies(ctx: CanvasRenderingContext2D, t: number, n: number) {
  const colors = ["#ffd23d", "#ffffff", "#ff8fb1", "#8fd3ff", "#ffa94d"];
  for (let i = 0; i < n; i++) {
    const x = COLS / 2 + Math.sin(t * (0.21 + i * 0.03) + i * 2) * COLS * 0.45;
    const y = ROWS / 2 + Math.sin(t * (0.17 + i * 0.02) + i) * ROWS * 0.45;
    const dx = Math.cos(t * (0.21 + i * 0.03) + i * 2);
    const dy = Math.cos(t * (0.17 + i * 0.02) + i) * 0.8;
    const flap = 0.3 + 0.7 * Math.abs(Math.sin(t * 14 + i));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(dy, dx) + Math.PI / 2);
    ctx.fillStyle = colors[i % colors.length];
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * 0.06 * flap, 0, 0.06 * flap, 0.05, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/** Big soft shadows of clouds (or volcanic smoke) drifting across in daylight. */
function drawClouds(ctx: CanvasRenderingContext2D, s: BattleState, now: number) {
  if (s.night || s.theme === "city") return;
  const t = now / 1000;
  const smoke = s.theme === "volcano";
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, COLS, ROWS);
  ctx.clip();
  for (let i = 0; i < 3; i++) {
    const cx = wrap(frac(i, 11) * (COLS + 12) + t * (smoke ? 0.35 : 0.22), COLS + 12) - 6;
    const cy = frac(i, 12) * ROWS;
    for (let k = 0; k < 4; k++) {
      const bx = cx + (frac(i * 4 + k, 13) - 0.5) * 3;
      const by = cy + (frac(i * 4 + k, 14) - 0.5) * 2;
      const r = 1.4 + frac(i * 4 + k, 15) * 1.2;
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, r);
      g.addColorStop(0, smoke ? "rgba(10,5,5,0.2)" : "rgba(10,20,30,0.13)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(bx - r, by - r, r * 2, r * 2);
    }
  }
  ctx.restore();
}

interface Print {
  x: number;
  y: number;
  a: number;
  t: number;
}
/** Footprints are remembered per fight (render-only: they don't affect play). */
const printsOf = new WeakMap<BattleState, { prints: Print[]; steps: number[] }>();
const PRINT_THEMES = new Set<Theme>(["snow", "desert", "beach", "swamp", "volcano"]);
const PRINT_LIFE = 9;

function updatePrints(s: BattleState) {
  if (!PRINT_THEMES.has(s.theme)) return;
  let m = printsOf.get(s);
  if (!m) {
    m = { prints: [], steps: s.soldiers.map(() => 0) };
    printsOf.set(s, m);
  }
  for (const p of s.soldiers) {
    const n = Math.floor(p.stride / 0.9);
    if (n === m.steps[p.index]) continue;
    m.steps[p.index] = n;
    if (p.out || p.down > 0 || p.air > 0 || p.z >= 1.5) continue;
    const here = tileAt(s, p.x, p.y);
    if (here === "~" || here === "H") continue;
    const a = Math.atan2(p.vy, p.vx);
    const side = n % 2 ? 1 : -1;
    m.prints.push({
      x: p.x + Math.cos(a + Math.PI / 2) * 0.09 * side,
      y: p.y + Math.sin(a + Math.PI / 2) * 0.09 * side,
      a,
      t: s.time,
    });
  }
  m.prints = m.prints.filter((q) => s.time - q.t < PRINT_LIFE).slice(-160);
}

function drawPrints(ctx: CanvasRenderingContext2D, s: BattleState) {
  const m = printsOf.get(s);
  if (!m) return;
  const rgb =
    s.theme === "snow" ? "95,115,155" : s.theme === "volcano" ? "12,8,8" : s.theme === "swamp" ? "30,22,10" : "125,88,45";
  for (const q of m.prints) {
    const a = 0.32 * (1 - (s.time - q.t) / PRINT_LIFE);
    ctx.save();
    ctx.translate(q.x, q.y);
    ctx.rotate(q.a);
    ctx.fillStyle = `rgba(${rgb},${a})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.08, 0.042, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/** Neon tubes on city buildings at night: on a wall side facing the street. */
function neonSigns(s: BattleState) {
  const colors = ["#ff3fa4", "#3ff4ff", "#7dff6b", "#ffb13f"];
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS && tile(s, x, y) !== "#";
  const out: { x0: number; y0: number; x1: number; y1: number; nx: number; ny: number; color: string; h: number }[] = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (tile(s, x, y) !== "#") continue;
      const h = hash(x * 3, y * 11);
      if (h % 3 !== 0) continue;
      const color = colors[h % colors.length];
      if (open(x, y + 1)) out.push({ x0: x + 0.15, y0: y + 0.88, x1: x + 0.85, y1: y + 0.88, nx: 0, ny: 1, color, h });
      else if (open(x, y - 1)) out.push({ x0: x + 0.15, y0: y + 0.12, x1: x + 0.85, y1: y + 0.12, nx: 0, ny: -1, color, h });
      else if (open(x + 1, y)) out.push({ x0: x + 0.88, y0: y + 0.15, x1: x + 0.88, y1: y + 0.85, nx: 1, ny: 0, color, h });
      else if (open(x - 1, y)) out.push({ x0: x + 0.12, y0: y + 0.15, x1: x + 0.12, y1: y + 0.85, nx: -1, ny: 0, color, h });
    }
  }
  return out;
}

function drawNeon(ctx: CanvasRenderingContext2D, s: BattleState, now: number) {
  ctx.save();
  ctx.lineCap = "round";
  for (const n of neonSigns(s)) {
    // A few tubes buzz and flicker.
    const flicker = n.h % 5 === 0 && Math.sin(now / 60 + n.h) > 0.8 ? 0.25 : 1;
    ctx.globalAlpha = 0.2 * flicker;
    ctx.strokeStyle = n.color;
    ctx.lineWidth = 0.4;
    line(ctx, n.x0, n.y0, n.x1, n.y1);
    ctx.globalAlpha = flicker;
    ctx.lineWidth = 0.07;
    ctx.shadowColor = n.color;
    ctx.shadowBlur = 10;
    line(ctx, n.x0, n.y0, n.x1, n.y1);
    ctx.shadowBlur = 0;
    // Its reflection in the wet street
    ctx.globalAlpha = 0.18 * flicker;
    ctx.lineWidth = 0.12;
    line(ctx, n.x0 + n.nx * 0.5, n.y0 + n.ny * 0.5, n.x1 + n.nx * 0.5, n.y1 + n.ny * 0.5);
  }
  ctx.restore();
}

/** Soft dark edges and a rim round the battlefield. */
function drawFrame(ctx: CanvasRenderingContext2D, s: BattleState) {
  const vg = ctx.createRadialGradient(COLS / 2, ROWS / 2, Math.min(COLS, ROWS) * 0.38, COLS / 2, ROWS / 2, Math.hypot(COLS, ROWS) * 0.56);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, s.night ? "rgba(0,0,12,0.4)" : "rgba(0,0,0,0.32)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, COLS, ROWS);
  ctx.strokeStyle = "rgba(0,0,0,0.65)";
  ctx.lineWidth = 0.14;
  ctx.strokeRect(0, 0, COLS, ROWS);
  ctx.strokeStyle = "rgba(255,255,255,0.09)";
  ctx.lineWidth = 0.04;
  ctx.strokeRect(0.1, 0.1, COLS - 0.2, ROWS - 0.2);
}

/* ------------------------------------------------------------------ */
/* Sniper scope                                                        */
/* ------------------------------------------------------------------ */

const SCOPE_R = 2.1;
const SCOPE_ZOOM = 2.4;
/**
 * Aiming the sniper shows a magnified view through the scope, centred on
 * the crosshair you're moving (which stops short of anything that would
 * block the shot).
 */
function drawScope(ctx: CanvasRenderingContext2D, s: BattleState, p: Soldier, now: number) {
  const c = s.controls[p.index];
  if (p.weapon !== "sniper" || !c.target || p.down > 0 || p.out || s.phase === "over") return;
  const at = c.target;
  const { x: cx, y: cy } = at;
  const R = SCOPE_R;

  // The magnified view
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = BG;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  ctx.translate(cx, cy);
  ctx.scale(SCOPE_ZOOM, SCOPE_ZOOM);
  ctx.translate(-cx, -cy);
  drawField(ctx, s, now);
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  // Lens: a cool tint and dark edges
  const lens = ctx.createRadialGradient(cx, cy, R * 0.55, cx, cy, R);
  lens.addColorStop(0, "rgba(140,210,255,0.06)");
  lens.addColorStop(1, "rgba(0,0,0,0.6)");
  ctx.fillStyle = lens;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  // Reticle, turned to the line of fire
  ctx.translate(cx, cy);
  ctx.rotate(p.facing);
  ctx.strokeStyle = "rgba(10,10,10,0.9)";
  ctx.lineWidth = 0.025;
  for (const [ax, ay] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    line(ctx, ax * 0.18, ay * 0.18, ax * R, ay * R);
    ctx.lineWidth = 0.08;
    line(ctx, ax * R * 0.72, ay * R * 0.72, ax * R, ay * R);
    ctx.lineWidth = 0.025;
  }
  ctx.fillStyle = "rgba(10,10,10,0.9)";
  for (let k = 1; k <= 3; k++) {
    for (const sgn of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(sgn * k * 0.4, 0, 0.03, 0, Math.PI * 2);
      ctx.arc(0, sgn * k * 0.4, 0.03, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Red dot; a ring fills while the rifle reloads
  const ready = p.cooldown <= 0;
  ctx.fillStyle = ready ? "#ff2a2a" : "rgba(255,60,60,0.45)";
  ctx.beginPath();
  ctx.arc(0, 0, 0.055, 0, Math.PI * 2);
  ctx.fill();
  if (!ready) {
    ctx.strokeStyle = "rgba(255,210,61,0.9)";
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.arc(0, 0, 0.16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - p.cooldown / WEAPONS.sniper.rate));
    ctx.stroke();
  }
  ctx.restore();

  // Tube rim and a glint on the glass
  ctx.save();
  ctx.lineWidth = 0.24;
  ctx.strokeStyle = "#111216";
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 0.06;
  ctx.strokeStyle = hexAlpha(p.color, 0.9);
  ctx.beginPath();
  ctx.arc(cx, cy, R + 0.14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 0.08;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 0.3, Math.PI * 1.1, Math.PI * 1.45);
  ctx.stroke();
  ctx.restore();
}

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

/** Low wall colours: top of the coping, then the face. */
function lowWallColors(s: BattleState, pal: Palette): [string, string] {
  if (s.theme === "city") return ["#b06a50", "#73402f"]; // brick
  if (s.theme === "desert" || s.theme === "beach") return ["#dcb985", "#9e7a4c"]; // adobe
  return [pal.rock[0], pal.rock[1]]; // dry stone
}

/**
 * A waist-high wall: a narrower band than a building wall, joined up with
 * its neighbours into runs, its top lifted a little so it reads as having
 * height (but nowhere near a building's).
 */
function drawLowWall(ctx: CanvasRenderingContext2D, s: BattleState, pal: Palette, x: number, y: number) {
  const isWall = (cx: number, cy: number) => tile(s, cx, cy) === "w";
  const l = isWall(x - 1, y);
  const r = isWall(x + 1, y);
  const u = isWall(x, y - 1);
  const d = isWall(x, y + 1);
  const across = l || r || !(u || d);
  const down = u || d;
  const h = 0.27; // half the thickness
  const lift = 0.13;
  const runs: [number, number, number, number][] = [];
  if (across) {
    const x0 = l ? x : down ? x + 0.5 - h : x + 0.05;
    const x1 = r ? x + 1 : down ? x + 0.5 + h : x + 0.95;
    runs.push([x0, y + 0.5 - h, x1, y + 0.5 + h]);
  }
  if (down) {
    const y0 = u ? y : across ? y + 0.5 - h : y + 0.05;
    const y1 = d ? y + 1 : across ? y + 0.5 + h : y + 0.95;
    runs.push([x + 0.5 - h, y0, x + 0.5 + h, y1]);
  }
  const [top, face] = lowWallColors(s, pal);
  // Shadow, then the face showing below the top, then the top.
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  for (const [x0, y0, x1, y1] of runs) ctx.fillRect(x0 + 0.08, y0 + 0.06, x1 - x0, y1 - y0);
  ctx.fillStyle = face;
  for (const [x0, y0, x1, y1] of runs) ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  ctx.fillStyle = top;
  for (const [x0, y0, x1, y1] of runs) ctx.fillRect(x0, y0 - lift, x1 - x0, y1 - y0);
  // The top built of separate stones (or bricks in the city), two rows across, in varied shades.
  const brick = s.theme === "city";
  ctx.strokeStyle = "rgba(0,0,0,0.3)";
  ctx.lineWidth = 0.02;
  for (const [x0, y0, x1, y1] of runs) {
    const long = x1 - x0 >= y1 - y0;
    const len = long ? x1 - x0 : y1 - y0;
    const thick = long ? y1 - y0 : x1 - x0;
    for (let row = 0; row < 2; row++) {
      const n = Math.max(1, Math.round(len / (brick ? 0.3 : 0.24)));
      const off = row % 2 ? 0.5 : 0;
      for (let k = -1; k < n; k++) {
        const a = Math.max(0, ((k + off) * len) / n);
        const b = Math.min(len, ((k + 1 + off) * len) / n);
        if (b - a < 0.05) continue;
        const tone = (hash(x * 7 + k + row * 3, y * 5 + row) % 7) / 7 - 0.5;
        ctx.fillStyle = shade(top, tone * (brick ? 0.18 : 0.3));
        const g = 0.015;
        const c0 = a + g;
        const c1 = row * (thick / 2) + g;
        const w = b - a - g * 2;
        const hgt = thick / 2 - g * 2;
        ctx.beginPath();
        if (long) ctx.roundRect(x0 + c0, y0 - lift + c1, w, hgt, brick ? 0.02 : 0.06);
        else ctx.roundRect(x0 + c1, y0 - lift + c0, hgt, w, brick ? 0.02 : 0.06);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.strokeStyle = "rgba(0,0,0,0.45)";
    ctx.lineWidth = 0.03;
    line(ctx, x0, y1 - lift, x1, y1 - lift);
    ctx.strokeStyle = "rgba(0,0,0,0.3)";
    ctx.lineWidth = 0.02;
  }
  if (s.theme === "snow") {
    // A cap of snow along the top.
    ctx.fillStyle = "#f4f7fa";
    for (const [x0, y0, x1, y1] of runs) {
      ctx.beginPath();
      ctx.roundRect(x0 + 0.03, y0 - lift + 0.03, x1 - x0 - 0.06, (y1 - y0) * 0.6, 0.08);
      ctx.fill();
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
  if (s.theme === "swamp" || s.theme === "beach") return drawReeds(ctx, s, pal, x, y, now, wob);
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
  ctx.fillStyle =
    s.theme === "snow"
      ? "rgba(255,255,255,0.85)"
      : s.theme === "desert"
        ? "rgba(230,210,140,0.35)"
        : s.theme === "autumn"
          ? "rgba(255,210,110,0.4)"
          : s.theme === "volcano"
            ? "rgba(140,120,100,0.3)"
            : "rgba(160,230,120,0.35)";
  for (const [bx, by, r] of blobs.slice(0, 4)) {
    ctx.beginPath();
    ctx.arc(x + bx - r * 0.3, y + by - r * 0.3, r * (s.theme === "snow" ? 0.55 : 0.35), 0, Math.PI * 2);
    ctx.fill();
  }
  if (s.theme === "volcano") {
    // Smouldering: embers glowing in the dry scrub
    for (let k = 0; k < 3; k++) {
      const glow = 0.5 + 0.5 * Math.sin(now / 250 + k * 2.1 + x * 3 + y);
      ctx.fillStyle = `rgba(255,${100 + 90 * glow},30,${0.35 + 0.55 * glow})`;
      ctx.beginPath();
      ctx.arc(x + 0.3 + k * 0.2, y + 0.4 + (k % 2) * 0.25, 0.045, 0, Math.PI * 2);
      ctx.fill();
    }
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

/** Swamp reeds with cattails, or beach dune grass: a clump of blades. */
function drawReeds(
  ctx: CanvasRenderingContext2D,
  s: BattleState,
  pal: Palette,
  x: number,
  y: number,
  now: number,
  wob: number,
) {
  const swamp = s.theme === "swamp";
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath();
  ctx.ellipse(x + 0.56, y + 0.6, 0.46, 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = shade(pal.bush[0], -0.15);
  ctx.beginPath();
  ctx.ellipse(x + 0.5, y + 0.5, 0.42, 0.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineCap = "round";
  const breeze = Math.sin(now / 700 + x + y * 0.7) * 0.04 + wob;
  for (let k = 0; k < 16; k++) {
    const q = hash(x * 31 + k, y * 17 + k);
    const a = (k / 16) * Math.PI * 2 + (q % 10) * 0.05;
    const len = 0.32 + (q % 5) * 0.04;
    const bx = x + 0.5 + Math.cos(a) * 0.08;
    const by = y + 0.5 + Math.sin(a) * 0.08;
    const ex = x + 0.5 + Math.cos(a) * len + breeze;
    const ey = y + 0.5 + Math.sin(a) * len;
    ctx.strokeStyle = k % 2 ? pal.bush[0] : pal.bush[1];
    ctx.lineWidth = 0.045;
    line(ctx, bx, by, ex, ey);
    if (swamp && k % 4 === 0) {
      // Cattail head
      ctx.fillStyle = "#6b4526";
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.07, 0.035, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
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
      } else if (s.theme === "swamp") {
        // Stilt shack: weathered planks
        ctx.strokeStyle = "rgba(40,25,10,0.45)";
        ctx.lineWidth = 0.03;
        for (let k = 1; k < 5; k++) line(ctx, x + k * 0.2, y, x + k * 0.2, y + 1);
        ctx.fillStyle = "rgba(30,20,10,0.6)";
        for (let k = 0; k < 5; k++) ctx.fillRect(x + k * 0.2 + 0.08, y + 0.1 + (h % 3) * 0.05, 0.03, 0.03);
      } else if (s.theme === "autumn") {
        // Log cabin: stacked logs, cut ends showing at the corners
        for (let k = 0; k < 4; k++) {
          ctx.fillStyle = k % 2 ? "rgba(255,220,170,0.08)" : "rgba(0,0,0,0.1)";
          ctx.fillRect(x, y + k * 0.25, 1.01, 0.25);
          ctx.strokeStyle = "rgba(40,20,8,0.5)";
          ctx.lineWidth = 0.03;
          line(ctx, x, y + k * 0.25, x + 1, y + k * 0.25);
        }
        for (const [edge, ex] of [
          [!isWall(x - 1, y), x + 0.1],
          [!isWall(x + 1, y), x + 0.9],
        ] as const) {
          if (!edge) continue;
          for (let k = 0; k < 4; k++) {
            ctx.fillStyle = "#c79a62";
            ctx.beginPath();
            ctx.arc(ex, y + 0.125 + k * 0.25, 0.1, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "rgba(90,55,25,0.6)";
            ctx.lineWidth = 0.02;
            ctx.beginPath();
            ctx.arc(ex, y + 0.125 + k * 0.25, 0.05, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      } else if (s.theme === "ruins") {
        // Big old blocks, chipped, with moss in the cracks
        ctx.strokeStyle = "rgba(60,50,30,0.4)";
        ctx.lineWidth = 0.035;
        line(ctx, x, y + 0.5, x + 1, y + 0.5);
        line(ctx, x + (y % 2 ? 0.35 : 0.65), y, x + (y % 2 ? 0.35 : 0.65), y + 0.5);
        line(ctx, x + (y % 2 ? 0.7 : 0.3), y + 0.5, x + (y % 2 ? 0.7 : 0.3), y + 1);
        if (h % 3 === 0) {
          ctx.fillStyle = "rgba(70,120,45,0.55)";
          ctx.beginPath();
          ctx.ellipse(x + 0.3 + (h % 4) * 0.12, y + 0.5, 0.22, 0.08, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        if (h % 4 === 1) {
          ctx.fillStyle = "rgba(0,0,0,0.18)";
          ctx.beginPath();
          ctx.moveTo(x + 0.7, y);
          ctx.lineTo(x + 1, y);
          ctx.lineTo(x + 1, y + 0.3);
          ctx.closePath();
          ctx.fill();
        }
      } else if (s.theme === "volcano") {
        // Basalt: hexagonal columns with molten cracks
        ctx.strokeStyle = "rgba(0,0,0,0.5)";
        ctx.lineWidth = 0.03;
        for (const [hx, hy] of [
          [0.28, 0.28],
          [0.72, 0.5],
          [0.3, 0.75],
        ]) {
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            ctx.lineTo(x + hx + Math.cos(a) * 0.22, y + hy + Math.sin(a) * 0.22);
          }
          ctx.closePath();
          ctx.stroke();
        }
        if (h % 3 === 0) {
          ctx.strokeStyle = "rgba(255,110,30,0.7)";
          ctx.lineWidth = 0.035;
          line(ctx, x + 0.1, y + 0.6, x + 0.5, y + 0.5);
          line(ctx, x + 0.5, y + 0.5, x + 0.85, y + 0.7);
        }
      } else if (s.theme === "beach") {
        // Concrete bunker: panel seams, a dark firing slit facing out
        ctx.strokeStyle = "rgba(0,0,0,0.15)";
        ctx.lineWidth = 0.025;
        line(ctx, x + 0.5, y, x + 0.5, y + 1);
        ctx.fillStyle = "rgba(10,10,12,0.85)";
        if (!isWall(x, y + 1)) ctx.fillRect(x + 0.15, y + 0.68, 0.7, 0.1);
        if (!isWall(x, y - 1)) ctx.fillRect(x + 0.15, y + 0.22, 0.7, 0.1);
        ctx.fillStyle = "rgba(90,110,60,0.25)"; // weathering
        if (h % 3 === 0) ctx.fillRect(x + 0.1, y + 0.4, 0.4, 0.15);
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

/** Walking state per soldier (render-only): how much they're striding, and which way. */
const gaits = new WeakMap<Soldier, { stride: number; x: number; y: number; amp: number; turn: number; at: number }>();

/**
 * How far the legs swing (0 standing still → 1 walking) and the leg
 * direction relative to where the soldier faces. Walking backwards uses the
 * same stride as forwards; sideways steps turn the legs up to 60°.
 */
function gaitOf(p: Soldier, now: number) {
  let g = gaits.get(p);
  if (!g) {
    g = { stride: p.stride, x: p.x, y: p.y, amp: 0, turn: 0, at: now };
    gaits.set(p, g);
  }
  const dt = Math.min(0.1, Math.max(0, (now - g.at) / 1000));
  g.at = now;
  const dx = p.x - g.x;
  const dy = p.y - g.y;
  const moving = p.stride !== g.stride && Math.hypot(dx, dy) < 1;
  if (moving) {
    let rel = Math.atan2(dy, dx) - p.facing;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    if (rel > Math.PI / 2) rel -= Math.PI;
    if (rel < -Math.PI / 2) rel += Math.PI;
    rel = Math.max(-Math.PI / 3, Math.min(Math.PI / 3, rel));
    g.turn += (rel - g.turn) * Math.min(1, dt * 14);
  }
  g.stride = p.stride;
  g.x = p.x;
  g.y = p.y;
  g.amp += ((moving ? 1 : 0) - g.amp) * Math.min(1, dt * 12);
  return g;
}

function drawSoldier(ctx: CanvasRenderingContext2D, s: BattleState, p: Soldier, now: number) {
  if (p.down > 0 || p.out) {
    if (p.death) drawDeath(ctx, s, p, p.death);
    return;
  }
  if (p.vehicle !== null) return; // inside: the vehicle is drawn instead
  const R = RADIUS;
  // Drawn a bit larger than the hit circle so they read well on a phone;
  // bigger the higher they are (towers, hills, mid-jump). Ducking, they lie
  // flat and crawl.
  const hop = p.air > 0 ? Math.sin(Math.PI * (1 - p.air / 0.5)) : 0;
  const prone = p.duck && p.air <= 0;
  const up =
    (p.z >= 1.5 ? 1.18 : p.z >= 0.75 ? 1.1 : p.z <= -0.75 ? 0.94 : 1) * 1.25 * (1 + 0.32 * hop) * (prone ? 0.92 : 1);
  ctx.save();
  ctx.translate(p.x, p.y);

  const hidden = concealed(s, p);
  const sinceFire = s.time - p.firedAt;
  if (hidden) ctx.globalAlpha = 0.28;
  else if (p.shield > 0 && Math.floor(now / 90) % 2 === 0) ctx.globalAlpha = 0.45;

  ctx.scale(up, up);
  if (p.armor > 0 && !hidden) {
    // Shield: a blue force field, stronger the more is left
    const k = p.armor / MAX_ARMOR;
    const pulse = 0.5 + 0.5 * Math.sin(now / 220 + p.index);
    ctx.save();
    ctx.globalAlpha *= 0.25 + 0.35 * k;
    const g = ctx.createRadialGradient(0, 0, R * 0.6, 0, 0, R * 1.65);
    g.addColorStop(0, "rgba(79,141,255,0)");
    g.addColorStop(1, "rgba(79,141,255,0.9)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.65, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.5 + 0.4 * pulse * k;
    ctx.strokeStyle = "#9cc3ff";
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.6, 0, Math.PI * 2 * k);
    ctx.stroke();
    ctx.restore();
  }
  // Shadow (longer when up a tower)
  const lift = (p.z >= 1.5 ? 0.12 : p.z >= 0.75 ? 0.05 : 0) + hop * 0.28;
  if (!prone) {
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.ellipse(0.06 + lift, 0.08 + lift * 1.2, R * 1.05 * (1 - hop * 0.3), R * 0.95 * (1 - hop * 0.3), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.rotate(p.facing);
  const gun = GUN[p.weapon];
  if (prone) drawCrawler(ctx, p, gaitOf(p, now), lift);
  else drawStanding(ctx, p, gaitOf(p, now));
  // Muzzle flash
  if (sinceFire < 0.05 && p.weapon !== "grenade") {
    ctx.fillStyle = "#fff3a0";
    ctx.beginPath();
    const mx = (prone ? R * 0.85 : R * 0.65) + gun.len;
    const my = prone ? R * 0.1 : R * 0.15;
    ctx.moveTo(mx, my - 0.1);
    ctx.lineTo(mx + 0.22, my);
    ctx.lineTo(mx, my + 0.1);
    ctx.closePath();
    ctx.fill();
  }
  // Hit flash
  if (s.time - p.hitAt < 0.1) {
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.beginPath();
    if (prone) ctx.ellipse(-R * 0.45, 0, R * 1.15, R * 0.6, 0, 0, Math.PI * 2);
    else ctx.ellipse(0, 0, R * 0.8, R * 1.05, 0, 0, Math.PI * 2);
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

/** A commando on their feet, drawn facing +x (already rotated). */
function drawStanding(ctx: CanvasRenderingContext2D, p: Soldier, gait: { amp: number; turn: number }) {
  const R = RADIUS;
  const gun = GUN[p.weapon];
  // Legs: while walking they stride out in front of and behind the body,
  // along the way the soldier is moving (they can walk sideways while aiming).
  const swing = Math.sin(p.stride * Math.PI) * gait.amp;
  ctx.save();
  ctx.rotate(gait.turn);
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    const fx = swing * side * R * 1.1;
    const fy = side * R * 0.42;
    // Trouser leg (team colour, so it shows on any ground) from the hip, then the boot.
    ctx.strokeStyle = shade(p.color, -0.45);
    ctx.lineWidth = R * 0.38;
    ctx.beginPath();
    ctx.moveTo(0, fy);
    ctx.lineTo(fx * 0.8, fy);
    ctx.stroke();
    ctx.fillStyle = "#2a2018";
    ctx.strokeStyle = "rgba(255,240,210,0.45)";
    ctx.lineWidth = 0.025;
    ctx.beginPath();
    ctx.ellipse(fx + Math.sign(fx || 1) * R * 0.08, fy, R * 0.32, R * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.lineCap = "butt";
  ctx.restore();
  // Body: shoulders in team colour with a backpack, swaying with each step.
  ctx.save();
  ctx.rotate(-swing * 0.14);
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
  ctx.restore();
  // Gun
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
}

/**
 * A commando lying flat (ducking), drawn facing +x: head and gun in front,
 * body and legs stretched out behind. Moving, they crawl: one elbow reaches
 * forward while the opposite knee draws up, then the other pair.
 */
function drawCrawler(ctx: CanvasRenderingContext2D, p: Soldier, gait: { amp: number }, lift: number) {
  const R = RADIUS;
  const c = Math.sin(p.stride * Math.PI * 0.8) * gait.amp;
  // Shadow the shape of the body.
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(-R * 0.6 + 0.05 + lift, 0.06 + lift, R * 1.75, R * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const limb = (pts: number[][], width: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const [x, y] of pts.slice(1)) ctx.lineTo(x, y);
    ctx.stroke();
  };
  // Legs trail behind; on its turn a knee draws up and out to the side.
  for (const side of [-1, 1]) {
    const k = Math.max(0, c * side);
    const hip = [-R * 1.15, side * R * 0.26];
    const knee = [-R * 1.75 + k * R * 0.35, side * R * (0.36 + k * 0.55)];
    const foot = [-R * 2.3 + k * R * 0.55, side * R * (0.42 + k * 0.3)];
    limb([hip, knee, foot], R * 0.36, shade(p.color, -0.45));
    ctx.save();
    ctx.translate(foot[0] - R * 0.08, foot[1]);
    ctx.rotate(side * k * 0.6);
    ctx.fillStyle = "#2a2018";
    ctx.strokeStyle = "rgba(255,240,210,0.45)";
    ctx.lineWidth = 0.025;
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 0.3, R * 0.19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // Body flat on the ground, rocking a little with each pull.
  ctx.save();
  ctx.rotate(c * 0.07);
  ctx.fillStyle = shade(p.color, -0.15);
  ctx.strokeStyle = "rgba(0,0,0,0.6)";
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.ellipse(-R * 0.45, 0, R * 1.05, R * 0.58, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Backpack on top
  ctx.fillStyle = "#5a5a3a";
  ctx.beginPath();
  ctx.roundRect(-R * 1.05, -R * 0.32, R * 0.75, R * 0.64, R * 0.12);
  ctx.fill();
  ctx.restore();
  // Arms: elbows out to the sides, reaching forward in turn (opposite to the knees).
  const hands = [-1, 1].map((side) => {
    const k = Math.max(0, -c * side);
    const hand = [R * 0.85 + k * R * 0.3, side * R * 0.3];
    limb(
      [[R * 0.1, side * R * 0.42], [R * 0.4 + k * R * 0.35, side * R * (0.72 + k * 0.08)], hand],
      R * 0.3,
      shade(p.color, -0.3),
    );
    return hand;
  });
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
  // Gun laid forward along the ground
  const gun = GUN[p.weapon];
  ctx.fillStyle = gun.color;
  ctx.fillRect(R * 0.45, R * 0.1 - gun.wid / 2, gun.len + R * 0.4, gun.wid);
  if (p.weapon === "sniper") {
    ctx.fillStyle = "#111";
    ctx.fillRect(R * 0.75, R * 0.1 - 0.06, 0.16, 0.05);
  }
  ctx.fillStyle = "#e0b48a";
  for (const [x, y] of hands) {
    ctx.beginPath();
    ctx.arc(x, y, R * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }
  // Helmet, head down
  ctx.fillStyle = "#4b5530";
  ctx.strokeStyle = "rgba(0,0,0,0.6)";
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.ellipse(R * 0.42, 0, R * 0.5, R * 0.46, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = p.color;
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  ctx.ellipse(R * 0.42, 0, R * 0.34, R * 0.3, 0, 0, Math.PI * 2);
  ctx.stroke();
}

/* ------------------------------------------------------------------ */
/* Vehicles                                                            */
/* ------------------------------------------------------------------ */

/** Up in the air (drawn above everything on the ground). */
const airborne = (v: Vehicle) => v.alt > 0.35;

/** Where a vehicle is about to land: a pulsing ring and cross on the ground. */
function drawDropZone(ctx: CanvasRenderingContext2D, v: Vehicle, now: number) {
  const pulse = 0.5 + 0.5 * Math.sin(now / 150);
  ctx.save();
  ctx.translate(v.to.x, v.to.y);
  ctx.strokeStyle = `rgba(255,210,61,${0.5 + 0.4 * pulse})`;
  ctx.lineWidth = 0.06;
  ctx.setLineDash([0.15, 0.1]);
  ctx.beginPath();
  ctx.arc(0, 0, 0.7 + pulse * 0.1, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  line(ctx, -0.25, -0.25, 0.25, 0.25);
  line(ctx, -0.25, 0.25, 0.25, -0.25);
  ctx.restore();
}

function drawVehicle(ctx: CanvasRenderingContext2D, s: BattleState, v: Vehicle, now: number) {
  const fade =
    v.phase === "wreck" ? Math.min(1, WRECK_TIME - v.t) : v.phase === "leaving" && v.kind === "tank" ? 1 - v.t / LEAVE_FADE : 1;
  if (fade <= 0) return;
  ctx.save();
  ctx.globalAlpha = fade;
  if (v.kind === "tank") drawTank(ctx, s, v);
  else drawHeli(ctx, s, v, now);
  drawVehicleSmoke(ctx, v, now);
  ctx.restore();
  drawVehicleMarks(ctx, s, v, now);
}

/** Smoke when it's badly hurt; fire once it's a wreck. */
function drawVehicleSmoke(ctx: CanvasRenderingContext2D, v: Vehicle, now: number) {
  const wreck = v.phase === "wreck";
  if (!wreck && v.hp > VEHICLES[v.kind].hp * 0.5) return;
  const lift = v.alt * 0.3;
  for (let k = 0; k < 4; k++) {
    const ph = (now / 800 + k / 4) % 1;
    ctx.fillStyle = `rgba(55,55,55,${0.5 * (1 - ph)})`;
    ctx.beginPath();
    ctx.arc(v.x + Math.sin(k * 2.1 + now / 500) * 0.12, v.y - lift - ph * 1.0, 0.12 + ph * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!wreck) return;
  for (let k = 0; k < 5; k++) {
    const f = 0.6 + 0.4 * Math.sin(now / 60 + k * 1.7);
    ctx.fillStyle = k % 2 ? `rgba(255,160,40,${0.8 * f})` : `rgba(255,230,120,${0.7 * f})`;
    ctx.beginPath();
    ctx.arc(v.x + Math.cos(k * 1.3) * 0.25, v.y + Math.sin(k * 1.9) * 0.18 - 0.05, 0.1 + 0.08 * f, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * On top of a vehicle: a pulsing ring (with the time left to grab it)
 * while it's free; the driver's colour ring showing the fuel left, the
 * gun's aim and a damage bar while it's driven.
 */
function drawVehicleMarks(ctx: CanvasRenderingContext2D, s: BattleState, v: Vehicle, now: number) {
  const def = VEHICLES[v.kind];
  const r = def.radius + 0.25;
  const y = v.y - v.alt * 0.3;
  if (v.phase === "waiting") {
    const pulse = 0.5 + 0.5 * Math.sin(now / 200);
    ctx.strokeStyle = `rgba(255,255,255,${0.3 + 0.4 * pulse})`;
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.arc(v.x, y, r + pulse * 0.08, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#ffd23d";
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.arc(v.x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, 1 - v.t / WAIT));
    ctx.stroke();
  }
  if (v.phase === "driven" && v.driver !== null) {
    const p = s.soldiers[v.driver];
    ctx.strokeStyle = hexAlpha(p.color, 0.9);
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.arc(v.x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, v.fuel / def.fuel));
    ctx.stroke();
    const c = s.controls[v.driver];
    if (c.aiming && Math.hypot(c.aim.x, c.aim.y) > 0.15) {
      const reach = v.kind === "tank" ? 0.85 : 0.6;
      ctx.strokeStyle = hexAlpha(p.color, 0.55);
      ctx.lineWidth = 0.04;
      ctx.setLineDash([0.12, 0.12]);
      const dx = Math.cos(v.turret);
      const dy = Math.sin(v.turret);
      line(ctx, v.x + dx * reach, y + dy * reach, v.x + dx * 3.2, y + dy * 3.2);
      ctx.setLineDash([]);
    }
  }
  if ((v.phase === "waiting" || v.phase === "driven") && v.hp < def.hp) {
    const w = 0.9;
    const by = y - def.radius - 0.32;
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(v.x - w / 2 - 0.02, by - 0.02, w + 0.04, 0.11);
    const k = Math.max(0, v.hp / def.hp);
    ctx.fillStyle = k > 0.5 ? "#ffd23d" : "#ff6b3d";
    ctx.fillRect(v.x - w / 2, by, w * k, 0.07);
  }
}

function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const rr = k % 2 ? r * 0.42 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

/** A commando's helmet poking out of a hatch or a cockpit. */
function drawHatchHelmet(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = "#4b5530";
  ctx.strokeStyle = "rgba(0,0,0,0.6)";
  ctx.lineWidth = 0.03;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = r * 0.4;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.62, 0, Math.PI * 2);
  ctx.stroke();
}

/** Top-down tank: tracks, hull, turret and gun; under a parachute while it drops in. */
function drawTank(ctx: CanvasRenderingContext2D, s: BattleState, v: Vehicle) {
  const wreck = v.phase === "wreck";
  const a = v.alt;
  const body = wreck ? "#2f2b27" : "#5d6b3b";
  const dark = wreck ? "#1c1a18" : "#3c4626";
  const driver = v.driver !== null ? s.soldiers[v.driver] : null;

  // Shadow (smaller and fainter while it's still high up)
  ctx.save();
  ctx.translate(v.x + 0.08 + a * 0.5, v.y + 0.1 + a * 0.8);
  ctx.rotate(v.heading);
  ctx.fillStyle = `rgba(0,0,0,${0.35 * (1 - a * 0.5)})`;
  const k0 = 1 - a * 0.3;
  ctx.beginPath();
  ctx.roundRect(-0.62 * k0, -0.5 * k0, 1.24 * k0, 1 * k0, 0.12);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(v.x, v.y);
  const k = 1 + a * 0.6;
  ctx.scale(k, k);
  ctx.rotate(v.heading);
  // Tracks, their treads rolling as it drives
  const tread = (((v.tread * 3) % 0.16) + 0.16) % 0.16;
  for (const y0 of [-0.5, 0.3]) {
    ctx.fillStyle = "#26262a";
    ctx.beginPath();
    ctx.roundRect(-0.62, y0, 1.24, 0.2, 0.08);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.13)";
    ctx.lineWidth = 0.03;
    for (let x = -0.6 + tread; x < 0.6; x += 0.16) line(ctx, x, y0 + 0.02, x, y0 + 0.18);
  }
  // Hull
  ctx.fillStyle = body;
  ctx.strokeStyle = "rgba(0,0,0,0.55)";
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.roundRect(-0.55, -0.34, 1.1, 0.68, 0.08);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(0.38, -0.32, 0.15, 0.64);
  ctx.strokeStyle = "rgba(0,0,0,0.3)";
  ctx.lineWidth = 0.025;
  for (let g = 0; g < 3; g++) line(ctx, -0.48 + g * 0.07, -0.2, -0.48 + g * 0.07, 0.2);
  // The driver's colour on the back, or a white star while it's free.
  if (driver) {
    ctx.fillStyle = driver.color;
    ctx.fillRect(-0.55, -0.34, 0.07, 0.68);
  } else if (!wreck) drawStar(ctx, -0.22, 0, 0.13, "rgba(255,255,255,0.75)");
  if (s.time - v.hitAt < 0.07) {
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fillRect(-0.55, -0.34, 1.1, 0.68);
  }
  // Turret and gun, recoiling when it fires (knocked askew on a wreck)
  ctx.rotate(v.turret - v.heading + (wreck ? 0.6 : 0));
  const recoil = Math.max(0, 1 - (s.time - v.firedAt) / 0.3) * 0.14;
  ctx.fillStyle = dark;
  ctx.fillRect(0.12 - recoil, -0.055, 0.66, 0.11);
  ctx.fillRect(0.74 - recoil, -0.08, 0.1, 0.16);
  ctx.fillStyle = shade(body, 0.1);
  ctx.strokeStyle = "rgba(0,0,0,0.55)";
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.roundRect(-0.3, -0.25, 0.55, 0.5, 0.15);
  ctx.fill();
  ctx.stroke();
  if (driver) drawHatchHelmet(ctx, -0.1, 0.08, 0.11, driver.color);
  else {
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(-0.1, 0.08, 0.09, 0, Math.PI * 2);
    ctx.fill();
  }
  if (s.time - v.firedAt < 0.07) {
    ctx.fillStyle = "#fff3a0";
    ctx.beginPath();
    ctx.moveTo(0.84 - recoil, -0.14);
    ctx.lineTo(1.2 - recoil, 0);
    ctx.lineTo(0.84 - recoil, 0.14);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Parachute above it while it drops (it collapses and drifts off as it lands)
  if (v.phase === "arriving") {
    const show = Math.min(1, a / 0.15);
    ctx.save();
    ctx.globalAlpha *= 0.9 * show;
    ctx.translate(v.x - (1 - show) * 0.5, v.y - 0.2 - a * 0.4);
    ctx.scale(k, k);
    const R = 0.95;
    for (let p = 0; p < 8; p++) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, R, (p / 8) * Math.PI * 2, ((p + 1) / 8) * Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = p % 2 ? "#e8e1cc" : "#7d8f4e";
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(0,0,0,0.3)";
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/** Top-down helicopter: fuselage, tail, cockpit, nose gun and spinning rotors. */
function drawHeli(ctx: CanvasRenderingContext2D, s: BattleState, v: Vehicle, now: number) {
  const wreck = v.phase === "wreck";
  const a = v.alt;
  const body = wreck ? "#2f2b27" : "#4f5f49";
  const driver = v.driver !== null ? s.soldiers[v.driver] : null;
  // Rotor: fast while the engine's running, idling while it waits, stopped on a wreck.
  const fast = !wreck && v.phase !== "waiting";
  const spin = wreck ? 0.7 : now / (fast ? 30 : 400);

  // Shadow on the ground: further off and fainter the higher it flies.
  ctx.save();
  ctx.translate(v.x + 0.1 + a * 0.8, v.y + 0.12 + a * 1.1);
  ctx.rotate(v.heading);
  ctx.fillStyle = `rgba(0,0,0,${0.32 - a * 0.1})`;
  ctx.beginPath();
  ctx.ellipse(0.1, 0, 0.52, 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-1.0, -0.05, 0.9, 0.1);
  if (fast) {
    ctx.fillStyle = "rgba(0,0,0,0.08)";
    ctx.beginPath();
    ctx.arc(0.05, 0, 0.95, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.save();
  ctx.translate(v.x, v.y - a * 0.3);
  const k = 1 + a * 0.25;
  ctx.scale(k, k);
  ctx.rotate(v.heading);
  // Skids (tucked out of sight once it's flying)
  if (a < 0.5) {
    ctx.strokeStyle = "#222";
    ctx.lineWidth = 0.05;
    for (const side of [-1, 1]) {
      line(ctx, -0.35, side * 0.32, 0.45, side * 0.32);
      line(ctx, -0.12, side * 0.32, -0.1, side * 0.2);
      line(ctx, 0.25, side * 0.32, 0.25, side * 0.2);
    }
  }
  // Tail boom, fin and tail rotor
  ctx.fillStyle = shade(body, -0.15);
  ctx.fillRect(-1.0, -0.055, 0.85, 0.11);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-1.03, -0.05);
  ctx.lineTo(-0.92, -0.22);
  ctx.lineTo(-0.85, -0.05);
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.translate(-0.97, 0.1);
  ctx.rotate(spin * 1.7);
  ctx.strokeStyle = "#1e1e1e";
  ctx.lineWidth = 0.035;
  line(ctx, -0.15, 0, 0.15, 0);
  ctx.restore();
  // Fuselage, with the driver's colour band
  ctx.fillStyle = body;
  ctx.strokeStyle = "rgba(0,0,0,0.6)";
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.ellipse(0.1, 0, 0.52, 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (driver) {
    ctx.save();
    ctx.clip();
    ctx.fillStyle = driver.color;
    ctx.fillRect(-0.2, -0.3, 0.1, 0.6);
    ctx.restore();
  }
  if (s.time - v.hitAt < 0.07) {
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.beginPath();
    ctx.ellipse(0.1, 0, 0.52, 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Cockpit glass (with the pilot's helmet inside)
  ctx.fillStyle = wreck ? "#1a1a1a" : "rgba(150,210,255,0.85)";
  ctx.beginPath();
  ctx.ellipse(0.42, 0, 0.17, 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  if (driver && !wreck) drawHatchHelmet(ctx, 0.38, 0, 0.08, driver.color);
  if (!wreck) {
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.arc(0.42, 0, 0.13, -2.4, -1.4);
    ctx.stroke();
  }
  // Nose gun, turning with the aim
  ctx.save();
  ctx.translate(0.55, 0);
  ctx.rotate(v.turret - v.heading);
  ctx.fillStyle = "#1f1f1f";
  ctx.fillRect(0, -0.03, 0.28, 0.06);
  if (s.time - v.firedAt < 0.05) {
    ctx.fillStyle = "#fff3a0";
    ctx.beginPath();
    ctx.moveTo(0.28, -0.07);
    ctx.lineTo(0.45, 0);
    ctx.lineTo(0.28, 0.07);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // Main rotor: a blur disc when it's going fast, blades always
  if (fast) {
    ctx.fillStyle = "rgba(25,25,25,0.16)";
    ctx.beginPath();
    ctx.arc(0.05, 0, 0.95, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = fast ? "rgba(20,20,20,0.7)" : "#1e1e1e";
  ctx.lineWidth = 0.07;
  for (let b = 0; b < 4; b++) {
    const ang = spin + (b * Math.PI) / 2;
    const len = wreck ? 0.35 + (b % 2) * 0.3 : 0.95;
    line(ctx, 0.05, 0, 0.05 + Math.cos(ang) * len, Math.sin(ang) * len);
  }
  ctx.fillStyle = "#333";
  ctx.beginPath();
  ctx.arc(0.05, 0, 0.07, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Deaths                                                              */
/* ------------------------------------------------------------------ */

/** A repeatable random number for one death (so every frame agrees). */
function deathRand(p: Soldier, d: Death) {
  return (k: number) => {
    const v = Math.sin(d.at * 97.13 + p.index * 13.7 + k * 7.31) * 43758.5453;
    return v - Math.floor(v);
  };
}

/** Distance covered after t seconds by something launched at v that slows with friction k. */
const glide = (v: number, k: number, t: number) => (v * (1 - Math.exp(-k * t))) / k;

/** How far from (x, y) something can fly along angle a before a wall or tree stops it. */
function freeRun(s: BattleState, x: number, y: number, a: number, max: number) {
  let d = 0;
  while (d < max) {
    const t = tileAt(s, x + Math.cos(a) * (d + 0.1), y + Math.sin(a) * (d + 0.1));
    if (t === "#" || t === "Y") break;
    d += 0.1;
  }
  return d;
}

/**
 * The death animation, by how they went down: blown apart by a blast,
 * knocked flat on their back by a shot (helmet rolling off), or charred in
 * lava. It fades before the respawn; someone who's out stays as a ghost.
 */
function drawDeath(ctx: CanvasRenderingContext2D, s: BattleState, p: Soldier, d: Death) {
  const t = s.time - d.at;
  const fade = Math.min(1, Math.max(0, (RESPAWN_TIME - 0.15 - t) / 0.6));
  const alpha = p.out ? Math.max(0.35, fade) : fade;
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (d.kind === "blast") drawBlownApart(ctx, s, p, d, t);
  else drawFallen(ctx, s, p, d, t);
  ctx.restore();
}

/** Blown up: helmet, gun, pack, arms, legs and boots fly every which way (mostly away from the blast). */
function drawBlownApart(ctx: CanvasRenderingContext2D, s: BattleState, p: Soldier, d: Death, t: number) {
  const R = RADIUS;
  const rand = deathRand(p, d);
  const away = Math.atan2(d.dy, d.dx);
  const coat = shade(p.color, -0.15);
  const trousers = shade(p.color, -0.45);
  const sleeve = shade(p.color, -0.3);
  const gun = GUN[p.weapon];

  // Smoke where they stood, thinning out.
  for (let k = 0; k < 5; k++) {
    const g = Math.min(1, t / 0.9);
    const a = rand(50 + k) * Math.PI * 2;
    const r = R * (0.6 + g * 1.6) * (0.6 + rand(60 + k) * 0.5);
    ctx.fillStyle = `rgba(60,60,60,${0.35 * (1 - g)})`;
    ctx.beginPath();
    ctx.arc(d.x + Math.cos(a) * g * 0.35, d.y + Math.sin(a) * g * 0.35 - g * 0.3, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Soot on the ground
  ctx.fillStyle = "rgba(20,16,12,0.35)";
  ctx.beginPath();
  ctx.ellipse(d.x, d.y, R * 1.3, R * 1.1, rand(70) * 3, 0, Math.PI * 2);
  ctx.fill();

  type Piece = (ctx: CanvasRenderingContext2D) => void;
  const helmet: Piece = (c) => {
    c.fillStyle = "#4b5530";
    c.strokeStyle = "rgba(0,0,0,0.6)";
    c.lineWidth = 0.04;
    c.beginPath();
    c.arc(0, 0, R * 0.5, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.strokeStyle = p.color;
    c.lineWidth = 0.05;
    c.beginPath();
    c.arc(0, 0, R * 0.34, 0, Math.PI * 2);
    c.stroke();
  };
  const torso: Piece = (c) => {
    c.fillStyle = coat;
    c.strokeStyle = "rgba(20,15,10,0.8)";
    c.lineWidth = 0.04;
    c.beginPath();
    c.ellipse(0, 0, R * 0.62, R * 0.78, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = "rgba(30,25,20,0.55)"; // scorched
    c.beginPath();
    c.ellipse(R * 0.2, -R * 0.15, R * 0.3, R * 0.25, 0.5, 0, Math.PI * 2);
    c.fill();
  };
  const pack: Piece = (c) => {
    c.fillStyle = "#5a5a3a";
    c.beginPath();
    c.roundRect(-R * 0.3, -R * 0.38, R * 0.6, R * 0.76, R * 0.1);
    c.fill();
  };
  const limb =
    (color: string, end: "hand" | "boot"): Piece =>
    (c) => {
      c.strokeStyle = color;
      c.lineWidth = R * 0.32;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(-R * 0.35, 0);
      c.lineTo(R * 0.3, 0);
      c.stroke();
      c.lineCap = "butt";
      c.fillStyle = end === "hand" ? "#e0b48a" : "#2a2018";
      c.beginPath();
      if (end === "hand") c.arc(R * 0.42, 0, R * 0.17, 0, Math.PI * 2);
      else c.ellipse(R * 0.45, 0, R * 0.28, R * 0.18, 0, 0, Math.PI * 2);
      c.fill();
    };
  const boot: Piece = (c) => {
    c.fillStyle = "#2a2018";
    c.strokeStyle = "rgba(255,240,210,0.45)";
    c.lineWidth = 0.025;
    c.beginPath();
    c.ellipse(0, 0, R * 0.3, R * 0.19, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  };
  const rifle: Piece = (c) => {
    c.fillStyle = gun.color;
    c.fillRect(-(gun.len + R * 0.4) / 2, -gun.wid / 2, gun.len + R * 0.4, gun.wid);
  };
  // [piece, speed, height] — heavy bits don't go as far.
  const pieces: [Piece, number, number][] = [
    [torso, 1.4, 0.5],
    [pack, 2.6, 0.8],
    [helmet, 4.6, 1.4],
    [rifle, 3.8, 1],
    [limb(sleeve, "hand"), 4, 1.1],
    [limb(sleeve, "hand"), 4.2, 1.2],
    [limb(trousers, "boot"), 3.4, 0.9],
    [limb(trousers, "boot"), 3.6, 1],
    [boot, 4.8, 1.3],
  ];
  const FRICTION = 3.2;
  pieces.forEach(([draw, speed, height], i) => {
    // Spread round the blast direction; the torso barely moves.
    const a = away + (rand(i) - 0.5) * (i === 0 ? 1 : 3.4);
    const v = speed * 1.25 * (0.7 + rand(i + 10) * 0.6);
    const run = Math.min(glide(v, FRICTION, t), freeRun(s, d.x, d.y, a, v / FRICTION) - 0.12);
    const gx = d.x + Math.cos(a) * Math.max(0, run);
    const gy = d.y + Math.sin(a) * Math.max(0, run);
    // Up and down once, then a little bounce.
    const air = height * 0.55;
    const hop = t < air ? Math.sin((Math.PI * t) / air) * height * 0.45 : t < air * 1.5 ? Math.sin((Math.PI * (t - air)) / (air * 0.5)) * height * 0.08 : 0;
    const spin = (rand(i + 20) - 0.5) * 26;
    ctx.save();
    ctx.translate(gx, gy);
    // Shadow on the ground, then the piece itself raised (bigger) while in the air.
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath();
    ctx.ellipse(0.04 + hop * 0.3, 0.05 + hop * 0.4, R * 0.42, R * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.scale(1 + hop * 0.5, 1 + hop * 0.5);
    ctx.rotate(rand(i + 30) * Math.PI * 2 + glide(spin, FRICTION, t));
    draw(ctx);
    ctx.restore();
  });
}

/**
 * Shot down (knocked back and onto their back, arms out, helmet rolling off
 * and gun dropped) or burnt in lava (the same, slumped where they stood,
 * blackening in smoke).
 */
function drawFallen(ctx: CanvasRenderingContext2D, s: BattleState, p: Soldier, d: Death, t: number) {
  const R = RADIUS;
  const rand = deathRand(p, d);
  const burnt = d.kind === "burn";
  const knock = burnt ? 0 : d.weapon === "sniper" ? 0.9 : d.weapon === "shotgun" ? 0.7 : d.weapon === "mg" ? 0.35 : 0.28;
  const slide = glide(knock * 7, 7, t);
  const x = d.x + d.dx * slide;
  const y = d.y + d.dy * slide;
  const fall = 1 - Math.pow(1 - Math.min(1, t / 0.32), 3);
  const char = burnt ? Math.min(1, t / 0.9) : 0;
  const tint = (c: string) => (char > 0 ? mix(c, "#2b2522", char) : c);
  const away = Math.atan2(d.dy, d.dx) + (rand(1) - 0.5) * 0.7 * fall;
  const side = rand(2) < 0.5 ? -1 : 1;

  ctx.save();
  ctx.translate(x, y);
  // Body shadow
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(0.05, 0.06, R * (1 + fall * 0.9), R * 0.95, away, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(away);
  // Lying along the blow: feet towards where it came from, head away.
  const len = 0.6 + 0.4 * fall;
  ctx.lineCap = "round";
  for (const sgn of [-1, 1]) {
    // Legs, splayed
    ctx.strokeStyle = tint(shade(p.color, -0.45));
    ctx.lineWidth = R * 0.36;
    const fx = -R * (0.8 + 0.9 * fall);
    const fy = sgn * R * (0.3 + 0.25 * fall);
    ctx.beginPath();
    ctx.moveTo(-R * 0.6, sgn * R * 0.22);
    ctx.lineTo(fx, fy);
    ctx.stroke();
    ctx.fillStyle = "#2a2018";
    ctx.beginPath();
    ctx.ellipse(fx - R * 0.1, fy, R * 0.28, R * 0.19, 0, 0, Math.PI * 2);
    ctx.fill();
    // Arms flung out
    ctx.strokeStyle = tint(shade(p.color, -0.3));
    ctx.lineWidth = R * 0.3;
    const hx = R * (0.55 + 0.25 * fall);
    const hy = sgn * R * (0.55 + 0.75 * fall);
    ctx.beginPath();
    ctx.moveTo(R * 0.35, sgn * R * 0.45);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.fillStyle = tint("#e0b48a");
    ctx.beginPath();
    ctx.arc(hx, hy, R * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineCap = "butt";
  // Body and pack (seen from above, on their back: the pack is underneath)
  ctx.fillStyle = tint(shade(p.color, -0.15));
  ctx.strokeStyle = "rgba(0,0,0,0.6)";
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.ellipse(0, 0, R * 0.78 * len, R * 0.66, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Head (bare: the helmet has come off) — or still helmeted when burnt
  const hx = R * (0.55 + 0.45 * fall);
  if (burnt) {
    ctx.fillStyle = tint("#4b5530");
    ctx.beginPath();
    ctx.arc(hx, 0, R * 0.48, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = "#e0b48a";
    ctx.beginPath();
    ctx.arc(hx, 0, R * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3a2a1a"; // hair
    ctx.beginPath();
    ctx.arc(hx + R * 0.08, 0, R * 0.3, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
  }
  ctx.restore();

  if (!burnt) {
    // The helmet pops off and rolls away to one side, wobbling to a stop.
    const ha = Math.atan2(d.dy, d.dx) + side * (0.5 + rand(3) * 0.6);
    const hd = Math.min(glide(2.6, 3.5, t), freeRun(s, x, y, ha, 0.75) - 0.1);
    const hxw = x + Math.cos(ha) * (R * 1.1 + Math.max(0, hd));
    const hyw = y + Math.sin(ha) * (R * 1.1 + Math.max(0, hd));
    ctx.save();
    ctx.translate(hxw, hyw);
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath();
    ctx.ellipse(0.03, 0.04, R * 0.5, R * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(glide(side * 14, 3.5, t));
    ctx.fillStyle = "#4b5530";
    ctx.strokeStyle = "rgba(0,0,0,0.6)";
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 0.5, R * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 0.34, R * 0.3, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(0,0,0,0.35)"; // the inside, as it lies tipped over
    ctx.beginPath();
    ctx.ellipse(R * 0.08, 0, R * 0.22, R * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // The gun drops and skids off the other way.
    const gun = GUN[p.weapon];
    const ga = Math.atan2(d.dy, d.dx) - side * (0.9 + rand(4) * 0.5);
    const gd = Math.min(glide(1.6, 5, t), freeRun(s, x, y, ga, 0.4) - 0.05);
    ctx.save();
    ctx.translate(x + Math.cos(ga) * (R * 1.2 + Math.max(0, gd)), y + Math.sin(ga) * (R * 1.2 + Math.max(0, gd)));
    ctx.rotate(ga + glide(-side * 6, 5, t));
    ctx.fillStyle = gun.color;
    ctx.fillRect(-(gun.len + R * 0.4) / 2, -gun.wid / 2, gun.len + R * 0.4, gun.wid);
    ctx.restore();
  } else {
    // Smoke curling up and embers drifting off.
    for (let k = 0; k < 6; k++) {
      const ph = (t * 0.9 + rand(80 + k)) % 1;
      ctx.fillStyle = `rgba(150,145,140,${0.55 * (1 - ph)})`;
      ctx.beginPath();
      ctx.arc(x + (rand(90 + k) - 0.5) * 0.4 + Math.sin(t * 3 + k) * 0.08, y - ph * 1.1, R * (0.3 + ph * 0.7), 0, Math.PI * 2);
      ctx.fill();
    }
    for (let k = 0; k < 5; k++) {
      const ph = (t * 1.4 + rand(100 + k)) % 1;
      ctx.fillStyle = `rgba(255,${140 + Math.round(80 * (1 - ph))},40,${1 - ph})`;
      ctx.fillRect(x + (rand(110 + k) - 0.5) * 0.5, y - ph * 0.7, 0.05, 0.05);
    }
  }
}

/** Aiming line; a laser for the sniper, a landing circle for bombs. */
function drawAimGuide(ctx: CanvasRenderingContext2D, s: BattleState, p: Soldier) {
  if (p.down > 0 || p.out || p.vehicle !== null || s.phase === "over") return;
  const c = s.controls[p.index];
  if (p.weapon === "sniper" && c.target) {
    // Laser to the crosshair (hidden while you're hiding in a bush)
    if (concealed(s, p)) return;
    const a = Math.atan2(c.target.y - p.y, c.target.x - p.x);
    ctx.strokeStyle = "rgba(255,40,40,0.75)";
    ctx.lineWidth = 0.03;
    line(ctx, p.x + Math.cos(a) * 0.35, p.y + Math.sin(a) * 0.35, c.target.x, c.target.y);
    ctx.fillStyle = "rgba(255,40,40,0.9)";
    ctx.beginPath();
    ctx.arc(c.target.x, c.target.y, 0.07, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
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
    if (b.weapon === "cannon") {
      // A shell with a glowing tracer behind it
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.fillStyle = "rgba(255,190,90,0.4)";
      ctx.beginPath();
      ctx.ellipse(-0.28, 0, 0.32, 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3a3a32";
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.13, 0.065, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffcf6b";
      ctx.beginPath();
      ctx.arc(-0.11, 0, 0.04, 0, Math.PI * 2);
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

function drawTexts(ctx: CanvasRenderingContext2D, s: BattleState, zones: Zone[]) {
  for (const t of s.texts) {
    const p = s.soldiers[t.player];
    const rot = zones[t.player].rot;
    const k = t.age / 1.6;
    ctx.save();
    // Face the player it's for, and float away from them.
    const off = 0.7 + k * 0.5;
    // Kept inside the battlefield, so a commando in a corner can still read it.
    const m = 1.5;
    ctx.translate(
      Math.max(m, Math.min(COLS - m, p.x + Math.sin(rot) * off)),
      Math.max(m * 0.6, Math.min(ROWS - m * 0.6, p.y - Math.cos(rot) * off)),
    );
    ctx.rotate(rot);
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
  armor: "#4f8dff",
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
    case "armor":
      // Shield emblem
      ctx.beginPath();
      ctx.moveTo(0, -0.2);
      ctx.lineTo(0.17, -0.13);
      ctx.lineTo(0.15, 0.04);
      ctx.quadraticCurveTo(0.1, 0.16, 0, 0.21);
      ctx.quadraticCurveTo(-0.1, 0.16, -0.15, 0.04);
      ctx.lineTo(-0.17, -0.13);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.fillRect(-0.02, -0.12, 0.04, 0.24);
      ctx.fillRect(-0.1, -0.04, 0.2, 0.04);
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

function drawZone(ctx: CanvasRenderingContext2D, s: BattleState, i: number, z: Zone, sticks: SticksView) {
  const p = s.soldiers[i];
  const thin = isThin(z);
  const L = z.len;
  const D = z.depth;
  ctx.save();
  ctx.translate(z.x, z.y);
  ctx.rotate(z.rot);
  const g = ctx.createLinearGradient(0, D, 0, 0);
  g.addColorStop(0, hexAlpha(p.color, 0.16));
  g.addColorStop(1, hexAlpha(p.color, 0.04));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, L, D);

  // HUD: lives and energy, and the weapon button. Across the ends they sit
  // side by side along the field; a side strip stacks them in its middle.
  const hd = hudDepth(z);
  const fs = thin ? Math.max(9, Math.min(D * 0.19, 13)) : Math.max(10, Math.min(hd * 0.095, L * 0.038));
  const hr = fs * 0.5;
  const row = thin ? D * 0.2 : hd * 0.11;
  const hx = thin ? thinHud(z).x0 : L * 0.04;
  for (let k = 0; k < s.config.lives; k++) {
    drawHeart(ctx, hx + hr + k * hr * 2.3, row, hr, k < p.lives ? p.color : "rgba(255,255,255,0.15)");
  }
  const bx = thin ? hx + s.config.lives * hr * 2.3 + fs * 0.4 : L * 0.04;
  const bw = thin ? thinHud(z).x1 - bx : L * 0.46;
  const by = thin ? row : row + fs * 0.95;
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
  if (p.armor > 0) {
    // Shield: a blue bar just under the energy
    const ay = by + fs * 0.42;
    ctx.fillStyle = "rgba(79,141,255,0.2)";
    ctx.fillRect(bx, ay, bw, fs * 0.2);
    ctx.fillStyle = "#4f8dff";
    ctx.fillRect(bx, ay, bw * (p.armor / MAX_ARMOR), fs * 0.2);
  }

  // Weapon button: what's in hand, plus everything carried (tap to switch).
  const wb = weaponButtonLocal(z);
  const list = carried(p);
  ctx.fillStyle = "rgba(255,255,255,0.07)";
  ctx.strokeStyle = list.length > 1 ? hexAlpha(p.color, 0.8) : "rgba(255,255,255,0.15)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(wb.x, wb.y, wb.w, wb.h, fs * 0.6);
  ctx.fill();
  ctx.stroke();
  const veh = vehicleOf(s, p);
  // One row in a side strip (name, then the carried icons at the far end);
  // two rows across the ends.
  const nameY = wb.y + wb.h * (thin ? 0.5 : 0.33);
  if (veh) drawVehicleButton(ctx, veh, wb, fs, p.color, thin);
  else {
  ctx.save();
  ctx.translate(wb.x + fs * 1.2, nameY);
  drawPickupIcon(ctx, p.weapon === "pistol" ? "pistol" : p.weapon, fs * 0.75);
  ctx.restore();
  ctx.font = `800 ${fs}px system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  const ammo = p.ammo === Infinity ? "∞" : String(p.ammo);
  ctx.fillText(`${WEAPONS[p.weapon].name.toUpperCase()} ${ammo}`, wb.x + fs * 2.2, nameY);
  // Carried weapons as little icons, the one in hand highlighted.
  const slots = thin && list.length > 1 ? list : thin ? [] : list;
  slots.forEach((w, k) => {
    const cx = thin ? wb.x + wb.w - fs * 0.9 - (list.length - 1 - k) * fs * 1.5 : wb.x + fs * 1.2 + k * fs * 1.75;
    const cy = thin ? nameY : wb.y + wb.h * 0.74;
    if (w === p.weapon) {
      ctx.fillStyle = hexAlpha(p.color, 0.45);
      ctx.beginPath();
      ctx.arc(cx, cy, fs * (thin ? 0.65 : 0.75), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = w === p.weapon ? 1 : 0.6;
    drawPickupIcon(ctx, w === "pistol" ? "pistol" : w, fs * (thin ? 0.48 : 0.55));
    ctx.restore();
  });
  if (list.length > 1 && !thin) {
    ctx.textAlign = "right";
    ctx.font = `900 ${fs * 1.2}px system-ui, sans-serif`;
    ctx.fillStyle = p.color;
    ctx.fillText("⇄", wb.x + wb.w - fs * 0.5, wb.y + wb.h * 0.72);
  }
  }
  const homes = stickHomesLocal(z);
  if (p.duck && p.down <= 0) {
    ctx.textAlign = "center";
    ctx.font = `900 ${fs * 0.85}px system-ui, sans-serif`;
    ctx.fillStyle = "#ffd23d";
    ctx.fillText("▼ CRAWLING", homes.move.x, thin ? D * 0.12 : hd * 0.33);
  }

  // Down or out: say so where the sticks would be.
  if (p.down > 0 || p.out) {
    ctx.textAlign = "center";
    ctx.font = `900 ${fs * 1.3}px system-ui, sans-serif`;
    ctx.fillStyle = p.out ? "#ff4d4d" : "#ffd23d";
    const text = p.out ? "OUT" : `Back in ${Math.ceil(p.down)}…`;
    if (thin) {
      ctx.fillText(text, homes.move.x, D * 0.55);
      ctx.fillText(text, homes.aim.x, D * 0.55);
    } else ctx.fillText(text, L / 2, D * 0.6);
  }
  ctx.restore();

  // Sticks (screen space, so a drag means the same direction for everyone).
  if (p.down > 0 || p.out) return;
  const R = stickRadius(s);
  // A side strip is too narrow for the full ring at rest; it grows when touched.
  const rest = thin ? Math.min(R, D * 0.46) : R;
  const move = toScreen(z, homes.move.x, homes.move.y);
  const aim = toScreen(z, homes.aim.x, homes.aim.y);
  drawStick(ctx, sticks.move, move, R, rest, p.color, "MOVE", z.rot, veh ? "2× TAP: GET OUT" : "2× JUMP · 3× CRAWL");
  drawStick(ctx, sticks.aim, aim, R, rest, p.color, p.weapon === "grenade" ? "AIM · LET GO" : "AIM + FIRE", z.rot);
}

/** While driving, the weapon button shows the vehicle and its fuel running down. */
function drawVehicleButton(
  ctx: CanvasRenderingContext2D,
  v: Vehicle,
  wb: { x: number; y: number; w: number; h: number },
  fs: number,
  color: string,
  thin: boolean,
) {
  const def = VEHICLES[v.kind];
  const y = wb.y + wb.h * (thin ? 0.5 : 0.33);
  ctx.font = `900 ${fs}px system-ui, sans-serif`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffd23d";
  ctx.fillText(`${def.name.toUpperCase()} ${Math.ceil(Math.max(0, v.fuel))}s`, wb.x + fs * 0.6, y);
  const k = Math.max(0, v.fuel) / def.fuel;
  const x0 = thin ? wb.x + wb.w * 0.55 : wb.x + fs * 0.6;
  const x1 = wb.x + wb.w - fs * 0.6;
  const by = thin ? y - fs * 0.15 : wb.y + wb.h * 0.72 - fs * 0.15;
  ctx.fillStyle = "rgba(255,255,255,0.15)";
  ctx.fillRect(x0, by, x1 - x0, fs * 0.3);
  ctx.fillStyle = k > 0.25 ? color : "#ff4d4d";
  ctx.fillRect(x0, by, (x1 - x0) * k, fs * 0.3);
}

function drawStick(
  ctx: CanvasRenderingContext2D,
  st: StickView | null,
  home: { x: number; y: number },
  R: number,
  rest: number,
  color: string,
  label: string,
  rot: number,
  hint?: string,
) {
  const ox = st ? st.ox : home.x;
  const oy = st ? st.oy : home.y;
  const r = st ? R : rest;
  ctx.fillStyle = st ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.04)";
  ctx.strokeStyle = st ? hexAlpha(color, 0.9) : "rgba(255,255,255,0.18)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ox, oy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const kx = st ? st.kx : ox;
  const ky = st ? st.ky : oy;
  ctx.fillStyle = st ? color : hexAlpha(color, 0.45);
  ctx.beginPath();
  ctx.arc(kx, ky, r * 0.42, 0, Math.PI * 2);
  ctx.fill();
  if (!st) {
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(rot);
    ctx.font = `800 ${Math.max(9, r * 0.2)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.fillText(label, 0, r * 0.7);
    if (hint) {
      ctx.font = `700 ${Math.max(8, r * 0.15)}px system-ui, sans-serif`;
      ctx.fillStyle = "rgba(255,255,255,0.4)";
      ctx.fillText(hint, 0, -r * 0.68);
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

function drawCountdown(ctx: CanvasRenderingContext2D, s: BattleState, zones: Zone[]) {
  const n = Math.ceil(s.countdown);
  // One copy facing each player; with four round the middle they must stay short.
  const crowd = zones.length > 2;
  const text = n > 0 ? String(n) : crowd ? "GO!" : "FIGHT!";
  const fs = crowd ? Math.min(s.w * 0.13, s.h * 0.07) : Math.min(s.w * 0.22, s.h * 0.12);
  const v = view(s);
  const cx = v.ox + (v.tile * COLS) / 2;
  const cy = v.oy + (v.tile * ROWS) / 2;
  const d = fs * (crowd ? 1.3 : 0.7);
  for (const z of zones) {
    ctx.save();
    // Nearer the player it's for.
    ctx.translate(cx - Math.sin(z.rot) * d, cy + Math.cos(z.rot) * d);
    ctx.rotate(z.rot);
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

/** Blend two hex colours (k = 0 → a, 1 → b). */
function mix(a: string, b: string, k: number): string {
  const ca = a.startsWith("rgb") ? a.match(/\d+/g)!.map(Number) : [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const cb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${ca.map((v, i) => Math.round(v + (cb[i] - v) * k)).join(",")})`;
}

function hexAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k);
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
