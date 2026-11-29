import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Plain files (out/), so the whole app can be served from home and saved
  // on the phone for offline play (see scripts/build-sw.mjs and home-server.mjs).
  output: "export",
  trailingSlash: true,
  // Let phones on the local network load the dev server (http://<your-LAN-IP>:3100).
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*", "*.local"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
