"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { InfoCard, Label, OptionGroup, SetupScreen } from "@/components/SetupUI";
import { Battlefield } from "./Battlefield";
import { COMMANDOS, type BattleConfig } from "./engine";
import { buildMap, COLS, MAPS, ROWS, type Tile } from "./maps";

const LIVES_OPTIONS = [3, 5, 7] as const;

export function Commandos() {
  const router = useRouter();
  const [mapId, setMapId] = useState(MAPS[0].id);
  const [lives, setLives] = useState<(typeof LIVES_OPTIONS)[number]>(3);
  const [config, setConfig] = useState<BattleConfig | null>(null);

  if (config) {
    return (
      <Battlefield
        config={config}
        onChangeSetup={() => setConfig(null)}
        onQuit={() => router.push("/")}
      />
    );
  }

  const [red, blue] = COMMANDOS;

  return (
    <SetupScreen
      title="Commando Clash"
      intro="Two commandos, one battlefield. Grab weapons, use cover, climb the towers. Run out of energy and you lose a life; lose them all and it's over."
      onStart={() => setConfig({ mapId, lives })}
    >
      <section className="flex flex-col gap-3">
        <Label>Battlefield</Label>
        <div className="flex flex-col gap-2.5">
          {MAPS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMapId(m.id)}
              aria-pressed={mapId === m.id}
              className={`flex items-center gap-3 rounded-2xl border-2 p-2.5 text-left transition-colors ${
                mapId === m.id
                  ? "border-white bg-white/10"
                  : "border-white/10 bg-white/[0.03] active:bg-white/10"
              }`}
            >
              <MapThumb id={m.id} />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="font-bold">{m.name}</span>
                <span className="text-sm leading-snug text-white/60">{m.blurb}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <OptionGroup label="Lives" options={LIVES_OPTIONS} value={lives} onChange={setLives} />

      <InfoCard title="Your controls">
        <ul className="flex flex-col gap-1.5">
          <li>
            <b className="text-white">Left thumb:</b> move. <b className="text-white">Right thumb:</b>{" "}
            aim. Push it far to fire. Bombs are thrown when you let go: the further
            you push, the further they fly.
          </li>
          <li>
            <b className="text-white">Pick up</b> weapons by walking over them: machine gun, shotgun,
            sniper, rockets, bombs. White boxes are med kits.
          </li>
          <li>
            <b className="text-white">Hide</b> in bushes (you fade out until you fire).{" "}
            <b className="text-white">Climb</b> towers by their ladders to shoot over crates and
            sandbags. Shoot crates open, and keep away from red barrels.
          </li>
        </ul>
      </InfoCard>

      <InfoCard title="Seats">
        Sit facing each other with the phone between you.{" "}
        <span style={{ color: red.color }} className="font-semibold">
          {red.name}
        </span>{" "}
        plays from the near end,{" "}
        <span style={{ color: blue.color }} className="font-semibold">
          {blue.name}
        </span>{" "}
        from the far end.
      </InfoCard>
    </SetupScreen>
  );
}

const THUMB_COLORS: Record<Tile, string> = {
  ".": "#5b6b3c",
  "#": "#8f8b82",
  c: "#b07a40",
  s: "#d9c58f",
  b: "#2f7a35",
  T: "#9c6b38",
  H: "#c08a4a",
  x: "#c0322b",
  "~": "#2f6f8f",
};

function MapThumb({ id }: { id: string }) {
  const map = buildMap(MAPS.find((m) => m.id === id)!);
  return (
    <svg
      viewBox={`0 0 ${COLS} ${ROWS}`}
      className="h-[60px] w-12 shrink-0 overflow-hidden rounded-md"
      shapeRendering="crispEdges"
    >
      {map.tiles.map((t, i) => (
        <rect key={i} x={i % COLS} y={Math.floor(i / COLS)} width={1} height={1} fill={THUMB_COLORS[t]} />
      ))}
    </svg>
  );
}
