import type { Metadata } from "next";
import { PaddleBattle } from "@/games/paddle-battle/PaddleBattle";

export const metadata: Metadata = {
  title: "Paddle Battle · Let's Get Together",
};

export default function Page() {
  return <PaddleBattle />;
}
