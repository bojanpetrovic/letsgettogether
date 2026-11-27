import { sfx } from "@/lib/sound";
import type { MatchEvent } from "./engine";

/** Play the sound for each match event (synthesised, see lib/sound.ts). */
export function playMatchEvents(events: MatchEvent[]) {
  let walls = 0;
  for (const e of events) {
    switch (e.type) {
      case "count":
        sfx.tone({ freq: 660, dur: 0.12, vol: 0.15, type: "triangle" });
        break;

      case "whistle": // kick-off
        sfx.whistle(0.4);
        break;

      case "kick": // boot on ball: louder and sharper the harder the shot
        sfx.tone({ freq: 140 + 60 * e.power, to: 60, dur: 0.09, vol: 0.18 + 0.35 * e.power });
        sfx.noise({ dur: 0.04, vol: 0.1 + 0.25 * e.power, filter: "lowpass", freq: 2500 });
        break;

      case "trap": // soft control touch
        sfx.tone({ freq: 110, to: 80, dur: 0.06, vol: 0.12, type: "triangle" });
        break;

      case "wall":
        if (walls++ === 0) sfx.tone({ freq: 170, to: 120, dur: 0.06, vol: 0.09, type: "triangle" });
        break;

      case "post": // clang off the woodwork
        sfx.tone({ freq: 880, dur: 0.35, vol: 0.14 });
        sfx.tone({ freq: 2340, dur: 0.2, vol: 0.07 });
        sfx.noise({ dur: 0.04, vol: 0.12, filter: "highpass", freq: 2500 });
        break;

      case "goal": // net swish, crowd roar, rising cheer
        sfx.noise({ dur: 0.35, vol: 0.18, filter: "bandpass", freq: 1800, to: 600, q: 0.8 });
        sfx.noise({ dur: 2.2, vol: 0.18, filter: "bandpass", freq: 1000, q: 0.5, attack: 0.25, delay: 0.1 });
        [392, 523.25, 659.25].forEach((f, i) =>
          sfx.tone({ freq: f, dur: 0.18, vol: 0.1, type: "triangle", delay: 0.15 + i * 0.1 }),
        );
        break;

      case "final": // three blasts on the whistle
        sfx.whistle(0.25, 0.5);
        sfx.whistle(0.25, 0.85);
        sfx.whistle(0.7, 1.2);
        break;
    }
  }
}
