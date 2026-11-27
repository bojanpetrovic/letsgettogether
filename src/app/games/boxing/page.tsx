import type { Metadata } from "next";
import { Boxing } from "@/games/boxing/Boxing";

export const metadata: Metadata = {
  title: "Boxing · Let's Get Together",
};

export default function Page() {
  return <Boxing />;
}
