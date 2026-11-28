"use client";

import { useEffect, useRef } from "react";
import { PACKAGES, type PackageKind } from "./engine";
import { drawBadge } from "./icons";

/** A package's badge, drawn at icon size for the setup screen. */
export function PackageIcon({ kind, size }: { kind: PackageKind; size: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    drawBadge(ctx, kind, size / 2, size / 2, size / 2 - 1);
  }, [kind, size]);

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={PACKAGES[kind].label}
      style={{ width: size, height: size }}
      className="shrink-0"
    />
  );
}
