"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { InfoCard, OptionGroup, SetupScreen } from "@/components/SetupUI";
import { Battlefield } from "./Battlefield";
import {
  MAX_AMMO,
  PACKAGE_KINDS,
  PACKAGES,
  RELOAD,
  SEAT_STYLES,
  SEATS,
  type PlayerCount,
  type SiloConfig,
} from "./engine";
import { PackageIcon } from "./PackageIcon";

const PLAYER_OPTIONS = [2, 3, 4] as const;
const ARMOR = { "2 hits": 2, "3 hits": 3, "5 hits": 5 } as const;
type Armor = keyof typeof ARMOR;
const ARMOR_OPTIONS = Object.keys(ARMOR) as Armor[];
const PACKAGE_OPTIONS = ["On", "Off"] as const;
const SPEEDS = { Slow: 0.7, Normal: 1, Fast: 1.4 } as const;
type Speed = keyof typeof SPEEDS;
const SPEED_OPTIONS = Object.keys(SPEEDS) as Speed[];

export function SiloStrike() {
  const router = useRouter();
  const [players, setPlayers] = useState<PlayerCount>(2);
  const [armor, setArmor] = useState<Armor>("3 hits");
  const [packages, setPackages] = useState(true);
  const [speed, setSpeed] = useState<Speed>("Normal");
  const [config, setConfig] = useState<SiloConfig | null>(null);

  if (config) {
    return <Battlefield config={config} onChangeSetup={() => setConfig(null)} onQuit={() => router.push("/")} />;
  }

  const seats = SEATS[players];

  return (
    <SetupScreen
      title="Silo Strike"
      intro="Everyone guards three missile silos along their edge of the phone. Aim, fire, blow up the other silos and shoot their missiles out of the sky. Last one with a silo standing wins."
      onStart={() => setConfig({ players, armor: ARMOR[armor], packages, speed: SPEEDS[speed] })}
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

      <OptionGroup label="Missile speed" options={SPEED_OPTIONS} value={speed} onChange={setSpeed} />

      <OptionGroup label="Silo armour" options={ARMOR_OPTIONS} value={armor} onChange={setArmor} />

      <div className="flex flex-col gap-3">
        <OptionGroup
          label="Supply packages"
          options={PACKAGE_OPTIONS}
          value={packages ? "On" : "Off"}
          onChange={(v) => setPackages(v === "On")}
        />
        {packages && (
          <InfoCard>
            <p className="mb-3">
              Packages float across the middle on parachutes. Catch one in your blast and it&apos;s yours.
            </p>
            <ul className="grid grid-cols-2 gap-x-3 gap-y-3">
              {PACKAGE_KINDS.map((k) => (
                <li key={k} className="flex items-center gap-2.5">
                  <PackageIcon kind={k} size={30} />
                  <div className="leading-tight">
                    <p className="font-semibold text-white">{PACKAGES[k].label[0] + PACKAGES[k].label.slice(1).toLowerCase()}</p>
                    <p className="text-xs text-white/55">{PACKAGES[k].description}</p>
                  </div>
                </li>
              ))}
            </ul>
          </InfoCard>
        )}
      </div>

      <InfoCard title="How to play">
        <ul className="flex flex-col gap-1.5">
          <li>
            <b className="text-white">Touch one of your silos, hold and slide</b> to aim: a crosshair shows where the
            missile will explode (it moves three times as far as your finger). <b className="text-white">Let go to fire.</b>{" "}
            Slide back to where you started to cancel.
          </li>
          <li>
            Missiles fly to the crosshair and explode there. The blast damages enemy silos, and{" "}
            <b className="text-white">shoots down enemy missiles</b> flying through it: explode one in front of an
            incoming missile to save your silo. Each missile shows an ✕ where it&apos;s going.
          </li>
          <li>
            Each silo holds {MAX_AMMO} missiles (the pips beside it) and loads one every {RELOAD} seconds. Use all three
            silos at once with several fingers!
          </li>
          <li>The coloured ring round a silo is its armour. Lose all three silos and you&apos;re out.</li>
        </ul>
      </InfoCard>

      <InfoCard title="Seats">
        Lay the phone flat between you.{" "}
        {seats.map((seat, i) => (
          <span key={seat}>
            <span style={{ color: SEAT_STYLES[seat].color }} className="font-semibold">
              {SEAT_STYLES[seat].name}
            </span>{" "}
            {seat === "bottom" ? "near" : seat === "top" ? "far" : seat} edge
            {i < seats.length - 1 ? ", " : "."}
          </span>
        ))}
      </InfoCard>
    </SetupScreen>
  );
}

/** Tiny phone outline with each player's three silos. */
function SeatPreview({ players }: { players: PlayerCount }) {
  const seats = SEATS[players];
  const square = players >= 3;
  const top = square ? 13 : 4;
  const bottom = square ? 51 : 60;
  const dots: { x: number; y: number; c: string }[] = [];
  for (const seat of seats) {
    const c = SEAT_STYLES[seat].color;
    for (const f of [0.22, 0.5, 0.78]) {
      if (seat === "bottom") dots.push({ x: 2 + 36 * f, y: bottom, c });
      if (seat === "top") dots.push({ x: 2 + 36 * f, y: top, c });
      if (seat === "left") dots.push({ x: 5, y: top + (bottom - top) * f, c });
      if (seat === "right") dots.push({ x: 35, y: top + (bottom - top) * f, c });
    }
  }
  return (
    <svg viewBox="0 0 40 64" className="h-14 w-9">
      <rect x="1" y="1" width="38" height="62" rx="6" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="2" />
      {square && <rect x="2" y="13" width="36" height="38" fill="rgba(255,255,255,0.05)" />}
      {dots.map((d, i) => (
        <circle key={i} cx={d.x} cy={d.y} r="2.2" fill={d.c} />
      ))}
    </svg>
  );
}
