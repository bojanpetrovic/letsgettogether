import type { Metadata } from "next";
import { Commandos } from "@/games/commandos/Commandos";

export const metadata: Metadata = {
  title: "Commando Clash · Let's Get Together",
};

export default function Page() {
  return <Commandos />;
}
