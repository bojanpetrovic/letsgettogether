"use client";

import { useState } from "react";

/**
 * Reloads the page. Installed (home-screen) apps have no browser reload
 * button, so this is the way to pick up a new version.
 */
export function RefreshButton() {
  const [spinning, setSpinning] = useState(false);
  return (
    <button
      type="button"
      aria-label="Refresh"
      onClick={() => {
        setSpinning(true);
        window.location.reload();
      }}
      className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm text-white/80 active:bg-white/20"
    >
      <svg
        viewBox="0 0 24 24"
        className={`h-4 w-4 ${spinning ? "animate-spin" : ""}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M20 12a8 8 0 1 1-2.34-5.66" />
        <path d="M20 4v5h-5" />
      </svg>
      Refresh
    </button>
  );
}
