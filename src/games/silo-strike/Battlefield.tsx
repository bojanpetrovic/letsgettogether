"use client";

import { useEffect, useRef } from "react";
import { GameShell, type Winner } from "@/components/GameShell";
import { sfx } from "@/lib/sound";
import {
  aim,
  arenaFor,
  createSilo,
  fire,
  resizeSilo,
  siloAt,
  step,
  unit,
  type SiloConfig,
  type SiloState,
} from "./engine";
import { drawFrame } from "./render";
import { playSiloEvents } from "./sounds";

interface Props {
  config: SiloConfig;
  onChangeSetup: () => void;
  onQuit: () => void;
}

export function Battlefield({ config, onChangeSetup, onQuit }: Props) {
  return (
    // Two players: the middle of the left edge is free. Three or four: the
    // corner above the square arena is.
    <GameShell onChangeSetup={onChangeSetup} onQuit={onQuit} pauseButton={config.players === 2 ? "middle-left" : "top-left"}>
      {({ paused, pause, finish }) => (
        <Playfield config={config} paused={paused} onPause={pause} onOver={finish} />
      )}
    </GameShell>
  );
}

/** The aim point moves this many times further than the finger, so a short drag reaches across the table. */
const AIM_GAIN = 3;
/** Drags shorter than this (fraction of the arena) don't fire, so a tap or a change of mind is safe. */
const MIN_DRAG = 0.035;
/** How close (fraction of the arena) a touch must start to a silo to grab it. */
const GRAB_REACH = 0.14;

interface Hold {
  player: number;
  silo: number;
  startX: number;
  startY: number;
  target: { x: number; y: number } | null;
}

function verdict(s: SiloState): Winner {
  if (s.winner === null) return { name: "Nobody", color: "#f1f1f7", heading: "Draw!", detail: "The last silos fell together." };
  const p = s.players[s.winner];
  const left = p.silos.filter((x) => x.hp > 0).length;
  return { name: p.name, color: p.color, detail: `${left} silo${left > 1 ? "s" : ""} still standing` };
}

interface PlayfieldProps {
  config: SiloConfig;
  paused: boolean;
  onPause: () => void;
  onOver: (w: Winner) => void;
}

function Playfield({ config, paused, onPause, onOver }: PlayfieldProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  const callbacks = useRef({ onPause, onOver });

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  useEffect(() => {
    callbacks.current = { onPause, onOver };
  }, [onPause, onOver]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let state: SiloState | null = null;
    let view = { x: 0, y: 0, w: 0, h: 0 };
    let screen = { w: 0, h: 0 };
    let dpr = 1;
    let raf = 0;
    let last = performance.now();
    let reported = false;
    const holds = new Map<number, Hold>();

    const fit = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      screen = { w: rect.width, h: rect.height };
      view = arenaFor(config.players, rect.width, rect.height);
      if (!state) {
        state = createSilo(config, view.w, view.h);
        if (process.env.NODE_ENV === "development") {
          (window as unknown as { __siloStrike: SiloState }).__siloStrike = state;
        }
      } else resizeSilo(state, view.w, view.h);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);

    /** Pointer position in arena coordinates. */
    const local = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left - view.x, y: e.clientY - rect.top - view.y };
    };

    const targetFor = (s: SiloState, h: Hold, x: number, y: number) => {
      const silo = s.players[h.player].silos[h.silo];
      const dx = x - h.startX;
      const dy = y - h.startY;
      if (Math.hypot(dx, dy) < unit(s) * MIN_DRAG) return null;
      const m = unit(s) * 0.02;
      return {
        x: Math.max(m, Math.min(s.w - m, silo.x + dx * AIM_GAIN)),
        y: Math.max(m, Math.min(s.h - m, silo.y + dy * AIM_GAIN)),
      };
    };

    const onDown = (e: PointerEvent) => {
      e.preventDefault();
      sfx.unlock();
      if (!state || pausedRef.current) return;
      const { x, y } = local(e);
      // Touches in the spare room beyond the arena still reach the silos on its edge.
      const cx = Math.max(0, Math.min(state.w, x));
      const cy = Math.max(0, Math.min(state.h, y));
      const found = siloAt(state, cx, cy, unit(state) * GRAB_REACH);
      if (!found) return;
      for (const h of holds.values()) if (h.player === found.player && h.silo === found.silo) return;
      holds.set(e.pointerId, { ...found, startX: x, startY: y, target: null });
    };

    const onMove = (e: PointerEvent) => {
      const h = holds.get(e.pointerId);
      if (!h || !state) return;
      const { x, y } = local(e);
      h.target = targetFor(state, h, x, y);
      aim(state, h.player, h.silo, h.target);
    };

    const onUp = (e: PointerEvent) => {
      const h = holds.get(e.pointerId);
      if (!h || !state) return;
      holds.delete(e.pointerId);
      aim(state, h.player, h.silo, null);
      const { x, y } = local(e);
      const target = targetFor(state, h, x, y);
      if (target && !pausedRef.current) fire(state, h.player, h.silo, target.x, target.y);
    };
    const onCancel = (e: PointerEvent) => {
      const h = holds.get(e.pointerId);
      holds.delete(e.pointerId);
      if (h && state) aim(state, h.player, h.silo, null);
    };
    const block = (e: Event) => e.preventDefault();

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onCancel);
    canvas.addEventListener("touchstart", block, { passive: false });
    canvas.addEventListener("contextmenu", block);

    const onHidden = () => {
      if (document.visibilityState === "hidden") callbacks.current.onPause();
    };
    document.addEventListener("visibilitychange", onHidden);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      if (!state) return;
      if (!pausedRef.current) {
        step(state, dt);
        try {
          playSiloEvents(state.events);
        } catch (err) {
          console.error("Sound failed", err);
        }
        state.events.length = 0;
        // A silo destroyed while it was being aimed drops the aim.
        for (const [id, h] of holds) {
          const p = state.players[h.player];
          if (!p.alive || p.silos[h.silo].hp <= 0) holds.delete(id);
        }
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawFrame(ctx, state, view, screen.w, screen.h, now);
      if (state.phase === "over" && !reported) {
        reported = true;
        callbacks.current.onOver(verdict(state));
      }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onCancel);
      canvas.removeEventListener("touchstart", block);
      canvas.removeEventListener("contextmenu", block);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, [config]);

  return <canvas ref={canvasRef} />;
}
