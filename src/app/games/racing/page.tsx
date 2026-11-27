import type { Metadata } from "next";
import { Racing } from "@/games/racing/Racing";

export const metadata: Metadata = {
  title: "Mini Racers · Let's Get Together",
};

export default function Page() {
  return <Racing />;
}
