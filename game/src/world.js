// AURORA POST — simulation: movement & 3 vehicles, 36 quests, 30 folk dialogue,
// ice-fishing, 24 caches, 12 frost wolves/wisps, Aurora Warden boss, 18 badges,
// day/night aurora, weather, fast-travel, shops, companion owl, save/load.
import { BEACONS, DISTRICTS, FOLK, LANDMARKS, QUESTS, STATIONS, UPGRADES, VEHICLES, WORLD_H, WORLD_W, districtAt } from './config.js';
import { clamp, createRandom, dist } from './random.js';

export const POST_OFFICE = { x: 2400, y: 1900 };
const PATHS = [
  [2400, 1900, 2620, 900], [2400, 1900, 3980, 470], [2400, 1900, 2400, 2920],
  [2400, 1900, 760, 560], [2400, 1900, 820, 1820], [2400, 2920, 3980, 3000],
  [2620, 900, 3980, 470], [2400, 1900, 4080, 1880], [2400, 2920, 920, 3060],
];
export function isIce(x, y) {
  const lake = ((x - 2400) / 720) ** 2 + ((y - 600) / 440) ** 2 < 1;
  return lake || y > 3400 || (x > 3300 && y > 1500 && ((x - 3920) / 260) ** 2 + ((y - 1620) / 180) ** 2 < 1);
}
function segDist(px, py, [ax, ay, bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0, 1);
  return dist(px, py, ax + dx * t, ay + dy * t);
}
export const onPath = (x, y) => PATHS.some((s) => segDist(x, y, s) < 46);
export { PATHS };

function scatterProps(rand) {
  const props = [], patches = [], houses = [];
  DISTRICTS.forEach((d, di) => {
    const ox = (di % 3) * 1600, oy = Math.floor(di / 3) * 1200;
    for (let i = 0; i < 46; i++) patches.push({ x: ox + rand() * 1600, y: oy + rand() * 1200, r: 60 + rand() * 190, tone: rand(), district: di });
    const n = d.prop === 'house' ? 26 : d.prop === 'pine' ? 150 : 84;
    for (let i = 0; i < n; i++) {
      const x = ox + 50 + rand() * 1500, y = oy + 50 + rand() * 1100;
      if (dist(x, y, POST_OFFICE.x, POST_OFFICE.y) < 260) continue;
      if (d.prop === 'ice' && !isIce(x, y) && rand() < 0.7) continue;
      let kind = d.prop;
      if (d.prop === 'house') kind = rand() < 0.62 ? 'house' : rand() < 0.5 ? 'lamp' : 'pine';
      if (d.prop === 'harbor') kind = rand() < 0.3 ? 'house' : rand() < 0.55 ? 'crate' : 'lamp';
      if (d.prop === 'grass') kind = rand() < 0.45 ? 'grass' : rand() < 0.6 ? 'fence' : 'reindeer';
      if (d.prop === 'spring') kind = rand() < 0.5 ? 'spring' : rand() < 0.7 ? 'rock' : 'pine';
      if (d.prop === 'shrine') kind = rand() < 0.45 ? 'cairn' : rand() < 0.7 ? 'pine' : 'lamp';
      if (d.prop === 'rock') kind = rand() < 0.6 ? 'rock' : 'pine';
      if (d.prop === 'crystal') kind = rand() < 0.55 ? 'crystal' : rand() < 0.8 ? 'rock' : 'pine';
      if (d.prop === 'ice') kind = rand() < 0.6 ? 'icechunk' : 'reed';
      if (d.prop === 'pine') kind = rand() < 0.85 ? 'pine' : 'rock';
      const p = { kind, x, y, s: 0.75 + rand() * 0.7, seed: rand() * 100, district: di, taken: 0 };
      props.push(p);
      if (kind === 'house') houses.push(p);
    }
  });
  // Village + harbour building rows so settlements read as places, not scatter.
  const rows = [[2180, 1620], [2320, 1600], [2560, 1620], [2180, 2180], [2620, 2200], [2220, 2820], [2580, 2820], [3860, 600], [2520, 980]];
  rows.forEach(([x, y], i) => { const h = { kind: 'house', x, y, s: 1.25, seed: i * 7.3, district: 4, taken: 0 }; props.push(h); houses.push(h); });
  return { props, patches, houses };
}

