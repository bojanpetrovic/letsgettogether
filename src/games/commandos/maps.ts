/**
 * Commando Clash battlefields.
 *
 * Each map is a 12 × 15 tile grid. Only the top half (rows 0–7, Blue's side)
 * is written out; the bottom half is the same layout rotated 180°, so both
 * sides get exactly the same cover, towers and spawn points.
 *
 * Legend:
 *   .  open ground
 *   #  wall: tall, blocks movement and every shot
 *   c  wooden crate: low cover, blocks ground-level shots, can be shot apart
 *   s  sandbags: low cover, blocks ground-level shots, indestructible
 *   b  bush: walk in to hide (you fade out until you fire)
 *   T  watchtower deck: raised; shoot over low cover from up here
 *   H  ladder: the only way on or off a tower
 *   x  explosive barrel
 *   ~  water: slow to wade through
 *   2  Blue's start (mirrors to Red's start, 1)
 *   r  respawn point
 */

export type Tile = "." | "#" | "c" | "s" | "b" | "T" | "H" | "x" | "~";

export const COLS = 12;
export const ROWS = 15;

export interface MapDef {
  id: string;
  name: string;
  blurb: string;
  /** Rows 0–7. Row 7 is the middle row and must read the same reversed. */
  top: string[];
}

export const MAPS: MapDef[] = [
  {
    id: "village",
    name: "Village",
    blurb: "Houses, crates and a watchtower on each flank.",
    top: [
      "b...c..r..TT",
      ".##.##....TT",
      ".#...#.x..H.",
      ".#.2.c..s...",
      ".#####.bb.cc",
      "..c....b..s.",
      "~~..s.x...#.",
      "b~...##...~b",
    ],
  },
  {
    id: "jungle",
    name: "Jungle",
    blurb: "Thick bushes, a river through the middle, towers in the trees.",
    top: [
      "bbb..#..bb.2",
      "b.TT.#.c..b.",
      "..TTH..bb...",
      ".b..s..b.x.b",
      "...bb..#..bb",
      "c#..b.s#.b..",
      ".b..~~~~..r.",
      "~~.b~~~~b.~~",
    ],
  },
  {
    id: "fortress",
    name: "Fortress",
    blurb: "A walled maze around one big central tower. Fight for the top.",
    top: [
      "2..s..#...c.",
      ".x.s..#.r.c.",
      "ss...##..##.",
      "...c.....#..",
      ".#..b.s....b",
      ".#c.b.###..b",
      "..s.HTT..c..",
      "x.c..TT..c.x",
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
  spawns: Spawn[];
}

/** Expand a map's top half into the full, rotationally symmetric grid. */
export function buildMap(def: MapDef): BuiltMap {
  const top = def.top;
  const rows: string[] = [];
  for (let r = 0; r < ROWS; r++) {
    if (r < 7) rows.push(top[r]);
    else if (r === 7) rows.push(top[7]);
    else {
      rows.push(
        [...top[ROWS - 1 - r]]
          .reverse()
          .map((ch) => (ch === "2" ? "1" : ch))
          .join(""),
      );
    }
  }
  const tiles: Tile[] = [];
  const spawns: Spawn[] = [];
  rows.forEach((row, y) => {
    if (row.length !== COLS) throw new Error(`${def.id}: row ${y} is ${row.length} wide`);
    [...row].forEach((ch, x) => {
      if (ch === "1" || ch === "2" || ch === "r") {
        spawns.push({ x: x + 0.5, y: y + 0.5, player: ch === "1" ? 0 : ch === "2" ? 1 : null });
        tiles.push(".");
      } else tiles.push(ch as Tile);
    });
  });
  return { tiles, spawns };
}
