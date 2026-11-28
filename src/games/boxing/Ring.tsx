"use client";

import { useEffect, useRef } from "react";
import { GameShell } from "@/components/GameShell";
import {
  buttonAt,
  buttonsFor,
  createFight,
  FIGHTER_STYLES,
  getUpTap,
  punch,
  resizeFight,
  setGuard,
  step,
  tapGuard,
  type FightConfig,
  type ButtonKind,
  type FightState,
  type HandIndex,
} from "./engine";
import { drawFight } from "./render";
import { playFightEvents } from "./sounds";
import { sfx } from "@/lib/sound";
import type { Winner } from "@/components/GameShell";

interface Props {
  config: FightConfig;
  onChangeSetup: () => void;
  onQuit: () => void;
}

export function Ring({ config, onChangeSetup, onQuit }: Props) {
  return (
    // Pause sits on the ring's left edge, away from both players' buttons.
    <GameShell onChangeSetup={onChangeSetup} onQuit={onQuit} pauseButton="middle-left">
      {({ paused, pause, finish }) => (
        <Fight config={config} paused={paused} onPause={pause} onOver={(s) => finish(verdict(s))} />
      )}
    </GameShell>
  );
}

/** The winner screen: who won and how. */
function verdict(s: FightState): Winner {
  const [red, blue] = s.fighters;
  if (s.winner === null) {
    return { name: "Draw", color: "#f1f1f7", heading: "It's a draw!", detail: `${red.points}–${blue.points} on points` };
  }
  const w = s.fighters[s.winner];
  const l = s.fighters[1 - s.winner];
  const detail =
    s.decision === "KO"
      ? `by knockout in round ${s.round}`
      : s.decision === "TKO"
        ? `three knockdowns: the referee stops it in round ${s.round}`
        : `on points, ${w.points}–${l.points}`;
  return { ...FIGHTER_STYLES[s.winner], detail };
}

/**
 * A finger held on a button. Guard stays up while it's held; and whichever
 * button it's on, sliding it steps the boxer that way. The button slides
 * along under the finger, so you can lean as far as you like without
 * slipping off it.
 */
interface Finger {
  fighter: number;
  hand: HandIndex;
  kind: ButtonKind;
  slot: number;
  x: number;
  y: number;
  /** Where it touched down, and how far the button was already dragged then. */
  x0: number;
  y0: number;
  dx0: number;
  dy0: number;
}

/** How far a held finger may be from its (wobbling) Guard button before slipping off. */
const GRIP = 1.6;
/** Leaning: ignored within this much of the centre, full speed from FULL_LEAN out (× radius). */
const LEAN_DEADZONE = 0.25;
const FULL_LEAN = 0.9;
/** A finger that wanders this far from its button stops counting. */
const LEAN_LOST = 2.6;
/** How quickly a released button springs back home (per second). */
const SPRING_BACK = 18;