export function createWorld(seed) {
  const rand = createRandom(seed);
  const { props, patches, houses } = scatterProps(rand);
  const caches = Array.from({ length: 24 }, (_, i) => {
    let x, y, tries = 0;
    do { x = 180 + rand() * (WORLD_W - 360); y = 180 + rand() * (WORLD_H - 360); tries++; }
    while (dist(x, y, POST_OFFICE.x, POST_OFFICE.y) < 420 && tries < 20);
    return { id: i, x, y, opened: false, pinged: false };
  });
  const wolfSpots = [[900, 900], [1500, 500], [3100, 500], [4300, 1100], [700, 2100], [1500, 1600], [3400, 2100], [4500, 2400], [900, 3300], [1700, 2700], [3300, 2700], [4500, 3000]];
  const w = {
    seed, rand, time: 0, clock: 9 * 60, weather: 'snow', weatherT: 40,
    screen: 'title', panel: null, toast: '', toastT: 0, banner: '', bannerT: 0,
    dialogue: null, fishing: null, buttons: [], events: [], particles: [], floaters: [], bolts: [],
    player: { x: POST_OFFICE.x, y: POST_OFFICE.y + 60, vx: 0, vy: 0, hp: 100, maxHp: 100, face: 1, walk: 0, vehicle: null, waypoint: null, flareCd: 0, hurtCd: 0 },
    owl: { x: POST_OFFICE.x + 60, y: POST_OFFICE.y - 40, fetch: null, ping: null },
    vehicles: VEHICLES.map((v) => ({ ...v, homeX: v.x, homeY: v.y })),
    folk: FOLK.map((f) => ({ ...f, hx: f.x, hy: f.y, phase: rand() * 9, following: false })),
    wolves: wolfSpots.map(([x, y], i) => ({ id: i, kind: i % 3 === 2 ? 'wisp' : 'wolf', x, y, hx: x, hy: y, hp: i % 3 === 2 ? 20 : 32, maxHp: i % 3 === 2 ? 20 : 32, atkCd: 0, respawn: 0, phase: rand() * 9 })),
    boss: { x: 4240, y: 3220, hp: 220, maxHp: 220, active: false, dead: false, boltCd: 2, phase: 1, flash: 0 },
    caches, props, patches, houses,
    holes: [[2150, 480], [2400, 700], [2680, 520], [2280, 860], [2550, 300], [2050, 650], [2820, 760], [2400, 470]].map(([x, y]) => ({ x, y })),
    beacons: BEACONS.map((b) => ({ ...b, lit: false })),
    discovered: new Set(), stationsFound: new Set([0]), badges: new Set(), upgrades: new Set(),
    quests: QUESTS.map((q) => ({ ...q, status: q.main ? 'active' : 'offered', base: 0 })),
    stats: { coins: 40, stamps: 0, letters: 7, delivered: 0, fish: 0, crystals: 0, cocoa: 2, caches: 0, wolvesDown: 0, travel: { sled: 0, iceboat: 0, balloon: 0 }, played: 0, night: false, deaths: 0 },
    district: 'Posthaven Village', won: false, escort: null, journal: [],
  };
  return w;
}

export function toast(w, text) { w.toast = text; w.toastT = 4.2; }
function floater(w, x, y, text, color = '#ffd76a') { w.floaters.push({ x, y, text, color, t: 1.6 }); }
export function burst(w, x, y, color, n = 16, speed = 130) {
  for (let i = 0; i < n; i++) {
    const a = w.rand() * Math.PI * 2, s = speed * (0.3 + w.rand());
    w.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, t: 0.7 + w.rand() * 0.6, color, r: 2 + w.rand() * 3 });
  }
}
export const questsDone = (w) => w.quests.filter((q) => q.status === 'done').length;
export function activeQuest(w) {
  return w.quests.find((q) => q.status === 'active' && q.kind === 'letter')
    || w.quests.find((q) => q.status === 'active' && q.kind === 'beacon')
    || w.quests.find((q) => q.status === 'active' && !q.main)
    || w.quests.find((q) => q.status === 'active');
}
export function questTarget(w, q = activeQuest(w)) {
  if (!q) return null;
  if (q.kind === 'letter' || q.kind === 'deliver') { const f = w.folk[q.folk]; return { x: f.x, y: f.y, label: q.title }; }
  if (q.kind === 'escort') return { x: q.x, y: q.y, label: q.title };
  if (q.kind === 'fish') { const h = w.holes[0]; return { x: h.x, y: h.y, label: q.title }; }
  if (q.kind === 'gather') return { x: 920, y: 3060, label: q.title };
  if (q.kind === 'wolves') { const wolf = w.wolves.find((v) => v.respawn <= 0); return wolf ? { x: wolf.x, y: wolf.y, label: q.title } : null; }
  return { x: q.x, y: q.y, label: q.title };
}

