"use client";

import { useEffect, useRef } from "react";
import { GameShell } from "@/components/GameShell";
import { sfx, type EngineSound } from "@/lib/sound";
import {
  controlsFor,
  createRace,
  DRIVERS,
  resizeRace,
  speedRatio,
  step,
  WHEEL_MAX,
  type RaceConfig,
  type RaceState,
  type Rect,
} from "./engine";
import { drawRace } from "./render";
import { playRaceEvents } from "./sounds";

interface Props {
  config: RaceConfig;
  onChangeSetup: () => void;
  onQuit: () => void;
}

export function Raceway({ config, onChangeSetup, onQuit }: Props) {
  return (
    // Both top corners hold Blue's wheel and pedals, so pause sits top-centre.
    <GameShell onChangeSetup={onChangeSetup} onQuit={onQuit} pauseButton="top-center">
      {({ paused, pause, finish }) => (
        <Race
          config={config}
          paused={paused}
          onPause={pause}
          onFinish={(w) => finish(DRIVERS[w])}
        />
      )}
    </GameShell>
  );
}

type Grip =
  | { kind: "wheel"; player: number; lastX: number }
  | { kind: "lever"; player: number; startY: number; value: number };

/** Swiping this fraction of the lever's height from where you touched = full gas/brake. */
const LEVER_TRAVEL = 0.45;

/** Sideways swipe for full lock, in wheel radii (bigger = gentler steering). */
const STEER_SWIPE = 1.3;

const inRect = (r: Rect, x: number, y: number, pad: number) =>
  x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;

function Race({
  config,
  paused,
  onPause,
  onFinish,
}: {
  config: RaceConfig;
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
    let state: RaceState | null = null;
    let dpr = 1;
    let raf = 0;
    let last = performance.now();
    let reported = false;
    const grips = new Map<number, Grip>();
    const engines: (EngineSound | null)[] = [null, null];

    const fit = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      if (!state) {
        state = createRace(config, rect.width, rect.height);
        if (process.env.NODE_ENV === "development") {
          (window as unknown as { __racing: RaceState }).__racing = state;
        }
      } else resizeRace(state, rect.width, rect.height);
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
      sfx.unlock();
      if (!state || pausedRef.current) return;
      const { x, y } = point(e);
      for (const player of [0, 1]) {
        const c = controlsFor(state, player);
        // Item button first: it sits between the wheel and the lever.
        if (state.config.items && Math.hypot(x - c.item.x, y - c.item.y) <= c.item.r * 1.25) {
          state.controls[player].useItem = true;
          return;
        }
        if (Math.hypot(x - c.wheel.x, y - c.wheel.y) <= c.wheel.r * 1.3) {
          grips.set(e.pointerId, { kind: "wheel", player, lastX: x });
          return;
        }
        // The lever: wherever the finger lands is neutral.
        if (inRect(c.lever, x, y, state.w * 0.03)) {
          grips.set(e.pointerId, { kind: "lever", player, startY: y, value: 0 });
          return;
        }
      }
    };
    const onMove = (e: PointerEvent) => {
      const g = grips.get(e.pointerId);
      if (!g || !state) return;
      const { x, y } = point(e);
      if (g.kind === "lever") {
        // Swipe up (towards the track) for gas, down for brake/reverse.
        // The finger may leave the lever; it just saturates.
        const travel = controlsFor(state, g.player).lever.h * LEVER_TRAVEL;
        const up = (g.startY - y) * (g.player === 0 ? 1 : -1);
        g.value = Math.max(-1, Math.min(1, up / travel));
        return;
      }
      // Steering: swipe left/right. Sliding STEER_SWIPE wheel-radii sideways
      // is full lock; Blue sits upside down, so their right is screen left.
      const r = controlsFor(state, g.player).wheel.r;
      const dx = (x - g.lastX) * (g.player === 0 ? 1 : -1);
      g.lastX = x;
      const ctl = state.controls[g.player];
      ctl.wheel = Math.max(-WHEEL_MAX, Math.min(WHEEL_MAX, ctl.wheel + (dx / (r * STEER_SWIPE)) * WHEEL_MAX));
    };
    const onUp = (e: PointerEvent) => {
      grips.delete(e.pointerId);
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

    const syncControls = (s: RaceState) => {
      for (const player of [0, 1]) {
        const ctl = s.controls[player];
        ctl.wheelHeld = false;
        ctl.pedal = 0; // let go of the lever and it springs back to neutral
      }
      for (const g of grips.values()) {
        const ctl = s.controls[g.player];
        if (g.kind === "wheel") ctl.wheelHeld = true;
        else ctl.pedal = g.value;
      }
    };

    const updateEngines = (s: RaceState) => {
      for (const i of [0, 1]) {
        engines[i] ??= sfx.engine(i === 0 ? 1 : 1.12);
        const eng = engines[i];
        if (!eng) continue;
        if (pausedRef.current) eng.silence();
        const gas = Math.max(0, s.controls[i].pedal);
        if (s.phase === "countdown") eng.set(gas * 0.45, gas > 0);
        else eng.set(s.cars[i].finished ? 0 : speedRatio(s, s.cars[i]), gas > 0);
      }
    };

    const frame = (now: number) => {
      // Schedule the next frame first, so one bad frame can never freeze the game.
      raf = requestAnimationFrame(frame);
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      if (!state) return;
      if (!pausedRef.current) {
        syncControls(state);
        step(state, dt);
        try {
          playRaceEvents(state.events);
        } catch (err) {
          console.error("Sound failed", err);
        }
        state.events.length = 0;
      }
      try {
        updateEngines(state);
      } catch (err) {
        console.error("Engine sound failed", err);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawRace(ctx, state, now);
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
      for (const eng of engines) eng?.stop();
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
