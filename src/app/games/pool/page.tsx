import type { Metadata } from "next";
import { Pool } from "@/games/pool/Pool";

export const metadata: Metadata = {
  title: "8-Ball Pool · Let's Get Together",
};

export default function Page() {
  return <Pool />;
}
