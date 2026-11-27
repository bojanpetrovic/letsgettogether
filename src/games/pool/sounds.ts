import { sfx } from "@/lib/sound";
import type { PoolEvent } from "./engine";

/** Avoid a machine-gun of clicks when many balls touch in one frame. */
let lastClick = 0;

/** Play the sound for each pool event (synthesised, see lib/sound.ts). */
export function playPoolEvents(events: PoolEvent[]) {
  for (const e of events) {
    switch (e.type) {
      case "strike": // cue tip on the ball
        sfx.tone({ freq: 1800, to: 900, dur: 0.05, vol: 0.12 + 0.2 * e.power, type: "triangle" });
        sfx.noise({ dur: 0.04, vol: 0.1 + 0.15 * e.power, filter: "bandpass", freq: 3000, q: 2 });
        break;

      case "click": {
        // Ball on ball: a bright clack, louder the harder they meet.
        const now = performance.now();
        if (now - lastClick < 25) break;
        lastClick = now;
        const k = Math.min(1, e.speed / 3);
        if (k < 0.02) break;
        sfx.tone({ freq: 2400 + Math.random() * 400, to: 1600, dur: 0.035, vol: 0.05 + 0.25 * k, type: "sine" });
        sfx.noise({ dur: 0.02, vol: 0.04 + 0.12 * k, filter: "highpass", freq: 3500 });
        break;
      }

      case "rail": {
        const k = Math.min(1, e.speed / 3);
        if (k < 0.03) break;
        sfx.tone({ freq: 160, to: 110, dur: 0.08, vol: 0.06 + 0.16 * k });
        break;
      }

      case "pocket": // drop and rattle into the pocket
        sfx.tone({ freq: 220, to: 120, dur: 0.12, vol: 0.2 });
        sfx.noise({ dur: 0.25, vol: 0.12, filter: "lowpass", freq: 700, delay: 0.06 });
        sfx.tone({ freq: 180, to: 160, dur: 0.06, vol: 0.08, delay: 0.2 });
        break;

      case "foul":
        sfx.tone({ freq: 220, dur: 0.18, vol: 0.14, type: "square" });
        sfx.tone({ freq: 160, dur: 0.3, vol: 0.14, type: "square", delay: 0.18 });
        break;

      case "turn":
        sfx.tone({ freq: 660, dur: 0.08, vol: 0.08, type: "triangle" });
        sfx.tone({ freq: 880, dur: 0.12, vol: 0.08, type: "triangle", delay: 0.08 });
        break;

      case "frame":
        [523.25, 659.25, 783.99].forEach((f, i) =>
          sfx.tone({ freq: f, dur: 0.2, vol: 0.13, type: "triangle", delay: i * 0.12 }),
        );
        break;

      case "match":
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          sfx.tone({ freq: f, dur: i === 3 ? 0.7 : 0.16, vol: 0.14, type: "square", delay: 0.3 + i * 0.13 }),
        );
        sfx.noise({ dur: 1.8, vol: 0.1, filter: "bandpass", freq: 1100, q: 0.5, attack: 0.4, delay: 0.3 });
        break;
    }
  }
}
