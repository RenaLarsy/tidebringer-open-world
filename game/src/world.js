// world.js — the geography of the Drowned Coast: heightfield, regions, landmarks, people, pearls.
// Everything is placed by hand on one 2400x1800 world so the map, the route and the
// screenshots all describe the same place.

export const WORLD_W = 2400;
export const WORLD_H = 1800;

// Island peaks: [x, y, radius, height]. Height is in "tide metres": the sea level the
// player controls moves between TIDE_MIN and TIDE_MAX, so low ground floods and
// sunken roads surface as the tide falls.
const PEAKS = [
  [420, 1180, 430, 46],   // Brinemarket home island
  [430, 1120, 200, 30],
  [1050, 1320, 380, 38],  // Gullmarsh
  [980, 1240, 180, 24],
  [1500, 980, 420, 52],   // the Sunken Crown ruins
  [1500, 940, 190, 34],
  [1980, 1330, 460, 78],  // Emberpeak volcano
  [2020, 1280, 210, 46],
  [760, 520, 400, 44],    // Pinewatch highlands
  [700, 470, 190, 30],
  [1420, 430, 430, 58],   // Frostfall ridge
  [1460, 380, 200, 36],
  [2050, 520, 400, 54],   // Windmill Downs
  [1180, 830, 300, 14],   // central shallows / reef shelf
  [620, 860, 260, 16],    // sunken road shelf west
  [1750, 900, 280, 6],   // eastern shelf
  [240, 420, 300, 34],    // far north-west isle
  [2240, 980, 300, 30],
];

export const TIDE_MIN = -6;
export const TIDE_MAX = 16;

export function heightAt(x, y) {
  let h = -9;
  for (const [px, py, r, ph] of PEAKS) {
    const dx = x - px, dy = (y - py) * 1.25;
    const d2 = (dx * dx + dy * dy) / (r * r);
    if (d2 < 4) h += ph * 0.5 * Math.exp(-d2 * 1.65);
  }
  // gentle deterministic undulation so coasts are not perfect circles
  h += Math.sin(x * 0.011 + y * 0.007) * 2.2 + Math.cos(y * 0.013 - x * 0.005) * 1.8;
  return h;
}

export function isWater(x, y, tide) { return heightAt(x, y) < tide; }

// The old king's road: a causeway of flat stones just under the surface. At low tide
// you can walk it; at high tide only a boat crosses. Drawn and walked as a polyline.
export const SUNKEN_ROAD = [
  [560, 1080], [700, 980], [850, 900], [1010, 850], [1180, 830],
  [1330, 880], [1430, 930], [1560, 1010], [1700, 1080], [1850, 1180], [1950, 1240],
];

export function distToRoad(x, y) {
  let best = 1e9;
  for (let i = 0; i < SUNKEN_ROAD.length - 1; i++) {
    const [ax, ay] = SUNKEN_ROAD[i], [bx, by] = SUNKEN_ROAD[i + 1];
    const vx = bx - ax, vy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)));
    const dx = x - (ax + vx * t), dy = y - (ay + vy * t);
    best = Math.min(best, Math.hypot(dx, dy));
  }
  return best;
}

export const REGIONS = [
  { name: 'Brinemarket', x: 420, y: 1180, r: 430, tint: '#ffd98a' },
  { name: 'Gullmarsh', x: 1050, y: 1320, r: 400, tint: '#9fe8c0' },
  { name: 'The Sunken Crown', x: 1500, y: 980, r: 430, tint: '#c9b8ff' },
  { name: 'Emberpeak', x: 1980, y: 1330, r: 470, tint: '#ffb08a' },
  { name: 'Pinewatch', x: 760, y: 520, r: 420, tint: '#a8e6ff' },
  { name: 'Windmill Downs', x: 2050, y: 520, r: 430, tint: '#ffe9a8' },
];

export function regionAt(x, y) {
  let best = null, bd = 1e9;
  for (const r of REGIONS) {
    const d = Math.hypot(x - r.x, y - r.y);
    if (d < r.r && d < bd) { bd = d; best = r; }
  }
  return best ? best.name : 'The Open Sea';
}

// 16 landmarks. kind drives the drawing in render.js; every one is a place you can
// stand next to, discovering one fills the map, pays a pearl, and unlocks it as a
// fast-travel point on the full map (click a gold landmark to travel there).
export const LANDMARKS = [
  { id: 'lighthouse', name: 'Brine Light Lighthouse', kind: 'lighthouse', x: 300, y: 1010 },
  { id: 'market', name: 'Brinemarket Square', kind: 'market', x: 450, y: 1160 },
  { id: 'harbour', name: 'Lowtide Harbour', kind: 'harbour', x: 585, y: 1245 },
  { id: 'windmill', name: 'Three-Sail Windmill', kind: 'windmill', x: 2050, y: 500 },
  { id: 'volcano', name: 'Emberpeak Crater', kind: 'volcano', x: 1985, y: 1245 },
  { id: 'crown', name: 'The Sunken Crown', kind: 'ruin', x: 1500, y: 925 },
  { id: 'bell', name: 'Great Tide Bell', kind: 'bell', x: 1505, y: 1055 },
  { id: 'arch', name: 'Whalebone Arch', kind: 'arch', x: 1050, y: 1210 },
  { id: 'pinewatch', name: 'Pinewatch Watchtower', kind: 'tower', x: 735, y: 455 },
  { id: 'frostfall', name: 'Frostfall Standing Stones', kind: 'stones', x: 1440, y: 385 },
  { id: 'wreck', name: 'Wreck of the Gullwing', kind: 'wreck', x: 1180, y: 700 },
  { id: 'shrine', name: 'Shrine of Low Water', kind: 'shrine', x: 880, y: 1420 },
  { id: 'falls', name: 'Saltfall Cascades', kind: 'falls', x: 620, y: 640 },
  { id: 'gate', name: 'Reef Gate', kind: 'gate', x: 1750, y: 900 },
  { id: 'stable', name: 'Saltmane Stable', kind: 'stable', x: 365, y: 1275 },
  { id: 'jetty', name: 'Lantern Jetty', kind: 'jetty', x: 1090, y: 1445 },
];

