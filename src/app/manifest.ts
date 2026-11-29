import type { MetadataRoute } from "next";

// Written out once at build time (the app is exported as plain files).
export const dynamic = "force-static";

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
    id: "/",
    scope: "/",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
