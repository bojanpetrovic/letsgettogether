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

/** A finger currently holding a Guard button. */
interface GuardFinger {
  fighter: number;
  hand: HandIndex;
  x: number;
  y: number;
}

/** How far a held finger may be from its (wobbling) Guard button before slipping off. */
const GRIP = 1.35;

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
    const guards = new Map<number, GuardFinger>();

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
      else guards.set(e.pointerId, { fighter, hand: button.hand, x, y });
    };
    const onMove = (e: PointerEvent) => {
      const g = guards.get(e.pointerId);
      if (!g) return;
      const { x, y } = point(e);
      g.x = x;
      g.y = y;
    };
    const onUp = (e: PointerEvent) => {
      guards.delete(e.pointerId);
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
     * A guard is up while a finger stays on its Guard button. Wobbling buttons
     * can slide out from under the finger, which drops the guard.
     */
    const syncGuards = (s: FightState) => {
      const want = [
        [false, false],
        [false, false],
      ];
      for (const [id, g] of guards) {
        const b = buttonsFor(s, g.fighter).find(
          (b) => b.kind === "guard" && b.hand === g.hand,
        )!;
        if (Math.hypot(b.x - g.x, b.y - g.y) > b.r * GRIP) {
          guards.delete(id); // slipped off: must press again
          continue;
        }
        want[g.fighter][g.hand] = true;
      }
      for (const i of [0, 1])
        for (const h of [0, 1] as HandIndex[]) setGuard(s, i, h, want[i][h]);
    };

    const frame = (now: number) => {
      // Schedule the next frame first, so one bad frame can never freeze the game.
      raf = requestAnimationFrame(frame);
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      if (state) {
        if (!pausedRef.current) {
          syncGuards(state);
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
