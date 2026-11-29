"use client";

import { useEffect, useSyncExternalStore } from "react";

/* ------------------------------------------------------------------ */
/* Fullscreen                                                          */
/* ------------------------------------------------------------------ */

type WebkitDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type WebkitElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

export function canFullscreen(): boolean {
  if (typeof document === "undefined") return false;
  const d = document as WebkitDocument;
  return Boolean(d.fullscreenEnabled || d.webkitFullscreenEnabled);
}

export function isFullscreen(): boolean {
  if (typeof document === "undefined") return false;
  const d = document as WebkitDocument;
  return Boolean(d.fullscreenElement || d.webkitFullscreenElement);
}

/**
 * Running inside the Android app (the APK built with Capacitor, which adds
 * "TogetherApp" to the user agent; see capacitor.config.ts). The app is
 * fullscreen, portrait and keeps the screen on by itself.
 */
export function isNativeApp(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent.includes("TogetherApp");
}

/** Launched from the home screen (PWA) or the Android app — already has no browser chrome. */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    isNativeApp() ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Must be called from a user gesture (tap handler).
 * Android Chrome: real fullscreen + portrait lock.
 * iPhone Safari: no-op (unsupported) — use "Add to Home Screen" instead.
 */
export async function enterFullscreen(): Promise<void> {
  if (isNativeApp() || isFullscreen() || !canFullscreen()) return;
  const el = document.documentElement as WebkitElement;
  try {
    if (el.requestFullscreen) {
      await el.requestFullscreen({ navigationUI: "hide" });
    } else {
      await el.webkitRequestFullscreen?.();
    }
  } catch {
    return;
  }
  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (o: string) => Promise<void>;
    };
    await orientation.lock?.("portrait");
  } catch {
    // Orientation lock is optional; many browsers refuse it.
  }
}

export async function exitFullscreen(): Promise<void> {
  if (!isFullscreen()) return;
  const d = document as WebkitDocument;
  try {
    if (d.exitFullscreen) await d.exitFullscreen();
    else await d.webkitExitFullscreen?.();
  } catch {
    // ignore
  }
}

function subscribeFullscreen(cb: () => void) {
  document.addEventListener("fullscreenchange", cb);
  document.addEventListener("webkitfullscreenchange", cb);
  return () => {
    document.removeEventListener("fullscreenchange", cb);
    document.removeEventListener("webkitfullscreenchange", cb);
  };
}

export function useIsFullscreen(): boolean {
  return useSyncExternalStore(subscribeFullscreen, isFullscreen, () => false);
}

const noopSubscribe = () => () => {};

/** What the device can do, read once on the client (false during SSR). */
export function useDeviceInfo() {
  const fullscreenSupported = useSyncExternalStore(
    noopSubscribe,
    canFullscreen,
    () => false,
  );
  const standalone = useSyncExternalStore(
    noopSubscribe,
    isStandalone,
    () => false,
  );
  return { fullscreenSupported, standalone };
}

/* ------------------------------------------------------------------ */
/* Screen wake lock: keep the screen on while a game is running        */
/* ------------------------------------------------------------------ */

export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = async () => {
      try {
        const s = await navigator.wakeLock.request("screen");
        if (cancelled) s.release();
        else sentinel = s;
      } catch {
        // Denied (low battery, not visible, ...). Not critical.
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") acquire();
    };

    acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      sentinel?.release();
    };
  }, [active]);
}
