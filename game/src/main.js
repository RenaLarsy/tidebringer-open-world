// main.js — TIDEBRINGER: loop, input and every living system.
//
// You are the Tidebringer and the sea level itself is your tool: lower it
// to walk the Sunken Road and drain the ruins, raise it to sail over reefs
// and through the Reef Gate. Cross a 2400x1800 coast of 6 regions and
// 16 landmarks on foot, by boat, or on Saltmane the pony; help 14 named
// people through 7 quests and 8 villager errands; gather 30 tide pearls;
// disperse 12 tide-wisps with your lantern for shards; fast-travel between
// discovered landmarks; and ring the Great Tide Bell — through dawn,
// golden hour, lantern-lit night, rain, sea fog, breeze and storms.
//
// Geography lives in world.js, task data in quests.js, painting in
// render.js + hud.js, sound in audio.js. This file owns the state and
// advances it: weather, tide, travel, people, wisps, discovery, storms.

import {
  heightAt, isWater, distToRoad, regionAt, LANDMARKS, NPCS, VILLAGERS,
  WISP_HAUNTS, PONY_HOME, PEARLS, TIDE_MIN, TIDE_MAX, WORLD_W, WORLD_H,
} from './world.js';
import { QUESTS, ERRANDS, SMALL_TALK } from './quests.js';
import {
  makeProjector, drawSky, drawTerrain, drawRoute, drawWorldObjects,
  drawNight, drawWeather, nightFactor,
} from './render.js';
import { drawHud, fullMapRect } from './hud.js';
import {
  startAudio, setSurfLevel, chime, pearlSound, questSound, stormBell,
  greatBell, splash,
} from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let W = 1280;
let H = 800;

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  canvas.width = W;
  canvas.height = H;
}
window.addEventListener('resize', resize);
resize();

const shot = new URLSearchParams(location.search).get('shot');

// ---------------------------------------------------------------------------
// Game state. One plain object, mutated by the step functions below and
// read by the painters; quests/errands check against it directly.
// ---------------------------------------------------------------------------
const g = {
  time: 0,
  elapsed: 0,
  shot: !!shot,
  tide: 4,
  tideTarget: 4,
  player: { x: 470, y: 1155, vx: 0, vy: 0, walkPhase: 0, facing: 1, jump: 0 },
  boat: { x: 685, y: 1315, angle: -0.5, speed: 0 },
  sailing: false,
  pony: { x: PONY_HOME.x, y: PONY_HOME.y, facing: 1, gallop: 0 },
  riding: false,
  cam: { x: 470, y: 1155, zoom: 0.92 },
  heading: 0,
  hp: 100,
  stamina: 100,
  pearls: 0,
  shards: 0,
  lashAt: -99,
  // villagers wander a home patch; wisps haunt their ruins and reefs
  villagers: VILLAGERS.map((v, i) => ({
    ...v, homeX: v.x, homeY: v.y, walkPhase: i * 1.7, facing: 1, wanderT: i * 0.9,
  })),
  wisps: WISP_HAUNTS.map(([x, y], i) => ({
    x, y, homeX: x, homeY: y, hp: 2, alive: true, seed: i * 2.39, respawnAt: 0,
  })),
  errand: null,
  errandReady: false,
  errandsDone: new Set(),
  weather: 'calm',
  weatherIn: 55,
  discovered: new Set(),
  regionsSeen: new Set(['Brinemarket']),
  questIndex: 0,
  quest: QUESTS[0],
  questAccepted: false,
  objectiveText: 'Talk to Maren the Tidekeeper (T) in Brinemarket',
  routeTarget: [470, 1130],
  flags: { raisedHigh: false, loweredLow: false, sailedGate: false },
  dialogue: null,
  dialogueQueue: [],
  toast: '',
  toastAt: -99,
  banner: '',
  bannerSub: '',
  bannerAt: -99,
  region: 'Brinemarket',
  dayPhase: 0.18,
  storm: 0,
  stormIn: 150,
  mapOpen: false,
  won: false,
  showWin: false,
  keys: new Set(),
  mouse: { x: 0, y: 0, down: false },
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

function toast(msg) {
  g.toast = msg;
  g.toastAt = g.time;
  statusEl.textContent = msg; // mirror for assistive tech
}

function banner(name, sub) {
  g.banner = name;
  g.bannerSub = sub;
  g.bannerAt = g.time;
}

// The tracker + route always point at one clear thing: the quest giver
// until the quest is accepted, then the quest objective itself.
function setObjective() {
  if (g.won) {
    g.routeTarget = null;
    return;
  }
  if (!g.questAccepted) {
    const giver = NPCS.find((n) => n.id === g.quest.giver);
    g.objectiveText = `Talk to ${giver.name} (T) — follow the gold route`;
    g.routeTarget = [giver.x, giver.y];
  } else {
    g.objectiveText = g.quest.objective;
    g.routeTarget = g.quest.target;
  }
}
setObjective();

// ---------------------------------------------------------------------------
// Input: keyboard for everything, click for routes / fast-travel / dialogue,
// wheel for zoom. First input also unlocks WebAudio (browser rule).
// ---------------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  startAudio();
  const key = e.key.toLowerCase();
  g.keys.add(key);
  if (key === 'm') g.mapOpen = !g.mapOpen;
  else if (key === 'f') toggleBoat();
  else if (key === 'h') togglePony();
  else if (key === 'j' || key === 'x') lanternLash();
  else if (key === 't' || key === 'enter') advanceTalk();
  else if (key === ' ' && !g.sailing && g.player.jump <= 0) {
    g.player.jump = 1;
    e.preventDefault();
  }
  if (key.startsWith('arrow') || key === ' ') e.preventDefault();
});
window.addEventListener('keyup', (e) => g.keys.delete(e.key.toLowerCase()));

