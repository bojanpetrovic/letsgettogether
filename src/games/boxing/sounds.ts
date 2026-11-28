import { sfx } from "@/lib/sound";
import type { FightEvent } from "./engine";

/** Play the sound for each fight event (synthesised, see lib/sound.ts). */
export function playFightEvents(events: FightEvent[]) {
  for (const e of events) {
    switch (e.type) {
      case "count":
        sfx.tone({ freq: 660, dur: 0.14, vol: 0.18, type: "triangle" });
        break;

      case "bell": // ding-ding: round starts
        sfx.bell(620);
        sfx.bell(620, 0.28);
        break;

      case "throw": // whoosh of the glove; tired punches are quieter
        if (e.upper) {
          // A deeper, rising swoop for the uppercut.
          sfx.noise({ dur: 0.3, vol: 0.08 + 0.1 * e.power, filter: "bandpass", freq: 250, to: 1600, q: 1.5, attack: 0.15 });
          break;
        }
        sfx.noise({
          dur: 0.13,
          vol: 0.05 + 0.08 * e.power,
          filter: "bandpass",
          freq: 500,
          to: 2200,
          q: 1.2,
          attack: 0.03,
        });
        break;

      case "hit": // body thump + glove smack, scaled by punch power
        sfx.tone({ freq: 170, to: 45, dur: 0.2, vol: 0.35 + 0.4 * e.power });
        sfx.noise({ dur: 0.09, vol: 0.2 + 0.3 * e.power, filter: "lowpass", freq: 1800, to: 400 });
        sfx.noise({ dur: 0.03, vol: 0.15 * e.power, filter: "highpass", freq: 2500 });
        if (e.upper) {
          // Extra crack and a crowd "ooh".
          sfx.tone({ freq: 95, to: 35, dur: 0.35, vol: 0.4 });
          sfx.noise({ dur: 0.9, vol: 0.09, filter: "bandpass", freq: 700, q: 0.7, attack: 0.15, delay: 0.08 });
        }
        break;

      case "block": // dull pad thud
        sfx.tone({ freq: 120, to: 70, dur: 0.09, vol: 0.25, type: "triangle" });
        sfx.noise({ dur: 0.06, vol: 0.18, filter: "bandpass", freq: 900, q: 0.8 });
        break;

      case "parry": // bright metallic ring
        sfx.tone({ freq: 1320, dur: 0.4, vol: 0.16 });
        sfx.tone({ freq: 1980, dur: 0.28, vol: 0.09 });
        sfx.noise({ dur: 0.05, vol: 0.15, filter: "highpass", freq: 3000 });
        break;

      case "guardBreak": // crunch
        sfx.noise({ dur: 0.22, vol: 0.4, filter: "lowpass", freq: 1200, to: 200 });
        sfx.tone({ freq: 220, to: 55, dur: 0.25, vol: 0.25, type: "sawtooth" });
        break;

      case "miss": // swish through thin air
        sfx.noise({ dur: 0.18, vol: 0.09, filter: "bandpass", freq: 1800, to: 700, q: 1.4 });
        break;

      case "tired": // soft "nope"
        sfx.tone({ freq: 260, to: 180, dur: 0.14, vol: 0.08, type: "triangle" });
        break;

      case "combo": // rising three-note sting
        [660, 880, 1320].forEach((f, i) =>
          sfx.tone({ freq: f, dur: 0.09, vol: 0.1, type: "square", delay: i * 0.05 }),
        );
        break;

      case "knockdown": // body hits the canvas, crowd gasps
        sfx.tone({ freq: 90, to: 30, dur: 0.45, vol: 0.5 });
        sfx.noise({ dur: 0.3, vol: 0.3, filter: "lowpass", freq: 600, to: 120 });
        sfx.noise({ dur: 1.6, vol: 0.12, filter: "bandpass", freq: 900, q: 0.6, attack: 0.2, delay: 0.15 });
        break;

      case "countBeat": // the referee's count, rising with each number
        sfx.tone({ freq: 300 + e.n * 25, dur: 0.12, vol: 0.16, type: "triangle" });
        break;

      case "mash": // little tap while struggling up
        sfx.tone({ freq: 500 + Math.random() * 120, dur: 0.03, vol: 0.05, type: "triangle" });
        break;

      case "getUp": // back on their feet: crowd cheers
        sfx.tone({ freq: 523, dur: 0.1, vol: 0.12, type: "triangle" });
        sfx.tone({ freq: 784, dur: 0.18, vol: 0.12, type: "triangle", delay: 0.09 });
        sfx.noise({ dur: 1.2, vol: 0.13, filter: "bandpass", freq: 1100, q: 0.5, attack: 0.15 });
        break;

      case "roundEnd": // ding-ding-ding
        sfx.bell(620);
        sfx.bell(620, 0.22);
        sfx.bell(620, 0.44);
        break;

      case "decision": // final bell, then a fanfare for the winner
        sfx.bell(520, 0.05, 0.3, 1.8);
        sfx.bell(520, 0.35, 0.3, 1.8);
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          sfx.tone({ freq: f, dur: i === 3 ? 0.6 : 0.15, vol: 0.12, type: "square", delay: 0.8 + i * 0.13 }),
        );
        sfx.noise({ dur: 2, vol: 0.12, filter: "bandpass", freq: 1100, q: 0.5, attack: 0.4, delay: 0.7 });
        break;

      case "ko": // final bell + crowd roar
        sfx.bell(520, 0.05, 0.3, 1.8);
        sfx.bell(520, 0.35, 0.3, 1.8);
        sfx.bell(520, 0.65, 0.3, 2.2);
        sfx.noise({ dur: 2.6, vol: 0.16, filter: "bandpass", freq: 1100, q: 0.5, attack: 0.5, delay: 0.1 });
        break;
    }
  }
}
