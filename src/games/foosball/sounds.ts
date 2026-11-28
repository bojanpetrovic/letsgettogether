import { sfx } from "@/lib/sound";
import type { FoosEvent } from "./engine";

let lastTouch = 0;

/** Play the sound for each foosball event (synthesised, see lib/sound.ts). */
export function playFoosEvents(events: FoosEvent[]) {
  for (const e of events) {
    switch (e.type) {
      case "count":
        sfx.tone({ freq: 520, dur: 0.12, vol: 0.12, type: "square" });
        break;

      case "serve": // ball dropped in from the side
        sfx.tone({ freq: 300, to: 200, dur: 0.1, vol: 0.12 });
        sfx.noise({ dur: 0.25, vol: 0.06, filter: "lowpass", freq: 600, delay: 0.05 });
        break;

      case "touch": {
        // Plastic man on ball: a hard clack, louder the harder the hit.
        const now = performance.now();
        if (now - lastTouch < 30) break;
        lastTouch = now;
        const k = Math.min(1, e.speed / 4);
        if (k < 0.03) break;
        sfx.tone({ freq: 1300 + Math.random() * 300, to: 700, dur: 0.04, vol: 0.06 + 0.26 * k, type: "triangle" });
        sfx.noise({ dur: 0.03, vol: 0.05 + 0.15 * k, filter: "highpass", freq: 2500 });
        break;
      }

      case "wall": {
        const k = Math.min(1, e.speed / 4);
        if (k < 0.04) break;
        sfx.tone({ freq: 200, to: 120, dur: 0.07, vol: 0.05 + 0.18 * k });
        sfx.noise({ dur: 0.04, vol: 0.04 + 0.1 * k, filter: "lowpass", freq: 1200 });
        break;
      }

      case "goal": // thunk into the goal box, then the crowd
        sfx.tone({ freq: 150, to: 70, dur: 0.25, vol: 0.35 });
        sfx.noise({ dur: 0.2, vol: 0.2, filter: "lowpass", freq: 500 });
        sfx.noise({ dur: 1.6, vol: 0.13, filter: "bandpass", freq: 1100, q: 0.5, attack: 0.25, delay: 0.15 });
        break;

      case "dead":
        sfx.whistle(0.25, 0, 0.1);
        break;

      case "win":
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          sfx.tone({ freq: f, dur: i === 3 ? 0.7 : 0.16, vol: 0.14, type: "square", delay: 0.3 + i * 0.13 }),
        );
        break;
    }
  }
}