canvas.addEventListener('pointerdown', (e) => {
  startAudio();
  if (g.mapOpen) {
    fastTravelClick(e.clientX, e.clientY);
    return;
  }
  if (g.dialogue) {
    advanceTalk();
    return;
  }
  // click sets a route waypoint: invert the projector on the flat plane
  const wx = g.cam.x + (e.clientX - W / 2) / g.cam.zoom;
  const wy = g.cam.y + (e.clientY - H / 2) / (g.cam.zoom * 0.74);
  g.routeTarget = [clamp(wx, 30, WORLD_W - 30), clamp(wy, 30, WORLD_H - 30)];
  toast('🧭 Route set — follow the dashed gold line');
});

canvas.addEventListener('wheel', (e) => {
  g.cam.zoom = clamp(g.cam.zoom * (e.deltaY < 0 ? 1.09 : 0.92), 0.45, 1.5);
}, { passive: true });

// ---------------------------------------------------------------------------
// Travel modes. F boards/leaves the boat, H mounts/dismounts Saltmane.
// Each mode keeps its own terrain rule, so the tide always matters:
// feet and hooves need land or the surfaced road, the hull needs depth.
// ---------------------------------------------------------------------------
function toggleBoat() {
  const p = g.player;
  const b = g.boat;
  if (g.sailing) {
    for (const [dx, dy] of [[70, 0], [-70, 0], [0, 70], [0, -70], [55, 55], [-55, 55]]) {
      const nx = b.x + dx;
      const ny = b.y + dy;
      if (!isWater(nx, ny, g.tide) || distToRoad(nx, ny) < 34) {
        p.x = nx;
        p.y = ny;
        g.sailing = false;
        toast('⚓ Ashore. F boards the boat again');
        splash();
        return;
      }
    }
    toast('🌊 No shore in reach — sail closer to land');
  } else if (dist(p.x, p.y, b.x, b.y) < 120) {
    g.sailing = true;
    g.riding = false;
    p.x = b.x;
    p.y = b.y;
    toast('⛵ Sailing! WASD steers · E raises tide over reefs · F steps ashore');
    splash();
  } else {
    toast('⛵ Your boat is at Lowtide Harbour — follow the map');
    g.routeTarget = [b.x, b.y];
  }
}

function togglePony() {
  if (g.sailing) {
    toast('🐴 Saltmane cannot board the boat — step ashore first (F)');
    return;
  }
  if (g.riding) {
    g.riding = false;
    g.player.x = g.pony.x + 34;
    g.player.y = g.pony.y + 10;
    toast('🐴 You slide down. H rides Saltmane again');
    return;
  }
  if (dist(g.player.x, g.player.y, g.pony.x, g.pony.y) < 130) {
    g.riding = true;
    g.player.x = g.pony.x;
    g.player.y = g.pony.y;
    toast('🐴 Riding Saltmane! Fast on land & the Sunken Road · H dismounts');
    chime();
  } else {
    toast('🐴 Saltmane waits at Saltmane Stable — route set');
    g.routeTarget = [g.pony.x, g.pony.y];
  }
}

