import { sfx } from "@/lib/sound";
import type { SiloEvent } from "./engine";

/** Play the sound for each game event (synthesised, see lib/sound.ts). */
export function playSiloEvents(events: SiloEvent[]) {
  let booms = 0;
  for (const e of events) {
    switch (e.type) {
      case "count":
        sfx.tone({ freq: 660, dur: 0.12, vol: 0.16, type: "triangle" });
        break;

      case "go":
        sfx.tone({ freq: 990, dur: 0.25, vol: 0.16, type: "triangle" });
        break;

      case "launch": // rising whoosh
        if (e.kind === "bomblet") break;
        sfx.noise({ dur: 0.45, vol: 0.13, filter: "bandpass", freq: 300, to: 2600, q: 1.2, attack: 0.02 });
        sfx.tone({ freq: 180, to: 520, dur: 0.3, vol: 0.06, type: "sawtooth" });
        if (e.kind === "mega") sfx.tone({ freq: 90, to: 260, dur: 0.5, vol: 0.12, type: "square" });
        break;

      case "empty": // dry click
        sfx.tone({ freq: 240, dur: 0.04, vol: 0.12, type: "square" });
        break;

      case "boom":
        // Cluster bombs make lots of booms in one frame: a few are enough.
        if (booms++ > 2) break;
        sfx.noise({ dur: e.big ? 1.1 : 0.55, vol: e.big ? 0.5 : 0.32, filter: "lowpass", freq: e.big ? 1400 : 2000, to: 80 });
        sfx.tone({ freq: e.big ? 85 : 120, to: 35, dur: e.big ? 0.8 : 0.4, vol: e.big ? 0.4 : 0.25 });
        break;

      case "intercept": // sharp crack
        sfx.noise({ dur: 0.12, vol: 0.25, filter: "highpass", freq: 1800 });
        sfx.tone({ freq: 1400, to: 500, dur: 0.12, vol: 0.08, type: "square" });
        break;

      case "hit": // metal crunch
        sfx.noise({ dur: 0.25, vol: 0.35, filter: "bandpass", freq: 700, q: 0.8 });
        sfx.tone({ freq: 220, to: 70, dur: 0.25, vol: 0.2, type: "sawtooth" });
        break;

      case "destroyed":
        sfx.noise({ dur: 1.4, vol: 0.5, filter: "lowpass", freq: 1200, to: 50 });
        sfx.tone({ freq: 70, to: 25, dur: 1.2, vol: 0.45 });
        sfx.tone({ freq: 440, to: 110, dur: 0.6, vol: 0.1, type: "sawtooth", delay: 0.1 });
        break;

      case "shielded": // energy ping
        sfx.tone({ freq: 900, to: 1800, dur: 0.18, vol: 0.14 });
        sfx.tone({ freq: 1350, dur: 0.3, vol: 0.08, delay: 0.05 });
        break;

      case "collect":
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          sfx.tone({ freq: f, dur: 0.12, vol: 0.12, type: "triangle", delay: i * 0.05 }),
        );
        break;

      case "reloaded":
        sfx.tone({ freq: 1200, dur: 0.03, vol: 0.04, type: "square" });
        break;

      case "eliminated":
        sfx.tone({ freq: 440, to: 55, dur: 0.9, vol: 0.2, type: "sawtooth", delay: 0.3 });
        break;

      case "over":
        [523.25, 659.25, 783.99].forEach((f, i) =>
          sfx.tone({ freq: f, dur: 0.16, vol: 0.14, type: "square", delay: i * 0.13 }),
        );
        sfx.tone({ freq: 1046.5, dur: 0.7, vol: 0.14, type: "square", delay: 3 * 0.13 });
        break;
    }
  }
}
