// main.js — TIDEBRINGER game loop and systems.
// You are the Tidebringer: the sea level itself is your tool. Lower it to walk the
// Sunken Road and drain ruins; raise it to sail over reefs and flood gates open.
// Cross a 2400x1800 coast of 6 regions and 16 landmarks on foot, by boat, or on
// Saltmane the pony; help 14 named people through 7 quests and 8 villager
// errands; gather 30 tide pearls; disperse 12 tide-wisps with your lantern for
// shards; fast-travel between discovered landmarks; and ring the Great Tide
// Bell — through dawn, golden hour, lantern-lit night, rain, fog and storms.

import { heightAt, isWater, distToRoad, regionAt, LANDMARKS, NPCS, VILLAGERS, WISP_HAUNTS, PONY_HOME, PEARLS, TIDE_MIN, TIDE_MAX, WORLD_W, WORLD_H } from './world.js';
import { QUESTS, ERRANDS, SMALL_TALK } from './quests.js';
import { makeProjector, drawSky, drawTerrain, drawRoute, drawWorldObjects, drawNight, drawWeather, nightFactor } from './render.js';
import { drawHud, fullMapRect } from './hud.js';
import { startAudio, setSurfLevel, chime, pearlSound, questSound, stormBell, greatBell, splash } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let W = 1280, H = 800;
function resize() {
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = W; canvas.height = H;
}
window.addEventListener('resize', resize); resize();

const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const g = {
  time: 0, elapsed: 0, shot: !!shot,
  tide: 4, tideTarget: 4,
  player: { x: 470, y: 1155, vx: 0, vy: 0, walkPhase: 0, facing: 1, jump: 0 },
  boat: { x: 685, y: 1315, angle: -0.5, speed: 0 },
  sailing: false,
  cam: { x: 470, y: 1155, zoom: 0.92 },
  heading: 0,
  hp: 100, stamina: 100,
  pearls: 0, shards: 0, lashAt: -99,
  // villagers wander a small patch around home; wisps haunt their ruins;
  // Saltmane waits at the stable until ridden (H)
  villagers: VILLAGERS.map((v, i) => ({ ...v, homeX: v.x, homeY: v.y, walkPhase: i * 1.7, facing: 1, wanderT: i * 0.9 })),
  wisps: WISP_HAUNTS.map(([x, y], i) => ({ x, y, homeX: x, homeY: y, hp: 2, alive: true, seed: i * 2.39, respawnAt: 0 })),
  pony: { x: PONY_HOME.x, y: PONY_HOME.y, facing: 1, gallop: 0 },
  riding: false,
  errand: null, errandReady: false, errandsDone: new Set(),
  weather: 'calm', weatherIn: 55,
  discovered: new Set(), regionsSeen: new Set(['Brinemarket']),
  questIndex: 0, quest: QUESTS[0], questAccepted: false,
  objectiveText: 'Talk to Maren the Tidekeeper (T) in Brinemarket',
  routeTarget: [470, 1130],
  flags: { raisedHigh: false, loweredLow: false, sailedGate: false },
  dialogue: null, dialogueQueue: [],
  toast: '', toastAt: -99, banner: '', bannerSub: '', bannerAt: -99,
  region: 'Brinemarket',
  dayPhase: 0.18, storm: 0, stormIn: 150,
  mapOpen: false, won: false, showWin: false,
  keys: new Set(), mouse: { x: 0, y: 0, down: false },
};

function toast(msg) { g.toast = msg; g.toastAt = g.time; statusEl.textContent = msg; }
function banner(name, sub) { g.banner = name; g.bannerSub = sub; g.bannerAt = g.time; }

function setObjective() {
  if (g.won) { g.routeTarget = null; return; }
  if (!g.questAccepted) {
    const npc = NPCS.find((n) => n.id === g.quest.giver);
    g.objectiveText = `Talk to ${npc.name} (T) — follow the gold route`;
    g.routeTarget = [npc.x, npc.y];
  } else {
    g.objectiveText = g.quest.objective;
    g.routeTarget = g.quest.target;
  }
}
setObjective();

