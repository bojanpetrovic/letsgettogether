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
  {
    slug: "boxing",
    title: "Boxing",
    tagline: "Punch, guard, parry. Don't punch yourself out.",
    players: "2 players",
    colors: ["#ff4d6d", "#3d9bff", "#3d9bff", "#ff4d6d"],
  },
  {
    slug: "football",
    title: "Finger Football",
    tagline: "Flick, pass and shoot with your fingers.",
    players: "2 players",
    colors: ["#3d9bff", "#176131", "#f8f8f8", "#ff4d6d"],
  },
  {
    slug: "racing",
    title: "Mini Racers",
    tagline: "Wheel, gas, brake. Ten tracks, first to the flag.",
    players: "2 players",
    colors: ["#ff4d6d", "#3b3b47", "#1b4a2a", "#3d9bff"],
  },
  {
    slug: "commandos",
    title: "Commando Clash",
    tagline: "Grab a gun, take cover, climb the tower. Last one standing.",
    players: "2–4 players",
    colors: ["#ff4d6d", "#5b6b3c", "#9c6b38", "#3d9bff"],
  },
  {
    slug: "pool",
    title: "8-Ball Pool",
    tagline: "One finger bridges, the other swipes the cue. Sink the 8.",
    players: "2 players",
    colors: ["#ff4d6d", "#1a7a4a", "#f6c519", "#3d9bff"],
  },
  {
    slug: "foosball",
    title: "Foosball",
    tagline: "Two thumbs, eight rods. Slide, flick, score.",
    players: "2 players",
    colors: ["#ff4d6d", "#2f9a55", "#c9c9d2", "#3d9bff"],
  },
  {
    slug: "bomb-squad",
    title: "Bomb Squad",
    tagline: "Solve sums together, toss the answers round. Beat the clock!",
    players: "2–4 players, together",
    colors: ["#ff4d6d", "#c62828", "#ffd23d", "#3d9bff"],
  },
  {
    slug: "silo-strike",
    title: "Silo Strike",
    tagline: "Aim, fire, shoot their missiles down. Last silo standing.",
    players: "2–4 players",
    colors: ["#ff4d6d", "#ffd23d", "#16203a", "#3d9bff"],
  },
];
