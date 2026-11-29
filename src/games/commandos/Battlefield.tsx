"use client";

import { useEffect, useRef } from "react";
import { GameShell } from "@/components/GameShell";
import {
  COMMANDOS,
  createBattle,
  lineOfFire,
  resizeBattle,
  step,
  view,
  WEAPONS,
  zoneAt,
  type BattleConfig,
  type BattleState,
} from "./engine";
import { drawBattle, stickRadius, weaponButtonLocal, type StickView, type SticksView } from "./render";
import { playBattleEvents } from "./sounds";

interface Props {
  config: BattleConfig;
  onChangeSetup: () => void;
  onQuit: () => void;
}

export function Battlefield({ config, onChangeSetup, onQuit }: Props) {
  return (
    // Both top corners hold Blue's sticks (and the left and right strips
    // run the full height with 3–4 players), so pause sits top-centre.
    <GameShell onChangeSetup={onChangeSetup} onQuit={onQuit} pauseButton="top-center">
      {({ paused, pause, finish }) => (
        <Battle
          config={config}
          paused={paused}
          onPause={pause}
          onFinish={(w) => finish(COMMANDOS[w])}
        />
      )}
    </GameShell>
  );
}

/** A finger on one of the thumb sticks. Sticks float: they start where you touch. */
interface Grip {
  player: number;
  stick: "move" | "aim";
  view: StickView;
  /** When the finger went down and how far it has wandered (tap detection). */
  t0: number;
  travel: number;
  /** Last finger position (for the sniper crosshair's trackpad moves). */
  lx: number;
  ly: number;
}

/** A quick touch on MOVE that barely moved counts as a tap. */
const TAP_TIME = 250;
const TAP_GAP = 330;
/** After a double tap, how long to wait for a third (duck) before jumping. */
const THIRD_TAP_WAIT = 220;

/**
 * Sniper aiming: the aim stick drives a crosshair on the battlefield like a
 * trackpad (it moves SNIPER_GAIN × as far as your thumb, the same way on the
 * screen), so you pick direction and distance freely. It can't go past what
 * would stop the shot. Let go to fire at it; drag it back onto yourself
 * first to hold fire.
 */
const SNIPER_GAIN = 1.6;
/** Where the crosshair appears when you start aiming (tiles ahead). */
const SNIPER_START = 4;
/** Let go with the crosshair this close to yourself (tiles) to hold fire. */
const SNIPER_CANCEL = 1;

