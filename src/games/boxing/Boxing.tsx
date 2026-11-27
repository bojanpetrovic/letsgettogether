"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { InfoCard, OptionGroup, SetupScreen } from "@/components/SetupUI";
import { FIGHTER_STYLES, type FightConfig } from "./engine";
import { Ring } from "./Ring";

const LENGTHS = { Quick: 60, Normal: 100, Long: 150 } as const;
type Length = keyof typeof LENGTHS;
const LENGTH_OPTIONS = Object.keys(LENGTHS) as Length[];

export function Boxing() {
  const router = useRouter();
  const [length, setLength] = useState<Length>("Normal");
  const [config, setConfig] = useState<FightConfig | null>(null);

  if (config) {
    return (
      <Ring
        config={config}
        onChangeSetup={() => setConfig(null)}
        onQuit={() => router.push("/")}
      />
    );
  }

  const [red, blue] = FIGHTER_STYLES;

  return (
    <SetupScreen
      title="Boxing"
      intro="Two fighters, one phone. Punch, guard, move in and out, and don't punch yourself out. First knockout wins."
      onStart={() => setConfig({ hp: LENGTHS[length] })}
    >
      <OptionGroup
        label="Fight length"
        options={LENGTH_OPTIONS}
        value={length}
        onChange={setLength}
      />

      <InfoCard title="Your controls">
        <div className="mb-3 flex items-center justify-center gap-6">
          <ControlColumn label="Left hand" />
          <ControlColumn label="Right hand" />
        </div>
        <ul className="flex flex-col gap-1.5">
          <li>
            <b className="text-white">Punch</b> winds up for a moment, then
            lands. Watch the glove pull back: that is your warning.
          </li>
          <li>
            <b className="text-white">Guard</b> blocks punches coming from
            that side of the screen while you hold it.
          </li>
          <li>
            Raise your guard <b className="text-white">just before</b> a punch
            lands to <b className="text-white">Parry</b> and stun your opponent.
          </li>
          <li>
            <b className="text-white">Move</b> by leaning: keep your finger on any button and slide
            it a little the way you want to step. Punches only land when you&apos;re close enough,
            so step in to attack and back off to make them miss.
          </li>
        </ul>
      </InfoCard>

      <InfoCard title="Stamina and damage">
        <ul className="flex flex-col gap-1.5">
          <li>Every punch costs stamina (yellow bar). Tired punches are slow and weak; empty means no punches.</li>
          <li>You get your breath back behind your guard, but every punch you block costs stamina. Block with nothing left and your guard breaks.</li>
          <li>Taking hits makes your buttons <b className="text-white">shrink and wobble</b>. A flurry of hits leaves you dizzy.</li>
        </ul>
      </InfoCard>

      <InfoCard title="Seats">
        Sit facing each other with the phone between you.{" "}
        <span style={{ color: red.color }} className="font-semibold">
          {red.name}
        </span>{" "}
        takes the near end,{" "}
        <span style={{ color: blue.color }} className="font-semibold">
          {blue.name}
        </span>{" "}
        the far end.
      </InfoCard>
    </SetupScreen>
  );
}

function ControlColumn({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <span className="text-xs uppercase tracking-widest text-white/45">{label}</span>
      <span className="grid h-12 w-12 place-items-center rounded-full border-2 border-[#ff4d6d] bg-[#ff4d6d]/20 text-[10px] font-extrabold text-[#ff4d6d]">
        PUNCH
      </span>
      <span className="grid h-11 w-11 place-items-center rounded-full border-2 border-[#ff4d6d] bg-[#ff4d6d]/20 text-[10px] font-extrabold text-[#ff4d6d]">
        GUARD
      </span>
    </div>
  );
}
