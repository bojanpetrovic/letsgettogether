"use client";

import { useEffect, useRef } from "react";
import { drawPowerUpToken, POWERUPS, type PowerUpKind } from "./powerups";

/** The in-game power-up token, drawn at icon size for menus and legends. */
export function PowerUpIcon({ kind, size }: { kind: PowerUpKind; size: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    drawPowerUpToken(ctx, kind, size / 2, size / 2, size / 2 - 1, false);
  }, [kind, size]);

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={POWERUPS[kind].label}
      style={{ width: size, height: size }}
      className="shrink-0"
    />
  );
}
