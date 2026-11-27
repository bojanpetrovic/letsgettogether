import { sfx } from "@/lib/sound";
import type { RaceEvent } from "./engine";

/** Play the sound for each race event (synthesised, see lib/sound.ts). */
export function playRaceEvents(events: RaceEvent[]) {
  for (const e of events) {
    switch (e.type) {
      case "count": // red light
        sfx.tone({ freq: 440, dur: 0.22, vol: 0.16, type: "square" });
        break;

      case "go": // green light
        sfx.tone({ freq: 880, dur: 0.55, vol: 0.18, type: "square" });
        break;

      case "lap":
        if (e.final) {
          // Final lap: a little three-note alert.
          [659.25, 783.99, 1046.5].forEach((f, i) =>
            sfx.tone({ freq: f, dur: 0.14, vol: 0.13, type: "triangle", delay: i * 0.09 }),
          );
        } else {
          sfx.tone({ freq: 784, dur: 0.12, vol: 0.12, type: "triangle" });
          sfx.tone({ freq: 1175, dur: 0.18, vol: 0.12, type: "triangle", delay: 0.09 });
        }
        break;

      case "bump":
        sfx.tone({ freq: 140, to: 60, dur: 0.14, vol: 0.2 + 0.3 * e.power });
        sfx.noise({ dur: 0.08, vol: 0.15 + 0.25 * e.power, filter: "lowpass", freq: 1500 });
        break;

      case "wall":
        sfx.noise({ dur: 0.1, vol: 0.2, filter: "lowpass", freq: 900 });
        break;

      case "finish": // chequered flag fanfare + crowd
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          sfx.tone({ freq: f, dur: i === 3 ? 0.6 : 0.15, vol: 0.14, type: "square", delay: i * 0.12 }),
        );
        sfx.noise({ dur: 2.2, vol: 0.14, filter: "bandpass", freq: 1100, q: 0.5, attack: 0.4 });
        break;
    }
  }
}
