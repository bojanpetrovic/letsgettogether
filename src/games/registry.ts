export interface GameInfo {
  slug: string;
  title: string;
  tagline: string;
  players: string;
  /** Accent colours for the game's card on the home page. */
  colors: string[];
}

/** Every game shown on the home page. Each one lives at /games/<slug>. */
export const GAMES: GameInfo[] = [
  {
    slug: "paddle-battle",
    title: "Paddle Battle",
    tagline: "Guard your edge. Last paddle standing wins.",
    players: "2–4 players",
    colors: ["#ff4d8d", "#3dd6ff", "#ffd23d", "#7dff6b"],
  },
];
