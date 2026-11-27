"use client";

import { useDeviceInfo } from "@/lib/device";

/**
 * iPhone Safari has no Fullscreen API; the only way to lose the browser
 * bars is to launch from the home screen. Show that tip only where needed.
 */
export function FullscreenTip() {
  const { fullscreenSupported, standalone } = useDeviceInfo();
  if (fullscreenSupported || standalone) return null;
  return (
    <p className="rounded-2xl border border-white/10 p-4 text-sm text-white/70">
      <span className="font-semibold text-white">Want fullscreen?</span> Tap
      the Share button, then <span className="font-semibold text-white">Add to
      Home Screen</span>, and open the games from that icon.
    </p>
  );
}