// Lantern lash (J): no swords on this coast, just light against drowned
// light. Two hits disperse a tide-wisp into a collectible tide shard.
function lanternLash() {
  if (g.sailing) {
    toast('🏮 Hands on the tiller — lash wisps from shore or saddle');
    return;
  }
  if (g.time - g.lashAt < 0.45) return;
  g.lashAt = g.time;
  splash();
  let hit = 0;
  for (const wisp of g.wisps) {
    if (!wisp.alive) continue;
    const d = dist(wisp.x, wisp.y, g.player.x, g.player.y);
    if (d >= 150) continue;
    hit++;
    wisp.hp--;
    const push = 70 / (d || 1); // knock the wisp back from the light
    wisp.x += (wisp.x - g.player.x) * push;
    wisp.y += (wisp.y - g.player.y) * push;
    if (wisp.hp <= 0) {
      wisp.alive = false;
      wisp.respawnAt = g.time + 75;
      g.shards++;
      toast(`🔷 Tide-wisp dispersed! +1 tide shard (${g.shards})`);
      pearlSound();
    } else {
      toast('🏮 The wisp cracks — one more lash (J)!');
    }
  }
  if (!hit && Math.random() < 0.5) {
    toast('🏮 Your lantern swings. Wisps haunt ruins & reefs — J disperses them');
  }
}

// Fast-travel: with the full map open, clicking a discovered (gold)
// landmark carries you there. Boat and pony stay where you left them;
// undiscovered ? marks cannot be travelled to.
function fastTravelClick(clientX, clientY) {
  const { mx, my, mw, mh } = fullMapRect(W, H);
  const wx = ((clientX - mx) / mw) * WORLD_W;
  const wy = ((clientY - my) / mh) * WORLD_H;
  let best = null;
  let bestD = 130;
  for (const lm of LANDMARKS) {
    if (!g.discovered.has(lm.id)) continue;
    const d = dist(wx, wy, lm.x, lm.y);
    if (d < bestD) {
      bestD = d;
      best = lm;
    }
  }
  if (!best) {
    toast('🗺️ Fast-travel needs a gold landmark — discover it first, then click it');
    return;
  }
  g.sailing = false;
  g.riding = false;
  g.player.x = best.x + 36;
  g.player.y = best.y + 44;
  g.cam.x = g.player.x;
  g.cam.y = g.player.y;
  g.mapOpen = false;
  banner(best.name, '⚡ Fast-travelled · the coast remembers you');
  toast(`⚡ Fast-travel: ${best.name}`);
  chime();
}

// ---------------------------------------------------------------------------
// Talking (T / click). One conversation machine serves the 6 quest givers
// and 8 errand villagers: queue the right lines for whoever is nearest,
// hand in finished errands, accept quests, or fall back to small talk.
// ---------------------------------------------------------------------------
function advanceTalk() {
  if (g.won && g.showWin) {
    g.showWin = false;
    return;
  }
  if (g.dialogueQueue.length) {
    const line = g.dialogueQueue.shift();
    g.dialogue = {
      name: line.split(':')[0],
      line,
      hint: g.dialogueQueue.length ? 'T / click — continue' : 'T / click — close',
    };
    return;
  }
  if (g.dialogue) {
    g.dialogue = null;
    return;
  }
  const p = g.sailing ? g.boat : g.player;
  let nearest = null;
  let nearestD = 140;
  for (const person of [...NPCS, ...g.villagers]) {
    const d = dist(p.x, p.y, person.x, person.y);
    if (d < nearestD) {
      nearestD = d;
      nearest = person;
    }
  }
  if (!nearest) {
    toast('💬 Nobody in earshot — walk up to someone and press T');
    return;
  }
  const firstName = nearest.name.split(' ')[0];
  const errand = ERRANDS.find((e) => e.giver === nearest.id);
  const mine = errand && g.errand && g.errand.id === errand.id;

  if (mine && g.errandReady) {
    // hand in a finished errand and collect the pearl reward
    g.pearls = Math.min(30, g.pearls + errand.reward);
    g.errandsDone.add(nearest.id);
    g.dialogueQueue = [
      `${firstName}: "You did it! Take these pearls — the coast is kinder with you on it."`,
    ];
    toast(`✉️ Errand complete: ${errand.title} (+${errand.reward} pearls) · ${g.errandsDone.size}/8`);
    questSound();
    g.errand = null;
    g.errandReady = false;
    setObjective();
  } else if (errand && !g.errand && !g.errandsDone.has(nearest.id)) {
    g.errand = errand;
    g.errandReady = false;
    g.dialogueQueue = [errand.say];
    toast(`✉️ Errand accepted: ${errand.title}`);
    chime();
    g.routeTarget = errand.target;
  } else if (mine) {
    g.dialogueQueue = [
      `${firstName}: "Still on it? ${errand.objective.replace('Errand: ', '')} — follow the gold route."`,
    ];
    g.routeTarget = errand.target;
  } else if (!g.won && !g.questAccepted && g.quest && g.quest.giver === nearest.id) {
    g.dialogueQueue = [...g.quest.say];
    g.questAccepted = true;
    toast(`📜 Quest accepted: ${g.quest.title}`);
    chime();
    setObjective();
  } else if (errand && g.errandsDone.has(nearest.id)) {
    g.dialogueQueue = [
      `${firstName}: "Thanks again for your help, Tidebringer. Mind the wisps after dusk — J, remember?"`,
    ];
  } else if (errand && g.errand) {
    g.dialogueQueue = [
      `${firstName}: "Finish ${g.errand.title} first, then I have work for you too."`,
    ];
  } else {
    g.dialogueQueue = [SMALL_TALK[nearest.id] || `${nearest.name}: "Fine day on the Drowned Coast."`];
  }
  advanceTalk(); // pop the first queued line into the dialogue plate
}

