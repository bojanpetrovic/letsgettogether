import type { CapacitorConfig } from "@capacitor/cli";

/**
 * The Android app (see README "Android app"): the exported site in out/,
 * packed into an APK so every game is on the phone and plays offline.
 */
const config: CapacitorConfig = {
  appId: "com.letsgettogether.games",
  appName: "Together",
  webDir: "out",
  // Lets the web code tell it's running inside the app (src/lib/device.ts).
  appendUserAgent: "TogetherApp",
  backgroundColor: "#0b0b1a",
  android: {
    // Games run fullscreen natively; no pinch-zoom or text selection fights.
    allowMixedContent: false,
  },
};

export default config;