function awardBadge(w, id) {
  if (w.badges.has(id)) return;
  w.badges.add(id);
  toast(w, `🏅 Badge earned: ${['First Delivery','Seven Seals','Beacon Lighter','Sky Lit','Warden’s Friend','Landmark Scout','Cartographer','Whole Sky Map','Errand Runner','Post Legend','Cache Finder','Treasure Owl','Ice Fisher','Wolf Scarer','Sled Dog Friend','Ice Sailor','Balloonist','Night Courier'][id]} (${w.badges.size}/18)`);
  w.events.push('badge');
}
export function checkBadges(w) {
  const s = w.stats, errands = w.quests.filter((q) => !q.main && q.status === 'done').length;
  const rules = [s.delivered >= 1, s.delivered >= 7, w.beacons.some((b) => b.lit), w.beacons.every((b) => b.lit),
    w.boss.dead, w.discovered.size >= 7, w.discovered.size >= 18, w.discovered.size >= 28,
    errands >= 5, questsDone(w) >= 36, s.caches >= 6, s.caches >= 24, s.fish >= 5, s.wolvesDown >= 6,
    s.travel.sled >= 3000, s.travel.iceboat >= 3000, s.travel.balloon >= 3000, s.night];
  rules.forEach((ok, i) => { if (ok) awardBadge(w, i); });
}
function completeQuest(w, q) {
  if (q.status === 'done') return;
  q.status = 'done';
  w.stats.coins += q.reward; w.stats.stamps += q.stamps;
  toast(w, `✅ Quest complete: ${q.title}  +${q.reward} coins · +${q.stamps} stamps  (${questsDone(w)}/36)`);
  w.events.push('quest');
  burst(w, w.player.x, w.player.y - 30, '#ffd76a', 22, 160);
  checkBadges(w); checkWin(w);
}
function checkWin(w) {
  if (!w.won && w.stats.delivered >= 7 && w.beacons.every((b) => b.lit) && w.boss.dead) {
    w.won = true; w.screen = 'win'; w.events.push('win');
  }
}
export function rankTitle(w) {
  const score = questsDone(w) * 10 + w.badges.size * 15 + w.discovered.size * 5 - Math.floor(w.stats.played / 60);
  return score > 520 ? 'S — Aurora Postmaster' : score > 400 ? 'A — Star Courier' : score > 280 ? 'B — Lantern Runner' : 'C — Snow Postie';
}

