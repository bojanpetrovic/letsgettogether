import type { Metadata } from "next";
import { SiloStrike } from "@/games/silo-strike/SiloStrike";

export const metadata: Metadata = {
  title: "Silo Strike · Let's Get Together",
};

export default function Page() {
  return <SiloStrike />;
}
