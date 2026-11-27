import type { Metadata } from "next";
import { Football } from "@/games/football/Football";

export const metadata: Metadata = {
  title: "Finger Football · Let's Get Together",
};

export default function Page() {
  return <Football />;
}