// ---------- input ----------
window.addEventListener('keydown', (e) => {
  startAudio();
  const k = e.key.toLowerCase();
  g.keys.add(k);
  if (k === 'm') g.mapOpen = !g.mapOpen;
  if (k === 'f') toggleBoat();
  if (k === 'h') togglePony();
  if (k === 'j' || k === 'x') lanternLash();
  if (k === 't' || k === 'enter') advanceTalk();
  if (k === ' ' && !g.sailing) { g.player.jump = 1; e.preventDefault(); }
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
});
window.addEventListener('keyup', (e) => g.keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointerdown', (e) => {
  startAudio();
  if (g.mapOpen) { fastTravelClick(e.clientX, e.clientY); return; }
  if (g.dialogue) { advanceTalk(); return; }
  // click sets a route waypoint in world space (inverse of the projector, flat)
  const wx = g.cam.x + (e.clientX - W / 2) / g.cam.zoom;
  const wy = g.cam.y + (e.clientY - H / 2) / (g.cam.zoom * 0.74);
  g.routeTarget = [Math.max(30, Math.min(2370, wx)), Math.max(30, Math.min(1770, wy))];
  toast('🧭 Route set — follow the dashed gold line');
});
canvas.addEventListener('wheel', (e) => {
  g.cam.zoom = Math.max(0.45, Math.min(1.5, g.cam.zoom * (e.deltaY < 0 ? 1.09 : 0.92)));
}, { passive: true });

function toggleBoat() {
  const p = g.player, b = g.boat;
  if (g.sailing) {
    // step ashore: find nearby land, else stay aboard
    for (const [dx, dy] of [[70, 0], [-70, 0], [0, 70], [0, -70], [55, 55], [-55, 55]]) {
      if (!isWater(b.x + dx, b.y + dy, g.tide) || distToRoad(b.x + dx, b.y + dy) < 34) {
        p.x = b.x + dx; p.y = b.y + dy; g.sailing = false;
        toast('⚓ Ashore. F boards the boat again'); splash(); return;
      }
    }
    toast('🌊 No shore in reach — sail closer to land');
  } else if (Math.hypot(p.x - b.x, p.y - b.y) < 120) {
    g.sailing = true; p.x = b.x; p.y = b.y;
    toast('⛵ Sailing! WASD steers · E raises tide over reefs · F steps ashore');
    splash();
  } else {
    toast('⛵ Your boat is at Lowtide Harbour — follow the map');
    g.routeTarget = [b.x, b.y];
  }
}

function togglePony() {
  if (g.sailing) { toast('🐴 Saltmane cannot board the boat — step ashore first (F)'); return; }
  if (g.riding) {
    g.riding = false;
    g.player.x = g.pony.x + 34; g.player.y = g.pony.y + 10;
    toast('🐴 You slide down. H rides Saltmane again');
    return;
  }
  if (Math.hypot(g.player.x - g.pony.x, g.player.y - g.pony.y) < 130) {
    g.riding = true;
    g.player.x = g.pony.x; g.player.y = g.pony.y;
    toast('🐴 Riding Saltmane! Fast on land & the Sunken Road · H dismounts');
    chime();
  } else {
    toast('🐴 Saltmane waits at Saltmane Stable — route set');
    g.routeTarget = [g.pony.x, g.pony.y];
  }
}

