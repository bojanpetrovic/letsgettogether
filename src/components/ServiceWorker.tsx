"use client";

import { useEffect } from "react";
import { startPwa } from "@/lib/pwa";

/** Starts offline support on whichever page the app is opened at. */
export function ServiceWorker() {
  useEffect(() => startPwa(), []);
  return null;
}
