/**
 * Commando Clash battlefields.
 *
 * Each map is a 12 × 15 tile grid. Only the top half (rows 0–7, Blue's side)
 * is written out; the bottom half is the same layout rotated 180°, so both
 * sides get exactly the same cover, high ground and spawn points.
 *
 * Tiles (`top`):
 *   .  open ground
 *   #  wall / building: tall, blocks movement and every shot
 *   c  wooden crate: low cover, can be shot apart
 *   s  sandbags (or concrete barriers): low cover, indestructible
 *   w  low wall, waist high: shots fly over it, but it hides anyone lying
 *      flat right behind it (jump over it, crawl along it)
 *   x  explosive barrel
 *   o  rock: round low cover
 *   Y  tree: round trunk that stops movement and shots
 *   b  bush: walk in to hide (you fade out until you fire)
 *   L  lamp post: lights the area at night
 *   T  watchtower deck: up a ladder, shoot over low cover
 *   H  ladder: the only way on or off a tower
 *   ~  water (ice on snow maps: slippery; lava on volcano maps: burns)
 *   2  Blue's start (mirrors to Red's start, 1)
 *   r  respawn point
 *
 * Ground height (`heights`, optional, same shape):
 *   .  normal ground
 *   1  high ground (hills, dunes, rooftops)
 *   2  higher still (summits, mesa tops, penthouses): only reached from high ground
 *   -  low ground (trenches, underpasses)
 *   u  ramp / stairs between normal and high ground
 *   ^  ramp / stairs between high ground and the level above it
 *   d  ramp down between normal and low ground
 * You can't walk up or down a drop, only along ramps; jumping lets you hop
 * down (never up).
 */

export type Tile = "." | "#" | "c" | "s" | "x" | "o" | "Y" | "b" | "L" | "T" | "H" | "~" | "w";

export type Theme =
  | "grass"
  | "jungle"
  | "city"
  | "snow"
  | "desert"
  | "swamp"
  | "volcano"
  | "autumn"
  | "ruins"
  | "beach";

export const COLS = 12;
export const ROWS = 15;

export interface MapDef {
  id: string;
  name: string;
  blurb: string;
  theme: Theme;
  night?: boolean;
  /** Rows 0–7. Row 7 is the middle row and must read the same reversed. */
  top: string[];
  heights?: string[];
}