function Fight({
  config,
  paused,
  onPause,
  onOver,
}: {
  config: FightConfig;
  paused: boolean;
  onPause: () => void;
  onOver: (s: FightState) => void;
}) {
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
    let state: FightState | null = null;
    let dpr = 1;
    let raf = 0;
    let last = performance.now();
    let reported = false;
    let lastLanded = 0;
    const fingers = new Map<number, Finger>();

    const fit = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      if (!state) {
        state = createFight(config, rect.width, rect.height);
        if (process.env.NODE_ENV === "development") {
          (window as unknown as { __boxing: FightState }).__boxing = state;
        }
      } else resizeFight(state, rect.width, rect.height);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);

    const point = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const onDown = (e: PointerEvent) => {
      e.preventDefault();
      sfx.unlock();
      if (!state || pausedRef.current) return;
      const { x, y } = point(e);
      if (state.phase === "down") {
        // Down on the canvas: any tap on your half of the screen helps you up.
        getUpTap(state, y > state.h / 2 ? 0 : 1);
        return;
      }
      const hit = buttonAt(state, x, y);
      if (!hit) return;
      const { fighter, button } = hit;
      if (button.kind === "punch") punch(state, fighter, button.hand);
      else tapGuard(state, fighter, button.hand);
      const d = state.drag[fighter][button.slot];
      fingers.set(e.pointerId, {
        fighter,
        hand: button.hand,
        kind: button.kind,
        slot: button.slot,
        x,
        y,
        x0: x,
        y0: y,
        dx0: d.x,
        dy0: d.y,
      });
    };
    const onMove = (e: PointerEvent) => {
      const g = fingers.get(e.pointerId);
      if (!g) return;
      const { x, y } = point(e);
      g.x = x;
      g.y = y;
    };
    const onUp = (e: PointerEvent) => {
      fingers.delete(e.pointerId);
    };
    const block = (e: Event) => e.preventDefault();

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("touchstart", block, { passive: false });
    canvas.addEventListener("contextmenu", block);

    const onHidden = () => {
      if (document.visibilityState === "hidden") callbacks.current.onPause();
    };
    document.addEventListener("visibilitychange", onHidden);

    /**
     * A guard is up while a finger stays on its Guard button (wobbling buttons
     * can slide out from under the finger, which drops the guard). Every held
     * finger also leans: how far it has dragged its button from home steps the
     * boxer. The button follows the finger, kept within the player's own half.
     */
    const syncFingers = (s: FightState, dt: number) => {
      const held = new Set<string>();
      for (const g of fingers.values()) {
        const key = `${g.fighter}:${g.slot}`;
        if (held.has(key)) continue; // two fingers on one button: the first one drags it
        held.add(key);
        const b = buttonsFor(s, g.fighter)[g.slot];
        const m = b.r * 0.3;
        const [top, bottom] = g.fighter === 0 ? [s.h / 2 + b.r, s.h - m] : [m, s.h / 2 - b.r];
        const want = { x: g.dx0 + g.x - g.x0, y: g.dy0 + g.y - g.y0 };
        const d = s.drag[g.fighter][g.slot];
        d.x = Math.max(m - b.homeX, Math.min(s.w - m - b.homeX, want.x));
        d.y = Math.max(top - b.homeY, Math.min(bottom - b.homeY, want.y));
      }
      // Let go of a button and it springs back to where it belongs.
      const back = Math.exp(-SPRING_BACK * dt);
      for (const i of [0, 1]) {
        s.drag[i].forEach((d, k) => {
          if (held.has(`${i}:${k}`)) return;
          d.x = Math.abs(d.x) < 0.3 ? 0 : d.x * back;
          d.y = Math.abs(d.y) < 0.3 ? 0 : d.y * back;
        });
      }

      const want = [
        [false, false],
        [false, false],
      ];
      const lean = [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
      ];
      for (const [id, g] of fingers) {
        const b = buttonsFor(s, g.fighter)[g.slot];
        const off = Math.hypot(g.x - b.x, g.y - b.y);
        if (g.kind === "guard" && off > b.r * GRIP) {
          fingers.delete(id); // slipped off: must press again
          continue;
        }
        if (off > b.r * LEAN_LOST) {
          fingers.delete(id);
          continue;
        }
        if (g.kind === "guard") want[g.fighter][g.hand] = true;
        // Lean = how far the finger has dragged the button from home (not
        // clamped, so a button stuck at the screen edge still leans fully).
        const dx = g.dx0 + g.x - g.x0;
        const dy = g.dy0 + g.y - g.y0;
        const d = Math.hypot(dx, dy);
        if (d > b.r * LEAN_DEADZONE) {
          const k = Math.min(1, (d - b.r * LEAN_DEADZONE) / (b.r * (FULL_LEAN - LEAN_DEADZONE)));
          lean[g.fighter].x += (dx / d) * k;
          lean[g.fighter].y += (dy / d) * k;
        }
      }
      for (const i of [0, 1]) {
        for (const h of [0, 1] as HandIndex[]) setGuard(s, i, h, want[i][h]);
        // Two thumbs leaning the same way don't go faster than one.
        const m = Math.hypot(lean[i].x, lean[i].y);
        s.move[i] = m > 1 ? { x: lean[i].x / m, y: lean[i].y / m } : lean[i];
      }
    };

    const frame = (now: number) => {
      // Schedule the next frame first, so one bad frame can never freeze the game.
      raf = requestAnimationFrame(frame);
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      if (state) {
        if (!pausedRef.current) {
          // Knocked down, resting between rounds or finished: hands off.
          if (state.phase !== "fight" && state.phase !== "intro") fingers.clear();
          syncFingers(state, dt);
          step(state, dt);
          try {
            playFightEvents(state.events);
          } catch (err) {
            // Sound is a nice-to-have: never let it stop the game.
            console.error("Sound failed", err);
          }
          state.events.length = 0;
          const landed = state.fighters[0].landed + state.fighters[1].landed;
          if (landed > lastLanded) navigator.vibrate?.(25);
          lastLanded = landed;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawFight(ctx, state, now);
        if (state.phase === "over" && !reported) {
          reported = true;
          // Let the K.O. (or the final bell) land on screen before the winner overlay.
          const s = state;
          setTimeout(() => callbacks.current.onOver(s), s.decision === "KO" || s.decision === "TKO" ? 1300 : 2200);
        }
      }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("touchstart", block);
      canvas.removeEventListener("contextmenu", block);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, [config]);

  return <canvas ref={canvasRef} />;
}
