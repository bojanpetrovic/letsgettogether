import { PACKAGES, type PackageKind } from "./engine";

/**
 * A supply package's symbol, drawn about (0, 0) in a box of radius 1
 * (scale the context first). Symbols rather than words, so they read the
 * same from every side of the table.
 */
export function drawGlyph(ctx: CanvasRenderingContext2D, kind: PackageKind, color: string) {
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  switch (kind) {
    case "ammo": // three little missiles
      for (const x of [-0.45, 0, 0.45]) {
        ctx.beginPath();
        ctx.moveTo(x, -0.6);
        ctx.lineTo(x + 0.15, -0.35);
        ctx.lineTo(x + 0.15, 0.45);
        ctx.lineTo(x + 0.25, 0.62);
        ctx.lineTo(x - 0.25, 0.62);
        ctx.lineTo(x - 0.15, 0.45);
        ctx.lineTo(x - 0.15, -0.35);
        ctx.closePath();
        ctx.fill();
      }
      break;
    case "mega": {
      // starburst
      ctx.beginPath();
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2 - Math.PI / 2;
        const r = k % 2 === 0 ? 0.72 : 0.36;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "cluster": // a ring of bomblets
      ctx.beginPath();
      ctx.arc(0, 0, 0.17, 0, Math.PI * 2);
      ctx.fill();
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.15, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case "rapid": // lightning bolt
      ctx.beginPath();
      ctx.moveTo(0.15, -0.7);
      ctx.lineTo(-0.38, 0.08);
      ctx.lineTo(-0.02, 0.08);
      ctx.lineTo(-0.15, 0.7);
      ctx.lineTo(0.38, -0.1);
      ctx.lineTo(0.02, -0.1);
      ctx.closePath();
      ctx.fill();
      break;
    case "shield": // shield crest
      ctx.beginPath();
      ctx.moveTo(0, -0.68);
      ctx.quadraticCurveTo(0.35, -0.5, 0.58, -0.52);
      ctx.quadraticCurveTo(0.6, 0.35, 0, 0.7);
      ctx.quadraticCurveTo(-0.6, 0.35, -0.58, -0.52);
      ctx.quadraticCurveTo(-0.35, -0.5, 0, -0.68);
      ctx.fill();
      break;
    case "repair": // first-aid cross
      ctx.fillRect(-0.18, -0.6, 0.36, 1.2);
      ctx.fillRect(-0.6, -0.18, 1.2, 0.36);
      break;
  }
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
}

/** A round badge with the glyph, as used in menus and the HUD. */
export function drawBadge(ctx: CanvasRenderingContext2D, kind: PackageKind, x: number, y: number, r: number) {
  const { color } = PACKAGES[kind];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r, r);
  ctx.fillStyle = "#151829";
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 0.14;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, 0.92, 0, Math.PI * 2);
  ctx.stroke();
  ctx.scale(0.72, 0.72);
  drawGlyph(ctx, kind, color);
  ctx.restore();
}

/**
 * A supply crate hanging under a parachute (seen from above: the canopy is
 * a striped disc, the crate peeks out from under it).
 */
export function drawPackage(ctx: CanvasRenderingContext2D, kind: PackageKind, x: number, y: number, r: number, t: number) {
  const { color } = PACKAGES[kind];
  ctx.save();
  ctx.translate(x, y);
  // Shadow on the ground, offset as if the sun is up and to the left.
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(r * 0.35, r * 0.45, r * 0.95, r * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();

  // Gentle sway.
  ctx.rotate(Math.sin(t * 1.7) * 0.15);
  // Canopy: alternating panels.
  const panels = 8;
  for (let k = 0; k < panels; k++) {
    const a0 = (k / panels) * Math.PI * 2;
    const a1 = ((k + 1) / panels) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, a0, a1);
    ctx.closePath();
    ctx.fillStyle = k % 2 === 0 ? color : "#f1f1f7";
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = Math.max(1, r * 0.05);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  // Crate in the middle with the symbol on it.
  const c = r * 0.55;
  ctx.fillStyle = "#6b4a2b";
  ctx.fillRect(-c, -c, c * 2, c * 2);
  ctx.strokeStyle = "#3b2715";
  ctx.lineWidth = Math.max(1, r * 0.07);
  ctx.strokeRect(-c, -c, c * 2, c * 2);
  ctx.fillStyle = "#1c1e2c";
  ctx.fillRect(-c * 0.8, -c * 0.8, c * 1.6, c * 1.6);
  ctx.scale(c * 0.85, c * 0.85);
  drawGlyph(ctx, kind, color);
  ctx.restore();

  // Blinking ring so it catches the eye.
  const pulse = 0.5 + 0.5 * Math.sin(t * 6);
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.25 + pulse * 0.35;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r * (1.25 + pulse * 0.15), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