export const MAPS: MapDef[] = [
  {
    id: "village",
    name: "Village",
    blurb: "Houses, crates and a watchtower on each flank.",
    theme: "grass",
    top: [
      "b...c..r..TT",
      ".##.##....TT",
      ".#...#.x..H.",
      ".#.2.c..s...",
      ".#####.bb.cc",
      "..cwww.b..s.",
      "~~..s.x...#.",
      "b~...##...~b",
    ],
  },
  {
    id: "jungle",
    name: "Jungle",
    blurb: "Thick bushes, a river through the middle, towers in the trees.",
    theme: "jungle",
    top: [
      "bbb..#..bb.2",
      "b.TT.#.c..b.",
      "..TTH..bbww.",
      ".b..s..b.x.b",
      "...bbY.#..bb",
      "c#..b.s#.b..",
      ".b..~~~~wwr.",
      "~~.b~~~~b.~~",
    ],
  },
  {
    id: "fortress",
    name: "Fortress",
    blurb: "A walled maze around one big central tower. Fight for the top.",
    theme: "grass",
    top: [
      "2..s..#...c.",
      ".x.s..#.r.c.",
      "ss...##..##.",
      "...c.www.#..",
      ".#..b.s.ww.b",
      ".#c.b.###..b",
      "..s.HTT..c..",
      "x.c..TT..c.x",
    ],
  },
  {
    id: "downtown",
    name: "Downtown",
    blurb: "City blocks, rooftops reached by stairs and a sunken underpass.",
    theme: "city",
    top: [
      "2...c....c..",
      "..L.##..b...",
      ".x..#....s..",
      "...www....c.",
      "c..ss..b..L.",
      "....#.ww.x..",
      ".b..#..ss...",
      "..c......c..",
    ],
    heights: [
      "......1111..",
      "......1111..",
      "......11u1..",
      "............",
      "............",
      ".---........",
      ".--d........",
      "............",
    ],
  },
  {
    id: "snow",
    name: "Frozen Pass",
    blurb: "Pine woods, rocky ridges and a frozen lake you'll slide across.",
    theme: "snow",
    top: [
      "Y..o..b..r.2",
      "....Y.c..Y..",
      ".o...~~~..o.",
      "...Y.~~~....",
      "c..www...Y..",
      "..o.Y..s...o",
      ".Y...ww..c..",
      "o..Y.~~.Y..o",
    ],
    heights: [
      "1111........",
      "1111........",
      "11u.........",
      "............",
      "........11..",
      "........1u..",
      "............",
      "............",
    ],
  },
  {
    id: "desert",
    name: "Dune Fort",
    blurb: "High dunes, a palm oasis and a dug-in trench by each fort.",
    theme: "desert",
    top: [
      "..o...#...2.",
      ".b....#..c..",
      "...Y.www..o.",
      "o..~~.##....",
      "...~~Y...b..",
      ".c.....s....",
      "...o.ww.b..c",
      ".s..o..o..s.",
    ],
    heights: [
      "........1111",
      "........111u",
      "............",
      "............",
      ".........---",
      ".........d..",
      "............",
      "............",
    ],
  },
  {
    id: "night",
    name: "Night Raid",
    blurb: "Trenches in the dark. Only lamps, torches and gunfire light the way.",
    theme: "grass",
    night: true,
    top: [
      "..s..b..s..2",
      ".L..TT....L.",
      "...HTT.c....",
      "s.www..o..s.",
      "...c....x...",
      ".o...L.ww.o.",
      "...b...c....",
      "s..o.LL.o..s",
    ],
    heights: [
      "............",
      "............",
      "............",
      "............",
      "------d.....",
      "............",
      "............",
      "............",
    ],
  },
  {
    id: "bayou",
    name: "Bayou",
    blurb: "Murky channels, reeds to hide in and a lookout on stilts. Mind the fog.",
    theme: "swamp",
    top: [
      "..b~~b..Y..2",
      "Y.~~~..b.TT.",
      ".b~b..##.TT.",
      "..b..c#..H..",
      "~~..Y.www.x.",
      "~b..s.~~b...",
      "r..b..~~..b.",
      "Y~.b....b.~Y",
    ],
  },
  {
    id: "volcano",
    name: "Magma Core",
    blurb: "A river of lava with two crossings. Jump it if you dare: lava burns.",
    theme: "volcano",
    top: [
      "2....o..#...",
      "..x.....#..o",
      ".o..~~.....r",
      "....~~..o...",
      "..#.www.s...",
      ".o..s...o.x.",
      ".~...~~...~.",
      "~~~.~~~~.~~~",
    ],
    heights: [
      ".........111",
      ".........111",
      "..........u.",
      "............",
      "............",
      "............",
      "............",
      "............",
    ],
  },
  {
    id: "autumn",
    name: "Autumn Woods",
    blurb: "Red and gold trees, a log cabin and a leafy hill to snipe from.",
    theme: "autumn",
    top: [
      "...Y..b..Y.2",
      ".Y...##.....",
      "..b..#c..Y..",
      "Y....bwwwb..",
      "....s...Y...",
      ".b...c.b...Y",
      "r..Y..~~.s..",
      "Y.b..YY..b.Y",
    ],
    heights: [
      "............",
      "............",
      "............",
      "111.........",
      "11u.........",
      "............",
      "............",
      "............",
    ],
  },
  {
    id: "temple",
    name: "Lost Temple",
    blurb: "Crumbling halls, rows of columns and a raised altar in the middle.",
    theme: "ruins",
    top: [
      "2..o.o..#..r",
      "...#....#...",
      ".##.#.b....o",
      "..o.ww~~.o..",
      "b.o..#~~....",
      ".ww....o..b.",
      "o.c.......#.",
      "..#......#..",
    ],
    heights: [
      "............",
      "............",
      "............",
      "............",
      "............",
      ".....u......",
      "....1111....",
      "....1111....",
    ],
  },
  {
    id: "beach",
    name: "Beach Head",
    blurb: "Waves on the shore, concrete bunkers and dunes behind the sand.",
    theme: "beach",
    top: [
      "~~~~~...#..2",
      "~~~~..o.#...",
      "~~~..s...s..",
      "~~.Y....c...",
      "~..o.ss...b.",
      "~.www.#..o..",
      "..Y..r.#....",
      ".b..s..s..b.",
    ],
    heights: [
      "............",
      "............",
      "..........u.",
      ".........111",
      ".........111",
      "..........u.",
      "............",
      "............",
    ],
  },
  {
    id: "neon",
    name: "Neon Nights",
    blurb: "Rain-soaked alleys at night, neon signs and a sunken plaza.",
    theme: "city",
    night: true,
    top: [
      "2...#...L...",
      "....#..c..x.",
      ".L..##...##.",
      ".wwc.....#..",
      "##...L.b.ww.",
      "...x...##.c.",
      ".c..b..#..L.",
      "..L..cc..L..",
    ],
    heights: [
      "............",
      "............",
      "......---...",
      "......--d...",
      "............",
      "............",
      "............",
      "............",
    ],
  },
  {
    id: "terraces",
    name: "Terraces",
    blurb: "Stepped hills round a summit in the middle. Climb two levels to rule it.",
    theme: "jungle",
    top: [
      "bb..Y...b..2",
      ".b.c...bb...",
      "...bb.s....Y",
      ".x.....b.c..",
      "b.....s...b.",
      ".r.b.ww.b...",
      "..c.b.....b.",
      "~~...ss...~~",
    ],
    heights: [
      "............",
      "............",
      "............",
      "............",
      "..u.........",
      "..11111111..",
      "..112222^1..",
      "..11222211..",
    ],
  },
  {
    id: "mesa",
    name: "Mesa Canyon",
    blurb: "Two tall mesas, rocky shoulders below them and a canyon winding through.",
    theme: "desert",
    top: [
      ".o.....b...2",
      "......Y.....",
      ".s...c...o..",
      "....b...s...",
      "..c...ww....",
      ".r....b...o.",
      "..o.Y...x...",
      "c..o....o..c",
    ],
    heights: [
      "2221........",
      "2221........",
      "22^1........",
      "111u....111.",
      ".........u..",
      "............",
      "........----",
      "----d..d----",
    ],
  },
  {
    id: "peaks",
    name: "Twin Peaks",
    blurb: "A snowy summit behind each side, ridges between and a frozen lake.",
    theme: "snow",
    top: [
      "Y...Y...o..2",
      "..c....Y....",
      ".o....~~.s..",
      "...Y..~~....",
      "c.......Y...",
      "..ww...o....",
      "..b...Y...c.",
      ".....oo.....",
    ],
    heights: [
      "........1122",
      "........1122",
      "........11^2",
      ".........u11",
      "..........1u",
      "............",
      "111.........",
      "1u........u1",
    ],
  },
  {
    id: "skyline",
    name: "Skyline",
    blurb: "Rooftops on two levels, stairs between them. Snipe from the penthouse.",
    theme: "city",
    top: [
      "2.....c.....",
      ".....b.....x",
      ".x....c..s..",
      "...c........",
      "....s.......",
      "......c.....",
      "..........b.",
      "..ww....ww..",
    ],
    heights: [
      "11..........",
      "11u.........",
      "............",
      "...111111...",
      "...1222^1...",
      "...1222111..",
      "...u........",
      "............",
    ],
  },
];

