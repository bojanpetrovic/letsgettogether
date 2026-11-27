"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { InfoCard, OptionGroup, SetupScreen } from "@/components/SetupUI";
import { PLAYERS, type PoolConfig } from "./engine";
import { Table } from "./Table";

const MATCH_OPTIONS = ["1 frame", "Best of 3", "Best of 5"] as const;
const FRAMES: Record<(typeof MATCH_OPTIONS)[number], number> = {
  "1 frame": 1,
  "Best of 3": 2,
  "Best of 5": 3,
};

export function Pool() {
  const router = useRouter();
  const [match, setMatch] = useState<(typeof MATCH_OPTIONS)[number]>("1 frame");
  const [config, setConfig] = useState<PoolConfig | null>(null);

  if (config) {
    return <Table config={config} onChangeSetup={() => setConfig(null)} onQuit={() => router.push("/")} />;
  }

  const [red, blue] = PLAYERS;

  return (
    <SetupScreen
      title="8-Ball Pool"
      intro="Solids or stripes, then the black. Take turns at the table; pot your group and sink the 8 to win the frame."
      onStart={() => setConfig({ frames: FRAMES[match] })}
    >
      <OptionGroup label="Match" options={MATCH_OPTIONS} value={match} onChange={setMatch} />

      <InfoCard title="Taking a shot">
        <ul className="flex flex-col gap-1.5">
          <li>
            <b className="text-white">First finger = your bridge hand.</b> Put it on the table behind the
            cue ball: the cue lines up from your finger through the ball. Slide it to aim.
          </li>
          <li>
            <b className="text-white">Second finger = your cue hand.</b> Nudge it sideways to fine-tune
            the aim, pull it back to draw the cue, then <b className="text-white">swipe forward</b> through
            the ball. The faster the swipe, the harder the shot.
          </li>
          <li>
            The dotted line shows where the cue ball goes; the white line shows where the ball you hit
            will go (red means it&apos;s not yours to hit first).
          </li>
          <li>
            <b className="text-white">Ball in hand</b> (on the break, and after a foul): drag the cue ball
            where you want it first.
          </li>
        </ul>
      </InfoCard>

      <InfoCard title="Rules">
        <ul className="flex flex-col gap-1.5">
          <li>After the break the table is open: the first ball you pot makes your group, solids or stripes.</li>
          <li>Pot one of yours and you go again. Miss and it&apos;s the other player&apos;s turn.</li>
          <li>
            Fouls (potting the cue ball, hitting nothing, or hitting the other group first) give your opponent
            ball in hand anywhere.
          </li>
          <li>Clear your group, then pot the 8 to win. Pot the 8 early and you lose the frame.</li>
        </ul>
      </InfoCard>

      <InfoCard title="Seats">
        Sit at either end with the phone between you.{" "}
        <span style={{ color: red.color }} className="font-semibold">
          {red.name}
        </span>{" "}
        breaks first from the near end,{" "}
        <span style={{ color: blue.color }} className="font-semibold">
          {blue.name}
        </span>{" "}
        plays from the far end. Lean over and shoot from any side.
      </InfoCard>
    </SetupScreen>
  );
}
