"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { InfoCard, OptionGroup, SetupScreen } from "@/components/SetupUI";
import { Arena } from "./Arena";
import { PLAYER_STYLES, type GameConfig, type PlayerCount } from "./engine";
import { POWERUP_KINDS, POWERUPS } from "./powerups";
import { PowerUpIcon } from "./PowerUpIcon";

const PLAYER_OPTIONS = [2, 3, 4] as const;
const LIVES_OPTIONS = [3, 5, 7] as const;
const POWERUP_OPTIONS = ["On", "Off"] as const;

export function PaddleBattle() {
  const router = useRouter();
  const [players, setPlayers] = useState<PlayerCount>(2);
  const [lives, setLives] = useState<number>(5);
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

  return (
    <SetupScreen
      title="Paddle Battle"
      intro="Everyone guards their own edge of the phone. Miss the ball, lose a life. Last one standing wins."
      onStart={() => setConfig({ players, lives, powerUps })}
    >
      <OptionGroup
        label="Players"
        options={PLAYER_OPTIONS}
        value={players}
        onChange={setPlayers}
        render={(n) => (
          <>
            <SeatPreview players={n} />
            <span className="text-lg font-bold">{n}</span>
          </>
        )}
      />

      <OptionGroup
        label="Lives each"
        options={LIVES_OPTIONS}
        value={lives as (typeof LIVES_OPTIONS)[number]}
        onChange={setLives}
      />

      <div className="flex flex-col gap-3">
        <OptionGroup
          label="Power-ups"
          options={POWERUP_OPTIONS}
          value={powerUps ? "On" : "Off"}
          onChange={(v) => setPowerUps(v === "On")}
        />
        {powerUps && (
          <InfoCard>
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
          </InfoCard>
        )}
      </div>

      <InfoCard title="How to play">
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
      </InfoCard>
    </SetupScreen>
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
