import { sfx } from "@/lib/sound";
import type { GameEvent } from "./engine";

/** Each player's paddle has its own note so you can hear who hit it. */
const PLAYER_NOTES = [392, 523.25, 440, 587.33]; // G4, C5, A4, D5

/** Play the sound for each game event (synthesised, see lib/sound.ts). */
export function playPaddleEvents(events: GameEvent[]) {
  let walls = 0;
  for (const e of events) {
    switch (e.type) {
      case "count":
        sfx.tone({ freq: 660, dur: 0.12, vol: 0.16, type: "triangle" });
        break;

      case "serve":
        sfx.tone({ freq: 990, dur: 0.14, vol: 0.14, type: "triangle" });
        break;

      case "paddle": {
        // Pitch climbs as the ball speeds up.
        const f = PLAYER_NOTES[e.player] * (1 + 0.5 * Math.max(0, e.speed));
        sfx.tone({ freq: f, dur: 0.08, vol: 0.13, type: "square" });
        break;
      }

      case "wall":
        // Several balls can hit walls in one frame — one click is enough.
        if (walls++ === 0) sfx.tone({ freq: 210, dur: 0.05, vol: 0.1, type: "triangle" });
        break;

      case "lifeLost":
        if (e.eliminated) {
          sfx.tone({ freq: 440, to: 55, dur: 0.9, vol: 0.2, type: "sawtooth" });
          sfx.noise({ dur: 0.5, vol: 0.15, filter: "lowpass", freq: 900, to: 150 });
        } else {
          sfx.tone({ freq: 380, to: 95, dur: 0.35, vol: 0.18, type: "sawtooth" });
        }
        break;

      case "powerup":
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          sfx.tone({ freq: f, dur: 0.12, vol: 0.12, type: "triangle", delay: i * 0.05 }),
        );
        break;

      case "shield":
        sfx.tone({ freq: 900, to: 1800, dur: 0.18, vol: 0.14 });
        sfx.tone({ freq: 1350, dur: 0.3, vol: 0.08, delay: 0.05 });
        break;

      case "over": // little fanfare
        [523.25, 659.25, 783.99].forEach((f, i) =>
          sfx.tone({ freq: f, dur: 0.16, vol: 0.14, type: "square", delay: 0.25 + i * 0.13 }),
        );
        sfx.tone({ freq: 1046.5, dur: 0.7, vol: 0.14, type: "square", delay: 0.25 + 3 * 0.13 });
        break;
    }
  }
}
