"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  InfoCard,
  Label,
  OptionGroup,
  SetupScreen,
} from "@/components/SetupUI";
import { DRIVERS, type RaceConfig } from "./engine";
import { Raceway } from "./Raceway";
import { normalizedShape, TRACKS, type RaceTheme } from "./tracks";

const THEME_GROUPS: { theme: RaceTheme; label: string; bg: string }[] = [
  { theme: "grass", label: "Countryside", bg: "#1b4a2a" },
  { theme: "city", label: "City", bg: "#4b4e59" },
  { theme: "snow", label: "Snow", bg: "#dfe8f1" },
  { theme: "desert", label: "Desert", bg: "#d4b277" },
];

const LAP_OPTIONS = [3, 5, 8] as const;
const ITEM_OPTIONS = ["On", "Off"] as const;

export function Racing() {
  const router = useRouter();
  const [trackId, setTrackId] = useState(TRACKS[0].id);
  const [laps, setLaps] = useState<(typeof LAP_OPTIONS)[number]>(3);
  const [items, setItems] = useState<(typeof ITEM_OPTIONS)[number]>("On");
  const [bumpers, setBumpers] = useState<(typeof ITEM_OPTIONS)[number]>("On");
  const [config, setConfig] = useState<RaceConfig | null>(null);

  if (config) {
    return (
      <Raceway
        config={config}
        onChangeSetup={() => setConfig(null)}
        onQuit={() => router.push("/")}
      />
    );
  }

  const [red, blue] = DRIVERS;

  return (
    <SetupScreen
      title="Mini Racers"
      intro="Two cars, one circuit. Steer, floor it, brake for the corners, and watch out for oil. First across the line after the last lap wins."
      onStart={() =>
        setConfig({
          trackId,
          laps,
          items: items === "On",
          barriers: bumpers === "On",
        })
      }
    >
      {THEME_GROUPS.map((g) => (
        <section key={g.theme} className="flex flex-col gap-3">
          <Label>{g.theme === "grass" ? "Track: Countryside" : g.label}</Label>
          <div className="grid grid-cols-2 gap-3">
            {TRACKS.filter((t) => (t.theme ?? "grass") === g.theme).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTrackId(t.id)}
                aria-pressed={trackId === t.id}
                className={`flex items-center gap-3 rounded-2xl border-2 p-2.5 text-left transition-colors ${
                  trackId === t.id
                    ? "border-white bg-white/10"
                    : "border-white/10 bg-white/[0.03] active:bg-white/10"
                }`}
              >
                <TrackThumb id={t.id} active={trackId === t.id} />
                <span className="min-w-0 text-sm font-bold leading-tight">
                  {t.name}
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}

      <OptionGroup
        label="Laps"
        options={LAP_OPTIONS}
        value={laps}
        onChange={setLaps}
      />
      <OptionGroup
        label="Power-ups"
        options={ITEM_OPTIONS}
        value={items}
        onChange={setItems}
      />
      <OptionGroup
        label="Bumpers"
        options={ITEM_OPTIONS}
        value={bumpers}
        onChange={setBumpers}
      />

      <InfoCard title="Your controls">
        <ul className="flex flex-col gap-1.5">
          <li>
            <b className="text-white">Steering wheel:</b> put a finger on it and
            slide left or right to steer. Let go and it straightens up.
          </li>
          <li>
            <b className="text-white">Throttle lever:</b> put a finger on it and
            swipe <b className="text-white">up</b> for gas (further = faster),{" "}
            <b className="text-white">down</b> to brake. Keep pulling down once
            stopped to reverse. Let go to coast.
          </li>
          <li>
            <b className="text-white">Item boxes</b> (the glowing ? blocks) give
            you a power-up; tap the round button next to your wheel to use it.{" "}
            <b className="text-white">Oil</b> drops a slick behind you,{" "}
            <b className="text-white">Rocket</b> chases down the car ahead,{" "}
            <b className="text-white">Nitro</b> is a burst of speed, and a{" "}
            <b className="text-white">Shield</b> soaks up one hit.
          </li>
          <li>
            <b className="text-white">Bumpers on</b>: padded barriers line the
            road, so you just bounce off and carry on (great for younger
            drivers). <b className="text-white">Bumpers off</b>: run wide and
            you&apos;re on the grass, which slows you right down. Brake before
            the tight corners.
          </li>
        </ul>
      </InfoCard>

      <InfoCard title="Seats">
        Sit facing each other with the phone between you.{" "}
        <span style={{ color: red.color }} className="font-semibold">
          {red.name}
        </span>{" "}
        drives from the near end,{" "}
        <span style={{ color: blue.color }} className="font-semibold">
          {blue.name}
        </span>{" "}
        from the far end.
      </InfoCard>
    </SetupScreen>
  );
}

function TrackThumb({ id, active }: { id: string; active: boolean }) {
  const def = TRACKS.find((t) => t.id === id)!;
  const pts = normalizedShape(def)
    .map(([x, y]) => `${(4 + x * 40).toFixed(1)},${(4 + y * 40).toFixed(1)}`)
    .join(" ");
  return (
    <svg
      viewBox="0 0 48 48"
      className="h-12 w-12 shrink-0 rounded-lg"
      style={{
        background: THEME_GROUPS.find(
          (g) => g.theme === (def.theme ?? "grass"),
        )!.bg,
      }}
    >
      <polygon
        points={pts}
        fill="none"
        stroke={active ? "#ffffff" : "#9a9aab"}
        strokeWidth="4.5"
        strokeLinejoin="round"
      />
      <polygon
        points={pts}
        fill="none"
        stroke="#3b3b47"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
