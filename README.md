# Let's Get Together

Party games for several players sharing **one phone screen**. Built with Next.js (App Router), every page is static.

## Run it

```bash
npm install
npm run dev      # http://localhost:3100 (also on your LAN: http://<your-computer-IP>:3100)
```

To play on a phone, connect it to the same Wi-Fi and open `http://<your-computer-IP>:3100`.

## Android app (APK)

The easiest way onto an Android phone: an app with every game inside it, so it plays offline from the start (no certificate, no home server).

- **Download:** <https://github.com/bojanpetrovic/letsgettogether/releases/latest/download/together.apk> (open it on the phone; the first time Android asks to allow installing apps from the browser). The home server's setup page links to it too.
- **Built by GitHub:** `.github/workflows/android.yml` runs on every push to `main`: it builds the web app, packs it into the Android project with [Capacitor](https://capacitorjs.com) (`capacitor.config.ts`, `android/`), builds a signed APK and publishes it as the latest release. The build number is the app version, so a new APK installs over the old one.
- **Signing:** the release key lives in `~/.lets-get-together/android/` (never in the repo) and in the repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Keep that folder: an APK signed with a different key can't update the installed app (it would have to be uninstalled first). Without the secrets the workflow signs with a throwaway debug key.
- **Inside the app** (`src/lib/device.ts` `isNativeApp()`, recognised by "TogetherApp" in the user agent): no service worker; the app itself is fullscreen, portrait and keeps the screen on (`android/app/src/main/java/.../MainActivity.java`). Icon and splash are drawn in `android/app/src/main/res/drawable/ic_launcher_together.xml`.
- To build it locally instead you'd need the Android SDK: `npm run build && npx cap sync android && cd android && ./gradlew assembleRelease`.

## Offline web app at home (iPhone)

Phones only install a web app (and let it work offline) from an HTTPS address, so there is a small home server for that:

```bash
npm run home     # builds the app, then serves it on the home network
```

It prints two addresses for this computer (an IP and a `.local` name):

- `http://<computer>:3080` is the **setup page**. Do it once on each phone: download the home certificate and trust it (step-by-step for iPhone and Android on the page).
- `https://<computer>:3443` is **the games**. In Safari use *Share → Add to Home Screen*, then open the icon once while still at home: it saves every game on the phone in a few seconds, and from then on they run with no connection at all.

When you change the games, run `npm run home` again: the next time a phone opens the app at home it saves the new version in the background, and it's used from the next launch (or after **Refresh**). `npm start` serves the last build without rebuilding.

How it works:

- `next.config.ts` exports the app as plain files (`out/`); `scripts/build-sw.mjs` then writes `out/sw.js`, a service worker listing every file. Opened over HTTPS, the app registers it (`src/lib/pwa.ts`), it saves all the files (about 2 MB) and answers every request from the phone after that.
- `scripts/home-server.mjs` serves `out/` over HTTPS plus the setup page. `scripts/home-certs.mjs` makes the certificates with `openssl` in `~/.lets-get-together/certs` (outside the repo): a home certificate authority that phones trust, and a server certificate for this computer's current addresses (remade automatically if they change, so phones don't need setting up again). The authority is limited by X.509 name constraints to home-network addresses and `.local` names, so it can't vouch for any real website even if its key leaked. Delete that folder to start over (phones then need setting up again).

## Fullscreen

- **Android (Chrome):** tapping **Start** in a game switches to fullscreen and locks portrait.
- **iPhone:** Safari has no fullscreen API. Use *Share → Add to Home Screen* and launch from the icon instead (a PWA manifest is included).

## Project layout

