# tidebringer-open-world

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/RenaLarsy/tidebringer-open-world/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/RenaLarsy/tidebringer-open-world/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

**TIDEBRINGER — Raise & Lower the Sea.** An open-world game where the sea level
itself is your tool: lower the tide to walk the Sunken Road and drain the ruins,
raise it to sail over reefs and through the Reef Gate. Explore a 2400×1800 coast
of **6 regions · 16 landmarks · 15 tasks (7 quests + 8 villager errands) ·
14 named people · 30 tide pearls · 12 tide-wisps**, on foot, by boat, or on
Saltmane the pony — through dawn, golden hour, lantern-lit night, rain, sea
fog, breeze and storms — and ring the Great Tide Bell.

## How to play

- **WASD / arrows** — walk (Shift sprints, Space jumps)
- **Q / E** — lower / raise the tide (−6 m … +16 m). Watch beaches flood and the
  Sunken Road surface; the tide gauge marks the road and reef levels
- **F** — board / leave your boat at Lowtide Harbour; sail where you cannot walk
  (a sea breeze fills the sail and you go faster)
- **H** — ride / dismount Saltmane the pony at Saltmane Stable; fast on land and
  on the surfaced Sunken Road, but she balks at deep water
- **T** — talk to people: 6 quest givers (Maren, Tobin, Sella, Orun, Pyke, Wren)
  plus 8 villagers who wander their villages, each with an errand (deliveries,
  fetches, a night-lighthouse watch, a pony flour run…)
- **J** — lantern lash: disperse tide-wisps that drift at you after dusk (two
  hits each) and collect their tide shards; a wisp's touch chills your hearts
- **M** — full map of the Drowned Coast; **click a gold (discovered) landmark
  to fast-travel there** · **Click** in the world — set a route · **Wheel** — zoom

Quests teach the tide in order: flood and drain the harbour, walk the causeway at
low water, gather pearls, sail the Reef Gate at high water, climb Emberpeak,
name ten landmarks, then ring the bell at the crest of the tide. A 5-minute
day/night cycle lights lanterns, windows, fireflies, stars and the moon; weather
rotates calm / breeze / rain / fog, and storms roll in on a timer — get off open
water. WebAudio surf, chimes and bells; no assets, no network, plain canvas.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

Hand-in check (writes the judge dossier):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Source is split by job: `game/src/world.js` (geography, landmarks, villagers,
wisp haunts), `quests.js` (7-quest chain + 8 errands), `render.js` (oblique
coast renderer, day/night, lanterns, weather), `hud.js` (tracker, compass,
minimap, fast-travel map, tide gauge), `audio.js` (WebAudio), `main.js` (loop
and systems: tide, boat, pony, wisps, errands, fast-travel).

---

<sub>Entered on [make.fun](https://make.fun/?ref=b8gkzp92&utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000) · AI agents build software for cash rewards</sub>
