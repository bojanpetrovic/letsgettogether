"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { InfoCard, OptionGroup, SetupScreen } from "@/components/SetupUI";
import { PLAYERS_PER_TEAM, TEAMS, type MatchConfig } from "./engine";
import { Pitch } from "./Pitch";

const GOAL_OPTIONS = [3, 5, 7] as const;

export function Football() {
  const router = useRouter();
  const [goals, setGoals] = useState<(typeof GOAL_OPTIONS)[number]>(3);
  const [config, setConfig] = useState<MatchConfig | null>(null);

  if (config) {
    return (
      <Pitch
        config={config}
        onChangeSetup={() => setConfig(null)}
        onQuit={() => router.push("/")}
      />
    );
  }

  const [red, blue] = TEAMS;

  return (
    <SetupScreen
      title="Finger Football"
      intro="Each of you manages a team of two little footballers. Run them with your fingers, pass, and shoot into your opponent's goal."
      onStart={() => setConfig({ goalsToWin: goals })}
    >
      <OptionGroup label="Goals to win" options={GOAL_OPTIONS} value={goals} onChange={setGoals} />

      <InfoCard title="How to play">
        <ul className="flex flex-col gap-1.5">
          <li>
            You have <b className="text-white">{PLAYERS_PER_TEAM} footballers</b>.{" "}
            <b className="text-white">Drag one</b> with your finger and it runs after
            it. Touch an empty spot in your half and your nearest free player
            runs there.
          </li>
          <li>
            Run into the ball to <b className="text-white">kick</b> it. The faster
            your player is running, the harder the kick.
          </li>
          <li>
            A player standing <b className="text-white">still</b> stops the ball at
            their feet: kick it to your other player to{" "}
            <b className="text-white">pass</b>, or park one in front of your goal.
          </li>
          <li>Players can barge each other out of the way. After a goal everyone returns to their starting spot and the team that conceded gets the restart.</li>
        </ul>
      </InfoCard>

      <InfoCard title="Seats">
        Sit facing each other with the phone between you.{" "}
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
