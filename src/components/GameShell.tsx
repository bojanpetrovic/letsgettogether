"use client";

import { Fragment, useState, type ReactNode } from "react";
import { useWakeLock } from "@/lib/device";
import { useMuted } from "@/lib/sound";

export interface Winner {
  name: string;
  color: string;
  /** Replaces "<name> wins!" (e.g. for a draw). */
  heading?: string;
  /** A line under the heading, e.g. "on points, 34–28". */
  detail?: string;
}

export interface GameControls {
  /** True while the pause menu or the winner screen is showing. */
  paused: boolean;
  pause: () => void;
  /** Call once when the game is decided. */
  finish: (winner: Winner) => void;
}

interface Props {
  onChangeSetup: () => void;
  onQuit: () => void;
  /**
   * Where the pause button sits, so it stays clear of each game's controls.
   * "none": the game draws its own (calling `pause`).
   */
  pauseButton?: "top-left" | "middle-left" | "top-center" | "none";
  /** Renders the game itself. It is remounted on every restart. */
  children: (controls: GameControls) => ReactNode;
}

/**
 * Everything around a running game: full-screen touch surface inside the
 * safe area, screen wake lock, pause button + menu, winner screen, restart.
 */
export function GameShell({
  onChangeSetup,
  onQuit,
  pauseButton = "top-left",
  children,
}: Props) {
  const [round, setRound] = useState(0);
  const [paused, setPaused] = useState(false);
  const [winner, setWinner] = useState<Winner | null>(null);
  const [muted, setMuted] = useMuted();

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
        <Fragment key={round}>
          {children({
            paused: paused || winner !== null,
            pause: () => setPaused(true),
            finish: setWinner,
          })}
        </Fragment>

        {winner === null && !paused && pauseButton !== "none" && (
          <button
            type="button"
            aria-label="Pause"
            onClick={() => setPaused(true)}
            className={`absolute grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white/70 active:bg-white/25 ${
              {
                "top-left": "left-2 top-2",
                "middle-left": "left-2 top-1/2 -translate-y-1/2",
                "top-center": "left-1/2 top-2 -translate-x-1/2",
              }[pauseButton as Exclude<typeof pauseButton, "none">]
            }`}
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
              { label: muted ? "Sound: off" : "Sound: on", onClick: () => setMuted(!muted) },
              { label: "Change setup", onClick: onChangeSetup },
              { label: "All games", onClick: onQuit },
            ]}
          />
        )}

        {winner !== null && (
          <Overlay
            heading={winner.heading ?? `${winner.name} wins!`}
            detail={winner.detail}
            color={winner.color}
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
  detail,
  color,
  actions,
}: {
  heading: string;
  detail?: string;
  color: string;
  actions: Action[];
}) {
  const title = (
    <div className="flex flex-col items-center gap-1 text-center">
      <h2 className="text-4xl font-extrabold tracking-tight" style={{ color }}>
        {heading}
      </h2>
      {detail && <p className="text-base font-semibold text-white/70">{detail}</p>}
    </div>
  );
  return (
    <div className="absolute inset-0 flex flex-col bg-background/80 backdrop-blur-sm">
      <div className="flex flex-1 rotate-180 items-center justify-center">{title}</div>
      <div className="flex flex-1 flex-col items-center justify-start gap-6 px-6">
        {title}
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