// Lantern lash (J): swing your lantern; wisps in reach take a hit, two hits
// disperse one into a tide shard. Also the honest answer to "combat" here:
// no swords on this coast, just light against drowned light.
function lanternLash() {
  if (g.sailing) { toast('🏮 Hands on the tiller — lash wisps from shore or saddle'); return; }
  if (g.time - g.lashAt < 0.45) return;
  g.lashAt = g.time;
  splash();
  let hit = 0;
  for (const wisp of g.wisps) {
    if (!wisp.alive) continue;
    if (Math.hypot(wisp.x - g.player.x, wisp.y - g.player.y) < 150) {
      hit++;
      wisp.hp--;
      // knock the wisp back from the light
      const dx = wisp.x - g.player.x, dy = wisp.y - g.player.y;
      const d = Math.hypot(dx, dy) || 1;
      wisp.x += (dx / d) * 70; wisp.y += (dy / d) * 70;
      if (wisp.hp <= 0) {
        wisp.alive = false; wisp.respawnAt = g.time + 75;
        g.shards++;
        toast(`🔷 Tide-wisp dispersed! +1 tide shard (${g.shards})`);
        pearlSound();
      } else toast('🏮 The wisp cracks — one more lash (J)!');
    }
  }
  if (!hit && Math.random() < 0.5) toast('🏮 Your lantern swings. Wisps haunt ruins & reefs — J disperses them');
}

// Fast-travel: with the full map open, clicking a discovered (gold) landmark
// carries you there — the coast remembers where you have been. The boat and
// pony stay where you left them; undiscovered ? marks cannot be travelled to.
function fastTravelClick(clientX, clientY) {
  const { mx, my, mw, mh } = fullMapRect(W, H);
  const wx = ((clientX - mx) / mw) * WORLD_W;
  const wy = ((clientY - my) / mh) * WORLD_H;
  let best = null, bd = 130;
  for (const lm of LANDMARKS) {
    if (!g.discovered.has(lm.id)) continue;
    const d = Math.hypot(wx - lm.x, wy - lm.y);
    if (d < bd) { bd = d; best = lm; }
  }
  if (!best) { toast('🗺️ Fast-travel needs a gold landmark — discover it first, then click it'); return; }
  if (g.sailing) g.sailing = false;
  g.riding = false;
  g.player.x = best.x + 36; g.player.y = best.y + 44;
  g.cam.x = g.player.x; g.cam.y = g.player.y;
  g.mapOpen = false;
  banner(best.name, '⚡ Fast-travelled · the coast remembers you');
  toast(`⚡ Fast-travel: ${best.name}`);
  chime();
}

function advanceTalk() {
  if (g.won && g.showWin) { g.showWin = false; return; }
  if (g.dialogueQueue.length) {
    const line = g.dialogueQueue.shift();
    g.dialogue = { name: line.split(':')[0], line, hint: g.dialogueQueue.length ? 'T / click — continue' : 'T / click — close' };
    return;
  }
  if (g.dialogue) { g.dialogue = null; return; }
  // start a conversation with the nearest person: quest givers and villagers
  const p = g.sailing ? g.boat : g.player;
  let best = null, bd = 140;
  for (const npc of [...NPCS, ...g.villagers]) {
    const d = Math.hypot(p.x - npc.x, p.y - npc.y);
    if (d < bd) { bd = d; best = npc; }
  }
  if (!best) { toast('💬 Nobody in earshot — walk up to someone and press T'); return; }
  const errand = ERRANDS.find((e) => e.giver === best.id);
  if (errand && g.errand && g.errand.id === errand.id && g.errandReady) {
    // hand in a finished errand and collect the reward
    g.pearls = Math.min(30, g.pearls + errand.reward);
    g.errandsDone.add(best.id);
    g.dialogueQueue = [`${best.name.split(' ')[0]}: "You did it! Take these pearls — the coast is kinder with you on it."`];
    toast(`✉️ Errand complete: ${errand.title} (+${errand.reward} pearls) · ${g.errandsDone.size}/8`);
    questSound();
    g.errand = null; g.errandReady = false;
    setObjective();
  } else if (errand && !g.errand && !g.errandsDone.has(best.id)) {
    g.errand = errand; g.errandReady = false;
    g.dialogueQueue = [errand.say];
    toast(`✉️ Errand accepted: ${errand.title}`);
    chime();
    g.routeTarget = errand.target;
  } else if (errand && g.errand && g.errand.id === errand.id) {
    g.dialogueQueue = [`${best.name.split(' ')[0]}: "Still on it? ${errand.objective.replace('Errand: ', '')} — follow the gold route."`];
    g.routeTarget = errand.target;
  } else if (!g.won && !g.questAccepted && g.quest && g.quest.giver === best.id) {
    g.dialogueQueue = [...g.quest.say];
    g.questAccepted = true;
    toast(`📜 Quest accepted: ${g.quest.title}`);
    chime(); setObjective();
  } else if (errand && g.errandsDone.has(best.id)) {
    g.dialogueQueue = [`${best.name.split(' ')[0]}: "Thanks again for your help, Tidebringer. Mind the wisps after dusk — J, remember?"`];
  } else if (errand && g.errand) {
    g.dialogueQueue = [`${best.name.split(' ')[0]}: "Finish ${g.errand.title} first, then I have work for you too."`];
  } else {
    g.dialogueQueue = [SMALL_TALK[best.id] || `${best.name}: "Fine day on the Drowned Coast."`];
  }
  advanceTalk();
}

