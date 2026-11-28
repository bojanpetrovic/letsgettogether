"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { InfoCard, OptionGroup, SetupScreen } from "@/components/SetupUI";
import { FIGHTER_STYLES, type FightConfig } from "./engine";
import { Ring } from "./Ring";

const TOUGHNESS = { "Glass jaw": 60, Normal: 100, "Iron chin": 150 } as const;
type Toughness = keyof typeof TOUGHNESS;
const TOUGHNESS_OPTIONS = Object.keys(TOUGHNESS) as Toughness[];

const ROUNDS = { "1 round": 1, "3 rounds": 3, "5 rounds": 5 } as const;
type Rounds = keyof typeof ROUNDS;
const ROUND_OPTIONS = Object.keys(ROUNDS) as Rounds[];

const ROUND_TIMES = { "45 s": 45, "60 s": 60, "90 s": 90 } as const;
type RoundTime = keyof typeof ROUND_TIMES;
const ROUND_TIME_OPTIONS = Object.keys(ROUND_TIMES) as RoundTime[];

export function Boxing() {
  const router = useRouter();
  const [toughness, setToughness] = useState<Toughness>("Normal");
  const [rounds, setRounds] = useState<Rounds>("3 rounds");
  const [roundTime, setRoundTime] = useState<RoundTime>("60 s");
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
      intro="Two fighters, one phone. Punch, guard, move in and out, land combos and don't punch yourself out. Win by knockout, or on points after the last round."
      onStart={() =>
        setConfig({ hp: TOUGHNESS[toughness], rounds: ROUNDS[rounds], roundTime: ROUND_TIMES[roundTime] })
      }
    >
      <OptionGroup label="Rounds" options={ROUND_OPTIONS} value={rounds} onChange={setRounds} />
      <OptionGroup label="Round length" options={ROUND_TIME_OPTIONS} value={roundTime} onChange={setRoundTime} />
      <OptionGroup label="Toughness" options={TOUGHNESS_OPTIONS} value={toughness} onChange={setToughness} />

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
            <b className="text-white">Double-tap Punch</b> for an{" "}
            <b className="text-white">Uppercut</b>: the glove dips low, then drives up. It&apos;s
            slower (easier to see coming and parry) and costs more stamina, but it hits nearly twice
            as hard and a guard that blocks it loses double stamina.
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
            it the way you want to step. The button slides along under your finger (and springs
            back when you let go), so you can&apos;t lean off it. Punches only land when you&apos;re close enough,
            so step in to attack and back off to make them miss.
          </li>
        </ul>
      </InfoCard>

      <InfoCard title="Combos">
        <p className="mb-2">Press buttons in the right order, quickly, and the last punch is special:</p>
        <ul className="flex flex-col gap-1.5">
          <li>
            <b className="text-white">One-Two</b>: Punch, then Punch with the other hand. The second one
            snaps out faster and harder.
          </li>
          <li>
            <b className="text-white">Triple Threat</b>: Punch, other Punch, then double-tap Punch for an
            uppercut. A huge hit.
          </li>
          <li>
            <b className="text-white">Flurry</b>: four quick punches, alternating hands (L R L R). Your
            boxer throws three more rapid punches for free.
          </li>
          <li>
            <b className="text-white">Counter</b>: parry a punch, then punch straight away. Extra damage,
            and it smashes through a guard.
          </li>
          <li>
            <b className="text-white">Body Blow</b>: tap one Guard, then the other, then Punch. It goes in
            under their guard and knocks the wind out of them.
          </li>
          <li>Punching again straight away steps you in after your opponent, so a combo stays in range.</li>
        </ul>
      </InfoCard>

      <InfoCard title="Rounds and points">
        <ul className="flex flex-col gap-1.5">
          <li>
            Clean hit <b className="text-white">1</b> point, uppercut <b className="text-white">2</b>, plus a
            bonus for each combo. A parry is worth <b className="text-white">1</b>, a knockdown{" "}
            <b className="text-white">5</b>.
          </li>
          <li>
            Out of health? You&apos;re <b className="text-white">down</b>.{" "}
            <b className="text-white">Tap your side of the screen as fast as you can</b> to get up before
            the count of 10. It gets harder every time you go down.
          </li>
          <li>Stay down and it&apos;s a K.O.; go down three times in one round and the referee stops it.</li>
          <li>Between rounds you get your breath back and half your missing health. After the last round, most points wins.</li>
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