export function mountVehicle(w, id) {
  const p = w.player, v = w.vehicles.find((x) => x.id === id);
  if (p.vehicle === id) { p.vehicle = null; v.x = p.x + 40; v.y = p.y + 20; toast(w, `You step off the ${v.name}.`); return; }
  if (dist(p.x, p.y, v.x, v.y) > 130) { toast(w, `The ${v.name} is not here — follow its marker on the map (M).`); return; }
  p.vehicle = id; p.x = v.x; p.y = v.y;
  toast(w, `${v.name} — ${v.desc}. Press ${v.key} again to step off.`);
  w.events.push('mount');
}
export function flare(w) {
  const p = w.player;
  if (p.flareCd > 0 || w.screen !== 'play') return;
  p.flareCd = 0.7;
  const radius = w.upgrades.has('lantern') ? 215 : 155;
  const dmg = w.upgrades.has('lantern') ? 27 : 17;
  burst(w, p.x, p.y - 20, '#ffd76a', 26, 240);
  w.events.push('flare');
  w.wolves.forEach((wolf) => {
    if (wolf.respawn <= 0 && dist(p.x, p.y, wolf.x, wolf.y) < radius) hurtWolf(w, wolf, dmg);
  });
  if (!w.boss.dead && dist(p.x, p.y, w.boss.x, w.boss.y) < radius + 60) {
    w.boss.hp -= dmg; w.boss.flash = 0.25; w.boss.active = true;
    floater(w, w.boss.x, w.boss.y - 90, `-${dmg}`, '#aef3ff');
    if (w.boss.hp <= 0) {
      w.boss.dead = true; burst(w, w.boss.x, w.boss.y, '#7df9d4', 60, 300);
      toast(w, '★ The Aurora Warden bows: “The mail… arrives.” +150 coins');
      completeQuest(w, w.quests.find((q) => q.kind === 'boss'));
    }
  }
}
function hurtWolf(w, wolf, dmg) {
  wolf.hp -= dmg; floater(w, wolf.x, wolf.y - 34, `-${dmg}`, '#aef3ff');
  if (wolf.hp <= 0 && wolf.respawn <= 0) {
    wolf.respawn = 90; w.stats.wolvesDown++; w.stats.coins += 8;
    burst(w, wolf.x, wolf.y, wolf.kind === 'wisp' ? '#9be7ff' : '#ffffff', 20, 170);
    toast(w, `${wolf.kind === 'wisp' ? 'Frost wisp' : 'Frost wolf'} driven off! +8 coins (${w.stats.wolvesDown} total)`);
    w.quests.filter((q) => q.kind === 'wolves' && q.status === 'active')
      .forEach((q) => { if (w.stats.wolvesDown - q.base >= q.need) toast(w, `Return to ${w.folk[q.giver].name} to finish “${q.title}”.`); });
    checkBadges(w);
  }
}
function hurtPlayer(w, dmg) {
  const p = w.player;
  if (p.hurtCd > 0) return;
  p.hurtCd = 0.6; p.hp -= dmg; w.events.push('hurt');
  burst(w, p.x, p.y - 20, '#ff8a7a', 10, 120);
  if (p.hp <= 0) {
    w.stats.deaths++; p.hp = p.maxHp; p.x = POST_OFFICE.x; p.y = POST_OFFICE.y + 60; p.vehicle = null;
    toast(w, 'You wake at the Star Post Office, cocoa in hand. The mail waits for no one!');
  }
}

const SHOP_FOLK = { 3: 'satchel', 6: 'runners', 10: 'boots', 4: 'lantern', 1: 'cocoa' };
export function buyUpgrade(w, id) {
  if (id === 'cocoa') {
    if (w.stats.coins < 10) { toast(w, 'Cocoa costs 10 coins.'); return; }
    w.stats.coins -= 10; w.stats.cocoa++; w.player.hp = Math.min(w.player.maxHp, w.player.hp + 35);
    toast(w, '☕ Hot cocoa! +35 HP.'); w.events.push('buy'); return;
  }
  const up = UPGRADES.find((u) => u.id === id);
  if (!up || w.upgrades.has(id)) return;
  if (w.stats.coins < up.cost) { toast(w, `${up.name} costs ${up.cost} coins — finish errands or open caches.`); return; }
  w.stats.coins -= up.cost; w.upgrades.add(id);
  toast(w, `🛍️ Bought ${up.name}: ${up.desc}`); w.events.push('buy');
}

export function talkTo(w, folk) {
  const p = w.player;
  let text = folk.line;
  const letter = w.quests.find((q) => q.kind === 'letter' && q.folk === folk.id && q.status === 'active');
  if (letter && w.stats.letters > 0) {
    w.stats.letters--; w.stats.delivered++;
    text = `A star-letter… for me? The seal is still warm. Thank you, courier! (${w.stats.delivered}/7 delivered)`;
    completeQuest(w, letter);
  } else {
    const turnIn = w.quests.find((q) => q.status === 'active' && !q.main && q.giver === folk.id
      && ((q.kind === 'gather' && w.stats.crystals - q.base >= q.need)
        || (q.kind === 'fish' && w.stats.fish - q.base >= q.need)
        || (q.kind === 'wolves' && w.stats.wolvesDown - q.base >= q.need)));
    const deliver = w.quests.find((q) => q.kind === 'deliver' && q.status === 'active' && q.folk === folk.id);
    const offered = w.quests.find((q) => q.status === 'offered' && q.giver === folk.id);
    if (turnIn) { text = `You did it! Here — coins, stamps, and my thanks.`; completeQuest(w, turnIn); }
    else if (deliver) { text = `My parcel! You crossed the whole snow for this. Thank you!`; completeQuest(w, deliver); }
    else if (offered) {
      offered.status = 'active';
      offered.base = offered.kind === 'gather' ? w.stats.crystals : offered.kind === 'fish' ? w.stats.fish : w.stats.wolvesDown;
      if (offered.kind === 'escort') { folk.following = true; w.escort = offered; }
      text = `Errand accepted: ${offered.title}. ${offered.desc}`;
      toast(w, `📜 New errand: ${offered.title} (${questsDone(w)}/36 done)`);
      w.events.push('accept');
    }
  }
  w.dialogue = { folk: folk.name, role: folk.role, text, shop: SHOP_FOLK[folk.id] || null };
  w.panel = 'dialogue';
  void p;
}