// 8 villagers who live in the villages, wander their home patch, and each offer
// one errand (see quests.js ERRANDS). Together with the 6 quest givers above,
// 14 named people live on the coast; all of them talk with T.
export const VILLAGERS = [
  { id: 'bex', name: 'Bex the Baker', x: 430, y: 1205, colour: '#ff8fb2', hat: '#fff3da' },
  { id: 'tam', name: 'Tam the Netmender', x: 540, y: 1185, colour: '#4ecdc4', hat: '#1d5a56' },
  { id: 'ilsa', name: 'Ilsa the Lamplighter', x: 350, y: 1090, colour: '#ffd23e', hat: '#8a5a10' },
  { id: 'roo', name: 'Roo the Marsh Kid', x: 1085, y: 1345, colour: '#a8e063', hat: '#3e6e2e' },
  { id: 'fen', name: 'Fen the Eel Fisher', x: 990, y: 1390, colour: '#5c8aff', hat: '#26356e' },
  { id: 'alta', name: 'Alta the Stone Reader', x: 1545, y: 960, colour: '#d8b4fe', hat: '#4a2e6e' },
  { id: 'jor', name: 'Jor the Ash Smith', x: 2035, y: 1395, colour: '#ff7a5c', hat: '#40241a' },
  { id: 'mira', name: 'Mira the Miller', x: 2095, y: 575, colour: '#ffe29a', hat: '#7a5a1e' },
];

// Saltmane, the tide pony at the stable: press H beside her to ride (fast on
// land and on the surfaced Sunken Road, but she will not swim deep water).
export const PONY_HOME = { x: 385, y: 1295 };

// 12 tide-wisp haunts: drowned lights that drift at you after dusk (and haunt
// the ruins by day). Disperse one with the lantern lash (J) to win a tide shard.
export const WISP_HAUNTS = [
  [880, 1420], [1180, 700], [1500, 925], [1750, 900], [620, 640], [1440, 385],
  [1050, 1210], [1985, 1245], [700, 980], [2050, 500], [260, 470], [2240, 1020],
];

export const NPCS = [
  { id: 'maren', name: 'Maren the Tidekeeper', x: 470, y: 1130, colour: '#ffcf5c', hat: '#7a4a21' },
  { id: 'tobin', name: 'Tobin the Ferryman', x: 575, y: 1225, colour: '#5cc8ff', hat: '#23405a' },
  { id: 'sella', name: 'Sella of the Marsh', x: 1035, y: 1295, colour: '#8fe388', hat: '#2e5a34' },
  { id: 'orun', name: 'Orun the Bellwright', x: 1470, y: 1010, colour: '#c9b8ff', hat: '#463a6e' },
  { id: 'pyke', name: 'Pyke the Ember Miner', x: 1905, y: 1360, colour: '#ff9a5c', hat: '#5a2e1a' },
  { id: 'wren', name: 'Wren of the Downs', x: 2010, y: 560, colour: '#ffe9a8', hat: '#6e5a2a' },
];

// 30 tide pearls: some on beaches, some only reachable when the tide is right.
export const PEARLS = [
  [350, 1060], [520, 1090], [640, 1170], [700, 980], [850, 900], [1010, 850],
  [1180, 830], [1330, 880], [1560, 1010], [1700, 1080], [960, 1380], [1120, 1260],
  [900, 1470], [1450, 900], [1580, 980], [1505, 1120], [1900, 1420], [2080, 1250],
  [1985, 1150], [700, 560], [820, 460], [620, 640], [1440, 430], [1560, 340],
  [2050, 620], [2180, 460], [1180, 760], [1750, 840], [260, 470], [2240, 1020],
].map(([x, y], i) => ({ id: i, x, y, taken: false }));

// Deterministic scatter (trees, rocks, houses) seeded so every run and screenshot
// shows the same coast. A tiny LCG keeps it dependency-free.
export function seededScatter(count, accept) {
  let s = 987654321;
  const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const out = [];
  let guard = count * 40;
  while (out.length < count && guard-- > 0) {
    const x = 60 + rnd() * (WORLD_W - 120);
    const y = 60 + rnd() * (WORLD_H - 120);
    const h = heightAt(x, y);
    if (accept(x, y, h, rnd)) out.push({ x, y, h, v: rnd() });
  }
  return out;
}

export const TREES = seededScatter(340, (x, y, h) => h > 6 && h < 34 && distToRoad(x, y) > 46);
export const ROCKS = seededScatter(150, (x, y, h) => h > -4 && h < 60);
export const HOUSES = [
  [400, 1145], [495, 1195], [425, 1230], [530, 1135], [360, 1205], [475, 1085],
  [1005, 1335], [1095, 1360], [1045, 1425], [1995, 590], [2110, 545], [1955, 470],
  [760, 555], [690, 500], [1870, 1405], [2060, 1420],
].map(([x, y], i) => ({ x, y, h: heightAt(x, y), v: (i * 0.37) % 1 }));