// ---------------------------------------------------------------------------
// Terrain rules per travel mode.
// ---------------------------------------------------------------------------
function walkable(x, y) {
  if (x < 30 || y < 30 || x > WORLD_W - 30 || y > WORLD_H - 30) return false;
  if (!isWater(x, y, g.tide)) return true;                    // dry land
  if (distToRoad(x, y) < 36 && g.tide <= 2.2) return true;    // the causeway
  return heightAt(x, y) > g.tide - 2.4;                       // wading shallows
}

function sailable(x, y) {
  if (x < 30 || y < 30 || x > WORLD_W - 30 || y > WORLD_H - 30) return false;
  return heightAt(x, y) < g.tide - 1.2; // the hull needs real depth
}

// ---------------------------------------------------------------------------
// Simulation, split into small steps: sky, sea, travel, creatures,
// discovery, storms, quests. update() just runs them in order.
// ---------------------------------------------------------------------------
function update(dt) {
  g.time += dt;
  g.elapsed += dt;
  const move = readMoveVector();
  stepSky(dt);
  stepTide(dt);
  if (g.sailing) stepSailing(dt, move);
  else stepOnFoot(dt, move);
  stepCamera(dt);
  stepPony(dt, move.moving);
  stepVillagers(dt);
  stepWisps(dt);
  stepErrand();
  stepDiscovery();
  stepStorm(dt);
  g.hp = Math.min(100, g.hp + dt * 1.1); // slow recovery ashore
  if (!g.won && g.questAccepted && g.quest.check(g)) completeQuest();
}

function readMoveVector() {
  let mx = (g.keys.has('d') || g.keys.has('arrowright') ? 1 : 0)
    - (g.keys.has('a') || g.keys.has('arrowleft') ? 1 : 0);
  let my = (g.keys.has('s') || g.keys.has('arrowdown') ? 1 : 0)
    - (g.keys.has('w') || g.keys.has('arrowup') ? 1 : 0);
  const mag = Math.hypot(mx, my) || 1;
  mx /= mag;
  my /= mag;
  const moving = mx !== 0 || my !== 0;
  if (moving) g.heading = (Math.atan2(mx, -my) * 180 / Math.PI + 360) % 360;
  return { mx, my, moving };
}

// Five-minute day/night cycle; weather rotates calm/breeze/rain/fog.
function stepSky(dt) {
  g.dayPhase = (g.dayPhase + dt / 300) % 1;
  g.weatherIn -= dt;
  if (g.weatherIn > 0) return;
  const cycle = ['calm', 'breeze', 'calm', 'rain', 'fog', 'breeze'];
  const next = cycle.indexOf(g.weather) + 1 + Math.floor(Math.random() * 2);
  g.weather = cycle[next % cycle.length];
  g.weatherIn = 45 + Math.random() * 35;
  if (g.weather === 'breeze') toast('🍃 A sea breeze picks up — sailing is faster');
  if (g.weather === 'rain') toast('🌧️ Rain over the coast');
  if (g.weather === 'fog') toast('🌫️ Sea fog rolls in — landmarks hide, lanterns matter');
}

