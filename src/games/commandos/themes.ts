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
};
