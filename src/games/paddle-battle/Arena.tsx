"use client";

import { useEffect, useRef, useState } from "react";
import { useWakeLock } from "@/lib/device";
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

interface Props {
  config: GameConfig;
  onChangeSetup: () => void;
  onQuit: () => void;
}

export function Arena({ config, onChangeSetup, onQuit }: Props) {
  const [round, setRound] = useState(0);
  const [paused, setPaused] = useState(false);
  const [winner, setWinner] = useState<number | null>(null);

  useWakeLock(true);

  const restart = () => {
    setWinner(null);
    setPaused(false);
    setRound((r) => r + 1);
  };

  return (
    <div className="game-surface bg-background">
      {/* Keep the playfield clear of notches and the home indicator. */}
      <div
        className="absolute"
        style={{
          top: "env(safe-area-inset-top)",
          bottom: "env(safe-area-inset-bottom)",
          left: "env(safe-area-inset-left)",
          right: "env(safe-area-inset-right)",
        }}
      >
        <Playfield
          key={round}
          config={config}
          paused={paused || winner !== null}
          onPause={() => setPaused(true)}
          onGameOver={setWinner}
        />

        {winner === null && !paused && (
          <button
            type="button"
            aria-label="Pause"
            onClick={() => setPaused(true)}
            className="absolute left-2 top-2 grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white/70 active:bg-white/25"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          </button>
        )}

        {paused && winner === null && (
          <Overlay
            heading="Paused"
            color="#f1f1f7"
            actions={[
              { label: "Resume", primary: true, onClick: () => setPaused(false) },
              { label: "Restart", onClick: restart },
              { label: "Change setup", onClick: onChangeSetup },
              { label: "All games", onClick: onQuit },
            ]}
          />
        )}

        {winner !== null && (
          <Overlay
            heading={`${PLAYER_STYLES[winner].name} wins!`}
            color={PLAYER_STYLES[winner].color}
            actions={[
              { label: "Play again", primary: true, onClick: restart },
              { label: "Change setup", onClick: onChangeSetup },
              { label: "All games", onClick: onQuit },
            ]}
          />
        )}
      </div>
    </div>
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
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      if (state) {
        if (!pausedRef.current) step(state, dt);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawFrame(ctx, state, view, canvas.width / dpr, canvas.height / dpr, now);
        if (state.phase === "over" && !reported && state.winner !== null) {
          reported = true;
          callbacks.current.onGameOver(state.winner);
        }
      }
      raf = requestAnimationFrame(frame);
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

/* ------------------------------------------------------------------ */

interface Action {
  label: string;
  onClick: () => void;
  primary?: boolean;
}

/**
 * Players sit on opposite sides, so the heading is shown twice:
 * upright for the bottom half and flipped for the top half.
 */
function Overlay({
  heading,
  color,
  actions,
}: {
  heading: string;
  color: string;
  actions: Action[];
}) {
  return (
    <div className="absolute inset-0 flex flex-col bg-background/80 backdrop-blur-sm">
      <div className="flex flex-1 rotate-180 items-center justify-center">
        <h2 className="text-4xl font-extrabold tracking-tight" style={{ color }}>
          {heading}
        </h2>
      </div>
      <div className="flex flex-1 flex-col items-center justify-start gap-6 px-6">
        <h2 className="text-4xl font-extrabold tracking-tight" style={{ color }}>
          {heading}
        </h2>
        <div className="flex w-full max-w-xs flex-col gap-3">
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={a.onClick}
              className={
                a.primary
                  ? "rounded-2xl bg-white py-4 text-lg font-bold text-background active:scale-[0.98]"
                  : "rounded-2xl bg-white/10 py-3 font-semibold text-white active:bg-white/20"
              }
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
