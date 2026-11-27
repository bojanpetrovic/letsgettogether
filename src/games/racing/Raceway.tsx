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
  | { kind: "pedal"; player: number; pedal: "gas" | "brake" | null; amount: number };

/** Pedal position (0 = bottom, 1 = top) → throttle; the ends saturate. */
const throttleAt = (up: number) => Math.max(0.2, Math.min(1, (up - 0.05) / 0.8));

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

    /**
     * Which pedal (if any) of this player is under the point, and for gas how
     * far it is pushed: the further up the pedal (towards the track), the more
     * throttle. Swipe up and down to set it.
     */
    const pedalAt = (s: RaceState, player: number, x: number, y: number) => {
      const c = controlsFor(s, player);
      const pad = s.w * 0.02;
      if (inRect(c.brake, x, y, pad)) return { pedal: "brake" as const, amount: 1 };
      // Generous vertically, so overshooting the ends keeps min/full throttle.
      if (x >= c.gas.x - pad && x <= c.gas.x + c.gas.w + pad) {
        const g = c.gas;
        if (y >= g.y - g.h * 0.6 && y <= g.y + g.h * 1.6) {
          const up = player === 0 ? (g.y + g.h - y) / g.h : (y - g.y) / g.h;
          return { pedal: "gas" as const, amount: throttleAt(up) };
        }
      }
      return { pedal: null, amount: 0 };
    };

    const onDown = (e: PointerEvent) => {
      e.preventDefault();
      sfx.unlock();
      if (!state || pausedRef.current) return;
      const { x, y } = point(e);
      for (const player of [0, 1]) {
        const c = controlsFor(state, player);
        if (Math.hypot(x - c.wheel.x, y - c.wheel.y) <= c.wheel.r * 1.3) {
          grips.set(e.pointerId, { kind: "wheel", player, lastX: x });
          return;
        }
        const hit = pedalAt(state, player, x, y);
        if (hit.pedal) {
          grips.set(e.pointerId, { kind: "pedal", player, ...hit });
          return;
        }
      }
    };
    const onMove = (e: PointerEvent) => {
      const g = grips.get(e.pointerId);
      if (!g || !state) return;
      const { x, y } = point(e);
      if (g.kind === "pedal") {
        // Slide between gas and brake without lifting.
        Object.assign(g, pedalAt(state, g.player, x, y));
        return;
      }
      // Steering: swipe left/right. Sliding one wheel-radius sideways is
      // full lock; Blue sits upside down, so their right is screen left.
      const r = controlsFor(state, g.player).wheel.r;
      const dx = (x - g.lastX) * (g.player === 0 ? 1 : -1);
      g.lastX = x;
      const ctl = state.controls[g.player];
      ctl.wheel = Math.max(-WHEEL_MAX, Math.min(WHEEL_MAX, ctl.wheel + (dx / r) * WHEEL_MAX));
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
        ctl.gas = 0;
        ctl.brake = false;
      }
      for (const g of grips.values()) {
        const ctl = s.controls[g.player];
        if (g.kind === "wheel") ctl.wheelHeld = true;
        else if (g.pedal === "gas") ctl.gas = Math.max(ctl.gas, g.amount);
        else if (g.pedal === "brake") ctl.brake = true;
      }
    };

    const updateEngines = (s: RaceState) => {
      for (const i of [0, 1]) {
        engines[i] ??= sfx.engine(i === 0 ? 1 : 1.12);
        const eng = engines[i];
        if (!eng) continue;
        if (pausedRef.current) eng.silence();
        const gas = s.controls[i].gas;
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
