"use client";

import { useEffect, useRef } from "react";
import { GameShell } from "@/components/GameShell";
import {
  createFoos,
  FIELD_L,
  forward,
  holdRod,
  resizeFoos,
  setRod,
  step,
  turnRod,
  TEAMS,
  view,
  type FoosConfig,
  type FoosState,
} from "./engine";
import { drawFoos } from "./render";
import { playFoosEvents } from "./sounds";

interface Props {
  config: FoosConfig;
  onChangeSetup: () => void;
  onQuit: () => void;
}

export function FoosTable({ config, onChangeSetup, onQuit }: Props) {
  return (
    // The pause button sits in the middle of the top score strip, away from the rods.
    <GameShell onChangeSetup={onChangeSetup} onQuit={onQuit} pauseButton="top-center">
      {({ paused, pause, finish }) => (
        <Game config={config} paused={paused} onPause={pause} onFinish={(w) => finish(TEAMS[w])} />
      )}
    </GameShell>
  );
}

/**
 * A finger holding a rod. Sideways movement slides it; movement towards or
 * away from the opponent rolls it (like rolling the handle in your palm), by
 * exactly as much as the finger moves. Let go and it spins on by itself.
 */
interface Grip {
  rod: number;
  startX: number;
  startOffset: number;
  x: number;
  y: number;
}

/** Finger travel (px) that rolls a rod one radian. */
const PX_PER_RADIAN = 38;

function Game({
  config,
  paused,
  onPause,
  onFinish,
}: {
  config: FoosConfig;
  paused: boolean;
  onPause: () => void;
  onFinish: (winner: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  const callbacks = useRef({ onPause, onFinish });

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  useEffect(() => {
    callbacks.current = { onPause, onFinish };
  }, [onPause, onFinish]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let state: FoosState | null = null;
    let dpr = 1;
    let raf = 0;
    let last = performance.now();
    let reported = false;
    const grips = new Map<number, Grip>();

    const fit = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      if (!state) {
        state = createFoos(config, rect.width, rect.height);
        if (process.env.NODE_ENV === "development") {
          (window as unknown as { __foosball: FoosState }).__foosball = state;
        }
      } else resizeFoos(state, rect.width, rect.height);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);

    const point = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const onDown = (e: PointerEvent) => {
      e.preventDefault();
      if (!state || pausedRef.current) return;
      const s = state;
      const { x, y } = point(e);
      const v = view(s);
      // Red's handles stick out on the right, Blue's on the left: a finger
      // out there only takes that player's rods. Over the table, any rod.
      const only = x > v.ox + v.k ? 0 : x < v.ox ? 1 : null;
      let rod = -1;
      let best = ((FIELD_L / s.rods.length) * v.k) * 0.6;
      s.rods.forEach((r, i) => {
        if (only !== null && r.team !== only) return;
        const d = Math.abs(v.oy + r.y * v.k - y);
        if (d < best) {
          best = d;
          rod = i;
        }
      });
      if (rod < 0) return;
      for (const g of grips.values()) if (g.rod === rod) return; // someone has it
      holdRod(s, rod, true);
      grips.set(e.pointerId, { rod, startX: x, startOffset: s.rods[rod].target, x, y });
    };

    const onMove = (e: PointerEvent) => {
      const g = grips.get(e.pointerId);
      if (!g || !state) return;
      const s = state;
      const { x, y } = point(e);
      // Slide: the rod moves exactly with the finger.
      setRod(s, g.rod, g.startOffset + (x - g.startX) / view(s).k);
      // Roll, like a real handle in your palm: your finger turns the top of
      // the rod, so the feet at the bottom swing the opposite way. Pull the
      // finger back towards you to kick forwards.
      const fwd = forward(s.rods[g.rod].team);
      turnRod(s, g.rod, -((y - g.y) * fwd) / PX_PER_RADIAN);
      g.x = x;
      g.y = y;
    };

    const onUp = (e: PointerEvent) => {
      const g = grips.get(e.pointerId);
      grips.delete(e.pointerId);
      if (!g || !state) return;
      holdRod(state, g.rod, false); // spins on with whatever spin it has
    };
    const block = (ev: Event) => ev.preventDefault();

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("touchstart", block, { passive: false });
    canvas.addEventListener("contextmenu", block);

    const onHidden = () => {
      if (document.visibilityState === "hidden") callbacks.current.onPause();
    };
    document.addEventListener("visibilitychange", onHidden);

    /** Which rods have a finger on them (for the highlight). */
    const held = () => {
      const out = new Set<number>();
      for (const g of grips.values()) out.add(g.rod);
      return out;
    };

    const frame = (now: number) => {
      // Schedule the next frame first, so one bad frame can never freeze the game.
      raf = requestAnimationFrame(frame);
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      if (!state) return;
      if (!pausedRef.current) {
        step(state, dt);
        try {
          playFoosEvents(state.events);
        } catch (err) {
          console.error("Sound failed", err);
        }
        state.events.length = 0;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawFoos(ctx, state, held(), now);
      if (state.phase === "over" && !reported && state.winner !== null) {
        reported = true;
        const w = state.winner;
        setTimeout(() => callbacks.current.onFinish(w), 1800);
      }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("touchstart", block);
      canvas.removeEventListener("contextmenu", block);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, [config]);

  return <canvas ref={canvasRef} />;
}
