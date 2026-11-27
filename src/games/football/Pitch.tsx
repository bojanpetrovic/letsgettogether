"use client";

import { useEffect, useRef } from "react";
import { GameShell } from "@/components/GameShell";
import { sfx } from "@/lib/sound";
import {
  createMatch,
  resizeMatch,
  touchDown,
  touchMove,
  touchUp,
  step,
  TEAMS,
  type MatchConfig,
  type MatchState,
} from "./engine";
import { drawMatch } from "./render";
import { playMatchEvents } from "./sounds";

interface Props {
  config: MatchConfig;
  onChangeSetup: () => void;
  onQuit: () => void;
}

export function Pitch({ config, onChangeSetup, onQuit }: Props) {
  return (
    <GameShell onChangeSetup={onChangeSetup} onQuit={onQuit} pauseButton="middle-left">
      {({ paused, pause, finish }) => (
        <Match
          config={config}
          paused={paused}
          onPause={pause}
          onWin={(w) => finish(TEAMS[w])}
        />
      )}
    </GameShell>
  );
}

function Match({
  config,
  paused,
  onPause,
  onWin,
}: {
  config: MatchConfig;
  paused: boolean;
  onPause: () => void;
  onWin: (winner: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  const callbacks = useRef({ onPause, onWin });

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  useEffect(() => {
    callbacks.current = { onPause, onWin };
  }, [onPause, onWin]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let state: MatchState | null = null;
    let dpr = 1;
    let raf = 0;
    let last = performance.now();
    let reported = false;

    const fit = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      if (!state) {
        state = createMatch(config, rect.width, rect.height);
        if (process.env.NODE_ENV === "development") {
          (window as unknown as { __football: MatchState }).__football = state;
        }
      } else resizeMatch(state, rect.width, rect.height);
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
      touchDown(state, e.pointerId, x, y);
    };
    const onMove = (e: PointerEvent) => {
      if (!state) return;
      // Use every intermediate sample the browser collected this frame.
      const samples = e.getCoalescedEvents?.() ?? [];
      const last = samples.length ? samples[samples.length - 1] : e;
      const { x, y } = point(last);
      touchMove(state, e.pointerId, x, y);
    };
    const onUp = (e: PointerEvent) => {
      if (state) touchUp(state, e.pointerId);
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

    const frame = (now: number) => {
      // Schedule the next frame first, so one bad frame can never freeze the game.
      raf = requestAnimationFrame(frame);
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      if (state) {
        if (!pausedRef.current) {
          step(state, dt);
          if (state.events.some((e) => e.type === "goal")) navigator.vibrate?.(80);
          try {
            playMatchEvents(state.events);
          } catch (err) {
            // Sound is a nice-to-have: never let it stop the game.
            console.error("Sound failed", err);
          }
          state.events.length = 0;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawMatch(ctx, state, now);
        if (state.phase === "over" && !reported && state.winner !== null) {
          reported = true;
          const w = state.winner;
          setTimeout(() => callbacks.current.onWin(w), 1800);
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