// Q/E move the target; the sea itself eases after it, so flooding a beach
// or draining the road is a visible event, not a teleport.
function stepTide(dt) {
  const tideKeys = (g.keys.has('e') ? 1 : 0) - (g.keys.has('q') ? 1 : 0);
  if (tideKeys) {
    g.tideTarget = clamp(g.tideTarget + tideKeys * dt * 7, TIDE_MIN, TIDE_MAX);
  }
  const before = g.tide;
  g.tide += clamp(g.tideTarget - g.tide, -dt * 3.2, dt * 3.2);
  if (Math.abs(g.tide - before) > 0.001 && Math.random() < dt * 2) splash();
  if (g.tide >= 12) g.flags.raisedHigh = true;
  if (g.tide <= 0) g.flags.loweredLow = true;
  setSurfLevel(g.sailing ? 0.9 : 0.35);
}

function stepSailing(dt, { mx, my, moving }) {
  const b = g.boat;
  if (moving) {
    const want = Math.atan2(my, mx);
    let diff = want - b.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    b.angle += clamp(diff, -dt * 2.4, dt * 2.4); // the hull turns with weight
    const breeze = g.weather === 'breeze';
    const topSpeed = breeze ? 335 : 265;         // breeze fills the sail
    b.speed = Math.min(topSpeed, b.speed + dt * (breeze ? 240 : 190));
  } else {
    b.speed = Math.max(0, b.speed - dt * 120);
  }
  const wind = g.storm > 0 ? 46 : 0; // storms shove the boat eastward
  const nx = b.x + (Math.cos(b.angle) * b.speed + wind) * dt;
  const ny = b.y + Math.sin(b.angle) * b.speed * dt;
  if (sailable(nx, ny)) { b.x = nx; b.y = ny; }
  else if (sailable(nx, b.y)) b.x = nx;
  else if (sailable(b.x, ny)) b.y = ny;
  else {
    b.speed *= 0.4;
    if (moving && Math.random() < dt * 3) toast('🪨 Too shallow — raise the tide with E');
  }
  g.player.x = b.x;
  g.player.y = b.y;
  if (g.storm > 0) hurt(dt * 2.2, 'storm');
}

function stepOnFoot(dt, { mx, my, moving }) {
  const p = g.player;
  const sprint = g.keys.has('shift') && g.stamina > 2 && !g.riding;
  const slope = Math.max(0,
    heightAt(p.x + mx * 26, p.y + my * 26) - heightAt(p.x, p.y));
  // Saltmane gallops faster than sprinting and barely tires you, but she
  // still refuses deep water — boat and tide keep their jobs.
  const baseSpeed = g.riding ? 318 : sprint ? 252 : 168;
  const speed = baseSpeed / (1 + slope * (g.riding ? 0.03 : 0.06));
  if (moving) {
    const nx = p.x + mx * speed * dt;
    const ny = p.y + my * speed * dt;
    if (walkable(nx, ny)) { p.x = nx; p.y = ny; }
    else if (walkable(nx, p.y)) p.x = nx;
    else if (walkable(p.x, ny)) p.y = ny;
    else if (Math.random() < dt * 2) {
      toast(g.riding
        ? '🐴 Saltmane balks at deep water — lower the tide (Q) or take the boat (F)'
        : '🌊 Deep water — lower the tide (Q), find the road, or take the boat (F)');
    }
    p.walkPhase += dt * (sprint ? 13 : g.riding ? 11 : 9.5);
    if (mx) p.facing = mx > 0 ? 1 : -1;
    g.stamina = Math.max(0, g.stamina - dt * (g.riding ? 2.5 : sprint ? 17 : 2));
    if (isWater(p.x, p.y, g.tide) && heightAt(p.x, p.y) < g.tide - 3.4) {
      hurt(dt * 6, 'deep');
    }
  } else {
    g.stamina = Math.min(100, g.stamina + dt * 15);
  }
  if (p.jump > 0) p.jump = Math.max(0, p.jump - dt * 2.6);
}

function stepCamera(dt) {
  const focus = g.sailing ? g.boat : g.player;
  const k = Math.min(1, dt * 3.4); // smooth follow, never a hard snap
  g.cam.x += (focus.x - g.cam.x) * k;
  g.cam.y += (focus.y - g.cam.y) * k;
}

function stepPony(dt, moving) {
  if (g.riding) {
    g.pony.x = g.player.x;
    g.pony.y = g.player.y;
    g.pony.facing = g.player.facing;
    if (moving) g.pony.gallop += dt * 11;
  } else {
    g.pony.gallop += dt * 1.2; // idle tail-swish pace where she stands
  }
}

