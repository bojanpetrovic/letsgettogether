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

      case "barrier": // soft rubbery boing off a padded bumper
        sfx.tone({ freq: 260, to: 170, dur: 0.12, vol: 0.08 + 0.12 * e.power, type: "triangle" });
        sfx.noise({ dur: 0.05, vol: 0.06 + 0.08 * e.power, filter: "lowpass", freq: 700 });
        break;

      case "wall":
        sfx.noise({ dur: 0.1, vol: 0.2, filter: "lowpass", freq: 900 });
        break;

      case "item": // slot-machine ticks, then a ding
        for (let i = 0; i < 6; i++) sfx.tone({ freq: 900 + i * 90, dur: 0.04, vol: 0.07, type: "square", delay: i * 0.11 });
        sfx.tone({ freq: 1568, dur: 0.25, vol: 0.12, type: "triangle", delay: 0.75 });
        break;

      case "oil": // glug + splat
        sfx.tone({ freq: 260, to: 120, dur: 0.18, vol: 0.14, type: "sine" });
        sfx.noise({ dur: 0.18, vol: 0.18, filter: "lowpass", freq: 700, delay: 0.08 });
        break;

      case "nitro": // whoosh up
        sfx.noise({ dur: 0.9, vol: 0.22, filter: "bandpass", freq: 400, to: 3000, q: 1.5, attack: 0.05 });
        sfx.tone({ freq: 220, to: 660, dur: 0.6, vol: 0.08, type: "sawtooth" });
        break;

      case "rocket":
        sfx.noise({ dur: 0.5, vol: 0.2, filter: "bandpass", freq: 600, to: 2400, q: 1.2, attack: 0.03 });
        sfx.tone({ freq: 140, to: 80, dur: 0.2, vol: 0.12 });
        break;

      case "blast":
        sfx.noise({ dur: 0.7, vol: 0.4, filter: "lowpass", freq: 1000, to: 120 });
        sfx.tone({ freq: 90, to: 30, dur: 0.5, vol: 0.35 });
        break;

      case "shield":
        sfx.tone({ freq: 440, to: 880, dur: 0.35, vol: 0.12, type: "triangle" });
        sfx.tone({ freq: 660, to: 1320, dur: 0.35, vol: 0.06, type: "sine", delay: 0.05 });
        break;

      case "blocked": // shield pops
        sfx.tone({ freq: 1200, to: 300, dur: 0.25, vol: 0.12, type: "triangle" });
        break;

      case "spin": // tyre screech
        sfx.noise({ dur: 0.8, vol: 0.18, filter: "bandpass", freq: 2600, to: 1500, q: 6 });
        sfx.tone({ freq: 700, to: 300, dur: 0.7, vol: 0.05, type: "sawtooth" });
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
