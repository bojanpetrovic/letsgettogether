"use client";

import { useEffect, useRef } from "react";
import { GameShell } from "@/components/GameShell";
import {
  buttonAt,
  buttonsFor,
  createFight,
  FIGHTER_STYLES,
  punch,
  resizeFight,
  setGuard,
  step,
  type FightConfig,
  type ButtonKind,
  type FightState,
  type HandIndex,
} from "./engine";
import { drawFight } from "./render";
import { playFightEvents } from "./sounds";
import { sfx } from "@/lib/sound";

interface Props {
  config: FightConfig;
  onChangeSetup: () => void;
  onQuit: () => void;
}

export function Ring({ config, onChangeSetup, onQuit }: Props) {
  return (
    // Pause sits on the ring's left edge, away from both players' buttons.
    <GameShell onChangeSetup={onChangeSetup} onQuit={onQuit} pauseButton="middle-left">
      {({ paused, pause, finish }) => (
        <Fight
          config={config}
          paused={paused}
          onPause={pause}
          onKO={(w) => finish(FIGHTER_STYLES[w])}
        />
      )}
    </GameShell>
  );
}

/**
 * A finger held on a button. Guard stays up while it's held; and whichever
 * button it's on, leaning it off-centre steps the boxer that way.
 */
interface Finger {
  fighter: number;
  hand: HandIndex;
  kind: ButtonKind;
  x: number;
  y: number;
  /** Where on the button it first touched: leaning is measured from there. */
  ox: number;
  oy: number;
}

/** How far a held finger may be from its (wobbling) Guard button before slipping off. */
const GRIP = 1.6;
/** Leaning: ignored within this much of the centre, full speed from FULL_LEAN out (× radius). */
const LEAN_DEADZONE = 0.25;
const FULL_LEAN = 0.9;
/** A finger that wanders this far from its button stops counting. */
const LEAN_LOST = 2.6;

function Fight({
  config,
  paused,
  onPause,
  onKO,
}: {
  config: FightConfig;
  paused: boolean;
  onPause: () => void;
  onKO: (winner: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  const callbacks = useRef({ onPause, onKO });

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  useEffect(() => {
    callbacks.current = { onPause, onKO };
  }, [onPause, onKO]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let state: FightState | null = null;
    let dpr = 1;
    let raf = 0;
    let last = performance.now();
    let reported = false;
    let lastLanded = 0;
    const fingers = new Map<number, Finger>();

    const fit = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      if (!state) {
        state = createFight(config, rect.width, rect.height);
        if (process.env.NODE_ENV === "development") {
          (window as unknown as { __boxing: FightState }).__boxing = state;
        }
      } else resizeFight(state, rect.width, rect.height);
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
      const hit = buttonAt(state, x, y);
      if (!hit) return;
      const { fighter, button } = hit;
      if (button.kind === "punch") punch(state, fighter, button.hand);
      fingers.set(e.pointerId, {
        fighter,
        hand: button.hand,
        kind: button.kind,
        x,
        y,
        ox: x - button.x,
        oy: y - button.y,
      });
    };
    const onMove = (e: PointerEvent) => {
      const g = fingers.get(e.pointerId);
      if (!g) return;
      const { x, y } = point(e);
      g.x = x;
      g.y = y;
    };
    const onUp = (e: PointerEvent) => {
      fingers.delete(e.pointerId);
    };
    const block = (e: Event) => e.preventDefault();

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

    /**
     * A guard is up while a finger stays on its Guard button (wobbling buttons
     * can slide out from under the finger, which drops the guard). Every held
     * finger also leans: its offset from its button's centre steps the boxer.
     */
    const syncFingers = (s: FightState) => {
      const want = [
        [false, false],
        [false, false],
      ];
      const lean = [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
      ];
      for (const [id, g] of fingers) {
        const b = buttonsFor(s, g.fighter).find((b) => b.kind === g.kind && b.hand === g.hand)!;
        const off = Math.hypot(g.x - b.x, g.y - b.y);
        if (g.kind === "guard" && off > b.r * GRIP) {
          fingers.delete(id); // slipped off: must press again
          continue;
        }
        if (off > b.r * LEAN_LOST) {
          fingers.delete(id);
          continue;
        }
        if (g.kind === "guard") want[g.fighter][g.hand] = true;
        // Lean = how far the finger has slid since it touched down.
        const dx = g.x - b.x - g.ox;
        const dy = g.y - b.y - g.oy;
        const d = Math.hypot(dx, dy);
        if (d > b.r * LEAN_DEADZONE) {
          const k = Math.min(1, (d - b.r * LEAN_DEADZONE) / (b.r * (FULL_LEAN - LEAN_DEADZONE)));
          lean[g.fighter].x += (dx / d) * k;
          lean[g.fighter].y += (dy / d) * k;
        }
      }
      for (const i of [0, 1]) {
        for (const h of [0, 1] as HandIndex[]) setGuard(s, i, h, want[i][h]);
        // Two thumbs leaning the same way don't go faster than one.
        const m = Math.hypot(lean[i].x, lean[i].y);
        s.move[i] = m > 1 ? { x: lean[i].x / m, y: lean[i].y / m } : lean[i];
      }
    };

    const frame = (now: number) => {
      // Schedule the next frame first, so one bad frame can never freeze the game.
      raf = requestAnimationFrame(frame);
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      if (state) {
        if (!pausedRef.current) {
          syncFingers(state);
          step(state, dt);
          try {
            playFightEvents(state.events);
          } catch (err) {
            // Sound is a nice-to-have: never let it stop the game.
            console.error("Sound failed", err);
          }
          state.events.length = 0;
          const landed = state.fighters[0].landed + state.fighters[1].landed;
          if (landed > lastLanded) navigator.vibrate?.(25);
          lastLanded = landed;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawFight(ctx, state, now);
        if (state.phase === "over" && !reported && state.winner !== null) {
          reported = true;
          // Let the K.O. land on screen before the winner overlay.
          const w = state.winner;
          setTimeout(() => callbacks.current.onKO(w), 1100);
        }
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