// Villagers amble around their home patch on slow deterministic loops.
function stepVillagers(dt) {
  for (const v of g.villagers) {
    v.wanderT += dt * 0.16;
    const tx = v.homeX + Math.sin(v.wanderT * 1.3 + v.homeY) * 52;
    const ty = v.homeY + Math.cos(v.wanderT + v.homeX * 0.01) * 38;
    const dx = tx - v.x;
    const dy = ty - v.y;
    const d = Math.hypot(dx, dy);
    if (d <= 6) continue;
    const nx = v.x + (dx / d) * 34 * dt;
    const ny = v.y + (dy / d) * 34 * dt;
    if (!walkable(nx, ny)) continue;
    v.x = nx;
    v.y = ny;
    v.walkPhase += dt * 7;
    if (Math.abs(dx) > 4) v.facing = dx > 0 ? 1 : -1;
  }
}

// Tide-wisps orbit their haunt by day and drift hungrily at you after
// dusk; a touch chills (damage), the lantern lash disperses them.
function stepWisps(dt) {
  const focus = g.sailing ? g.boat : g.player;
  const nf = nightFactor(g.dayPhase);
  for (const wisp of g.wisps) {
    if (!wisp.alive) {
      if (g.time >= wisp.respawnAt) {
        wisp.alive = true;
        wisp.hp = 2;
        wisp.x = wisp.homeX;
        wisp.y = wisp.homeY;
      }
      continue;
    }
    const dx = focus.x - wisp.x;
    const dy = focus.y - wisp.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < 430 && (nf > 0.25 || d < 210)) {
      const speed = 52 + nf * 46;
      wisp.x += (dx / d) * speed * dt + Math.sin(g.time * 2.6 + wisp.seed) * 22 * dt;
      wisp.y += (dy / d) * speed * dt + Math.cos(g.time * 2.2 + wisp.seed) * 22 * dt;
      if (d < 44 && !g.sailing) {
        hurt(7, 'wisp');
        wisp.x -= (dx / d) * 120;
        wisp.y -= (dy / d) * 120;
      }
    } else {
      const a = g.time * 0.35 + wisp.seed;
      wisp.x += (wisp.homeX + Math.cos(a) * 56 - wisp.x) * dt * 0.8;
      wisp.y += (wisp.homeY + Math.sin(a) * 40 - wisp.y) * dt * 0.8;
    }
  }
}

// When an errand's check passes, route back to its villager for the reward.
function stepErrand() {
  if (!g.errand || g.errandReady || !g.errand.check(g)) return;
  g.errandReady = true;
  const giver = g.villagers.find((v) => v.id === g.errand.giver);
  if (giver) g.routeTarget = [giver.x, giver.y];
  toast(`✉️ Errand done: ${g.errand.title} — talk to ${giver ? giver.name : 'them'} (T) for your pearls`);
  chime();
}

// Regions, landmarks and pearls are discovered by being there. A landmark
// pays a pearl and unlocks itself as a fast-travel point on the full map.
function stepDiscovery() {
  const focus = g.sailing ? g.boat : g.player;
  const region = regionAt(focus.x, focus.y);
  if (region !== g.region) {
    g.region = region;
    if (region !== 'The Open Sea' && !g.regionsSeen.has(region)) {
      g.regionsSeen.add(region);
      banner(region, `Region discovered · ${g.regionsSeen.size}/6`);
      chime();
    }
  }
  for (const lm of LANDMARKS) {
    if (g.discovered.has(lm.id)) continue;
    if (dist(focus.x, focus.y, lm.x, lm.y) >= 150) continue;
    g.discovered.add(lm.id);
    g.pearls = Math.min(30, g.pearls + 1);
    toast(`📍 Landmark discovered: ${lm.name} (${g.discovered.size}/16) +1 pearl · fast-travel unlocked`);
    chime();
    if (lm.id === 'gate' && g.sailing && g.tide >= 11) g.flags.sailedGate = true;
  }
  // sailing the Reef Gate channel at high water counts even between pings
  if (g.sailing && g.tide >= 11 && dist(g.boat.x, g.boat.y, 1750, 900) < 170) {
    g.flags.sailedGate = true;
  }
  for (const pearl of PEARLS) {
    if (pearl.taken) continue;
    if (dist(focus.x, focus.y, pearl.x, pearl.y) >= 46) continue;
    pearl.taken = true;
    g.pearls = Math.min(30, g.pearls + 1);
    toast(`⚪ Tide pearl! ${g.pearls}/30`);
    pearlSound();
  }
}

