import type { Metadata } from "next";
import { Foosball } from "@/games/foosball/Foosball";

export const metadata: Metadata = {
  title: "Foosball · Let's Get Together",
};

export default function Page() {
  return <Foosball />;
}
