import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Let's Get Together",
    short_name: "Together",
    description: "Party games for many players on one phone.",
    start_url: "/",
    display: "fullscreen",
    orientation: "portrait",
    background_color: "#0b0b1a",
    theme_color: "#0b0b1a",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