```
src/app/page.tsx                 Game list (reads src/games/registry.ts), with a Refresh button for the installed app
src/lib/pwa.ts                   Service worker registration (offline web app)
scripts/                         Offline service worker build step, home HTTPS server and certificates
capacitor.config.ts, android/    The Android app (APK) wrapping the exported site; built by .github/workflows/android.yml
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
- **Commando Clash** (2–4 players): top-down twin-stick shooter. Two players sit at the ends; a third (Yellow) and fourth (Green) take the long sides, with full-height control strips (move stick on their left, aim on their right, HUD in the middle) and the battlefield shrunk to fit. Side players start on open ground near the middle of their edge, found automatically (the maps only mark the two end starts). Last one standing wins. Left thumb moves (double-tap to jump over low cover or down ledges, triple-tap to drop flat and crawl, elbows and knees working in turn), right thumb aims (push far to fire; bombs throw on release; the sniper puts a crosshair on the battlefield that the aim thumb moves like a trackpad, so you choose direction and distance freely (it stops at anything that would block the shot), with a magnifying scope around it; letting go fires at it, dragging it back onto yourself holds fire). Weapons you pick up go in a bag; the HUD weapon button switches between them. Energy + lives, respawn with spawn protection. Pickups appear in mirrored pairs: machine gun, shotgun, sniper, rockets, bombs, med kits and shields (armour that soaks up 70% of each hit until it wears through). A "Start with" setup option gives both commandos a chosen weapon at the start and on every respawn (handy for testing, or a snipers-only match). Seventeen themed battlefields (grass, jungle, city, snow, desert, swamp, volcano, autumn, ruins, beach, plus night maps) in `src/games/commandos/maps.ts`: ASCII tile grids plus an optional height layer (high ground, a second level above it reached only from high ground, trenches, ramps/stairs), top half only and mirrored for fairness. Terraces, Mesa Canyon, Twin Peaks and Skyline are built around two levels of high ground. Tanks and choppers (`src/games/commandos/vehicles.ts`, setup option, on by default) turn up every half minute or so at a fair spot near the middle (the tank by parachute, the chopper flying in) and wait 25 s; the first commando to walk into one drives it until its fuel runs out (tank 20 s, chopper 16 s), it is destroyed, or they double-tap MOVE to bail out, then it leaves. The driver can't be hurt; the vehicle takes the hits (bullets do a third to a tank) and blows up when wrecked, throwing the driver out. The tank drives on the ground (ramps yes; walls, water, sandbags no), crushes crates and people and fires explosive shells; the chopper flies anywhere and fires a minigun down from above that ground cover doesn't stop. Low cover stops shots from its own level or below; ducking behind it or in a trench gives full cover. Low stone walls (`w`, brick in the city, adobe in the desert) are waist high: shots fly over them, so they only hide a commando lying flat right behind one (bullets and most of a blast), and a commando lying down can't shoot through one either. Deaths are animated by cause (render-only, from `Soldier.death`): blasts blow the commando apart (helmet, gun, pack, limbs and boots flying and bouncing, stopped by walls), shots knock them onto their back by weapon strength (helmet rolling off, gun skidding away), lava chars them in smoke and embers. Night maps are lit only by lamps, neon, soldiers, muzzle flashes and explosions; snow maps have slippery ice; volcano lava burns (jump over it). Soldiers stride with team-coloured legs and boots that swing out in the direction they walk (also when strafing). Each theme has its own ambience (snowfall, falling leaves, embers, fog and fireflies, gulls, rain), drifting cloud shadows, footprints in snow/sand/mud and ejected shell casings. Dev console: `window.__commandos`.
- **8-Ball Pool** (2 players): one finger is the bridge hand (the cue lines up from it through the cue ball), a second finger fine-tunes the aim sideways, draws back and swipes through to strike; swipe speed sets the power. Aim guide with ghost ball and object-ball line. Standard 8-ball rules: open table after the break, solids/stripes, fouls give ball in hand, sink the 8 after your group. Pockets with jaws, rolling friction, 1/3/5-frame matches with alternating breaks. Dev console: `window.__pool`.
- **Foosball** (2 players): real 8-rod layout (goalie, 2 defenders, 5 midfielders, 3 strikers each, interleaved). Each rod has a handle on its owner's side only (Red right, Blue left); grab it and drag sideways to slide, move the finger towards/away from the opponent to roll it like a real handle (the finger turns the top of the rod, so the feet swing the opposite way: pull back to kick; rotation follows the finger exactly; release and it spins on, then the men swing back down). Men hang from the rod: only the part low enough to touch the ball can hit it, so lifting them lets the ball under, and shot speed comes from how fast the foot is moving. Ball physics with man/wall/post bounces, a slight dish round the rods so balls don't die between them, dead-ball re-serves, first to 5/7/10. Dev console: `window.__foosball`.
- **Bomb Squad** (2–4 players, cooperative): everyone works at once against the bomb's clock. Each player gets a sum and picks the right answer box (3 boxes on Easy, 4 otherwise), then swipes it up to toss it to the next player round the table (Red → Yellow → Blue → Green). Every later sum has a gap (`4 + 5 − ▢`) for exactly the number the previous player tossed: it lands in your tray, you drag it into the gap and only then do the answer boxes appear. Your last answer flies into the bomb and cuts your coloured wire; cut them all to defuse it. A wrong box costs 5 seconds and a strike; three strikes or zero on the clock and it explodes. Setup: players (seats along the edges, the bomb in the middle), sums (Easy + − to 10, Medium + − to 20 with two steps, Hard adds ×, to 50; no negative steps), sums each (4/6/8) and fuse (time scales with difficulty and length). Chains are generated up front in `src/games/bomb-squad/problems.ts`; `layout.ts` holds the per-seat geometry (each zone is drawn in its player's own frame). Dev console: `window.__bombSquad`.
- **Silo Strike** (2–4 players): every player has three missile silos along their edge (2 players use the whole screen, 3–4 a centred square so every base is equally far away; the space above and below is extra touch room). Touch a silo, hold and slide to aim (the crosshair moves 3× as far as the finger and shows the blast size), let go to fire; slide back to cancel. Missiles fly to the crosshair (marked with an ✕ in the shooter's colour) and explode there: the blast damages other players' silos (never your own) and shoots down enemy missiles flying through it, so you can intercept. Missiles are slower with 3–4 players (smaller arena, more to watch), and a Missile speed option (Slow/Normal/Fast) scales them. Each silo holds 3 missiles and reloads one every 3 s; its coloured ring is its armour (2/3/5 hits). Optional supply packages drift across the middle on parachutes and go to whoever's blast catches them: Ammo (reload all), Mega (next 3 shots: huge blast, double damage), Cluster (next 2 shots burst into 5 bomblets), Rapid (8 s fast reload), Shield (10 s dome over your base), Repair (patch every silo, rebuild a lost one). Last player with a silo standing wins. Dev console: `window.__siloStrike`.

Sound effects are synthesised with the Web Audio API in `src/lib/sound.ts` (no audio files). Engines push events (`state.events`) and each game's `sounds.ts` turns them into sounds. Sound is unlocked by the Start tap; a mute toggle is on every setup screen and in the pause menu.

Shared building blocks: `src/components/GameShell.tsx` (safe area, wake lock, pause menu, winner screen) and `src/components/SetupUI.tsx` (setup screen frame, option tiles, info cards).

## Adding a game

1. Create `src/games/<slug>/` with a client component.
2. Add `src/app/games/<slug>/page.tsx` that renders it.
3. Add an entry to `src/games/registry.ts`.
