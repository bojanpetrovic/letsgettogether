"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { InfoCard, Label, OptionGroup, SetupScreen } from "@/components/SetupUI";
import { Battlefield } from "./Battlefield";
import { COMMANDOS, SEATS, type BattleConfig, type PlayerCount, type WeaponId } from "./engine";
import { buildMap, COLS, MAPS, ROWS, type Tile } from "./maps";
import { PALETTES } from "./themes";

const PLAYER_OPTIONS = [2, 3, 4] as const;
const LIVES_OPTIONS = [3, 5, 7] as const;
const VEHICLE_OPTIONS = ["On", "Off"] as const;

const SEAT_WORDS = { bottom: "the near end", top: "the far end", left: "the left side", right: "the right side" };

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
  const [players, setPlayers] = useState<PlayerCount>(2);
  const [mapId, setMapId] = useState(MAPS[0].id);
  const [lives, setLives] = useState<(typeof LIVES_OPTIONS)[number]>(3);
  const [start, setStart] = useState("Pistol");
  const [vehicles, setVehicles] = useState<(typeof VEHICLE_OPTIONS)[number]>("On");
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

  return (
    <SetupScreen
      title="Commando Clash"
      intro="Two to four commandos, one battlefield. Grab weapons, use cover, climb the towers. Run out of energy and you lose a life; lose them all and you're out. Last one standing wins."
      onStart={() => setConfig({ players, mapId, lives, startWeapon: START_WEAPONS[start], vehicles: vehicles === "On" })}
    >
      <OptionGroup label="Players" options={PLAYER_OPTIONS} value={players} onChange={setPlayers} />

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
      <OptionGroup label="Tanks & choppers" options={VEHICLE_OPTIONS} value={vehicles} onChange={setVehicles} />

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
            or down off a ledge. <b className="text-white">Triple-tap</b> to drop flat and crawl (again to
            stand up): slower, harder to hit, and fully covered behind low cover or in a trench.
            <b className="text-white"> Low stone walls</b> are only waist high: shots fly over them,
            so they hide you only while you lie flat right behind one (and you can&apos;t shoot
            through one lying down: stand up to fire).
          </li>
          <li>
            <b className="text-white">Weapons you pick up</b> go in your bag. Tap the weapon box at
            the top of your side to switch. You lose them all if you go down.
          </li>
          <li>
            <b className="text-white">Tanks and choppers</b> turn up now and then (watch for the
            yellow ring where one lands). <b className="text-white">Walk into it</b> to climb in: the
            tank crushes crates and people and fires shells; the chopper flies over everything and
            sprays bullets down that cover can&apos;t stop. You can&apos;t be hurt inside, but the
            vehicle can be shot to pieces. It&apos;s yours until the fuel runs out, or{" "}
            <b className="text-white">double-tap MOVE</b> to jump out.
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
        {players === 2
          ? "Sit facing each other with the phone between you."
          : "Lay the phone flat in the middle and sit round it."}{" "}
        {COMMANDOS.slice(0, players).map((c, i) => (
          <span key={c.name}>
            <span style={{ color: c.color }} className="font-semibold">
              {c.name}
            </span>{" "}
            plays from {SEAT_WORDS[SEATS[i]]}
            {i < players - 2 ? ", " : i === players - 2 ? " and " : "."}
          </span>
        ))}
        {players > 2 && " The battlefield is smaller with more players, so the sides get room for their thumbs."}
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
      case "w":
        return "#b8b2a2";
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
        return g >= 1.75
          ? `color-mix(in srgb, ${pal.high} 70%, white)`
          : g >= 0.75
            ? pal.high
            : g <= -0.75
              ? pal.low
              : pal.ground[0];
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