export function interact(w) {
  const p = w.player;
  if (w.fishing) { resolveFishing(w); return; }
  if (w.panel) { w.panel = null; w.dialogue = null; return; }
  // Beacon
  const beacon = w.beacons.find((b) => !b.lit && dist(p.x, p.y, b.x, b.y) < 110);
  if (beacon) {
    beacon.lit = true; burst(w, beacon.x, beacon.y - 60, '#7df9d4', 44, 260);
    toast(w, `🔥 ${beacon.name} lit! Aurora ribbons answer overhead.`);
    completeQuest(w, w.quests.find((q) => q.kind === 'beacon' && q.x === beacon.x));
    return;
  }
  // Nearest of folk / cache / fishing hole wins, so a fisher standing by a
  // hole never steals the fishing interact (and vice versa).
  const folk = w.folk.map((f) => [dist(p.x, p.y, f.x, f.y), f]).sort((a, b) => a[0] - b[0])[0];
  const cache = w.caches.filter((c) => !c.opened).map((c) => [dist(p.x, p.y, c.x, c.y), c]).sort((a, b) => a[0] - b[0])[0];
  const hole = w.holes.map((h) => [dist(p.x, p.y, h.x, h.y), h]).sort((a, b) => a[0] - b[0])[0];
  const options = [
    folk && folk[0] < 95 ? [folk[0], () => talkTo(w, folk[1])] : null,
    cache && cache[0] < 80 ? [cache[0], () => openCache(w, cache[1])] : null,
    hole && hole[0] < 95 ? [hole[0], () => { w.fishing = { x: hole[1].x, y: hole[1].y, t: 0 }; toast(w, '🎣 Ice-fishing… press E when the marker crosses the green zone!'); }] : null,
  ].filter(Boolean).sort((a, b) => a[0] - b[0]);
  if (options.length) { options[0][1](); return; }
  // Crystal node
  const crystal = w.props.find((pr) => pr.kind === 'crystal' && w.time - pr.taken > 25 && dist(p.x, p.y, pr.x, pr.y) < 85);
  if (crystal) {
    crystal.taken = w.time; w.stats.crystals++;
    floater(w, crystal.x, crystal.y - 40, '+1 crystal', '#d9b3ff');
    toast(w, `💎 Crystal gathered (${w.stats.crystals} in satchel).`); w.events.push('pickup');
    return;
  }
  // Vehicle
  const veh = w.vehicles.find((v) => dist(p.x, p.y, v.x, v.y) < 120);
  if (veh) { mountVehicle(w, veh.id); return; }
  toast(w, 'Nothing to do here — follow the gold route marker, or press M for the map.');
}
function openCache(w, cache) {
  cache.opened = true; w.stats.caches++;
  const coins = (18 + Math.floor(w.rand() * 22)) * (w.upgrades.has('satchel') ? 2 : 1);
  w.stats.coins += coins;
  if (w.rand() < 0.5) { w.stats.crystals++; }
  burst(w, cache.x, cache.y - 16, '#ffd76a', 24, 180);
  toast(w, `🎁 Hidden cache opened! +${coins} coins (${w.stats.caches}/24 caches)`);
  w.events.push('cache'); checkBadges(w);
}
function resolveFishing(w) {
  const f = w.fishing; w.fishing = null;
  const pos = (Math.sin(f.t * 2.6) + 1) / 2; // marker 0..1, green zone 0.42..0.62
  if (pos > 0.42 && pos < 0.62) {
    w.stats.fish++; burst(w, f.x, f.y - 20, '#9be7ff', 18, 150);
    toast(w, `🐟 Caught a glassmere trout! (${w.stats.fish} fish)`); w.events.push('fish'); checkBadges(w);
  } else toast(w, 'The fish slipped away under the ice… try again (E).');
}
export function owlFetch(w) {
  const cache = w.caches.filter((c) => !c.opened).sort((a, b) => dist(w.player.x, w.player.y, a.x, a.y) - dist(w.player.x, w.player.y, b.x, b.y))[0];
  if (!cache || dist(w.player.x, w.player.y, cache.x, cache.y) > 560) { toast(w, '🦉 Your owl hoots: no cache within fetch range.'); return; }
  w.owl.fetch = cache; toast(w, '🦉 Owl swoops off to fetch the hidden cache…');
}
export function fastTravel(w, stationIdx) {
  const p = w.player;
  const near = STATIONS.findIndex((s) => dist(p.x, p.y, s.x, s.y) < 240);
  if (near === -1) { toast(w, 'Fast-travel works between post stations — stand at one, open M, click another.'); return false; }
  if (!w.stationsFound.has(stationIdx)) { toast(w, 'That station is undiscovered — visit it once on foot/vehicle first.'); return false; }
  const s = STATIONS[stationIdx];
  p.x = s.x; p.y = s.y + 70; p.vehicle = null; w.panel = null;
  toast(w, `✉ Post-sled express to ${s.name}!`);
  w.events.push('travel');
  return true;
}