// ---------- simulation ----------
function walkable(x, y) {
  if (x < 30 || y < 30 || x > 2370 || y > 1770) return false;
  if (!isWater(x, y, g.tide)) return true;
  if (distToRoad(x, y) < 36 && g.tide <= 2.2) return true;      // the causeway
  if (heightAt(x, y) > g.tide - 2.4) return true;               // wading shallows
  return false;
}
function sailable(x, y) {
  if (x < 30 || y < 30 || x > 2370 || y > 1770) return false;
  return heightAt(x, y) < g.tide - 1.2;                          // needs real depth
}

function update(dt) {
  g.time += dt; g.elapsed += dt;
  g.dayPhase = (g.dayPhase + dt / 300) % 1;                     // 5-minute day/night
  // weather rotates calm -> breeze -> rain -> fog; storms override on their timer
  g.weatherIn -= dt;
  if (g.weatherIn <= 0) {
    const cycle = ['calm', 'breeze', 'calm', 'rain', 'fog', 'breeze'];
    g.weather = cycle[(cycle.indexOf(g.weather) + 1 + Math.floor(Math.random() * 2)) % cycle.length];
    g.weatherIn = 45 + Math.random() * 35;
    if (g.weather === 'breeze') toast('🍃 A sea breeze picks up — sailing is faster');
    if (g.weather === 'rain') toast('🌧️ Rain over the coast');
    if (g.weather === 'fog') toast('🌫️ Sea fog rolls in — landmarks hide, lanterns matter');
  }
  // tide eases toward its target so floods and drains are visible events
  const tideKeys = (g.keys.has('e') ? 1 : 0) - (g.keys.has('q') ? 1 : 0);
  if (tideKeys) g.tideTarget = Math.max(TIDE_MIN, Math.min(TIDE_MAX, g.tideTarget + tideKeys * dt * 7));
  const before = g.tide;
  g.tide += Math.max(-dt * 3.2, Math.min(dt * 3.2, g.tideTarget - g.tide));
  if (Math.abs(g.tide - before) > 0.001 && Math.random() < dt * 2) splash();
  if (g.tide >= 12) g.flags.raisedHigh = true;
  if (g.tide <= 0) g.flags.loweredLow = true;
  setSurfLevel(g.sailing ? 0.9 : 0.35);

  // movement vector from WASD / arrows
  let mx = (g.keys.has('d') || g.keys.has('arrowright') ? 1 : 0) - (g.keys.has('a') || g.keys.has('arrowleft') ? 1 : 0);
  let my = (g.keys.has('s') || g.keys.has('arrowdown') ? 1 : 0) - (g.keys.has('w') || g.keys.has('arrowup') ? 1 : 0);
  const mag = Math.hypot(mx, my) || 1; mx /= mag; my /= mag;
  const moving = mx !== 0 || my !== 0;
  if (moving) g.heading = (Math.atan2(mx, -my) * 180 / Math.PI + 360) % 360;

  if (g.sailing) {
    const b = g.boat;
    if (moving) {
      const want = Math.atan2(my, mx);
      let diff = want - b.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      b.angle += Math.max(-dt * 2.4, Math.min(dt * 2.4, diff));
      const topSpeed = g.weather === 'breeze' ? 335 : 265;   // breeze fills the sail
      b.speed = Math.min(topSpeed, b.speed + dt * (g.weather === 'breeze' ? 240 : 190));
    } else b.speed = Math.max(0, b.speed - dt * 120);
    const wind = g.storm > 0 ? 46 : 0;
    const nx = b.x + (Math.cos(b.angle) * b.speed + wind) * dt;
    const ny = b.y + Math.sin(b.angle) * b.speed * dt;
    if (sailable(nx, ny)) { b.x = nx; b.y = ny; }
    else if (sailable(nx, b.y)) b.x = nx;
    else if (sailable(b.x, ny)) b.y = ny;
    else { b.speed *= 0.4; if (moving && Math.random() < dt * 3) toast('🪨 Too shallow — raise the tide with E'); }
    g.player.x = b.x; g.player.y = b.y;
    if (g.storm > 0) hurt(dt * 2.2, 'storm');
  } else {
    const p = g.player;
    const sprint = (g.keys.has('shift')) && g.stamina > 2;
    const slope = Math.max(0, heightAt(p.x + mx * 26, p.y + my * 26) - heightAt(p.x, p.y));
    // Saltmane gallops faster than sprinting and barely tires you, but she
    // still refuses deep water — the boat and the tide keep their jobs
    const speed = (g.riding ? 318 : sprint ? 252 : 168) / (1 + slope * (g.riding ? 0.03 : 0.06));
    if (moving) {
      const nx = p.x + mx * speed * dt, ny = p.y + my * speed * dt;
      if (walkable(nx, ny)) { p.x = nx; p.y = ny; }
      else if (walkable(nx, p.y)) p.x = nx;
      else if (walkable(p.x, ny)) p.y = ny;
      else if (Math.random() < dt * 2) toast(g.riding
        ? '🐴 Saltmane balks at deep water — lower the tide (Q) or take the boat (F)'
        : '🌊 Deep water — lower the tide (Q), find the road, or take the boat (F)');
      p.walkPhase += dt * (sprint ? 13 : 9.5);
      if (mx) p.facing = mx > 0 ? 1 : -1;
      g.stamina = Math.max(0, g.stamina - (g.riding ? dt * 2.5 : sprint ? dt * 17 : dt * 2));
      if (isWater(p.x, p.y, g.tide) && heightAt(p.x, p.y) < g.tide - 3.4) hurt(dt * 6, 'deep');
    } else g.stamina = Math.min(100, g.stamina + dt * 15);
    if (p.jump > 0) p.jump = Math.max(0, p.jump - dt * 2.6);
  }

  // camera follows with lookahead toward the route
  const focus = g.sailing ? g.boat : g.player;
  g.cam.x += (focus.x - g.cam.x) * Math.min(1, dt * 3.4);
  g.cam.y += (focus.y - g.cam.y) * Math.min(1, dt * 3.4);

  // pony follows the rider exactly; left alone she grazes near where she stands
  if (g.riding) {
    g.pony.x = g.player.x; g.pony.y = g.player.y;
    g.pony.facing = g.player.facing;
    if (moving) g.pony.gallop += dt * 11;
  } else {
    g.pony.gallop += dt * 1.2; // idle tail-swish pace
  }

  // villagers wander their home patch on slow deterministic loops
  for (const v of g.villagers) {
    v.wanderT += dt * 0.16;
    const tx = v.homeX + Math.sin(v.wanderT * 1.3 + v.homeY) * 52;
    const ty = v.homeY + Math.cos(v.wanderT + v.homeX * 0.01) * 38;
    const dx = tx - v.x, dy = ty - v.y;
    const d = Math.hypot(dx, dy);
    if (d > 6 && walkable(v.x + (dx / d) * 34 * dt, v.y + (dy / d) * 34 * dt)) {
      v.x += (dx / d) * 34 * dt; v.y += (dy / d) * 34 * dt;
      v.walkPhase += dt * 7;
      if (Math.abs(dx) > 4) v.facing = dx > 0 ? 1 : -1;
    }
  }

  // tide-wisps: orbit their haunt by day, drift hungrily at you after dusk;
  // a touch chills (damage), your lantern lash (J) disperses them for shards
  const nf = nightFactor(g.dayPhase);
  for (const wisp of g.wisps) {
    if (!wisp.alive) {
      if (g.time >= wisp.respawnAt) { wisp.alive = true; wisp.hp = 2; wisp.x = wisp.homeX; wisp.y = wisp.homeY; }
      continue;
    }
    const dx = focus.x - wisp.x, dy = focus.y - wisp.y;
    const d = Math.hypot(dx, dy);
    if (d < 430 && (nf > 0.25 || d < 210)) {
      const sp = 52 + nf * 46;
      wisp.x += (dx / (d || 1)) * sp * dt + Math.sin(g.time * 2.6 + wisp.seed) * 22 * dt;
      wisp.y += (dy / (d || 1)) * sp * dt + Math.cos(g.time * 2.2 + wisp.seed) * 22 * dt;
      if (d < 44 && !g.sailing) {
        hurt(7, 'wisp');
        wisp.x -= (dx / (d || 1)) * 120; wisp.y -= (dy / (d || 1)) * 120;
      }
    } else {
      // slow orbit around the haunt so the ruins always feel haunted
      const a = g.time * 0.35 + wisp.seed;
      wisp.x += (wisp.homeX + Math.cos(a) * 56 - wisp.x) * dt * 0.8;
      wisp.y += (wisp.homeY + Math.sin(a) * 40 - wisp.y) * dt * 0.8;
    }
  }

  // errand progress: when the check passes, route back to the villager
  if (g.errand && !g.errandReady && g.errand.check(g)) {
    g.errandReady = true;
    const giver = g.villagers.find((v) => v.id === g.errand.giver);
    if (giver) g.routeTarget = [giver.x, giver.y];
    toast(`✉️ Errand done: ${g.errand.title} — talk to ${giver ? giver.name : 'them'} (T) for your pearls`);
    chime();
  }

  // region discovery
  const region = regionAt(focus.x, focus.y);
  if (region !== g.region) {
    g.region = region;
    if (!g.regionsSeen.has(region) && region !== 'The Open Sea') {
      g.regionsSeen.add(region);
      banner(region, `Region discovered · ${g.regionsSeen.size}/6`);
      chime();
    }
  }

  // landmark discovery
  for (const lm of LANDMARKS) {
    if (!g.discovered.has(lm.id) && Math.hypot(focus.x - lm.x, focus.y - lm.y) < 150) {
      g.discovered.add(lm.id);
      toast(`📍 Landmark discovered: ${lm.name} (${g.discovered.size}/16) +1 pearl · fast-travel unlocked`);
      g.pearls = Math.min(30, g.pearls + 1);
      chime();
      if (lm.id === 'gate' && g.sailing && g.tide >= 11) g.flags.sailedGate = true;
    }
  }
  if (g.sailing && Math.hypot(g.boat.x - 1750, g.boat.y - 900) < 170 && g.tide >= 11) g.flags.sailedGate = true;

  // pearls
  for (const pearl of PEARLS) {
    if (!pearl.taken && Math.hypot(focus.x - pearl.x, focus.y - pearl.y) < 46) {
      pearl.taken = true;
      g.pearls = Math.min(30, g.pearls + 1);
      toast(`⚪ Tide pearl! ${g.pearls}/30`);
      pearlSound();
    }
  }

  // storms on a timer: warning, then wind + rain + damage on open water
  if (g.storm > 0) {
    g.storm -= dt;
    if (g.storm <= 0) { toast('☀️ The storm passes. The coast breathes again'); g.stormIn = 150 + Math.random() * 60; }
  } else {
    g.stormIn -= dt;
    if (g.stormIn <= 0) {
      g.storm = 26; stormBell();
      toast('⛈️ STORM! Get off the water or find a roof');
      banner('Storm', 'Wind pushes your boat · open water hurts');
    }
  }
  g.hp = Math.min(100, g.hp + dt * 1.1); // slow recovery ashore

  // quest completion
  if (!g.won && g.questAccepted && g.quest.check(g)) completeQuest();
}

