"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { enterFullscreen } from "@/lib/device";
import { FullscreenTip } from "@/components/FullscreenTip";
import { Arena } from "./Arena";
import { PLAYER_STYLES, type GameConfig, type PlayerCount } from "./engine";
import { POWERUP_KINDS, POWERUPS } from "./powerups";
import { PowerUpIcon } from "./PowerUpIcon";

const LIVES_OPTIONS = [3, 5, 7];

export function PaddleBattle() {
  const router = useRouter();
  const [players, setPlayers] = useState<PlayerCount>(2);
  const [lives, setLives] = useState(5);
  const [powerUps, setPowerUps] = useState(true);
  const [config, setConfig] = useState<GameConfig | null>(null);

  if (config) {
    return (
      <Arena
        config={config}
        onChangeSetup={() => setConfig(null)}
        onQuit={() => router.push("/")}
      />
    );
  }

  const start = () => {
    // Must run inside the tap handler for the browser to allow fullscreen.
    void enterFullscreen();
    setConfig({ players, lives, powerUps });
  };

  return (
    <main
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-7 px-5"
      style={{
        paddingTop: "calc(env(safe-area-inset-top) + 1.25rem)",
        paddingBottom: "calc(env(safe-area-inset-bottom) + 1.25rem)",
      }}
    >
      <Link href="/" className="self-start text-sm text-white/60 active:text-white">
        ← All games
      </Link>

      <header>
        <h1 className="text-4xl font-extrabold tracking-tight">Paddle Battle</h1>
        <p className="mt-2 text-white/60">
          Everyone guards their own edge of the phone. Miss the ball, lose a
          life. Last one standing wins.
        </p>
      </header>

      <section className="flex flex-col gap-3">
        <Label>Players</Label>
        <div className="grid grid-cols-3 gap-3">
          {([2, 3, 4] as const).map((n) => (
            <Choice key={n} active={players === n} onClick={() => setPlayers(n)}>
              <SeatPreview players={n} />
              <span className="text-lg font-bold">{n}</span>
            </Choice>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <Label>Lives each</Label>
        <div className="grid grid-cols-3 gap-3">
          {LIVES_OPTIONS.map((n) => (
            <Choice key={n} active={lives === n} onClick={() => setLives(n)}>
              <span className="py-1 text-lg font-bold">{n}</span>
            </Choice>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <Label>Power-ups</Label>
        <div className="grid grid-cols-2 gap-3">
          <Choice active={powerUps} onClick={() => setPowerUps(true)}>
            <span className="py-1 text-lg font-bold">On</span>
          </Choice>
          <Choice active={!powerUps} onClick={() => setPowerUps(false)}>
            <span className="py-1 text-lg font-bold">Off</span>
          </Choice>
        </div>
        {powerUps && (
          <div className="rounded-2xl bg-white/5 p-4 text-sm text-white/70">
            <p className="mb-3">
              Hit the ball into a power-up to grab it. The ball glows in the
              colour of whoever touched it last.
            </p>
            <ul className="grid grid-cols-2 gap-x-3 gap-y-3">
              {POWERUP_KINDS.map((k) => (
                <li key={k} className="flex items-center gap-2.5">
                  <PowerUpIcon kind={k} size={30} />
                  <div className="leading-tight">
                    <p className="font-semibold text-white">{POWERUPS[k].label}</p>
                    <p className="text-xs text-white/55">{POWERUPS[k].description}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="rounded-2xl bg-white/5 p-4 text-sm text-white/70">
        <p className="mb-2 font-semibold text-white">How to play</p>
        <ul className="flex flex-col gap-1.5">
          <li>Lay the phone flat between you, everyone sitting at their own edge.</li>
          <li>Slide a finger near your edge to move your paddle.</li>
          <li>The ball speeds up with every hit, and it serves towards the player the arrow points at.</li>
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          {PLAYER_STYLES.slice(0, players).map((p) => (
            <span
              key={p.name}
              className="rounded-full px-2.5 py-1 text-xs font-semibold text-background"
              style={{ background: p.color }}
            >
              {p.name} · {p.side}
            </span>
          ))}
        </div>
      </section>

      <FullscreenTip />

      <button
        type="button"
        onClick={start}
        className="mt-auto rounded-2xl bg-white py-4 text-xl font-extrabold text-background active:scale-[0.98]"
      >
        Start
      </button>
    </main>
  );
}

function Label({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-xs font-semibold uppercase tracking-widest text-white/50">
      {children}
    </h2>
  );
}

function Choice({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex flex-col items-center gap-2 rounded-2xl border-2 p-3 transition-colors ${
        active
          ? "border-white bg-white/10"
          : "border-white/10 bg-white/[0.03] active:bg-white/10"
      }`}
    >
      {children}
    </button>
  );
}

/** Tiny phone outline showing where each player's paddle sits. */
function SeatPreview({ players }: { players: PlayerCount }) {
  const [bottom, top, left, right] = PLAYER_STYLES;
  return (
    <svg viewBox="0 0 40 64" className="h-14 w-9">
      <rect x="1" y="1" width="38" height="62" rx="6" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="2" />
      <rect x="13" y="54" width="14" height="3" rx="1.5" fill={bottom.color} />
      <rect x="13" y="7" width="14" height="3" rx="1.5" fill={top.color} />
      {players >= 3 && <rect x="6" y="25" width="3" height="14" rx="1.5" fill={left.color} />}
      {players >= 4 && <rect x="31" y="25" width="3" height="14" rx="1.5" fill={right.color} />}
      <circle cx="20" cy="32" r="2.5" fill="#f1f1f7" />
    </svg>
  );
}