function movePlayer(w, input, dt) {
  const p = w.player;
  let mx = input.x, my = input.y;
  if ((mx || my)) p.waypoint = null;
  else if (p.waypoint) {
    const d = dist(p.x, p.y, p.waypoint.x, p.waypoint.y);
    if (d < 24) p.waypoint = null;
    else { mx = (p.waypoint.x - p.x) / d; my = (p.waypoint.y - p.y) / d; }
  }
  const len = Math.hypot(mx, my) || 1;
  const ice = isIce(p.x, p.y), path = onPath(p.x, p.y);
  let speed = 235 * (w.upgrades.has('boots') ? 1.25 : 1) * (input.sprint ? 1.45 : 1);
  if (p.vehicle === 'sled') speed = (ice ? 250 : path ? 480 : 435) * (w.upgrades.has('runners') ? 1.3 : 1);
  if (p.vehicle === 'iceboat') speed = (ice ? 540 : 155) * (w.upgrades.has('runners') ? 1.3 : 1);
  if (p.vehicle === 'balloon') speed = 275;
  if (w.weather === 'wind' && p.vehicle === 'balloon') { mx += 0.35; }
  const targetVx = (mx / len) * speed * (mx || my ? 1 : 0);
  const targetVy = (my / len) * speed * (mx || my ? 1 : 0);
  const ease = p.vehicle === 'balloon' ? 1.6 : 7; // balloon drifts, feet grip
  p.vx += (targetVx - p.vx) * Math.min(1, ease * dt);
  p.vy += (targetVy - p.vy) * Math.min(1, ease * dt);
  const ox = p.x, oy = p.y;
  p.x = clamp(p.x + p.vx * dt, 60, WORLD_W - 60);
  p.y = clamp(p.y + p.vy * dt, 60, WORLD_H - 60);
  if (p.vehicle !== 'balloon') {
    for (const pr of w.props) {
      if (!['pine', 'rock', 'crystal', 'house', 'cairn'].includes(pr.kind)) continue;
      const r = (pr.kind === 'house' ? 52 : 24) * pr.s;
      const d = dist(p.x, p.y, pr.x, pr.y);
      if (d > 0 && d < r) { p.x = pr.x + ((p.x - pr.x) / d) * r; p.y = pr.y + ((p.y - pr.y) / d) * r; }
    }
  }
  const moved = dist(ox, oy, p.x, p.y);
  if (p.vehicle) w.stats.travel[p.vehicle] += moved;
  if (Math.abs(p.vx) > 8) p.face = Math.sign(p.vx);
  p.walk += moved * 0.055;
  const veh = w.vehicles.find((v) => v.id === p.vehicle);
  if (veh) { veh.x = p.x; veh.y = p.y; }
  if (p.vehicle === 'balloon') {
    LANDMARKS.forEach((l) => { if (dist(p.x, p.y, l.x, l.y) < 950) discover(w, l, true); });
  }
}
function discover(w, landmark, quiet = false) {
  if (w.discovered.has(landmark.id)) return;
  w.discovered.add(landmark.id);
  w.journal.push(landmark.name);
  if (!quiet) toast(w, `📍 Landmark discovered: ${landmark.name} (${w.discovered.size}/28)`);
  w.events.push('discover'); checkBadges(w);
  w.quests.filter((q) => q.kind === 'photo' && q.status === 'active' && q.landmark === landmark.id)
    .forEach((q) => completeQuest(w, q));
}

