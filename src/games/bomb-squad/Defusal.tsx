"use client";

import { useEffect, useRef, useState } from "react";
import { GameShell, type Winner } from "@/components/GameShell";
import { sfx } from "@/lib/sound";
import {
  canPick,
  canSlot,
  createBomb,
  pick,
  slot,
  step,
  toss,
  type BombConfig,
  type BombState,
} from "./engine";
import { inRect, layoutFor, toLocal, toScreen, zoneAt, type Layout } from "./layout";
import { RULES } from "./problems";
import { drawFrame, type Grab } from "./render";
import { playBombEvents } from "./sounds";

interface Props {
  config: BombConfig;
  onChangeSetup: () => void;
  onQuit: () => void;
}

export function Defusal({ config, onChangeSetup, onQuit }: Props) {
  return (
    <GameShell onChangeSetup={onChangeSetup} onQuit={onQuit} pauseButton="none">
      {({ paused, pause, finish }) => (
        <Playfield config={config} paused={paused} onPause={pause} onOver={finish} />
      )}
    </GameShell>
  );
}

/** How far (fraction of the zone's depth) a picked box must be flung to toss it. */
const TOSS_DISTANCE = 0.12;
/** ...or how fast (px/s, upwards). */
const TOSS_SPEED = 450;

interface Hold {
  player: number;
  kind: Grab["kind"];
  choice: number;
  startY: number;
  samples: { y: number; t: number }[];
}

function verdict(s: BombState): Winner {
  const secs = Math.ceil(s.time);
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  if (s.phase === "defused") {
    const strikes = s.strikes === 0 ? "no mistakes" : `${s.strikes} strike${s.strikes > 1 ? "s" : ""}`;
    return { name: "Bomb Squad", color: "#7dffa8", heading: "Bomb defused!", detail: `${clock} to spare, ${strikes}` };
  }
  const cut = s.cut.filter(Boolean).length;
  const why = s.cause === "strikes" ? "Three strikes" : "The clock ran out";
  return {
    name: "Bomb Squad",
    color: "#ff6a3d",
    heading: "BOOM!",
    detail: `${why}. ${cut} of ${s.cut.length} wires cut.`,
  };
}

interface PlayfieldProps {
  config: BombConfig;
  paused: boolean;
  onPause: () => void;
  onOver: (w: Winner) => void;
}

function Playfield({ config, paused, onPause, onOver }: PlayfieldProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  const callbacks = useRef({ onPause, onOver });
  const [pausePos, setPausePos] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  useEffect(() => {
    callbacks.current = { onPause, onOver };
  }, [onPause, onOver]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const state = createBomb(config);
    const choiceCount = RULES[config.difficulty].choices;
    let layout: Layout = layoutFor(config.players, 1, 1, choiceCount);
    let dpr = 1;
    let raf = 0;
    let last = performance.now();
    let reported = false;
    const holds = new Map<number, Hold>();
    const grabs = new Map<number, Grab>();

    if (process.env.NODE_ENV === "development") {
      (window as unknown as { __bombSquad: BombState }).__bombSquad = state;
    }

    const fit = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      layout = layoutFor(config.players, rect.width, rect.height, choiceCount);
      setPausePos(layout.pause);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);

    const point = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const release = (id: number) => {
      const h = holds.get(id);
      if (!h) return;
      holds.delete(id);
      grabs.delete(h.player);
    };

    const onDown = (e: PointerEvent) => {
      e.preventDefault();
      sfx.unlock();
      if (pausedRef.current) return;
      const { x, y } = point(e);
      const i = zoneAt(layout, x, y);
      if (i < 0 || grabs.has(i)) return;
      const z = layout.zones[i];
      const l = toLocal(z, x, y);
      const p = state.players[i];
      const begin = (kind: Grab["kind"], choice: number) => {
        holds.set(e.pointerId, { player: i, kind, choice, startY: l.y, samples: [{ y: l.y, t: e.timeStamp }] });
        grabs.set(i, { kind, choice, x: l.x, y: l.y });
      };
      if (p.picked) {
        // Anywhere in your zone grabs the picked box, ready to fling.
        begin("answer", -1);
        return;
      }
      if (canSlot(state, i) && inRect(z.inbox, l.x, l.y, 14)) {
        begin("inbox", -1);
        return;
      }
      if (canPick(state, i)) {
        const c = z.choices.findIndex((r) => inRect(r, l.x, l.y, 4));
        if (c >= 0 && pick(state, i, c)) begin("answer", c);
      }
    };

    const onMove = (e: PointerEvent) => {
      const h = holds.get(e.pointerId);
      if (!h) return;
      const { x, y } = point(e);
      const z = layout.zones[h.player];
      const l = toLocal(z, x, y);
      const g = grabs.get(h.player);
      if (g) {
        g.x = l.x;
        g.y = l.y;
      }
      h.samples.push({ y: l.y, t: e.timeStamp });
      while (h.samples.length > 2 && e.timeStamp - h.samples[0].t > 100) h.samples.shift();
    };

    const onUp = (e: PointerEvent) => {
      const h = holds.get(e.pointerId);
      if (!h) return;
      const { x, y } = point(e);
      const z = layout.zones[h.player];
      const l = toLocal(z, x, y);
      if (!pausedRef.current) {
        if (h.kind === "answer") {
          const first = h.samples[0];
          const dt = (e.timeStamp - first.t) / 1000;
          const speed = dt > 0.01 ? (l.y - first.y) / dt : 0;
          const dy = l.y - h.startY;
          if (dy < -z.lh * TOSS_DISTANCE || (speed < -TOSS_SPEED && dy < -8)) {
            toss(state, h.player, toScreen(z, l.x, l.y));
          }
        } else if (l.y < z.card.y + z.card.h + z.inbox.h * 0.3) {
          // Dropped on the problem: it goes in the gap.
          slot(state, h.player);
        }
      }
      release(e.pointerId);
    };
    const onCancel = (e: PointerEvent) => release(e.pointerId);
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
      if (!pausedRef.current) {
        step(state, dt);
        try {
          playBombEvents(state.events);
        } catch (err) {
          console.error("Sound failed", err);
        }
        state.events.length = 0;
      }
      // Drop grabs that no longer make sense (e.g. the bomb went off).
      for (const [i, g] of grabs) {
        const p = state.players[i];
        if ((g.kind === "answer" && !p.picked) || (g.kind === "inbox" && !p.inbox.length)) grabs.delete(i);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawFrame(ctx, state, layout, grabs, now);
      if (state.over && !reported) {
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

  return (
    <>
      <canvas ref={canvasRef} />
      {!paused && pausePos && (
        <button
          type="button"
          aria-label="Pause"
          onClick={onPause}
          className="absolute grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white/70 active:bg-white/25"
          style={{ left: pausePos.x, top: pausePos.y }}
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </svg>
        </button>
      )}
    </>
  );
}
