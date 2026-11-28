"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { InfoCard, OptionGroup, SetupScreen } from "@/components/SetupUI";
import { TEAMS, type FoosConfig } from "./engine";
import { FoosTable } from "./FoosTable";

const GOAL_OPTIONS = [5, 7, 10] as const;

export function Foosball() {
  const router = useRouter();
  const [goals, setGoals] = useState<(typeof GOAL_OPTIONS)[number]>(5);
  const [config, setConfig] = useState<FoosConfig | null>(null);

  if (config) {
    return <FoosTable config={config} onChangeSetup={() => setConfig(null)} onQuit={() => router.push("/")} />;
  }

  const [red, blue] = TEAMS;

  return (
    <SetupScreen
      title="Foosball"
      intro="Table soccer for two. Slide and roll your rods to block, pass and shoot. First to the target wins."
      onStart={() => setConfig({ goals })}
    >
      <OptionGroup label="Goals to win" options={GOAL_OPTIONS} value={goals} onChange={setGoals} />

      <InfoCard title="Working the rods">
        <ul className="flex flex-col gap-1.5">
          <li>
            Your rod handles stick out on one side:{" "}
            <b className="text-white">Red&apos;s on the right, Blue&apos;s on the left</b>. Put a finger on a
            handle (or on the rod over the table) to grab it. Two fingers work two rods.
          </li>
          <li>
            <b className="text-white">Slide</b> it sideways: the men move exactly with your finger.
          </li>
          <li>
            <b className="text-white">Roll</b> it like a real handle in your palm: your finger turns the top of
            the rod, so the men&apos;s feet swing the <b className="text-white">opposite</b> way.{" "}
            <b className="text-white">Pull back towards you to kick forwards</b>; push away to lift the feet
            back. The rod turns exactly as much as you move: a small roll tips the men, a fast swipe swings
            them hard through the ball. How hard the ball goes depends on how fast the
            foot is moving when it meets it.
          </li>
          <li>
            Roll the men up flat and the ball rolls underneath them. Let go mid-swing and the rod spins on,
            then the men swing back down.
          </li>
        </ul>
      </InfoCard>

      <InfoCard title="Seats">
        Sit at either end with the phone between you.{" "}
        <span style={{ color: red.color }} className="font-semibold">
          {red.name}
        </span>{" "}
        defends the near goal,{" "}
        <span style={{ color: blue.color }} className="font-semibold">
          {blue.name}
        </span>{" "}
        the far one.
      </InfoCard>
    </SetupScreen>
  );
}
