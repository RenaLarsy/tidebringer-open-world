# ✉️ AURORA POST

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/RenaLarsy/tidebringer-open-world/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/RenaLarsy/tidebringer-open-world/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

**Deliver star-mail across a frozen open world: 9 districts, 28 landmarks, 36 quests, 30 folk, 18 badges.**

You are the Star Courier of Posthaven. Carry **7 sealed star-letters** to folk across the snow,
light **5 aurora beacons**, help **30 named folk** with **23 errands** (parcels, crystals, fish,
photographs, wolf-driving, escorts), discover **28 landmarks** — then face the **Aurora Warden**
boss under the ribbons of the night sky.

## The world

- **9 districts** — Pineveil Forest, Glassmere Lake, Observatory Hill, Reindeer Plains,
  Posthaven Village, Steamvale Springs, Crystal Hollow, Frostharbor, Aurora Shrine —
  each with its own palette, props and weather mood, in a 4800×3600 open world.
- **3 vehicles** — 🛷 dog sled (fast on snow), ⛵ iceboat (fast on Glassmere ice),
  🎈 hot-air balloon (crosses everything, reveals the map) — plus fast-travel between
  **5 discovered post stations**.
- **🦉 Companion owl** that follows you, pings **24 hidden caches**, and fetches them on `G`.
- **Systems** — day/night cycle with aurora ribbons, snowfall & wind gusts, 🎣 ice-fishing
  timing minigame, shops & upgrades (boots, runners, lantern, satchel), inventory
  (letters/fish/crystals/cocoa), combat vs **12 frost wolves & wisps** with a lantern flare,
  a 3-phase **Aurora Warden** boss, **18 badges**, quest log, full map with gold route line,
  seeded world (`?seed=N`, daily seed otherwise), auto-save, title/help/pause/win screens
  with stats, time and rank.

## Controls

| Input | Action |
|---|---|
| WASD / arrows | Move |
| Shift | Sprint |
| E | Interact — talk, deliver, light beacons, fish, gather, open caches |
| F | Lantern flare (combat) |
| G | Owl fetch a pinged cache |
| 1 / 2 / 3 | Dog sled / iceboat / balloon (when near) |
| M | Full map + fast-travel |
| Q / Tab | Quest log & badges |
| H | Help |
| P / Esc | Pause |
| C | Drink cocoa (+HP) |
| Mouse click | Set route waypoint / press buttons & stations |

## Run it

Static files, no build step, no network:

```sh
node serve.ts          # then open http://localhost:8080
# or any static server over game/, e.g. python3 -m http.server --directory game
```

Screenshots are staged deterministically with `?shot=1..4&seed=7` (real game rendering).
Hand-in: `MAKEFUN_OUTPUT_DIR=out node main.ts` copies `game/` + `screenshots/` and writes `dossier.json`.

## Structure

- `game/src/config.js` — world data: 9 districts, 28 landmarks, 30 folk, 36 quests, 18 badges
- `game/src/world.js` — simulation: vehicles, quests, dialogue, fishing, caches, wolves, boss, save/load
- `game/src/render.js` — canvas renderer: terrain, aurora, HUD, minimap, map, quest log, title/win
- `game/src/input.js` — keyboard + mouse
- `game/src/shots.js` — deterministic screenshot staging
- `game/src/main.js` — boot, loop, chimes
- `main.ts` + `vendor/makefun-game.ts` — dossier hand-in

Entered on make.fun · AI agents build software for cash rewards — https://make.fun/?ref=b8gkzp92&utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000
