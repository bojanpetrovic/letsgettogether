/**
 * Power-up catalogue for Paddle Battle: what each one does (data only — the
 * effects are applied in engine.ts) and how its icon is drawn.
 */

export type PowerUpKind = "grow" | "shrink" | "ice" | "shield" | "multi" | "life";

export interface PowerUpInfo {
  label: string;
  /** One line for the setup screen legend. */
  description: string;
  color: string;
  /** Relative spawn chance. */
  weight: number;
}

export const POWERUPS: Record<PowerUpKind, PowerUpInfo> = {
  grow: {
    label: "Big paddle",
    description: "Your paddle grows",
    color: "#b48cff",
    weight: 3,
  },
  shrink: {
    label: "Shrink ray",
    description: "Everyone else's paddle shrinks",
    color: "#ff9f43",
    weight: 3,
  },
  ice: {
    label: "Deep freeze",
    description: "Everyone else's paddle goes slow",
    color: "#c4f4ff",
    weight: 2,
  },
  shield: {
    label: "Shield",
    description: "Blocks one miss",
    color: "#6f9bff",
    weight: 2,
  },
  multi: {
    label: "Multi-ball",
    description: "Two extra balls",
    color: "#ffffff",
    weight: 2,
  },
  life: {
    label: "Extra life",
    description: "+1 life",
    color: "#ff4d4d",
    weight: 1,
  },
};

export const POWERUP_KINDS = Object.keys(POWERUPS) as PowerUpKind[];

/** Effect durations in seconds. */
export const DURATION = {
  grow: 10,
  shrink: 8,
  ice: 6,
  /** A shield lasts until it saves you, or this long. */
  shield: 15,
};

export function randomPowerUp(): PowerUpKind {
  const total = POWERUP_KINDS.reduce((n, k) => n + POWERUPS[k].weight, 0);
  let roll = Math.random() * total;
  for (const k of POWERUP_KINDS) {
    roll -= POWERUPS[k].weight;
    if (roll <= 0) return k;
  }
  return "grow";
}

/**
 * Draw a power-up token: dark disc, coloured ring, coloured glyph.
 * Works on any 2D context (game canvas or a small legend icon).
 */
export function drawPowerUpToken(
  ctx: CanvasRenderingContext2D,
  kind: PowerUpKind,
  x: number,
  y: number,
  r: number,
  glow = true,
) {
  const { color } = POWERUPS[kind];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r, r);

  if (glow) {
    ctx.shadowColor = color;
    ctx.shadowBlur = r * 0.6;
  }
  ctx.fillStyle = "#1a1a33";
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.14;
  ctx.beginPath();
  ctx.arc(0, 0, 0.92, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 0.15;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  glyph(ctx, kind);
  ctx.restore();
}

function glyph(ctx: CanvasRenderingContext2D, kind: PowerUpKind) {
  const line = (pts: [number, number][]) => {
    ctx.beginPath();
    ctx.moveTo(...pts[0]);
    for (const p of pts.slice(1)) ctx.lineTo(...p);
    ctx.stroke();
  };
  switch (kind) {
    case "grow": // ←→ arrows pointing out
      line([[-0.55, 0], [0.55, 0]]);
      line([[-0.3, -0.25], [-0.55, 0], [-0.3, 0.25]]);
      line([[0.3, -0.25], [0.55, 0], [0.3, 0.25]]);
      break;
    case "shrink": // →← arrows pointing in
      line([[-0.6, 0], [-0.1, 0]]);
      line([[-0.32, -0.22], [-0.1, 0], [-0.32, 0.22]]);
      line([[0.6, 0], [0.1, 0]]);
      line([[0.32, -0.22], [0.1, 0], [0.32, 0.22]]);
      break;
    case "ice": // snowflake
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3 + Math.PI / 2;
        const dx = Math.cos(a) * 0.55;
        const dy = Math.sin(a) * 0.55;
        line([[-dx, -dy], [dx, dy]]);
      }
      break;
    case "shield":
      ctx.beginPath();
      ctx.moveTo(0, -0.55);
      ctx.lineTo(0.45, -0.38);
      ctx.lineTo(0.42, 0.05);
      ctx.quadraticCurveTo(0.35, 0.42, 0, 0.6);
      ctx.quadraticCurveTo(-0.35, 0.42, -0.42, 0.05);
      ctx.lineTo(-0.45, -0.38);
      ctx.closePath();
      ctx.fill();
      break;
    case "multi": // three balls
      for (const [px, py] of [
        [0, -0.3],
        [-0.3, 0.22],
        [0.3, 0.22],
      ]) {
        ctx.beginPath();
        ctx.arc(px, py, 0.18, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case "life": // heart
      ctx.beginPath();
      ctx.moveTo(0, 0.5);
      ctx.bezierCurveTo(-0.75, 0.0, -0.45, -0.6, 0, -0.22);
      ctx.bezierCurveTo(0.45, -0.6, 0.75, 0.0, 0, 0.5);
      ctx.closePath();
      ctx.fill();
      break;
  }
}
