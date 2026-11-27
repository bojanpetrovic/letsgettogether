"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { enterFullscreen } from "@/lib/device";
import { sfx, useMuted } from "@/lib/sound";
import { FullscreenTip } from "./FullscreenTip";

/** Shared page frame for a game's setup screen: back link, title, Start. */
export function SetupScreen({
  title,
  intro,
  onStart,
  children,
}: {
  title: string;
  intro: ReactNode;
  onStart: () => void;
  children: ReactNode;
}) {
  return (
    <main
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-7 px-5"
      style={{
        paddingTop: "calc(env(safe-area-inset-top) + 1.25rem)",
        paddingBottom: "calc(env(safe-area-inset-bottom) + 1.25rem)",
      }}
    >
      <div className="flex items-center justify-between">
        <Link href="/" className="text-sm text-white/60 active:text-white">
          ← All games
        </Link>
        <SoundToggle />
      </div>

      <header>
        <h1 className="text-4xl font-extrabold tracking-tight">{title}</h1>
        <p className="mt-2 text-white/60">{intro}</p>
      </header>

      {children}

      <FullscreenTip />

      <button
        type="button"
        onClick={() => {
          // Must run inside the tap handler: browsers only allow
          // fullscreen and audio after a user gesture.
          void enterFullscreen();
          sfx.unlock();
          onStart();
        }}
        className="mt-auto rounded-2xl bg-white py-4 text-xl font-extrabold text-background active:scale-[0.98]"
      >
        Start
      </button>
    </main>
  );
}

/** Speaker button that mutes/unmutes all game sounds (remembered). */
export function SoundToggle() {
  const [muted, setMuted] = useMuted();
  return (
    <button
      type="button"
      onClick={() => setMuted(!muted)}
      aria-pressed={!muted}
      className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm text-white/80 active:bg-white/20"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" />
        {muted ? (
          <path d="m16 9 5 6m0-6-5 6" />
        ) : (
          <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
        )}
      </svg>
      {muted ? "Sound off" : "Sound on"}
    </button>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-xs font-semibold uppercase tracking-widest text-white/50">
      {children}
    </h2>
  );
}

/** A selectable option tile. */
export function Choice({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex flex-col items-center gap-2 rounded-2xl border-2 p-3 transition-colors ${
        active
          ? "border-white bg-white/10"
          : "border-white/10 bg-white/[0.03] active:bg-white/10"
      }`}
    >
      {children}
    </button>
  );
}

/** Labelled row of option tiles. */
export function OptionGroup<T extends string | number>({
  label,
  options,
  value,
  onChange,
  render,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  render?: (v: T) => ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <Label>{label}</Label>
      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {options.map((o) => (
          <Choice key={o} active={value === o} onClick={() => onChange(o)}>
            {render ? render(o) : <span className="py-1 text-lg font-bold">{o}</span>}
          </Choice>
        ))}
      </div>
    </section>
  );
}

/** Grey card used for rules and legends. */
export function InfoCard({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white/5 p-4 text-sm text-white/70">
      {title && <p className="mb-2 font-semibold text-white">{title}</p>}
      {children}
    </section>
  );
}