// Storms roll in on a timer: bell, wind, rain, and damage on open water.
function stepStorm(dt) {
  if (g.storm > 0) {
    g.storm -= dt;
    if (g.storm <= 0) {
      toast('☀️ The storm passes. The coast breathes again');
      g.stormIn = 150 + Math.random() * 60;
    }
    return;
  }
  g.stormIn -= dt;
  if (g.stormIn > 0) return;
  g.storm = 26;
  stormBell();
  toast('⛈️ STORM! Get off the water or find a roof');
  banner('Storm', 'Wind pushes your boat · open water hurts');
}

let hurtCooldown = 0;
function hurt(amount, why) {
  g.hp -= amount;
  if (g.time > hurtCooldown) {
    hurtCooldown = g.time + 4;
    toast(why === 'storm'
      ? '⛈️ The storm batters you — make for shore!'
      : why === 'wisp'
        ? '👻 A tide-wisp chills you — disperse it with your lantern (J)!'
        : '🌊 You are drowning — lower the tide or swim back!');
  }
  if (g.hp > 0) return;
  // washed back to Brinemarket; the tide forgives, progress is kept
  g.hp = 100;
  g.sailing = false;
  g.riding = false;
  g.player.x = 470;
  g.player.y = 1155;
  g.cam.x = 470;
  g.cam.y = 1155;
  banner('Brinemarket', 'Maren fished you out. The tide forgives.');
}

function completeQuest() {
  const done = g.quest;
  g.pearls = Math.min(30, g.pearls + done.reward);
  questSound();
  toast(`✅ Quest complete: ${done.title} (+${done.reward} pearls)`);
  g.questIndex++;
  if (g.questIndex >= QUESTS.length) {
    g.won = true;
    g.showWin = true;
    g.quest = null;
    greatBell();
    banner('The Great Tide Bell', 'The drowning years are over');
  } else {
    g.quest = QUESTS[g.questIndex];
    g.questAccepted = false;
  }
  setObjective();
}

