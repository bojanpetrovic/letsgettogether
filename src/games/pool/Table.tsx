"use client";

import { useEffect, useRef } from "react";
import { GameShell } from "@/components/GameShell";
import {
  createPool,
  cueBall,
  placeCue,
  PLAYERS,
  R,
  resizePool,
  shoot,
  step,
  toTable,
  view,
  type PoolConfig,
  type PoolState,
} from "./engine";
import { drawPool } from "./render";
import { playPoolEvents } from "./sounds";

interface Props {
  config: PoolConfig;
  onChangeSetup: () => void;
  onQuit: () => void;
}

export function Table({ config, onChangeSetup, onQuit }: Props) {
  return (
    <GameShell onChangeSetup={onChangeSetup} onQuit={onQuit} pauseButton="top-center">
      {({ paused, pause, finish }) => (
        <Game config={config} paused={paused} onPause={pause} onFinish={(w) => finish(PLAYERS[w])} />
      )}
    </GameShell>
  );
}

/**
 * Fingers on the table:
 * - bridge: the first finger down. The cue lines up from it through the cue
 *   ball, like a cue resting on your bridge hand. Move it to aim.
 * - stroke: a second finger. Sideways movement fine-tunes the aim; pull it
 *   back to draw the cue, then swipe forward through the ball to shoot.
 *   The faster the swipe, the harder the shot.
 * - cue: with ball in hand, a finger on the cue ball drags it into place.
 */
type Role = "bridge" | "stroke" | "cue" | "done";

interface Finger {
  role: Role;
  x: number;
  y: number;
  /** Stroke: where it started, and recent positions along the cue (px). */
  sx: number;
  sy: number;
  samples: { t: number; along: number }[];
}

/** Sideways stroke movement → aim tweak (radians per px). */
const FINE_PER_PX = 0.0012;
/** How far forward past the start the stroke must come to strike (px). */
const STRIKE_PX = 6;
/** Swipe speed (px/s) for a full-power shot. */
const FULL_SWIPE = 2600;

function Game({
  config,
  paused,
  onPause,
  onFinish,
}: {
  config: PoolConfig;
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
    let state: PoolState | null = null;
    let dpr = 1;
    let raf = 0;
    let last = performance.now();
    let reported = false;
    const fingers = new Map<number, Finger>();

    const fit = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      if (!state) {
        state = createPool(config, rect.width, rect.height);
        if (process.env.NODE_ENV === "development") {
          (window as unknown as { __pool: PoolState }).__pool = state;
        }
      } else resizePool(state, rect.width, rect.height);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);

    const point = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const has = (role: Role) => [...fingers.values()].some((f) => f.role === role);

    /** Aim along bridge → cue ball. */
    const aimFromBridge = (s: PoolState, bx: number, by: number) => {
      const c = cueBall(s);
      if (Math.hypot(c.x - bx, c.y - by) < R * 1.5) return;
      s.aim.angle = Math.atan2(c.y - by, c.x - bx);
    };

    const onDown = (e: PointerEvent) => {
      e.preventDefault();
      if (!state || pausedRef.current || state.phase !== "aim") return;
      const s = state;
      const { x, y } = point(e);
      const t = toTable(s, x, y);
      const f: Finger = { role: "done", x, y, sx: x, sy: y, samples: [] };
      const c = cueBall(s);
      if (s.ballInHand && !has("bridge") && !has("stroke") && Math.hypot(t.x - c.x, t.y - c.y) < R * 3.2) {
        f.role = "cue";
      } else if (!has("bridge") && !has("stroke")) {
        f.role = "bridge";
        s.aim.bridge = t;
        s.aim.fine = 0;
        s.aim.set = true;
        aimFromBridge(s, t.x, t.y);
      } else if (!has("stroke") && s.aim.set) {
        f.role = "stroke";
        s.aim.stroking = true;
        f.samples.push({ t: performance.now(), along: 0 });
      }
      fingers.set(e.pointerId, f);
    };

    const onMove = (e: PointerEvent) => {
      const f = fingers.get(e.pointerId);
      if (!f || !state || state.phase !== "aim") return;
      const s = state;
      const { x, y } = point(e);
      const t = toTable(s, x, y);
      if (f.role === "cue") {
        placeCue(s, t.x, t.y);
      } else if (f.role === "bridge") {
        s.aim.bridge = t;
        aimFromBridge(s, t.x, t.y);
      } else if (f.role === "stroke") {
        const a = s.aim.angle + s.aim.fine;
        const dx = Math.cos(a);
        const dy = Math.sin(a);
        // Sideways nudges fine-tune the aim (from the previous position).
        const mx = x - f.x;
        const my = y - f.y;
        s.aim.fine += (mx * -dy + my * dx) * FINE_PER_PX;
        // Along the cue: positive = drawn back.
        const along = -((x - f.sx) * dx + (y - f.sy) * dy);
        s.aim.pull = Math.min(0.3, Math.max(0, along) / view(s).k);
        const now = performance.now();
        f.samples.push({ t: now, along });
        while (f.samples.length > 2 && now - f.samples[0].t > 90) f.samples.shift();
        if (along < -STRIKE_PX) {
          // Through the ball: the shot's power is the swipe's forward speed.
          const first = f.samples[0];
          const dt = Math.max(8, now - first.t) / 1000;
          const speed = Math.max(0, (first.along - along) / dt);
          shoot(s, speed / FULL_SWIPE);
          f.role = "done";
          s.aim.bridge = null;
        }
      }
      f.x = x;
      f.y = y;
    };

    const onUp = (e: PointerEvent) => {
      const f = fingers.get(e.pointerId);
      fingers.delete(e.pointerId);
      if (!f || !state) return;
      if (f.role === "stroke") {
        state.aim.pull = 0;
        state.aim.stroking = false;
      } else if (f.role === "bridge") {
        state.aim.bridge = null; // the aim stays where it was
      }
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

    const frame = (now: number) => {
      // Schedule the next frame first, so one bad frame can never freeze the game.
      raf = requestAnimationFrame(frame);
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      if (!state) return;
      if (!pausedRef.current) {
        const before = state.phase;
        step(state, dt);
        // A new turn starts with fresh fingers.
        if (before !== "aim" && state.phase === "aim") fingers.clear();
        try {
          playPoolEvents(state.events);
        } catch (err) {
          console.error("Sound failed", err);
        }
        state.events.length = 0;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawPool(ctx, state, now);
      if (state.phase === "over" && !reported && state.winner !== null) {
        reported = true;
        const w = state.winner;
        setTimeout(() => callbacks.current.onFinish(w), 2200);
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
