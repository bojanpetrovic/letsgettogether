import type { Theme } from "./maps";

/** Colours for each kind of battlefield. */
export interface Palette {
  /** Ground tile variations. */
  ground: string[];
  /** Specks of detail on the ground (tufts, pebbles, sparkle). */
  speck: string;
  /** High ground top and the cliff face below its edge. */
  high: string;
  cliff: string;
  /** Low ground (trench / underpass floor). */
  low: string;
  wall: string;
  wallTop: string;
  wallDark: string;
  water: string;
  waterLine: string;
  bush: [string, string];
  tree: [string, string];
  rock: [string, string];
  /** Sandbags (or barriers in the city). */
  bags: [string, string];
}

export const PALETTES: Record<Theme, Palette> = {
  grass: {
    ground: ["#5b6b3c", "#56663a", "#607040", "#59693b"],
    speck: "rgba(60,45,20,0.22)",
    high: "#7a8a4c",
    cliff: "#4a3f2a",
    low: "#4a4a30",
    wall: "#6d6a64",
    wallTop: "#8f8b82",
    wallDark: "#4a4843",
    water: "#2f6f8f",
    waterLine: "rgba(255,255,255,0.22)",
    bush: ["#2f7a35", "#38893d"],
    tree: ["#2c6b2f", "#4a9a45"],
    rock: ["#8b8b86", "#5f5f5a"],
    bags: ["#d9c58f", "#c9b27a"],
  },
  jungle: {
    ground: ["#3f5e2e", "#3a582a", "#446432", "#3d5b2c"],
    speck: "rgba(20,40,10,0.3)",
    high: "#55753a",
    cliff: "#3a2f1c",
    low: "#33452a",
    wall: "#6a6656",
    wallTop: "#8a856f",
    wallDark: "#45432f",
    water: "#2c6a6a",
    waterLine: "rgba(220,255,240,0.22)",
    bush: ["#1f6a2a", "#2b8233"],
    tree: ["#1c5a22", "#3a8a36"],
    rock: ["#7d8070", "#545748"],
    bags: ["#c9b98a", "#b5a473"],
  },
  city: {
    ground: ["#4a4c55", "#474952", "#4d4f58", "#45474f"],
    speck: "rgba(255,255,255,0.05)",
    high: "#5c5f6b",
    cliff: "#2a2b31",
    low: "#383a42",
    wall: "#5b6175",
    wallTop: "#7d849c",
    wallDark: "#3a3e4d",
    water: "#3a5a78",
    waterLine: "rgba(255,255,255,0.18)",
    bush: ["#2f6b3a", "#3c7d45"],
    tree: ["#2e6a35", "#4c8f4a"],
    rock: ["#8a8a92", "#5a5a62"],
    bags: ["#b9bcc6", "#a2a5b0"],
  },
  snow: {
    ground: ["#e6ecf2", "#dfe6ee", "#eaf0f5", "#e2e9f0"],
    speck: "rgba(120,140,170,0.18)",
    high: "#f4f7fa",
    cliff: "#8c98a8",
    low: "#c9d3de",
    wall: "#7d8590",
    wallTop: "#f2f5f8",
    wallDark: "#59606b",
    water: "#a9d6ec",
    waterLine: "rgba(255,255,255,0.7)",
    bush: ["#3d6b55", "#e8eef3"],
    tree: ["#1f4d3a", "#2e6a4f"],
    rock: ["#8e96a0", "#606872"],
    bags: ["#c9c0a6", "#b2a98f"],
  },
  desert: {
    ground: ["#d8b878", "#d2b172", "#ddbf80", "#d5b475"],
    speck: "rgba(140,90,40,0.18)",
    high: "#e6c98c",
    cliff: "#a77d45",
    low: "#b89a62",
    wall: "#c49a62",
    wallTop: "#ddb985",
    wallDark: "#8f6a3c",
    water: "#3aa5a0",
    waterLine: "rgba(255,255,255,0.3)",
    bush: ["#7a7a3a", "#94904a"],
    tree: ["#3d7a3a", "#5a9a45"],
    rock: ["#b08a5a", "#7d5f3a"],
    bags: ["#e3cf9a", "#cdb67f"],
  },
  swamp: {
    ground: ["#4d5a35", "#48552f", "#525f39", "#4a5732"],
    speck: "rgba(40,35,15,0.3)",
    high: "#5f6c40",
    cliff: "#3a3320",
    low: "#3c4428",
    wall: "#6b5537",
    wallTop: "#8a7150",
    wallDark: "#463622",
    water: "#3d5a3f",
    waterLine: "rgba(190,220,160,0.2)",
    bush: ["#5d7a32", "#76913c"],
    tree: ["#2d4a2a", "#3f5f35"],
    rock: ["#6f705e", "#4c4d3f"],
    bags: ["#bfae80", "#a8976a"],
  },
  volcano: {
    ground: ["#3b3432", "#37302e", "#403836", "#393230"],
    speck: "rgba(0,0,0,0.3)",
    high: "#4d4440",
    cliff: "#1f1a19",
    low: "#2c2624",
    wall: "#2b2628",
    wallTop: "#4a4246",
    wallDark: "#161214",
    water: "#ff6a1a",
    waterLine: "rgba(255,230,120,0.55)",
    bush: ["#5a4a3a", "#6e5a44"],
    tree: ["#2a2220", "#3a2e2a"],
    rock: ["#4f4744", "#2e2826"],
    bags: ["#8a7d6a", "#736755"],
  },
  autumn: {
    ground: ["#6b6a3a", "#666436", "#706f3e", "#686738"],
    speck: "rgba(70,40,15,0.25)",
    high: "#7f7c44",
    cliff: "#4d3a22",
    low: "#57532f",
    wall: "#7a5232",
    wallTop: "#9a6c44",
    wallDark: "#4f321c",
    water: "#3d6f82",
    waterLine: "rgba(255,255,255,0.22)",
    bush: ["#b5622a", "#cf7a33"],
    tree: ["#c2481f", "#e0902c"],
    rock: ["#8f8a7d", "#605b50"],
    bags: ["#d9c58f", "#c9b27a"],
  },
  ruins: {
    ground: ["#7d775f", "#78725a", "#827c64", "#7a745c"],
    speck: "rgba(50,70,30,0.25)",
    high: "#958e72",
    cliff: "#4f4a3a",
    low: "#625d48",
    wall: "#a09778",
    wallTop: "#bdb393",
    wallDark: "#6b644d",
    water: "#3f7f86",
    waterLine: "rgba(220,255,250,0.25)",
    bush: ["#3f6e2e", "#4f8236"],
    tree: ["#2f6a2c", "#4c8f3e"],
    rock: ["#c4bb9c", "#8b8369"],
    bags: ["#c9bd95", "#b2a67f"],
  },
  beach: {
    ground: ["#e8d49a", "#e3ce93", "#ecd9a1", "#e5d196"],
    speck: "rgba(150,110,60,0.16)",
    high: "#f0dfac",
    cliff: "#b89a5c",
    low: "#cdb77c",
    wall: "#9a9a92",
    wallTop: "#bdbdb4",
    wallDark: "#6c6c65",
    water: "#2f8fb8",
    waterLine: "rgba(255,255,255,0.55)",
    bush: ["#9aa04a", "#b3b65a"],
    tree: ["#3f8a3c", "#5fae4a"],
    rock: ["#9a8f80", "#6d6457"],
    bags: ["#d8c48c", "#c2ad76"],
  },
};
