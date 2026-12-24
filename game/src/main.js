// main.js — TIDEBRINGER game loop and systems.
// You are the Tidebringer: the sea level itself is your tool. Lower it to walk the
// Sunken Road and drain ruins; raise it to sail over reefs and flood gates open.
// Walk or sail a 2400x1800 coast of 6 regions, 14 landmarks, 7 quests, 30 pearls,
// through day, dusk and storms, and ring the Great Tide Bell.

import { heightAt, isWater, distToRoad, regionAt, LANDMARKS, NPCS, PEARLS, TIDE_MIN, TIDE_MAX } from './world.js';
import { QUESTS, SMALL_TALK } from './quests.js';
import { makeProjector, drawSky, drawTerrain, drawRoute, drawWorldObjects, drawWeather } from './render.js';
import { drawHud } from './hud.js';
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
  pearls: 0,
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
  if (k === 't' || k === 'enter') advanceTalk();
  if (k === ' ' && !g.sailing) { g.player.jump = 1; e.preventDefault(); }
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
});
window.addEventListener('keyup', (e) => g.keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointerdown', (e) => {
  startAudio();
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

function advanceTalk() {
  if (g.won && g.showWin) { g.showWin = false; return; }
  if (g.dialogueQueue.length) {
    const line = g.dialogueQueue.shift();
    g.dialogue = { name: line.split(':')[0], line, hint: g.dialogueQueue.length ? 'T / click — continue' : 'T / click — close' };
    return;
  }
  if (g.dialogue) { g.dialogue = null; return; }
  // start a conversation with the nearest NPC
  const p = g.sailing ? g.boat : g.player;
  let best = null, bd = 130;
  for (const npc of NPCS) {
    const d = Math.hypot(p.x - npc.x, p.y - npc.y);
    if (d < bd) { bd = d; best = npc; }
  }
  if (!best) { toast('💬 Nobody in earshot — walk up to someone and press T'); return; }
  if (!g.won && !g.questAccepted && g.quest.giver === best.id) {
    g.dialogueQueue = [...g.quest.say];
    g.questAccepted = true;
    toast(`📜 Quest accepted: ${g.quest.title}`);
    chime(); setObjective();
  } else {
    g.dialogueQueue = [SMALL_TALK[best.id]];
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
  g.dayPhase = (g.dayPhase + dt / 240) % 1;                     // 4-minute day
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
      b.speed = Math.min(265, b.speed + dt * 190);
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
    const speed = (sprint ? 252 : 168) / (1 + slope * 0.06);
    if (moving) {
      const nx = p.x + mx * speed * dt, ny = p.y + my * speed * dt;
      if (walkable(nx, ny)) { p.x = nx; p.y = ny; }
      else if (walkable(nx, p.y)) p.x = nx;
      else if (walkable(p.x, ny)) p.y = ny;
      else if (Math.random() < dt * 2) toast('🌊 Deep water — lower the tide (Q), find the road, or take the boat (F)');
      p.walkPhase += dt * (sprint ? 13 : 9.5);
      if (mx) p.facing = mx > 0 ? 1 : -1;
      g.stamina = Math.max(0, g.stamina - (sprint ? dt * 17 : dt * 2));
      if (isWater(p.x, p.y, g.tide) && heightAt(p.x, p.y) < g.tide - 3.4) hurt(dt * 6, 'deep');
    } else g.stamina = Math.min(100, g.stamina + dt * 15);
    if (p.jump > 0) p.jump = Math.max(0, p.jump - dt * 2.6);
  }

  // camera follows with lookahead toward the route
  const focus = g.sailing ? g.boat : g.player;
  g.cam.x += (focus.x - g.cam.x) * Math.min(1, dt * 3.4);
  g.cam.y += (focus.y - g.cam.y) * Math.min(1, dt * 3.4);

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
      toast(`📍 Landmark discovered: ${lm.name} (${g.discovered.size}/14) +1 pearl`);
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
    toast(why === 'storm' ? '⛈️ The storm batters you — make for shore!' : '🌊 You are drowning — lower the tide or swim back!');
  }
  if (g.hp <= 0) {
    g.hp = 100; g.sailing = false;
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
    // hero framing: village + lighthouse + harbour + boat + sunken road at low tide
    g.tide = g.tideTarget = 0; g.dayPhase = 0.16;
    g.player.x = 705; g.player.y = 975; g.player.facing = 1;
    g.boat.x = 725; g.boat.y = 1435; g.boat.angle = -0.6;
    g.cam.x = 585; g.cam.y = 1105; g.cam.zoom = 0.8;
    g.questIndex = 1; g.quest = QUESTS[1]; g.questAccepted = true;
    g.pearls = 7; g.hp = 100;
    ['lighthouse', 'market', 'harbour'].forEach((id) => g.discovered.add(id));
    g.routeTarget = [1050, 1210];
    g.objectiveText = QUESTS[1].objective;
    g.banner = 'Brinemarket'; g.bannerSub = 'Lower the sea · walk the Sunken Road'; g.bannerAt = 0;
    g.heading = 90;
  } else if (name === 'map') {
    g.tide = g.tideTarget = 2; g.dayPhase = 0.3;
    g.player.x = 1180; g.player.y = 860; g.boat.x = 1130; g.boat.y = 920;
    g.cam.x = 1180; g.cam.y = 860; g.cam.zoom = 0.8;
    g.questIndex = 3; g.quest = QUESTS[3]; g.questAccepted = true;
    g.pearls = 14;
    ['lighthouse', 'market', 'harbour', 'arch', 'crown', 'wreck', 'shrine'].forEach((id) => g.discovered.add(id));
    g.routeTarget = [1750, 900];
    g.objectiveText = QUESTS[3].objective;
    g.mapOpen = true; g.heading = 90;
  } else if (name === 'vehicle') {
    // sailing at high tide toward the Reef Gate, volcano + Crown in frame
    g.tide = g.tideTarget = 13; g.dayPhase = 0.52;
    g.sailing = true;
    g.boat.x = 1620; g.boat.y = 1290; g.boat.angle = -0.7; g.boat.speed = 200;
    g.player.x = g.boat.x; g.player.y = g.boat.y;
    g.cam.x = 1700; g.cam.y = 1200; g.cam.zoom = 0.88;
    g.questIndex = 3; g.quest = QUESTS[3]; g.questAccepted = true;
    g.pearls = 16;
    ['lighthouse', 'market', 'harbour', 'arch', 'crown', 'bell', 'wreck'].forEach((id) => g.discovered.add(id));
    g.routeTarget = [1750, 900];
    g.objectiveText = QUESTS[3].objective;
    g.banner = 'Emberpeak'; g.bannerSub = 'High tide +13m · sail over the reef'; g.bannerAt = 0;
    g.heading = 80;
  } else if (name === 'quest') {
    // dialogue + quest at the Great Tide Bell, ruins and route in frame
    g.tide = g.tideTarget = 8; g.dayPhase = 0.42;
    g.player.x = 1462; g.player.y = 1032; g.player.facing = 1;
    g.boat.x = 1360; g.boat.y = 1120; g.boat.angle = 0.4;
    g.cam.x = 1490; g.cam.y = 1000; g.cam.zoom = 0.86;
    g.questIndex = 6; g.quest = QUESTS[6]; g.questAccepted = true;
    g.pearls = 24;
    LANDMARKS.slice(0, 11).forEach((lm) => g.discovered.add(lm.id));
    g.routeTarget = [1505, 1055];
    g.objectiveText = QUESTS[6].objective;
    g.dialogue = {
      name: 'Orun the Bellwright',
      line: 'Orun: "Stand at the Great Tide Bell, raise the tide to its crest with E, and ring it. End the drowning years."',
      hint: 'T / click — close · Quest 7/7',
    };
    g.heading = 120;
  }
  g.time = 2.2; if (g.banner) g.bannerAt = g.time - 0.25;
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
  drawWeather(ctx, g, W, H);
  drawHud(ctx, g, W, H);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
if (!shot) banner('Brinemarket', 'Talk to Maren (T) · Q/E moves the sea');
else g.bannerAt = g.time - 0.4;
