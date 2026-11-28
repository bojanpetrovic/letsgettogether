/**
 * Where everything sits on screen. Pure geometry, shared by the touch code
 * and the renderer. Each player owns a zone along their own edge, drawn in
 * the player's own frame ("local" coordinates: x to their right, y towards
 * them), so text and swipes are upright for whoever sits there.
 */

export type Seat = "bottom" | "left" | "top" | "right";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Zone {
  seat: Seat;
  /** The zone on screen. */
  rect: Rect;
  /** Rotation that makes the zone upright for its player. */
  angle: number;
  /** Size in the player's own frame. */
  lw: number;
  lh: number;
  /** The parts of the zone, in local coordinates. */
  card: Rect;
  /** Incoming box tray. */
  inbox: Rect;
  /** Answer boxes. */
  choices: Rect[];
  /** Status line (hint, timer, strikes). */
  strip: Rect;
}

export interface Layout {
  w: number;
  h: number;
  zones: Zone[];
  /** The bomb's patch of screen. */
  bomb: Rect;
  /** Centre of the pause button (kept clear of the bomb drawing). */
  pause: { x: number; y: number };
  /** Bomb drawing area: the bomb rect minus room for the pause button. */
  bombArt: Rect;
}

/** Seats in passing order (clockwise round the table). */
export function seatsFor(players: number): Seat[] {
  if (players === 2) return ["bottom", "top"];
  if (players === 3) return ["bottom", "left", "top"];
  return ["bottom", "left", "top", "right"];
}

const ANGLE: Record<Seat, number> = {
  bottom: 0,
  top: Math.PI,
  left: Math.PI / 2,
  right: -Math.PI / 2,
};

const GAP = 4;
export const PAUSE_ROOM = 52;

export function layoutFor(players: number, w: number, h: number, choiceCount: number): Layout {
  const seats = seatsFor(players);
  const rects = {} as Record<Seat, Rect>;
  let bomb: Rect;
  if (players === 2) {
    const band = Math.max(130, h * 0.2);
    const zh = (h - band) / 2;
    rects.top = { x: 0, y: 0, w, h: zh };
    rects.bottom = { x: 0, y: h - zh, w, h: zh };
    bomb = { x: 0, y: zh, w, h: band };
  } else {
    const zh = h * 0.29;
    const midY = zh;
    const midH = h - 2 * zh;
    rects.top = { x: 0, y: 0, w, h: zh };
    rects.bottom = { x: 0, y: h - zh, w, h: zh };
    if (players === 3) {
      const lw = w * 0.6;
      rects.left = { x: 0, y: midY, w: lw, h: midH };
      bomb = { x: lw, y: midY, w: w - lw, h: midH };
    } else {
      const side = w * 0.37;
      rects.left = { x: 0, y: midY, w: side, h: midH };
      rects.right = { x: w - side, y: midY, w: side, h: midH };
      bomb = { x: side, y: midY, w: w - 2 * side, h: midH };
    }
  }

  const zones = seats.map((seat) => {
    const r = inset(rects[seat], GAP);
    const angle = ANGLE[seat];
    const sideways = seat === "left" || seat === "right";
    const lw = sideways ? r.h : r.w;
    const lh = sideways ? r.w : r.h;
    return { seat, rect: r, angle, lw, lh, ...partsOf(lw, lh, choiceCount) };
  });

  // Pause button at the far end of the bomb (left of a wide bomb, top of a tall one).
  const wide = bomb.w >= bomb.h;
  const pause = wide
    ? { x: bomb.x + PAUSE_ROOM / 2 + 4, y: bomb.y + bomb.h / 2 }
    : { x: bomb.x + bomb.w / 2, y: bomb.y + PAUSE_ROOM / 2 + 4 };
  const bombArt = wide
    ? { x: bomb.x + PAUSE_ROOM + 4, y: bomb.y, w: bomb.w - PAUSE_ROOM - 8, h: bomb.h }
    : { x: bomb.x, y: bomb.y + PAUSE_ROOM + 4, w: bomb.w, h: bomb.h - PAUSE_ROOM - 8 };
  return { w, h, zones, bomb, pause, bombArt };
}

/** Split a zone (in local coordinates) into card, answer row and status strip. */
function partsOf(lw: number, lh: number, choiceCount: number) {
  const pad = Math.max(6, Math.min(lw, lh) * 0.05);
  const stripH = Math.max(20, lh * 0.15);
  const strip = { x: pad, y: lh - pad - stripH, w: lw - 2 * pad, h: stripH };
  const rowH = (lh - 2 * pad - stripH) * 0.44;
  const gap = Math.max(5, lw * 0.018);
  // Inbox + divider + answers, all the same size.
  const slots = choiceCount + 1;
  const box = Math.min(rowH, (lw - 2 * pad - gap * (slots - 1) - gap * 2) / slots, 86);
  const rowY = strip.y - gap - box;
  const rowW = box * slots + gap * (slots - 1) + gap * 2;
  const x0 = (lw - rowW) / 2;
  const inbox = { x: x0, y: rowY, w: box, h: box };
  const choices: Rect[] = [];
  for (let i = 0; i < choiceCount; i++) {
    choices.push({ x: x0 + box + gap * 3 + i * (box + gap), y: rowY, w: box, h: box });
  }
  const card = { x: pad, y: pad, w: lw - 2 * pad, h: rowY - gap - pad };
  return { card, inbox, choices, strip };
}

function inset(r: Rect, d: number): Rect {
  return { x: r.x + d, y: r.y + d, w: r.w - 2 * d, h: r.h - 2 * d };
}

/** Screen point → the zone's local frame. */
export function toLocal(z: Zone, x: number, y: number): { x: number; y: number } {
  const cx = z.rect.x + z.rect.w / 2;
  const cy = z.rect.y + z.rect.h / 2;
  const dx = x - cx;
  const dy = y - cy;
  const c = Math.cos(-z.angle);
  const s = Math.sin(-z.angle);
  return { x: dx * c - dy * s + z.lw / 2, y: dx * s + dy * c + z.lh / 2 };
}

/** The zone's local frame → screen point. */
export function toScreen(z: Zone, x: number, y: number): { x: number; y: number } {
  const dx = x - z.lw / 2;
  const dy = y - z.lh / 2;
  const c = Math.cos(z.angle);
  const s = Math.sin(z.angle);
  return { x: dx * c - dy * s + z.rect.x + z.rect.w / 2, y: dx * s + dy * c + z.rect.y + z.rect.h / 2 };
}

export function zoneAt(l: Layout, x: number, y: number): number {
  return l.zones.findIndex(
    (z) => x >= z.rect.x && x <= z.rect.x + z.rect.w && y >= z.rect.y && y <= z.rect.y + z.rect.h,
  );
}

export function inRect(r: Rect, x: number, y: number, slack = 0): boolean {
  return x >= r.x - slack && x <= r.x + r.w + slack && y >= r.y - slack && y <= r.y + r.h + slack;
}

export const centre = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
