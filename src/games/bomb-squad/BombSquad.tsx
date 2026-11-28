"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { InfoCard, OptionGroup, SetupScreen } from "@/components/SetupUI";
import { Defusal } from "./Defusal";
import { MAX_STRIKES, PENALTY, SEAT_STYLES, fuseTime, type BombConfig, type PlayerCount } from "./engine";
import { seatsFor } from "./layout";
import type { Difficulty } from "./problems";

const PLAYER_OPTIONS = [2, 3, 4] as const;

const DIFFICULTIES = {
  Easy: { id: "easy", note: "+ − up to 10" },
  Medium: { id: "medium", note: "+ − up to 20" },
  Hard: { id: "hard", note: "+ − × up to 50" },
} as const satisfies Record<string, { id: Difficulty; note: string }>;
type DifficultyName = keyof typeof DIFFICULTIES;
const DIFFICULTY_OPTIONS = Object.keys(DIFFICULTIES) as DifficultyName[];

const LENGTH_OPTIONS = [4, 6, 8] as const;

const FUSES = { Long: 1.5, Normal: 1, Short: 0.7 } as const;
type Fuse = keyof typeof FUSES;
const FUSE_OPTIONS = Object.keys(FUSES) as Fuse[];

const clock = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

export function BombSquad() {
  const router = useRouter();
  const [players, setPlayers] = useState<PlayerCount>(2);
  const [difficulty, setDifficulty] = useState<DifficultyName>("Easy");
  const [length, setLength] = useState<(typeof LENGTH_OPTIONS)[number]>(6);
  const [fuse, setFuse] = useState<Fuse>("Normal");
  const [config, setConfig] = useState<BombConfig | null>(null);

  if (config) {
    return <Defusal config={config} onChangeSetup={() => setConfig(null)} onQuit={() => router.push("/")} />;
  }

  const level = DIFFICULTIES[difficulty].id;
  const seats = seatsFor(players);

  return (
    <SetupScreen
      title="Bomb Squad"
      intro="Work together to defuse the bomb. Everyone solves sums at the same time and tosses the answers round the table: each answer is part of the next player's sum. Cut every wire before the clock hits zero!"
      onStart={() => setConfig({ players, difficulty: level, length, time: fuseTime(level, length, FUSES[fuse]) })}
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
        label="Sums"
        options={DIFFICULTY_OPTIONS}
        value={difficulty}
        onChange={setDifficulty}
        render={(d) => (
          <>
            <span className="text-lg font-bold">{d}</span>
            <span className="text-xs text-white/50">{DIFFICULTIES[d].note}</span>
          </>
        )}
      />

      <OptionGroup
        label="Sums each"
        options={LENGTH_OPTIONS}
        value={length}
        onChange={setLength}
      />

      <OptionGroup
        label="Fuse"
        options={FUSE_OPTIONS}
        value={fuse}
        onChange={setFuse}
        render={(f) => (
          <>
            <span className="text-lg font-bold">{f}</span>
            <span className="font-mono text-xs text-[#ff5e5e]">{clock(fuseTime(level, length, FUSES[f]))}</span>
          </>
        )}
      />

      <InfoCard title="How to play">
        <ol className="flex list-decimal flex-col gap-1.5 pl-4">
          <li>
            Everyone gets a sum at once, like <b className="text-white">2 + 2</b>. Work it out and{" "}
            <b className="text-white">tap the box with the right answer</b>.
          </li>
          <li>
            <b className="text-white">Swipe the box up</b> to toss it to the next player round the table.
          </li>
          <li>
            Your next sum has a gap, like <b className="text-white">4 + 5 − ▢</b>. The box from the player before
            you lands in your tray: <b className="text-white">drag it into the gap</b>, then the answers appear.
          </li>
          <li>Solve it and toss it on. Faster players have to wait for their box, so help each other!</li>
          <li>
            Your <b className="text-white">last answer goes into the bomb</b> and cuts your wire. Cut every wire to
            defuse it.
          </li>
        </ol>
      </InfoCard>

      <InfoCard title="Careful!">
        <ul className="flex flex-col gap-1.5">
          <li>
            A wrong box costs <b className="text-white">{PENALTY} seconds</b> and a strike. {MAX_STRIKES} strikes
            and the bomb goes off.
          </li>
          <li>Everyone can see the clock and the strikes at their own edge.</li>
        </ul>
      </InfoCard>

      <InfoCard title="Seats">
        Lay the phone flat between you.{" "}
        {seats.map((seat, i) => (
          <span key={seat}>
            <span style={{ color: SEAT_STYLES[seat].color }} className="font-semibold">
              {SEAT_STYLES[seat].name}
            </span>{" "}
            sits at the {seat === "bottom" ? "near" : seat === "top" ? "far" : seat} edge
            {i < seats.length - 1 ? ", " : "."}
          </span>
        ))}{" "}
        Boxes go round the table: {seats.map((s) => SEAT_STYLES[s].name).join(" → ")} → {SEAT_STYLES[seats[0]].name}.
      </InfoCard>
    </SetupScreen>
  );
}

/** Tiny phone outline showing who sits where. */
function SeatPreview({ players }: { players: PlayerCount }) {
  const seats = seatsFor(players);
  const bar = (seat: string) => {
    const color = SEAT_STYLES[seat as keyof typeof SEAT_STYLES].color;
    switch (seat) {
      case "bottom":
        return <rect key={seat} x="10" y="54" width="20" height="4" rx="2" fill={color} />;
      case "top":
        return <rect key={seat} x="10" y="6" width="20" height="4" rx="2" fill={color} />;
      case "left":
        return <rect key={seat} x="5" y="24" width="4" height="16" rx="2" fill={color} />;
      default:
        return <rect key={seat} x="31" y="24" width="4" height="16" rx="2" fill={color} />;
    }
  };
  return (
    <svg viewBox="0 0 40 64" className="h-14 w-9">
      <rect x="1" y="1" width="38" height="62" rx="6" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="2" />
      {seats.map(bar)}
      <circle cx="20" cy="32" r="5" fill="#c62828" />
      <rect x="18.5" y="24" width="3" height="4" fill="#c9c9d2" />
    </svg>
  );
}