export function updateWorld(w, input, dt) {
  if (w.screen !== 'play') return;
  w.time += dt; w.stats.played += dt;
  w.clock = (w.clock + dt * 3) % 1440; // full day/night in 8 minutes
  const hour = w.clock / 60;
  if (hour >= 21 || hour < 4) { if (!w.stats.night) { w.stats.night = true; checkBadges(w); } }
  w.weatherT -= dt;
  if (w.weatherT <= 0) {
    w.weatherT = 42 + w.rand() * 30;
    w.weather = ['snow', 'clear', 'wind', 'snow'][Math.floor(w.rand() * 4)];
    toast(w, w.weather === 'wind' ? '≈ Wind gusts push the balloon east.' : w.weather === 'clear' ? '✨ The sky clears — aurora tonight.' : '🌨️ Snowfall over the mail roads.');
  }
  if (w.toastT > 0) w.toastT -= dt;
  if (w.bannerT > 0) w.bannerT -= dt;
  const p = w.player;
  p.flareCd = Math.max(0, p.flareCd - dt);
  p.hurtCd = Math.max(0, p.hurtCd - dt);
  if (!w.panel) movePlayer(w, input, dt);
  else { p.vx = 0; p.vy = 0; }
  // District banner
  const d = districtAt(p.x, p.y);
  if (d.name !== w.district) { w.district = d.name; w.banner = `${d.name} — ${d.note}`; w.bannerT = 3.4; }
  LANDMARKS.forEach((l) => { if (dist(p.x, p.y, l.x, l.y) < 175) discover(w, l); });
  STATIONS.forEach((s, i) => {
    if (dist(p.x, p.y, s.x, s.y) < 230 && !w.stationsFound.has(i)) {
      w.stationsFound.add(i); toast(w, `✉ Post station discovered: ${s.name} — fast-travel unlocked (M).`);
    }
  });
  // Photo quests also complete by standing close even if landmark was known.
  w.quests.filter((q) => q.kind === 'photo' && q.status === 'active' && dist(p.x, p.y, q.x, q.y) < 180)
    .forEach((q) => completeQuest(w, q));
  // Folk idle wander / escort follow
  w.folk.forEach((f) => {
    if (f.following) {
      const d = dist(f.x, f.y, p.x, p.y);
      if (d > 70) { f.x += ((p.x - f.x) / d) * 215 * dt; f.y += ((p.y - f.y) / d) * 215 * dt; }
      if (w.escort && dist(f.x, f.y, w.escort.x, w.escort.y) < 150) {
        f.following = false; const q = w.escort; w.escort = null; completeQuest(w, q);
      }
    } else {
      f.x = f.hx + Math.sin(w.time * 0.24 + f.phase) * 26;
      f.y = f.hy + Math.cos(w.time * 0.19 + f.phase) * 18;
    }
  });
  // Owl companion: follow, ping caches, fetch on G
  const owl = w.owl;
  if (owl.fetch) {
    const c = owl.fetch, d = dist(owl.x, owl.y, c.x, c.y);
    if (d < 26) { openCache(w, c); owl.fetch = null; }
    else { owl.x += ((c.x - owl.x) / d) * 430 * dt; owl.y += ((c.y - owl.y) / d) * 430 * dt; }
  } else {
    const tx = p.x - p.face * 56, ty = p.y - 74 + Math.sin(w.time * 2.4) * 10;
    owl.x += (tx - owl.x) * Math.min(1, 3.2 * dt);
    owl.y += (ty - owl.y) * Math.min(1, 3.2 * dt);
  }
  const nearCache = w.caches.find((c) => !c.opened && dist(p.x, p.y, c.x, c.y) < 470);
  owl.ping = nearCache || null;
  if (nearCache && !nearCache.pinged) { nearCache.pinged = true; toast(w, '🦉 Your owl pings a hidden cache nearby — follow the gold ring, or press G to fetch.'); }
  // Wolves / wisps
  w.wolves.forEach((wolf) => {
    if (wolf.respawn > 0) { wolf.respawn -= dt; if (wolf.respawn <= 0) { wolf.hp = wolf.maxHp; wolf.x = wolf.hx; wolf.y = wolf.hy; } return; }
    wolf.atkCd -= dt;
    const d = dist(wolf.x, wolf.y, p.x, p.y);
    if (d < 360 && p.vehicle !== 'balloon') {
      const sp = wolf.kind === 'wisp' ? 150 : 178;
      if (d > 46) { wolf.x += ((p.x - wolf.x) / d) * sp * dt; wolf.y += ((p.y - wolf.y) / d) * sp * dt; }
      else if (wolf.atkCd <= 0) { wolf.atkCd = 1.1; hurtPlayer(w, wolf.kind === 'wisp' ? 7 : 10); }
    } else {
      wolf.x = wolf.hx + Math.sin(w.time * 0.3 + wolf.phase) * 70;
      wolf.y = wolf.hy + Math.cos(w.time * 0.23 + wolf.phase) * 50;
    }
  });
  // Aurora Warden boss: phases quicken bolts and summon speed
  const boss = w.boss;
  boss.flash = Math.max(0, boss.flash - dt);
  if (!boss.dead && dist(p.x, p.y, boss.x, boss.y) < 560) {
    if (!boss.active) { boss.active = true; toast(w, '★ THE AURORA WARDEN: “Courier of light — prove your route!” Flare it with F!'); w.events.push('boss'); }
    boss.phase = boss.hp > boss.maxHp * 0.66 ? 1 : boss.hp > boss.maxHp * 0.33 ? 2 : 3;
    const d = dist(boss.x, boss.y, p.x, p.y) || 1;
    const sp = 52 + boss.phase * 26;
    if (d > 120) { boss.x += ((p.x - boss.x) / d) * sp * dt; boss.y += ((p.y - boss.y) / d) * sp * dt; }
    boss.boltCd -= dt;
    if (boss.boltCd <= 0) {
      boss.boltCd = 2.3 - boss.phase * 0.45;
      const shots = boss.phase === 3 ? 5 : boss.phase === 2 ? 3 : 1;
      for (let i = 0; i < shots; i++) {
        const a = Math.atan2(p.y - boss.y, p.x - boss.x) + (i - (shots - 1) / 2) * 0.24;
        w.bolts.push({ x: boss.x, y: boss.y - 40, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300, t: 3 });
      }
      w.events.push('bolt');
    }
  }
  w.bolts = w.bolts.filter((b) => {
    b.x += b.vx * dt; b.y += b.vy * dt; b.t -= dt;
    if (dist(b.x, b.y, p.x, p.y) < 34) { hurtPlayer(w, 9); return false; }
    return b.t > 0;
  });
  if (w.fishing) {
    w.fishing.t += dt;
    if (dist(p.x, p.y, w.fishing.x, w.fishing.y) > 150) w.fishing = null;
  }
  w.particles = w.particles.filter((pt) => { pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 190 * dt; pt.t -= dt; return pt.t > 0; });
  w.floaters = w.floaters.filter((f) => { f.y -= 42 * dt; f.t -= dt; return f.t > 0; });
  checkBadges(w);
}