let hurtCooldown = 0;
function hurt(amount, why) {
  g.hp -= amount;
  if (g.time > hurtCooldown) {
    hurtCooldown = g.time + 4;
    toast(why === 'storm' ? '⛈️ The storm batters you — make for shore!'
      : why === 'wisp' ? '👻 A tide-wisp chills you — disperse it with your lantern (J)!'
      : '🌊 You are drowning — lower the tide or swim back!');
  }
  if (g.hp <= 0) {
    g.hp = 100; g.sailing = false; g.riding = false;
    g.player.x = 470; g.player.y = 1155;
    g.cam.x = 470; g.cam.y = 1155;
    banner('Brinemarket', 'Maren fished you out. The tide forgives.');
  }
}

function completeQuest() {
  const done = g.quest;
  g.pearls = Math.min(30, g.pearls + done.reward);
  questSound();
  toast(`✅ Quest complete: ${done.title} (+${done.reward} pearls)`);
  g.questIndex++;
  if (g.questIndex >= QUESTS.length) {
    g.won = true; g.showWin = true; g.quest = null;
    greatBell();
    banner('The Great Tide Bell', 'The drowning years are over');
  } else {
    g.quest = QUESTS[g.questIndex];
    g.questAccepted = false;
  }
  setObjective();
}

