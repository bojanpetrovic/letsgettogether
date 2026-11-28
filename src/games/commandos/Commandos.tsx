"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { InfoCard, Label, OptionGroup, SetupScreen } from "@/components/SetupUI";
import { Battlefield } from "./Battlefield";
import { COMMANDOS, type BattleConfig, type WeaponId } from "./engine";
import { buildMap, COLS, MAPS, ROWS, type Tile } from "./maps";
import { PALETTES } from "./themes";

const LIVES_OPTIONS = [3, 5, 7] as const;

/** Starting weapon: the normal game starts with the pistol; the rest are for practice or a themed match. */
const START_WEAPONS: Record<string, WeaponId> = {
  Pistol: "pistol",
  "Machine gun": "mg",
  Shotgun: "shotgun",
  Sniper: "sniper",
  Rockets: "rocket",
  Bombs: "grenade",
};
const START_OPTIONS = Object.keys(START_WEAPONS);

export function Commandos() {
  const router = useRouter();
  const [mapId, setMapId] = useState(MAPS[0].id);
  const [lives, setLives] = useState<(typeof LIVES_OPTIONS)[number]>(3);
  const [start, setStart] = useState("Pistol");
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
      onStart={() => setConfig({ mapId, lives, startWeapon: START_WEAPONS[start] })}
    >
      <section className="flex flex-col gap-3">
        <Label>Battlefield</Label>
        <div className="grid grid-cols-3 gap-2">
          {MAPS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMapId(m.id)}
              aria-pressed={mapId === m.id}
              className={`flex flex-col items-center gap-1.5 rounded-2xl border-2 p-2 transition-colors ${
                mapId === m.id
                  ? "border-white bg-white/10"
                  : "border-white/10 bg-white/[0.03] active:bg-white/10"
              }`}
            >
              <MapThumb id={m.id} />
              <span className="text-center text-xs font-bold leading-tight">{m.name}</span>
            </button>
          ))}
        </div>
        <p className="text-sm leading-snug text-white/60">
          <b className="text-white">{MAPS.find((m) => m.id === mapId)!.name}:</b>{" "}
          {MAPS.find((m) => m.id === mapId)!.blurb}
        </p>
      </section>

      <OptionGroup label="Lives" options={LIVES_OPTIONS} value={lives} onChange={setLives} />
      <OptionGroup label="Start with" options={START_OPTIONS} value={start} onChange={setStart} />

      <InfoCard title="Your controls">
        <ul className="flex flex-col gap-1.5">
          <li>
            <b className="text-white">Left thumb:</b> move. <b className="text-white">Right thumb:</b>{" "}
            aim. Push it far to fire. Bombs are thrown when you let go: the further
            you push, the further they fly.
          </li>
          <li>
            <b className="text-white">Sniper:</b> touch the aim side and a crosshair appears with a zoomed
            scope. <b className="text-white">Slide your thumb to move it anywhere</b>, near or far (it
            stops at walls and cover in the way). <b className="text-white">Let go to shoot</b>; drag it back
            onto yourself first to hold fire.
          </li>
          <li>
            <b className="text-white">Pick up</b> weapons by walking over them: machine gun, shotgun,
            sniper, rockets, bombs. White boxes are med kits. A <b className="text-white">blue shield</b>{" "}
            soaks up most of the damage you take until it wears through.
          </li>
          <li>
            <b className="text-white">Double-tap MOVE</b> to jump: over crates, sandbags and rocks,
            or down off a ledge. <b className="text-white">Triple-tap</b> to duck (again to stand):
            slower, harder to hit, and fully covered behind low cover or in a trench.
          </li>
          <li>
            <b className="text-white">Weapons you pick up</b> go in your bag. Tap the weapon box at
            the top of your side to switch. You lose them all if you go down.
          </li>
          <li>
            <b className="text-white">Hide</b> in bushes (you fade out until you fire).{" "}
            <b className="text-white">Take the high ground</b>: hills, rooftops and towers (up ramps,
            stairs and ladders) let you shoot over crates and sandbags. Shoot crates open, and keep
            away from red barrels. On Magma Core, lava burns: jump over it.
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

function MapThumb({ id }: { id: string }) {
  const def = MAPS.find((m) => m.id === id)!;
  const map = buildMap(def);
  const pal = PALETTES[def.theme];
  const color = (t: Tile, g: number) => {
    switch (t) {
      case "#":
        return pal.wallTop;
      case "c":
        return "#b07a40";
      case "s":
        return pal.bags[0];
      case "x":
        return "#c0322b";
      case "o":
        return pal.rock[0];
      case "Y":
        return pal.tree[0];
      case "b":
        return pal.bush[0];
      case "T":
        return "#9c6b38";
      case "H":
        return "#c08a4a";
      case "L":
        return "#ffd23d";
      case "~":
        return pal.water;
      default:
        return g >= 0.75 ? pal.high : g <= -0.75 ? pal.low : pal.ground[0];
    }
  };
  return (
    <svg
      viewBox={`0 0 ${COLS} ${ROWS}`}
      className="aspect-[12/15] w-full overflow-hidden rounded-md"
      shapeRendering="crispEdges"
    >
      {map.tiles.map((t, i) => (
        <rect key={i} x={i % COLS} y={Math.floor(i / COLS)} width={1} height={1} fill={color(t, map.ground[i])} />
      ))}
      {def.night && <rect x={0} y={0} width={COLS} height={ROWS} fill="rgba(5,8,30,0.55)" />}
    </svg>
  );
}