export interface Spawn {
  x: number;
  y: number;
  /** The player who starts here, if any. */
  player: number | null;
}

export interface BuiltMap {
  tiles: Tile[];
  /** Ground height of each tile (see the legend above). */
  ground: number[];
  spawns: Spawn[];
}

const HEIGHT: Record<string, number> = { ".": 0, "1": 1, "2": 2, "-": -1, u: 0.5, "^": 1.5, d: -0.5 };

/** Expand a map's top half into the full, rotationally symmetric grid. */
export function buildMap(def: MapDef): BuiltMap {
  const mirror = (half: string[], swap = (ch: string) => ch) => {
    if ([...half[7]].reverse().join("") !== half[7]) throw new Error(`${def.id}: middle row isn't symmetric`);
    const rows: string[] = [];
    for (let r = 0; r < ROWS; r++) {
      if (r <= 7) rows.push(half[r]);
      else rows.push([...half[ROWS - 1 - r]].reverse().map(swap).join(""));
    }
    return rows;
  };
  const rows = mirror(def.top, (ch) => (ch === "2" ? "1" : ch));
  const hrows = mirror(def.heights ?? Array.from({ length: 8 }, () => ".".repeat(COLS)));
  const tiles: Tile[] = [];
  const ground: number[] = [];
  const spawns: Spawn[] = [];
  rows.forEach((row, y) => {
    if (row.length !== COLS || hrows[y].length !== COLS) throw new Error(`${def.id}: row ${y} is the wrong width`);
    [...row].forEach((ch, x) => {
      if (ch === "1" || ch === "2" || ch === "r") {
        spawns.push({ x: x + 0.5, y: y + 0.5, player: ch === "1" ? 0 : ch === "2" ? 1 : null });
        tiles.push(".");
      } else tiles.push(ch as Tile);
      ground.push(HEIGHT[hrows[y][x]] ?? 0);
    });
  });
  return { tiles, ground, spawns };
}