function Battle({
  config,
  paused,
  onPause,
  onFinish,
}: {
  config: BattleConfig;
  paused: boolean;
  onPause: () => void;
  onFinish: (winner: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  const callbacks = useRef({ onPause, onFinish });

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  useEffect(() => {
    callbacks.current = { onPause, onFinish };
  }, [onPause, onFinish]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let state: BattleState | null = null;
    let dpr = 1;
    let raf = 0;
    let last = performance.now();
    let reported = false;
    const grips = new Map<number, Grip>();
    // Sniper crosshair per player (tiles), while the aim stick is held.
    const players = config.players;
    const crosshair: ({ x: number; y: number } | null)[] = Array.from({ length: players }, () => null);
    /** Keep the crosshair on the map, in range, and short of anything that would stop the shot. */
    const clampCrosshair = (s: BattleState, i: number, q: { x: number; y: number }) => {
      const p = s.soldiers[i];
      const a = Math.atan2(q.y - p.y, q.x - p.x);
      const reach = lineOfFire(s, p, a, WEAPONS.sniper.range * (p.z >= 0.75 ? 1.3 : 1));
      const d = Math.min(Math.hypot(q.x - p.x, q.y - p.y), reach);
      return { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
    };
    // Taps in a row on each player's MOVE stick: 2 = jump, 3 = duck. A
    // double tap only jumps once it's clear no third tap is coming (or the
    // second touch turns into a hold or a drag), so ducking never hops first.
    const taps = Array.from({ length: players }, () => ({
      count: 0,
      lastUp: -1e9,
      pressAt: 0,
      jumpAt: null as number | null,
    }));
    const jumpNow = (player: number) => {
      const tp = taps[player];
      tp.jumpAt = null;
      tp.count = 0;
      if (state) state.controls[player].jump = true;
    };

    const fit = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      if (!state) {
        state = createBattle(config, rect.width, rect.height);
        if (process.env.NODE_ENV === "development") {
          (window as unknown as { __commandos: BattleState }).__commandos = state;
        }
      } else resizeBattle(state, rect.width, rect.height);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);

    const point = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    /** Stick value (-1…1 per axis, length ≤ 1) in screen directions. */
    const stickValue = (s: BattleState, v: StickView) => {
      const R = stickRadius(s);
      let x = (v.kx - v.ox) / R;
      let y = (v.ky - v.oy) / R;
      const m = Math.hypot(x, y);
      if (m > 1) {
        x /= m;
        y /= m;
      }
      return { x, y };
    };

    const onDown = (e: PointerEvent) => {
      e.preventDefault();
      if (!state || pausedRef.current) return;
      const { x, y } = point(e);
      const hit = zoneAt(state, x, y);
      if (!hit) return;
      const { player, zone, local } = hit;
      const wb = weaponButtonLocal(zone);
      if (local.x >= wb.x && local.x <= wb.x + wb.w && local.y >= wb.y && local.y <= wb.y + wb.h) {
        state.controls[player].switchWeapon = true;
        return;
      }
      // The half of the strip on each player's own left is MOVE, the right half AIM.
      const stick = local.x < zone.len / 2 ? "move" : "aim";
      for (const g of grips.values()) if (g.player === player && g.stick === stick) return;
      const now = performance.now();
      if (stick === "move") {
        const tp = taps[player];
        tp.count = now - tp.lastUp < TAP_GAP ? tp.count + 1 : 1;
        if (tp.count === 2) {
          tp.jumpAt = Infinity; // decided when this touch ends or turns into a hold
          tp.pressAt = now;
        } else if (tp.count === 3) {
          tp.jumpAt = null;
          tp.count = 0;
          state.controls[player].duck = true;
        }
      }
      if (stick === "aim" && state.soldiers[player].weapon === "sniper" && state.soldiers[player].vehicle === null) {
        const p = state.soldiers[player];
        crosshair[player] = clampCrosshair(state, player, {
          x: p.x + Math.cos(p.facing) * SNIPER_START,
          y: p.y + Math.sin(p.facing) * SNIPER_START,
        });
      }
      grips.set(e.pointerId, { player, stick, view: { ox: x, oy: y, kx: x, ky: y }, t0: now, travel: 0, lx: x, ly: y });
    };
    const onMove = (e: PointerEvent) => {
      const g = grips.get(e.pointerId);
      if (!g || !state) return;
      const { x, y } = point(e);
      const R = stickRadius(state);
      g.travel = Math.max(g.travel, Math.hypot(x - g.view.ox, y - g.view.oy));
      const ch = crosshair[g.player];
      if (g.stick === "aim" && ch) {
        // Trackpad: the crosshair follows the thumb's movement.
        const tile = view(state).tile;
        crosshair[g.player] = clampCrosshair(state, g.player, {
          x: ch.x + ((x - g.lx) * SNIPER_GAIN) / tile,
          y: ch.y + ((y - g.ly) * SNIPER_GAIN) / tile,
        });
      }
      g.lx = x;
      g.ly = y;
      // Double tap then drag: a running jump, straight away.
      if (g.stick === "move" && taps[g.player].jumpAt === Infinity && g.travel > R * 0.35) jumpNow(g.player);
      let dx = x - g.view.ox;
      let dy = y - g.view.oy;
      const d = Math.hypot(dx, dy);
      if (d > R * 1.6) {
        // Dragged far past the edge: the stick follows the thumb.
        g.view.ox += (dx / d) * (d - R * 1.6);
        g.view.oy += (dy / d) * (d - R * 1.6);
        dx = x - g.view.ox;
        dy = y - g.view.oy;
      }
      const m = Math.min(1, R / Math.max(1e-6, Math.hypot(dx, dy)));
      g.view.kx = g.view.ox + dx * m;
      g.view.ky = g.view.oy + dy * m;
    };
    const onUp = (e: PointerEvent) => {
      const g = grips.get(e.pointerId);
      grips.delete(e.pointerId);
      if (!g || !state) return;
      if (g.stick === "move") {
        const tp = taps[g.player];
        const now = performance.now();
        const quick = now - g.t0 < TAP_TIME && g.travel < stickRadius(state) * 0.35;
        if (tp.jumpAt === Infinity) {
          // Second tap released: give a third tap a moment, then jump.
          if (quick) {
            tp.lastUp = now;
            tp.jumpAt = now + THIRD_TAP_WAIT;
          } else jumpNow(g.player);
        } else if (quick) tp.lastUp = now;
        else tp.count = 0;
      }
      // Bombs are thrown, and the sniper fires, when you let go of the aim stick.
      const weapon = state.soldiers[g.player].weapon;
      if (g.stick === "aim" && weapon === "grenade" && e.type === "pointerup") {
        state.controls[g.player].throwAt = stickValue(state, g.view);
      }
      if (g.stick === "aim" && crosshair[g.player]) {
        // Fire at the crosshair, unless it was dragged back onto yourself.
        const ch = crosshair[g.player]!;
        const p = state.soldiers[g.player];
        const aimed = e.type === "pointerup" && Math.hypot(ch.x - p.x, ch.y - p.y) > SNIPER_CANCEL;
        if (aimed && p.weapon === "sniper") state.controls[g.player].fireAt = ch;
        crosshair[g.player] = null;
      }
    };
    const block = (ev: Event) => ev.preventDefault();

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

    const sticksFor = (): SticksView[] => {
      const out: SticksView[] = Array.from({ length: players }, () => ({ move: null, aim: null }));
      for (const g of grips.values()) out[g.player][g.stick] = g.view;
      return out;
    };

    const syncControls = (s: BattleState, sticks: SticksView[]) => {
      for (let i = 0; i < players; i++) {
        const c = s.controls[i];
        const mv = sticks[i].move;
        const am = sticks[i].aim;
        c.move = mv ? stickValue(s, mv) : { x: 0, y: 0 };
        c.aim = am ? stickValue(s, am) : { x: 0, y: 0 };
        c.aiming = am !== null;
        const ch = crosshair[i];
        // Switched weapon (or climbed into a vehicle) mid-aim
        if (ch && (s.soldiers[i].weapon !== "sniper" || s.soldiers[i].vehicle !== null)) crosshair[i] = null;
        c.target = crosshair[i] ? clampCrosshair(s, i, crosshair[i]!) : null;
      }
    };

    const frame = (now: number) => {
      // Schedule the next frame first, so one bad frame can never freeze the game.
      raf = requestAnimationFrame(frame);
      const dt = Math.min(1 / 30, (now - last) / 1000);
      last = now;
      if (!state) return;
      for (let player = 0; player < players; player++) {
        const tp = taps[player];
        if (tp.jumpAt === null) continue;
        // No third tap came (or the second touch is being held): jump.
        if (tp.jumpAt === Infinity ? now - tp.pressAt > TAP_TIME : now >= tp.jumpAt) jumpNow(player);
      }
      const sticks = sticksFor();
      if (!pausedRef.current) {
        syncControls(state, sticks);
        step(state, dt);
        try {
          playBattleEvents(state.events);
        } catch (err) {
          console.error("Sound failed", err);
        }
        state.events.length = 0;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawBattle(ctx, state, sticks, now);
      if (state.phase === "over" && !reported && state.winner !== null) {
        reported = true;
        const w = state.winner;
        setTimeout(() => callbacks.current.onFinish(w), 1800);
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
