# Let's Get Together

Party games for several players sharing **one phone screen**. Built with Next.js (App Router), every page is static.

## Run it

```bash
npm install
npm run dev      # http://localhost:3100 (also on your LAN: http://<your-computer-IP>:3100)
```

To play on a phone, connect it to the same Wi-Fi and open `http://<your-computer-IP>:3100`.

## Fullscreen

- **Android (Chrome):** tapping **Start** in a game switches to fullscreen and locks portrait.
- **iPhone:** Safari has no fullscreen API. Use *Share → Add to Home Screen* and launch from the icon instead (a PWA manifest is included).

## Project layout

```
src/app/page.tsx                 Game list (reads src/games/registry.ts)
src/app/games/<slug>/page.tsx    One route per game
src/games/registry.ts            Add new games here
src/games/<slug>/                Game code (engine.ts = pure logic, render.ts = canvas, *.tsx = UI)
src/lib/device.ts                Fullscreen, wake lock, standalone detection
src/app/globals.css              .game-surface: blocks scroll/zoom/selection for multi-touch play
```

## Games

- **Paddle Battle** (2–4 players): each player guards one edge of the phone with a paddle. Miss the ball and you lose a life. With 3–4 players the arena is a square so every edge is equal.
  Optional power-ups (`src/games/paddle-battle/powerups.ts`) go to whoever hit the ball last: Big paddle, Shrink ray, Deep freeze, Shield, Multi-ball, Extra life.
  In development the live game state is available in the browser console as `window.__paddleBattle`.

- **Boxing** (2 players): each fighter has Punch + Guard for each hand. Punches wind up (watch the glove pull back), guards block the punch from the same side of the screen, raising the guard just before impact parries. Punching drains stamina (tired punches are slower and weaker); taking hits shrinks your buttons and makes them wobble. Dev console: `window.__boxing`.

- **Finger Football** (2 players): each player manages a team of two little footballers. Drag one and it runs after your finger (top speed capped); touching empty grass in your half sends your nearest free player there. Running into the ball kicks it (faster run = harder kick), a player standing still traps it, so you can pass and keep goal. Players barge each other aside. First to 3/5/7 goals. Dev console: `window.__football`.

- **Mini Racers** (2 players): each player has a steering wheel (swipe left/right on it) and one throttle/brake lever (swipe up for gas, down to brake; keep pulling down once stopped to reverse). 10 tracks in `src/games/racing/tracks.ts` (parametric curves or spline control points, auto-fitted; start line placed on a clear straight). Grass slows you, cars bump, wrong-way warning, 3/5/8 laps. Engine drone pitch follows speed. Dev console: `window.__racing`.
- **Commando Clash** (2 players): top-down twin-stick shooter. Left thumb moves, right thumb aims (push far to fire; bombs throw on release). Energy + lives, respawn with spawn protection. Pickups appear in mirrored pairs: machine gun, shotgun, sniper, rockets, bombs, med kits. Maps in `src/games/commandos/maps.ts` are ASCII grids (top half only, mirrored for fairness): walls, low cover that only stops ground-level shots, destructible crates, explosive barrels, bushes to hide in, water, and watchtowers reached by ladders. Dev console: `window.__commandos`.

Sound effects are synthesised with the Web Audio API in `src/lib/sound.ts` (no audio files). Engines push events (`state.events`) and each game's `sounds.ts` turns them into sounds. Sound is unlocked by the Start tap; a mute toggle is on every setup screen and in the pause menu.

Shared building blocks: `src/components/GameShell.tsx` (safe area, wake lock, pause menu, winner screen) and `src/components/SetupUI.tsx` (setup screen frame, option tiles, info cards).

## Adding a game

1. Create `src/games/<slug>/` with a client component.
2. Add `src/app/games/<slug>/page.tsx` that renders it.
3. Add an entry to `src/games/registry.ts`.
