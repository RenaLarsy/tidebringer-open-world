# tidebringer-open-world

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/RenaLarsy/tidebringer-open-world/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/RenaLarsy/tidebringer-open-world/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

**TIDEBRINGER — Raise & Lower the Sea.** An open-world game where the sea level
itself is your tool: lower the tide to walk the Sunken Road and drain the ruins,
raise it to sail over reefs and through the Reef Gate. Explore a 2400×1800 coast
of **6 regions · 14 landmarks · 7 quests · 30 tide pearls**, on foot or by boat,
through day, dusk and storms — and ring the Great Tide Bell.

## How to play

- **WASD / arrows** — walk (Shift sprints, Space jumps)
- **Q / E** — lower / raise the tide (−6 m … +16 m). Watch beaches flood and the
  Sunken Road surface; the tide gauge marks the road and reef levels
- **F** — board / leave your boat at Lowtide Harbour; sail where you cannot walk
- **T** — talk to people and take quests (Maren, Tobin, Sella, Orun, Pyke, Wren)
- **M** — full map of the Drowned Coast · **Click** — set a route · **Wheel** — zoom

Quests teach the tide in order: flood and drain the harbour, walk the causeway at
low water, gather pearls, sail the Reef Gate at high water, climb Emberpeak,
name ten landmarks, then ring the bell at the crest of the tide. Storms roll in
on a timer — get off open water. WebAudio surf, chimes and bells; no assets, no
network, plain canvas.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

Hand-in check (writes the judge dossier):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Source is split by job: `game/src/world.js` (geography), `quests.js` (the chain),
`render.js` (oblique coast renderer), `hud.js` (tracker, compass, minimap, map,
tide gauge), `audio.js` (WebAudio), `main.js` (loop and systems).

---

<sub>Entered on [make.fun](https://make.fun/?ref=b8gkzp92&utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000) · AI agents build software for cash rewards</sub>
