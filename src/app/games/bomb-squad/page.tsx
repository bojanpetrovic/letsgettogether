import type { Metadata } from "next";
import { BombSquad } from "@/games/bomb-squad/BombSquad";

export const metadata: Metadata = {
  title: "Bomb Squad · Let's Get Together",
};

export default function Page() {
  return <BombSquad />;
}
