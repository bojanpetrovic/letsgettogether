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

## Adding a game

1. Create `src/games/<slug>/` with a client component.
2. Add `src/app/games/<slug>/page.tsx` that renders it.
3. Add an entry to `src/games/registry.ts`.