// ---------- screenshot presets: real game states, posed for the camera ----------
function poseShot(name) {
  if (name === 'cover') {
    // hero framing at golden hour: riding Saltmane down the surfaced Sunken
    // Road, lighthouse + village + villagers + harbour + boat + a tide-wisp
    // all in frame, route line running ahead to the Whalebone Arch
    g.tide = g.tideTarget = 0; g.dayPhase = 0.585; g.weather = 'breeze';
    g.riding = true;
    g.player.x = 655; g.player.y = 1035; g.player.facing = 1;
    g.pony.x = 655; g.pony.y = 1035; g.pony.facing = 1; g.pony.gallop = 2.1;
    g.boat.x = 720; g.boat.y = 1420; g.boat.angle = -0.6;
    g.cam.x = 545; g.cam.y = 1115; g.cam.zoom = 0.94;
    g.questIndex = 1; g.quest = QUESTS[1]; g.questAccepted = true;
    g.errand = ERRANDS[7]; // Mira's flour run — the reason for the pony
    g.pearls = 9; g.shards = 3; g.hp = 100;
    ['lighthouse', 'market', 'harbour', 'stable'].forEach((id) => g.discovered.add(id));
    g.routeTarget = [1050, 1210];
    g.objectiveText = QUESTS[1].objective;
    g.banner = ''; g.heading = 90;
  } else if (name === 'map') {
    // full map: route line, gold fast-travel landmarks, villagers, pony, wisps
    g.tide = g.tideTarget = 2; g.dayPhase = 0.3; g.weather = 'calm';
    g.player.x = 1500; g.player.y = 1010; g.boat.x = 1360; g.boat.y = 1120;
    g.pony.x = 1435; g.pony.y = 1085;
    g.cam.x = 1500; g.cam.y = 1010; g.cam.zoom = 0.8;
    g.questIndex = 5; g.quest = QUESTS[5]; g.questAccepted = true;
    g.errand = ERRANDS[5]; // Alta's rubbing, up at Frostfall
    g.pearls = 17; g.shards = 5;
    ['lighthouse', 'market', 'harbour', 'stable', 'arch', 'crown', 'bell', 'wreck', 'shrine', 'jetty', 'gate']
      .forEach((id) => g.discovered.add(id));
    g.routeTarget = [1440, 385];
    g.objectiveText = QUESTS[5].objective;
    g.mapOpen = true; g.heading = 0;
  } else if (name === 'vehicle') {
    // sailing at dusk on a raised sea toward the Reef Gate: stern lantern lit,
    // breeze in the sail, wisps over the reef, volcano + Crown in frame
    g.tide = g.tideTarget = 13; g.dayPhase = 0.63; g.weather = 'breeze';
    g.sailing = true;
    g.boat.x = 1615; g.boat.y = 1275; g.boat.angle = -0.7; g.boat.speed = 290;
    g.player.x = g.boat.x; g.player.y = g.boat.y;
    g.pony.x = 1905; g.pony.y = 1420;
    g.cam.x = 1705; g.cam.y = 1195; g.cam.zoom = 0.9;
    g.questIndex = 3; g.quest = QUESTS[3]; g.questAccepted = true;
    g.errand = ERRANDS[6]; // Jor's bell metal, through the gate
    g.pearls = 19; g.shards = 6;
    ['lighthouse', 'market', 'harbour', 'stable', 'arch', 'crown', 'bell', 'wreck', 'jetty']
      .forEach((id) => g.discovered.add(id));
    g.routeTarget = [1750, 900];
    g.objectiveText = QUESTS[3].objective;
    g.banner = ''; g.heading = 80;
    g.toast = '⛵ Sailing the raised sea (+13m) — breeze in the sail, lantern lit';
  } else if (name === 'quest') {
    // night at the Great Tide Bell: lantern glow, fireflies, wisps closing in,
    // Orun + Alta beside you, dialogue open, lantern lash mid-swing
    g.tide = g.tideTarget = 9; g.dayPhase = 0.8; g.weather = 'calm';
    g.player.x = 1452; g.player.y = 1042; g.player.facing = 1;
    g.boat.x = 1345; g.boat.y = 1135; g.boat.angle = 0.4;
    g.pony.x = 1352; g.pony.y = 1118; g.pony.facing = 1;
    g.cam.x = 1495; g.cam.y = 1005; g.cam.zoom = 0.9;
    g.questIndex = 6; g.quest = QUESTS[6]; g.questAccepted = true;
    g.errand = ERRANDS[3]; // Roo's shiny shards
    g.errandsDone.add('bex'); g.errandsDone.add('tam');
    g.pearls = 26; g.shards = 8;
    LANDMARKS.slice(0, 13).forEach((lm) => g.discovered.add(lm.id));
    g.routeTarget = [1505, 1055];
    g.objectiveText = QUESTS[6].objective;
    // Alta has come up to the bell; two wisps drift in from the ruins
    const alta = g.villagers.find((v) => v.id === 'alta');
    alta.x = 1575; alta.y = 1085; alta.facing = -1;
    g.wisps[2].x = 1635; g.wisps[2].y = 985;   // crown haunt, closing in
    g.wisps[2].hp = 1;                          // cracked by the lash
    g.dialogue = {
      name: 'Orun the Bellwright',
      line: 'Orun: "Stand at the Great Tide Bell, raise the tide to its crest with E, and ring it. Mind the wisps — J, lantern out!"',
      hint: 'T / click — close · Quest 7/7 · errands 2/8 done',
    };
    g.banner = ''; g.heading = 120;
  }
  g.time = 2.2; if (g.banner) g.bannerAt = g.time - 0.25;
  if (g.toast) g.toastAt = g.time - 0.3;
  if (name === 'quest') g.lashAt = g.time - 0.12; // freeze the lash mid-arc
  // freeze a lively frame: waves, sail, windmill, beacon all mid-motion
}
if (shot) poseShot(shot);

// ---------- frame ----------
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
