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

- **Boxing** (2 players): each fighter has Punch + Guard for each hand. Punches wind up (watch the glove pull back); double-tap Punch for an uppercut (dips low and is slower, ~1.8× damage, blocks cost double stamina); guards block the punch from the same side of the screen, raising the guard just before impact parries. Punching drains stamina (tired punches are slower and weaker); taking hits shrinks your buttons and makes them wobble. Footwork: keep a finger on any button and slide it to step that way (the button follows the finger and springs back on release); punches only land within reach, so stepping back makes them miss, and clean hits shove the other boxer back. Combos: One-Two (punch, other punch), Triple Threat (punch, other punch, double-tap uppercut), Flurry (four alternating punches → three free extra punches), Counter (punch right after a parry), Body Blow (Guard, other Guard, Punch: goes under the guard and drains stamina); punching again straight away steps you in to keep a combo in range. Fights run over 1/3/5 timed rounds: hits, combos, parries and knockdowns score points. At zero health you go down and tap your half of the screen to get up before the count of 10 (harder each time); stay down for a K.O., three knockdowns in a round is a T.K.O., otherwise most points after the last round wins (or a draw). Dev console: `window.__boxing`.

- **Finger Football** (2 players): each player manages a team of two little footballers. Drag one and it runs after your finger (top speed capped); touching empty grass in your half sends your nearest free player there. Running into the ball kicks it (faster run = harder kick), a player standing still traps it, so you can pass and keep goal. Players barge each other aside. First to 3/5/7 goals. Dev console: `window.__football`.

- **Mini Racers** (2 players): each player has a steering wheel (swipe left/right on it) and one throttle/brake lever (swipe up for gas, down to brake; keep pulling down once stopped to reverse). 24 tracks in `src/games/racing/tracks.ts`, grouped by theme (countryside, city, snow, desert: each with its own ground, scenery such as buildings, pines and snowmen or cacti, a pond/fountain/frozen lake/oasis, and snowfall or blowing dust; snow is slippery) (parametric curves, spline control points, or straights joined by rounded corners for street circuits and hairpins; auto-fitted; start/finish with grid and gantry placed on a clear straight). Wherever a track crosses itself the builder adds a bridge (Figure 8, Overpass, Pretzel, Snail, Loop-the-Loop, Downtown), or with `under` a tunnel the other branch dives into (Frozen Lake, Canyon Run, Underpass); tracks can also list covered stretches (`tunnels`, as fractions of the lap) that dip underground with a roof and portals, and cars out of sight show as a marker on the roof: one branch ramps up over the other, with railings, and cars on different levels don't collide. Optional item boxes give oil slicks, rockets, nitro and shields (leaders get defensive items, the chaser gets catch-up ones). Lap clock and best lap in each HUD. Cars are drawn as open-wheel racers (pointed nose, wings, fat rear tyres, helmet visor facing forward, exhaust glow, brake light); sliding lays skid marks and tyre smoke; circuits get billboards, a pond and asphalt grain. Optional padded bumpers (on by default) line both edges of the road so younger drivers bounce back onto it instead of running onto the grass (with them off, grass slows you). Cars bump, wrong-way warning, 3/5/8 laps. Dev console: `window.__racing`.
- **Commando Clash** (2 players): top-down twin-stick shooter. Left thumb moves (double-tap to jump over low cover or down ledges, triple-tap to duck), right thumb aims (push far to fire; bombs throw on release; the sniper puts a crosshair on the battlefield that the aim thumb moves like a trackpad, so you choose direction and distance freely (it stops at anything that would block the shot), with a magnifying scope around it; letting go fires at it, dragging it back onto yourself holds fire). Weapons you pick up go in a bag; the HUD weapon button switches between them. Energy + lives, respawn with spawn protection. Pickups appear in mirrored pairs: machine gun, shotgun, sniper, rockets, bombs, med kits and shields (armour that soaks up 70% of each hit until it wears through). A "Start with" setup option gives both commandos a chosen weapon at the start and on every respawn (handy for testing, or a snipers-only match). Thirteen themed battlefields (grass, jungle, city, snow, desert, swamp, volcano, autumn, ruins, beach, plus night maps) in `src/games/commandos/maps.ts`: ASCII tile grids plus an optional height layer (high ground, trenches, ramps/stairs), top half only and mirrored for fairness. Low cover stops shots from its own level or below; ducking behind it or in a trench gives full cover. Night maps are lit only by lamps, neon, soldiers, muzzle flashes and explosions; snow maps have slippery ice; volcano lava burns (jump over it). Each theme has its own ambience (snowfall, falling leaves, embers, fog and fireflies, gulls, rain), drifting cloud shadows, footprints in snow/sand/mud and ejected shell casings. Dev console: `window.__commandos`.
- **8-Ball Pool** (2 players): one finger is the bridge hand (the cue lines up from it through the cue ball), a second finger fine-tunes the aim sideways, draws back and swipes through to strike; swipe speed sets the power. Aim guide with ghost ball and object-ball line. Standard 8-ball rules: open table after the break, solids/stripes, fouls give ball in hand, sink the 8 after your group. Pockets with jaws, rolling friction, 1/3/5-frame matches with alternating breaks. Dev console: `window.__pool`.
- **Foosball** (2 players): real 8-rod layout (goalie, 2 defenders, 5 midfielders, 3 strikers each, interleaved). Each rod has a handle on its owner's side only (Red right, Blue left); grab it and drag sideways to slide, move the finger towards/away from the opponent to roll it like a real handle (the finger turns the top of the rod, so the feet swing the opposite way: pull back to kick; rotation follows the finger exactly; release and it spins on, then the men swing back down). Men hang from the rod: only the part low enough to touch the ball can hit it, so lifting them lets the ball under, and shot speed comes from how fast the foot is moving. Ball physics with man/wall/post bounces, a slight dish round the rods so balls don't die between them, dead-ball re-serves, first to 5/7/10. Dev console: `window.__foosball`.
- **Bomb Squad** (2–4 players, cooperative): everyone works at once against the bomb's clock. Each player gets a sum and picks the right answer box (3 boxes on Easy, 4 otherwise), then swipes it up to toss it to the next player round the table (Red → Yellow → Blue → Green). Every later sum has a gap (`4 + 5 − ▢`) for exactly the number the previous player tossed: it lands in your tray, you drag it into the gap and only then do the answer boxes appear. Your last answer flies into the bomb and cuts your coloured wire; cut them all to defuse it. A wrong box costs 5 seconds and a strike; three strikes or zero on the clock and it explodes. Setup: players (seats along the edges, the bomb in the middle), sums (Easy + − to 10, Medium + − to 20 with two steps, Hard adds ×, to 50; no negative steps), sums each (4/6/8) and fuse (time scales with difficulty and length). Chains are generated up front in `src/games/bomb-squad/problems.ts`; `layout.ts` holds the per-seat geometry (each zone is drawn in its player's own frame). Dev console: `window.__bombSquad`.

Sound effects are synthesised with the Web Audio API in `src/lib/sound.ts` (no audio files). Engines push events (`state.events`) and each game's `sounds.ts` turns them into sounds. Sound is unlocked by the Start tap; a mute toggle is on every setup screen and in the pause menu.

Shared building blocks: `src/components/GameShell.tsx` (safe area, wake lock, pause menu, winner screen) and `src/components/SetupUI.tsx` (setup screen frame, option tiles, info cards).

## Adding a game

1. Create `src/games/<slug>/` with a client component.
2. Add `src/app/games/<slug>/page.tsx` that renders it.
3. Add an entry to `src/games/registry.ts`.
