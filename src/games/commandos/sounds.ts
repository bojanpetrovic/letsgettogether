import { sfx } from "@/lib/sound";
import type { BattleEvent } from "./engine";

/** Play the sound for each battle event (synthesised, see lib/sound.ts). */
export function playBattleEvents(events: BattleEvent[]) {
  for (const e of events) {
    switch (e.type) {
      case "count":
        sfx.tone({ freq: 440, dur: 0.18, vol: 0.15, type: "square" });
        break;

      case "go":
        sfx.tone({ freq: 660, dur: 0.12, vol: 0.16, type: "square" });
        sfx.tone({ freq: 880, dur: 0.4, vol: 0.16, type: "square", delay: 0.1 });
        break;

      case "shot":
        switch (e.weapon) {
          case "pistol":
            sfx.noise({ dur: 0.07, vol: 0.22, filter: "bandpass", freq: 1800, q: 0.8 });
            sfx.tone({ freq: 220, to: 90, dur: 0.06, vol: 0.12, type: "square" });
            break;
          case "mg":
            sfx.noise({ dur: 0.045, vol: 0.16, filter: "bandpass", freq: 2300, q: 0.9 });
            sfx.tone({ freq: 160, to: 80, dur: 0.04, vol: 0.08, type: "square" });
            break;
          case "shotgun":
            sfx.noise({ dur: 0.22, vol: 0.38, filter: "lowpass", freq: 1700, to: 400 });
            sfx.tone({ freq: 130, to: 45, dur: 0.18, vol: 0.25 });
            sfx.noise({ dur: 0.05, vol: 0.1, filter: "highpass", freq: 3000, delay: 0.35 }); // pump
            sfx.noise({ dur: 0.05, vol: 0.1, filter: "highpass", freq: 2500, delay: 0.45 });
            break;
          case "sniper":
            sfx.noise({ dur: 0.3, vol: 0.3, filter: "bandpass", freq: 3200, to: 900, q: 0.6 });
            sfx.tone({ freq: 1500, to: 180, dur: 0.14, vol: 0.12, type: "sawtooth" });
            break;
          case "cannon":
            sfx.noise({ dur: 0.7, vol: 0.5, filter: "lowpass", freq: 1300, to: 90, attack: 0.003 });
            sfx.tone({ freq: 75, to: 30, dur: 0.45, vol: 0.4 });
            break;
          case "minigun":
            sfx.noise({ dur: 0.035, vol: 0.12, filter: "bandpass", freq: 2000, q: 1 });
            break;
          case "rocket":
            sfx.noise({ dur: 0.6, vol: 0.22, filter: "bandpass", freq: 500, to: 2200, q: 1.2, attack: 0.04 });
            sfx.tone({ freq: 90, to: 60, dur: 0.2, vol: 0.18 });
            break;
          default:
            break;
        }
        break;

      case "throw":
        sfx.noise({ dur: 0.18, vol: 0.1, filter: "bandpass", freq: 900, to: 2400, q: 1.5, attack: 0.03 });
        break;

      case "hit":
        sfx.tone({ freq: 170, to: 70, dur: 0.09, vol: 0.2, type: "square" });
        sfx.noise({ dur: 0.05, vol: 0.12, filter: "lowpass", freq: 900 });
        break;

      case "ricochet":
        sfx.tone({ freq: 2600 + Math.random() * 800, to: 1300, dur: 0.12, vol: 0.05 });
        break;

      case "crate":
        sfx.noise({ dur: 0.08, vol: 0.18, filter: "bandpass", freq: 520, q: 2 });
        sfx.tone({ freq: 190, to: 140, dur: 0.06, vol: 0.1, type: "triangle" });
        break;

      case "boom": {
        const k = Math.min(1.4, e.size / 1.6);
        sfx.noise({ dur: 0.9 * k, vol: 0.5, filter: "lowpass", freq: 1100, to: 110, attack: 0.004 });
        sfx.tone({ freq: 85, to: 28, dur: 0.6 * k, vol: 0.45 });
        break;
      }

      case "vehicle":
        switch (e.what) {
          case "incoming": // a plane droning over
            sfx.tone({ freq: 95, to: 80, dur: 1.6, vol: 0.07, type: "sawtooth", attack: 0.4 });
            sfx.noise({ dur: 1.6, vol: 0.06, filter: "lowpass", freq: 500, attack: 0.5 });
            break;
          case "chopper":
          case "rotor": {
            const n = e.what === "chopper" ? 8 : 1;
            for (let i = 0; i < n; i++) {
              sfx.noise({ dur: 0.06, vol: e.what === "chopper" ? 0.05 + i * 0.012 : 0.05, filter: "lowpass", freq: 380, delay: i * 0.12 });
            }
            break;
          }
          case "engine":
            sfx.tone({ freq: 52, to: 48, dur: 0.3, vol: 0.05, type: "sawtooth" });
            break;
          case "land":
            sfx.noise({ dur: 0.45, vol: 0.45, filter: "lowpass", freq: 260, to: 60 });
            sfx.tone({ freq: 70, to: 32, dur: 0.4, vol: 0.35 });
            break;
          case "board": // hatch clunk, engine turning over
            sfx.noise({ dur: 0.06, vol: 0.2, filter: "bandpass", freq: 700, q: 2 });
            sfx.tone({ freq: 45, to: 95, dur: 0.6, vol: 0.12, type: "sawtooth", delay: 0.08 });
            break;
          case "out":
            sfx.noise({ dur: 0.06, vol: 0.18, filter: "bandpass", freq: 600, q: 2 });
            sfx.tone({ freq: 95, to: 40, dur: 0.6, vol: 0.1, type: "sawtooth" });
            break;
          case "clank": // bullet off armour
            sfx.tone({ freq: 950 + Math.random() * 300, to: 650, dur: 0.07, vol: 0.08, type: "triangle" });
            break;
          case "crush":
            sfx.noise({ dur: 0.2, vol: 0.3, filter: "lowpass", freq: 500 });
            sfx.tone({ freq: 150, to: 50, dur: 0.18, vol: 0.2, type: "square" });
            break;
        }
        break;

      case "armor": // round pinging off the shield
        sfx.tone({ freq: 1500, to: 900, dur: 0.08, vol: 0.1, type: "triangle" });
        sfx.noise({ dur: 0.04, vol: 0.08, filter: "highpass", freq: 3000 });
        break;

      case "pickup":
        if (e.kind === "armor") {
          [392, 587.33, 783.99].forEach((f, i) =>
            sfx.tone({ freq: f, dur: 0.18, vol: 0.11, type: "sine", delay: i * 0.07 }),
          );
        } else if (e.kind === "medkit") {
          [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
            sfx.tone({ freq: f, dur: 0.14, vol: 0.12, type: "triangle", delay: i * 0.06 }),
          );
        } else {
          // Ka-chunk: gun cocked.
          sfx.noise({ dur: 0.04, vol: 0.18, filter: "highpass", freq: 2500 });
          sfx.noise({ dur: 0.05, vol: 0.18, filter: "bandpass", freq: 1200, delay: 0.09 });
          sfx.tone({ freq: 660, dur: 0.08, vol: 0.08, type: "triangle", delay: 0.15 });
          sfx.tone({ freq: 990, dur: 0.12, vol: 0.08, type: "triangle", delay: 0.22 });
        }
        break;

      case "empty":
        sfx.tone({ freq: 1300, dur: 0.03, vol: 0.1, type: "square" });
        sfx.tone({ freq: 1300, dur: 0.03, vol: 0.1, type: "square", delay: 0.08 });
        break;

      case "down":
        sfx.tone({ freq: 420, to: 70, dur: 0.7, vol: 0.16, type: "sawtooth" });
        if (e.kind === "shot") {
          // Thud on the ground, then the helmet clanking away.
          sfx.noise({ dur: 0.12, vol: 0.2, filter: "lowpass", freq: 300, delay: 0.3 });
          [0.42, 0.58, 0.7].forEach((d, i) => sfx.tone({ freq: 1250 - i * 60, dur: 0.05, vol: 0.06 - i * 0.015, type: "square", delay: d }));
        } else if (e.kind === "blast") {
          // Bits raining down.
          [0.35, 0.47, 0.55, 0.68, 0.8].forEach((d, i) =>
            sfx.noise({ dur: 0.05, vol: 0.1, filter: "bandpass", freq: 900 + i * 350, q: 2, delay: d }),
          );
        } else {
          sfx.noise({ dur: 0.9, vol: 0.12, filter: "highpass", freq: 2500 }); // sizzle
        }
        break;

      case "respawn":
        sfx.tone({ freq: 300, to: 900, dur: 0.3, vol: 0.12, type: "triangle" });
        break;

      case "jump":
        sfx.noise({ dur: 0.12, vol: 0.1, filter: "bandpass", freq: 700, to: 1400, q: 1 });
        sfx.tone({ freq: 220, to: 380, dur: 0.12, vol: 0.06, type: "triangle" });
        break;

      case "land":
        sfx.noise({ dur: 0.08, vol: 0.14, filter: "lowpass", freq: 500 });
        break;

      case "duck":
        sfx.noise({ dur: 0.1, vol: 0.08, filter: "bandpass", freq: e.down ? 600 : 1000, q: 1.2 });
        break;

      case "switch": // click-clack
        sfx.noise({ dur: 0.03, vol: 0.14, filter: "highpass", freq: 2500 });
        sfx.noise({ dur: 0.04, vol: 0.12, filter: "bandpass", freq: 1300, delay: 0.07 });
        break;

      case "burn": // lava sizzle
        sfx.noise({ dur: 0.18, vol: 0.12, filter: "highpass", freq: 2200, to: 4500 });
        break;

      case "covered": // round thuds into the cover you're ducked behind
        sfx.noise({ dur: 0.06, vol: 0.12, filter: "lowpass", freq: 800 });
        break;

      case "win":
        [392, 523.25, 659.25, 783.99].forEach((f, i) =>
          sfx.tone({ freq: f, dur: i === 3 ? 0.7 : 0.16, vol: 0.14, type: "square", delay: 0.4 + i * 0.14 }),
        );
        break;
    }
  }
}