export function saveWorld(w) {
  try {
    localStorage.setItem('aurora-post-save-v1', JSON.stringify({
      seed: w.seed, x: w.player.x, y: w.player.y, hp: w.player.hp, clock: w.clock,
      stats: w.stats, discovered: [...w.discovered], badges: [...w.badges],
      upgrades: [...w.upgrades], stations: [...w.stationsFound],
      quests: w.quests.map((q) => q.status), beacons: w.beacons.map((b) => b.lit),
      caches: w.caches.map((c) => c.opened), bossDead: w.boss.dead, won: w.won,
    }));
  } catch { /* storage may be unavailable */ }
}
export function loadWorld(w) {
  try {
    const raw = localStorage.getItem('aurora-post-save-v1');
    if (!raw) return false;
    const s = JSON.parse(raw);
    if (s.seed !== w.seed) return false;
    w.player.x = s.x; w.player.y = s.y; w.player.hp = s.hp; w.clock = s.clock;
    Object.assign(w.stats, s.stats);
    w.discovered = new Set(s.discovered); w.badges = new Set(s.badges);
    w.upgrades = new Set(s.upgrades); w.stationsFound = new Set(s.stations);
    s.quests.forEach((st, i) => { if (w.quests[i]) w.quests[i].status = st; });
    s.beacons.forEach((lit, i) => { w.beacons[i].lit = lit; });
    s.caches.forEach((opened, i) => { if (w.caches[i]) w.caches[i].opened = opened; });
    w.boss.dead = s.bossDead; w.won = s.won;
    return true;
  } catch { return false; }
}
