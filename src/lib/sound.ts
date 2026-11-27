"use client";

import { useSyncExternalStore } from "react";

/**
 * Tiny synthesiser for game sound effects (Web Audio, no audio files).
 *
 * Browsers only allow audio after a user gesture, so call `sfx.unlock()`
 * from a tap handler (the Start button does this) before playing.
 */

interface ToneOpts {
  freq: number;
  /** Slide to this frequency over the sound's duration. */
  to?: number;
  type?: OscillatorType;
  dur: number;
  vol?: number;
  attack?: number;
  /** Seconds from now. */
  delay?: number;
}

interface NoiseOpts {
  dur: number;
  vol?: number;
  filter?: BiquadFilterType;
  freq?: number;
  to?: number;
  q?: number;
  attack?: number;
  delay?: number;
}

export interface EngineSound {
  /** speed: 0 (idle) … 1 (top speed). */
  set(speed: number, throttle: boolean): void;
  silence(): void;
  stop(): void;
}

const STORAGE_KEY = "lgt-muted";

class Sfx {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private listeners = new Set<() => void>();
  muted = false;

  constructor() {
    if (typeof window !== "undefined") {
      this.muted = localStorage.getItem(STORAGE_KEY) === "1";
    }
  }

  /** Create/resume the audio context. Call from a tap/click handler. */
  unlock() {
    if (typeof window === "undefined") return;
    // iOS 16.4+: play even when the ring/silent switch is on.
    const session = (navigator as Navigator & { audioSession?: { type: string } })
      .audioSession;
    if (session) session.type = "playback";

    if (!this.ctx) {
      const Ctx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      // A compressor keeps many overlapping effects from clipping.
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      comp.connect(this.ctx.destination);
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.7;
      this.out.connect(comp);
      const len = this.ctx.sampleRate; // 1 second of white noise, reused
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setMuted(m: boolean) {
    this.muted = m;
    localStorage.setItem(STORAGE_KEY, m ? "1" : "0");
    if (!m) this.unlock();
    this.listeners.forEach((l) => l());
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  private ready(): AudioContext | null {
    if (this.muted || !this.ctx || !this.out || this.ctx.state !== "running") return null;
    return this.ctx;
  }

  tone({ freq, to, type = "sine", dur, vol = 0.2, attack = 0.005, delay = 0 }: ToneOpts) {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    const g = envelope(ctx, t, attack, dur, vol);
    osc.connect(g).connect(this.out!);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  noise({
    dur,
    vol = 0.2,
    filter = "bandpass",
    freq = 1000,
    to,
    q = 1,
    attack = 0.003,
    delay = 0,
  }: NoiseOpts) {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuf) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = envelope(ctx, t, attack, dur, vol);
    src.connect(f).connect(g).connect(this.out!);
    // Random start point so repeated noises don't sound identical.
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  /**
   * A continuous engine drone. Returns null until audio is unlocked; call
   * `set` every frame and `stop` when done. Respects mute.
   */
  engine(pitch = 1): EngineSound | null {
    const ctx = this.ready();
    if (!ctx) return null;
    const out = ctx.createGain();
    out.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 3;
    const a = ctx.createOscillator();
    a.type = "sawtooth";
    const b = ctx.createOscillator();
    b.type = "square";
    const bGain = ctx.createGain();
    bGain.gain.value = 0.4;
    a.connect(filter);
    b.connect(bGain).connect(filter);
    filter.connect(out).connect(this.out!);
    a.start();
    b.start();
    return {
      set: (speed: number, throttle: boolean) => {
        const t = ctx.currentTime;
        const s = Math.max(0, Math.min(1.2, speed));
        const f = (48 + 150 * s + (throttle ? 14 : 0)) * pitch;
        a.frequency.setTargetAtTime(f, t, 0.05);
        b.frequency.setTargetAtTime(f * 0.5, t, 0.05);
        filter.frequency.setTargetAtTime(300 + 1400 * s + (throttle ? 300 : 0), t, 0.05);
        const vol = this.muted ? 0 : 0.025 + 0.03 * s + (throttle ? 0.02 : 0);
        out.gain.setTargetAtTime(vol, t, 0.08);
      },
      silence: () => out.gain.setTargetAtTime(0, ctx.currentTime, 0.05),
      stop: () => {
        out.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
        a.stop(ctx.currentTime + 0.2);
        b.stop(ctx.currentTime + 0.2);
      },
    };
  }

  /** Referee's whistle: a high tone warbled by a fast LFO, plus breath. */
  whistle(dur = 0.35, delay = 0, vol = 0.14) {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(2750, t);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 38;
    const depth = ctx.createGain();
    depth.gain.value = 140;
    lfo.connect(depth).connect(osc.frequency);
    const g = envelope(ctx, t, 0.015, dur, vol);
    osc.connect(g).connect(this.out!);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + dur + 0.05);
    lfo.stop(t + dur + 0.05);
    this.noise({ dur, vol: vol * 0.25, filter: "bandpass", freq: 3000, q: 2, delay });
  }

  /** A struck bell: a few inharmonic partials with a long decay. */
  bell(freq: number, delay = 0, vol = 0.25, dur = 1.4) {
    [
      [1, 1],
      [2.0, 0.5],
      [2.76, 0.35],
      [5.4, 0.15],
    ].forEach(([ratio, v]) =>
      this.tone({ freq: freq * ratio, dur: dur / ratio ** 0.3, vol: vol * v, delay }),
    );
  }
}

function envelope(ctx: AudioContext, t: number, attack: number, dur: number, vol: number) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  return g;
}

export const sfx = new Sfx();

export function useMuted(): [boolean, (m: boolean) => void] {
  const muted = useSyncExternalStore(
    sfx.subscribe,
    () => sfx.muted,
    () => false,
  );
  return [muted, (m) => sfx.setMuted(m)];
}
