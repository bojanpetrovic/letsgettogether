"use client";

import { useEffect, useRef } from "react";
import { GameShell } from "@/components/GameShell";
import {
  arenaFor,
  createGame,
  playerAt,
  resizeGame,
  steer,
  step,
  type GameConfig,
  type GameState,
  PLAYER_STYLES,
  type Rect,
} from "./engine";
import { drawFrame } from "./render";
import { playPaddleEvents } from "./sounds";
import { sfx } from "@/lib/sound";

interface Props {
  config: GameConfig;
  onChangeSetup: () => void;
  onQuit: () => void;
}

export function Arena({ config, onChangeSetup, onQuit }: Props) {
  return (
    <GameShell onChangeSetup={onChangeSetup} onQuit={onQuit}>
      {({ paused, pause, finish }) => (
        <Playfield
          config={config}
          paused={paused}
          onPause={pause}
          onGameOver={(w) => finish(PLAYER_STYLES[w])}
        />
      )}
    </GameShell>
  );
}

/* ------------------------------------------------------------------ */

interface PlayfieldProps {
  config: GameConfig;
  paused: boolean;
  onPause: () => void;
  onGameOver: (winner: number) => void;
}

function Playfield({ config, paused, onPause, onGameOver }: PlayfieldProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  const callbacks = useRef({ onPause, onGameOver });

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  useEffect(() => {
    callbacks.current = { onPause, onGameOver };
  }, [onPause, onGameOver]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let state: GameState | null = null;
    let view: Rect = { x: 0, y: 0, w: 0, h: 0 };
    let dpr = 1;
    let raf = 0;
    let last = performance.now();
    let reported = false;
    /** Which player each finger (pointerId) is steering. */
    const fingers = new Map<number, number>();

    const fit = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      view = arenaFor(config.players, rect.width, rect.height);
      if (!state) {
        state = createGame(config, view.w, view.h);
        // Dev only: lets you poke the live game from the browser console.
        if (process.env.NODE_ENV === "development") {
          (window as unknown as { __paddleBattle: GameState }).__paddleBattle =
            state;
        }
      } else resizeGame(state, view.w, view.h);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);

    const local = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      // Engine works in arena coordinates.
      return {
        x: e.clientX - rect.left - view.x,
        y: e.clientY - rect.top - view.y,
      };
    };
    const onDown = (e: PointerEvent) => {
      e.preventDefault();
      sfx.unlock();
      if (!state || pausedRef.current) return;
      const { x, y } = local(e);
      const who = playerAt(state, x, y);
      if (who === null) return;
      fingers.set(e.pointerId, who);
      steer(state, who, x, y);
    };
    const onMove = (e: PointerEvent) => {
      const who = fingers.get(e.pointerId);
      if (who === undefined || !state || pausedRef.current) return;
      const { x, y } = local(e);
      steer(state, who, x, y);
    };
    const onUp = (e: PointerEvent) => {
      fingers.delete(e.pointerId);
    };
    // Belt and braces against iOS gestures (magnifier, double-tap zoom).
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
          try {
            playPaddleEvents(state.events);
          } catch (err) {
            // Sound is a nice-to-have: never let it stop the game.
            console.error("Sound failed", err);
          }
          state.events.length = 0;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawFrame(ctx, state, view, canvas.width / dpr, canvas.height / dpr, now);
        if (state.phase === "over" && !reported && state.winner !== null) {
          reported = true;
          callbacks.current.onGameOver(state.winner);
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