// ---------------------------------------------------------------------------
// Screenshot presets (?shot=cover|map|vehicle|quest): real game states
// posed for the camera, so the four hand-in screenshots show the map, the
// character, the route, landmarks, a task and both vehicles at their best.
// ---------------------------------------------------------------------------
function poseShot(name) {
  if (name === 'cover') {
    // golden hour on the surfaced Sunken Road, riding Saltmane toward the
    // Whalebone Arch: lighthouse, village, harbour and boat all in frame
    g.tide = g.tideTarget = 0;
    g.dayPhase = 0.585;
    g.weather = 'breeze';
    g.riding = true;
    g.player.x = 655; g.player.y = 1035; g.player.facing = 1;
    g.pony.x = 655; g.pony.y = 1035; g.pony.facing = 1; g.pony.gallop = 2.1;
    g.boat.x = 720; g.boat.y = 1420; g.boat.angle = -0.6;
    g.cam.x = 545; g.cam.y = 1115; g.cam.zoom = 0.94;
    g.questIndex = 1; g.quest = QUESTS[1]; g.questAccepted = true;
    g.errand = ERRANDS[7]; // Mira's flour run — the reason for the pony
    g.pearls = 9; g.shards = 3; g.hp = 100;
    for (const id of ['lighthouse', 'market', 'harbour', 'stable']) {
      g.discovered.add(id);
    }
    g.routeTarget = [1050, 1210];
    g.objectiveText = QUESTS[1].objective;
    g.banner = '';
    g.heading = 90;
  } else if (name === 'map') {
    // the full map: route line, gold fast-travel landmarks, villagers,
    // pony and wisp haunts, with the legend explaining every mark
    g.tide = g.tideTarget = 2;
    g.dayPhase = 0.3;
    g.weather = 'calm';
    g.player.x = 1500; g.player.y = 1010;
    g.boat.x = 1360; g.boat.y = 1120;
    g.pony.x = 1435; g.pony.y = 1085;
    g.cam.x = 1500; g.cam.y = 1010; g.cam.zoom = 0.8;
    g.questIndex = 5; g.quest = QUESTS[5]; g.questAccepted = true;
    g.errand = ERRANDS[5]; // Alta's rubbing, up at Frostfall
    g.pearls = 17; g.shards = 5;
    for (const id of ['lighthouse', 'market', 'harbour', 'stable', 'arch',
      'crown', 'bell', 'wreck', 'shrine', 'jetty', 'gate']) {
      g.discovered.add(id);
    }
    g.routeTarget = [1440, 385];
    g.objectiveText = QUESTS[5].objective;
    g.mapOpen = true;
    g.heading = 0;
  } else if (name === 'vehicle') {
    // sailing at dusk on a raised sea toward the Reef Gate, breeze in the
    // sail and the stern lantern lit, Emberpeak and the Crown in frame
    g.tide = g.tideTarget = 13;
    g.dayPhase = 0.63;
    g.weather = 'breeze';
    g.sailing = true;
    g.boat.x = 1615; g.boat.y = 1275; g.boat.angle = -0.7; g.boat.speed = 290;
    g.player.x = g.boat.x; g.player.y = g.boat.y;
    g.pony.x = 1905; g.pony.y = 1420;
    g.cam.x = 1705; g.cam.y = 1195; g.cam.zoom = 0.9;
    g.questIndex = 3; g.quest = QUESTS[3]; g.questAccepted = true;
    g.errand = ERRANDS[6]; // Jor's bell metal, through the gate
    g.pearls = 19; g.shards = 6;
    for (const id of ['lighthouse', 'market', 'harbour', 'stable', 'arch',
      'crown', 'bell', 'wreck', 'jetty']) {
      g.discovered.add(id);
    }
    g.routeTarget = [1750, 900];
    g.objectiveText = QUESTS[3].objective;
    g.banner = '';
    g.heading = 80;
    g.toast = '⛵ Sailing the raised sea (+13m) — breeze in the sail, lantern lit';
  } else if (name === 'quest') {
    // night at the Great Tide Bell: lantern glow, fireflies, a cracked
    // wisp closing in, Orun's dialogue open, lantern lash mid-swing
    g.tide = g.tideTarget = 9;
    g.dayPhase = 0.8;
    g.weather = 'calm';
    g.player.x = 1452; g.player.y = 1042; g.player.facing = 1;
    g.boat.x = 1345; g.boat.y = 1135; g.boat.angle = 0.4;
    g.pony.x = 1352; g.pony.y = 1118; g.pony.facing = 1;
    g.cam.x = 1495; g.cam.y = 1005; g.cam.zoom = 0.9;
    g.questIndex = 6; g.quest = QUESTS[6]; g.questAccepted = true;
    g.errand = ERRANDS[3]; // Roo's shiny shards
    g.errandsDone.add('bex');
    g.errandsDone.add('tam');
    g.pearls = 26; g.shards = 8;
    for (const lm of LANDMARKS.slice(0, 13)) g.discovered.add(lm.id);
    g.routeTarget = [1505, 1055];
    g.objectiveText = QUESTS[6].objective;
    const alta = g.villagers.find((v) => v.id === 'alta');
    alta.x = 1575; alta.y = 1085; alta.facing = -1;
    g.wisps[2].x = 1635; g.wisps[2].y = 985; // crown haunt, closing in
    g.wisps[2].hp = 1;                       // cracked by the lash
    g.dialogue = {
      name: 'Orun the Bellwright',
      line: 'Orun: "Stand at the Great Tide Bell, raise the tide to its crest with E, and ring it. Mind the wisps — J, lantern out!"',
      hint: 'T / click — close · Quest 7/7 · errands 2/8 done',
    };
    g.banner = '';
    g.heading = 120;
  }
  // freeze a lively frame: waves, sail, windmill and beacon mid-motion
  g.time = 2.2;
  if (g.banner) g.bannerAt = g.time - 0.25;
  if (g.toast) g.toastAt = g.time - 0.3;
  if (name === 'quest') g.lashAt = g.time - 0.12;
}
if (shot) poseShot(shot);

// ---------------------------------------------------------------------------
// Frame: advance (unless posing a screenshot), then paint back to front —
// sky, terrain, route, standing things, night veil, weather, HUD.
// ---------------------------------------------------------------------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shot) update(dt);
  else g.time += dt * 0.12; // gentle motion for screenshots, state stays posed
  const project = makeProjector(g, W, H);
  drawSky(ctx, g, W, H);
  drawTerrain(ctx, g, W, H, project);
  drawRoute(ctx, g, project);
  drawWorldObjects(ctx, g, W, H, project);
  drawNight(ctx, g, W, H, project);
  drawWeather(ctx, g, W, H);
  drawHud(ctx, g, W, H);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

if (!shot) banner('Brinemarket', 'Talk to Maren (T) · Q/E moves the sea');
else g.bannerAt = g.time - 0.4;
