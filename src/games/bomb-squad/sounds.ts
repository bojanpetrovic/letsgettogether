import { sfx } from "@/lib/sound";
import type { BombEvent } from "./engine";

/** Play the sound for each game event (synthesised, see lib/sound.ts). */
export function playBombEvents(events: BombEvent[]) {
  for (const e of events) {
    switch (e.type) {
      case "count":
        sfx.tone({ freq: 660, dur: 0.12, vol: 0.16, type: "triangle" });
        break;

      case "go":
        sfx.tone({ freq: 990, dur: 0.25, vol: 0.16, type: "triangle" });
        sfx.tone({ freq: 1320, dur: 0.2, vol: 0.08, type: "triangle", delay: 0.05 });
        break;

      case "tick": {
        // The clock ticks every second, faster and higher near the end.
        const urgent = e.left <= 10;
        sfx.tone({ freq: urgent ? 1500 : 1100, dur: 0.035, vol: urgent ? 0.12 : 0.06, type: "square" });
        if (e.left <= 5) sfx.tone({ freq: 1500, dur: 0.035, vol: 0.1, type: "square", delay: 0.5 });
        break;
      }

      case "right":
        sfx.tone({ freq: 784, dur: 0.1, vol: 0.14, type: "triangle" });
        sfx.tone({ freq: 1175, dur: 0.16, vol: 0.12, type: "triangle", delay: 0.07 });
        break;

      case "wrong":
        sfx.tone({ freq: 140, dur: 0.35, vol: 0.2, type: "sawtooth" });
        sfx.tone({ freq: 147, dur: 0.35, vol: 0.14, type: "square" });
        break;

      case "slot": // click into place
        sfx.tone({ freq: 520, to: 880, dur: 0.06, vol: 0.14, type: "square" });
        sfx.noise({ dur: 0.03, vol: 0.12, filter: "highpass", freq: 2500 });
        break;

      case "toss": // whoosh
        sfx.noise({ dur: 0.35, vol: 0.12, filter: "bandpass", freq: 400, to: 2200, q: 1.4, attack: 0.08 });
        break;

      case "land": // soft thud into the tray
        sfx.tone({ freq: 220, to: 120, dur: 0.1, vol: 0.18, type: "triangle" });
        sfx.noise({ dur: 0.05, vol: 0.08, filter: "lowpass", freq: 1200 });
        break;

      case "cut": // snip!
        sfx.noise({ dur: 0.05, vol: 0.25, filter: "highpass", freq: 3500 });
        sfx.tone({ freq: 2200, to: 900, dur: 0.07, vol: 0.1, type: "square", delay: 0.02 });
        sfx.tone({ freq: 660, dur: 0.18, vol: 0.12, type: "triangle", delay: 0.12 });
        break;

      case "defused": // winding-down beep, then a fanfare
        sfx.tone({ freq: 880, to: 220, dur: 0.5, vol: 0.12, type: "sine" });
        [523.25, 659.25, 783.99].forEach((f, i) =>
          sfx.tone({ freq: f, dur: 0.16, vol: 0.14, type: "square", delay: 0.55 + i * 0.13 }),
        );
        sfx.tone({ freq: 1046.5, dur: 0.7, vol: 0.14, type: "square", delay: 0.55 + 3 * 0.13 });
        break;

      case "boom":
        sfx.noise({ dur: 2.2, vol: 0.6, filter: "lowpass", freq: 1800, to: 60, attack: 0.005 });
        sfx.tone({ freq: 90, to: 25, dur: 1.4, vol: 0.5 });
        sfx.noise({ dur: 0.25, vol: 0.4, filter: "highpass", freq: 1500 });
        break;
    }
  }
}
