// render.js — painting the Drowned Coast on a plain 2D canvas.
//
// The world is an oblique heightfield: every ground tile is a quad whose
// corners are lifted by elevation, and the sea is one animated plane sitting
// exactly at the tide the player controls. That single choice is the game —
// drop the plane and beaches, ruins and the Sunken Road dry out; lift it and
// reefs, gates and harbours flood. Everything standing on the ground
// (landmarks, houses, pines, people, pony, boat, wisps, pearls) is a small
// layered vector drawing, depth-sorted by its world y so nearer things
// overlap farther ones. No images, no libraries, no network.

import {
  heightAt, SUNKEN_ROAD, LANDMARKS, NPCS, PEARLS, TREES, ROCKS, HOUSES,
  distToRoad,
} from './world.js';

export { distToRoad };

// ---------------------------------------------------------------------------
// Projection: world (x east, y south, h up) -> screen pixels.
// The ground plane is squashed to 0.74 so the coast reads as a tilted map
// with a horizon, while height lifts things toward the sky a little faster.
// ---------------------------------------------------------------------------
export function makeProjector(g, W, H) {
  const z = g.cam.zoom;
  const cx = g.cam.x;
  const cy = g.cam.y;
  return function project(x, y, h = 0) {
    return [W / 2 + (x - cx) * z, H / 2 + ((y - cy) * 0.74 - h * 1.12) * z];
  };
}

// ---------------------------------------------------------------------------
// Small colour / shape helpers shared by every painter below.
// ---------------------------------------------------------------------------
const TAU = Math.PI * 2;

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

function hexRgb(hex) {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

// Blend two #rrggbb colours; t=0 gives a, t=1 gives b.
function mix(a, b, t) {
  const pa = hexRgb(a);
  const pb = hexRgb(b);
  const k = clamp01(t);
  const r = Math.round(pa[0] + (pb[0] - pa[0]) * k);
  const gch = Math.round(pa[1] + (pb[1] - pa[1]) * k);
  const bch = Math.round(pa[2] + (pb[2] - pa[2]) * k);
  return `rgb(${r},${gch},${bch})`;
}

// Walk a sorted [stop, colour] ramp and interpolate between neighbours, so
// terrain and sky shift smoothly instead of jumping between flat bands.
function ramp(stops, v) {
  if (v <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (v <= stops[i][0]) {
      const [v0, c0] = stops[i - 1];
      const [v1, c1] = stops[i];
      return mix(c0, c1, (v - v0) / (v1 - v0));
    }
  }
  return stops[stops.length - 1][1];
}

function disc(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function ellipse(ctx, x, y, rx, ry, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  ctx.fill();
}

// A soft contact shadow: grounds every standing thing on its tile.
function groundShadow(ctx, sx, sy, r) {
  ctx.fillStyle = 'rgba(16,38,34,0.30)';
  ellipse(ctx, sx, sy, r, r * 0.34);
}

// Deterministic 0..1 hash of a world position — texture that never flickers
// between frames and matches in every screenshot.
function hash2(x, y) {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

// ---------------------------------------------------------------------------
// Time of day. dayPhase runs 0..1 over a five-minute cycle:
// dawn -> morning -> golden hour -> dusk -> lantern-lit night -> dawn.
// ---------------------------------------------------------------------------
export function nightFactor(phase) {
  if (phase < 0.52) return 0;                       // full daylight
  if (phase < 0.72) return (phase - 0.52) / 0.20;  // dusk deepening
  if (phase < 0.94) return 1;                       // deep night
  return Math.max(0, 1 - (phase - 0.94) / 0.06);   // dawn breaking
}

export function clockLabel(phase) {
  if (phase < 0.10) return '🌅 Dawn';
  if (phase < 0.42) return '☀️ Day';
  if (phase < 0.58) return '🌇 Golden hour';
  if (phase < 0.72) return '🌆 Dusk';
  return '🌙 Night';
}

// Sky colours as three stops (zenith, mid, horizon) per phase of day, so
// golden hour can be peach at the horizon while still blue overhead.
const SKY_STOPS = [
  // phase, zenith,    mid,       horizon
  [0.00, '#6fb6e4', '#a8d8f2', '#ffe3b8'],
  [0.30, '#4aa8e0', '#8fd0f4', '#dff4ff'],
  [0.52, '#5d9fd8', '#f2b27a', '#ffd9a0'],
  [0.63, '#6a5fa8', '#e88a6b', '#ffc98a'],
  [0.75, '#2c3566', '#5a4a86', '#8a6a9e'],
  [0.88, '#0e1834', '#1c2c52', '#33497a'],
  [1.00, '#6fb6e4', '#a8d8f2', '#ffe3b8'],
];

export function skyPalette(phase) {
  const pick = (col) => ramp(SKY_STOPS.map((s) => [s[0], s[col]]), phase);
  return { top: pick(1), mid: pick(2), bottom: pick(3) };
}

// ---------------------------------------------------------------------------
// Sky: gradient, sun with a warm halo, stars + crescent moon at night, two
// parallax headland ridges, shaded drifting clouds and flapping gulls.
// ---------------------------------------------------------------------------
export function drawSky(ctx, g, W, H) {
  const pal = skyPalette(g.dayPhase);
  const stormy = g.storm > 0;
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.66);
  grad.addColorStop(0, stormy ? '#39465a' : pal.top);
  grad.addColorStop(0.55, stormy ? '#54657a' : pal.mid);
  grad.addColorStop(1, stormy ? '#71808f' : pal.bottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  drawSun(ctx, g, W, H);
  drawStarsAndMoon(ctx, g, W, H);
  drawHeadlands(ctx, g, W, H, 0.40, 0.10, 'rgba(84,124,152,0.38)', 0.0006, 1.7);
  drawHeadlands(ctx, g, W, H, 0.435, 0.065, 'rgba(58,96,122,0.50)', 0.0011, 4.2);
  drawClouds(ctx, g, W);
  drawGulls(ctx, g, W);
}

function drawSun(ctx, g, W, H) {
  // The sun crosses left to right and sinks toward the horizon at dusk;
  // after dark its halo fades out entirely.
  const nf = nightFactor(g.dayPhase);
  if (nf > 0.92) return;
  const sx = W * (0.10 + g.dayPhase * 0.78);
  const arc = Math.sin(Math.min(1, g.dayPhase / 0.74) * Math.PI);
  const sy = H * 0.36 - arc * H * 0.25;
  const warm = 1 - arc; // low sun = bigger, redder halo
  const haloR = 105 + warm * 85;
  const halo = ctx.createRadialGradient(sx, sy, 4, sx, sy, haloR);
  halo.addColorStop(0, `rgba(255,240,190,${0.95 * (1 - nf)})`);
  halo.addColorStop(0.28, `rgba(255,${Math.round(205 - warm * 45)},110,${0.5 * (1 - nf)})`);
  halo.addColorStop(1, 'rgba(255,190,100,0)');
  ctx.fillStyle = halo;
  disc(ctx, sx, sy, haloR);
  ctx.fillStyle = warm > 0.55 ? '#ffdf9e' : '#fff6d8';
  disc(ctx, sx, sy, 24 + warm * 7);
}

function drawStarsAndMoon(ctx, g, W, H) {
  const nf = nightFactor(g.dayPhase);
  if (nf <= 0.05 || g.storm > 0) return;
  for (let i = 0; i < 110; i++) {
    const px = (i * 197.3) % W;
    const py = (i * 89.7) % (H * 0.44);
    const twinkle = 0.4 + 0.6 * Math.abs(Math.sin(g.time * 1.6 + i * 2.31));
    ctx.fillStyle = `rgba(255,250,226,${(nf * twinkle).toFixed(3)})`;
    disc(ctx, px, py, i % 9 === 0 ? 2.2 : 1.15);
  }
  const mx = W * 0.82;
  const my = H * 0.125;
  const glow = ctx.createRadialGradient(mx, my, 4, mx, my, 92);
  glow.addColorStop(0, `rgba(216,230,255,${0.5 * nf})`);
  glow.addColorStop(1, 'rgba(216,230,255,0)');
  ctx.fillStyle = glow;
  disc(ctx, mx, my, 92);
  ctx.fillStyle = `rgba(246,249,255,${nf})`;
  disc(ctx, mx, my, 21);
  // bite a crescent out of the moon with the sky's own zenith colour
  ctx.fillStyle = skyPalette(g.dayPhase).top;
  disc(ctx, mx + 10, my - 5, 18);
  ctx.fillStyle = `rgba(190,205,230,${0.55 * nf})`;
  disc(ctx, mx - 6, my + 6, 3.4);
  disc(ctx, mx - 11, my - 3, 2.4);
}

function drawHeadlands(ctx, g, W, H, base, lift, colour, parallax, seed) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(0, H * base);
  for (let i = 0; i <= 10; i++) {
    const x = (i / 10) * W;
    const ridge = Math.sin(i * 1.7 + seed + g.cam.x * parallax) * 0.5 + 0.5;
    const y = H * base - ridge * H * lift - (i % 3) * 11;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, H * (base + 0.05));
  ctx.lineTo(0, H * (base + 0.05));
  ctx.closePath();
  ctx.fill();
}

function drawClouds(ctx, g, W) {
  const nf = nightFactor(g.dayPhase);
  const body = g.storm > 0
    ? 'rgba(56,66,82,0.88)'
    : `rgba(255,252,248,${0.88 - nf * 0.45})`;
  const shade = g.storm > 0
    ? 'rgba(40,48,62,0.88)'
    : `rgba(176,198,220,${0.55 - nf * 0.25})`;
  for (let i = 0; i < 7; i++) {
    const drift = g.time * (6 + i * 2.2) - g.cam.x * 0.12;
    const cx = ((i * 331 + drift) % (W + 300)) - 150;
    const cy = 34 + (i % 3) * 46 + Math.sin(i * 2.1) * 9;
    const r = 44 + (i % 3) * 17;
    ctx.fillStyle = shade; // shaded belly first, lit top over it
    ellipse(ctx, cx, cy + r * 0.16, r * 1.04, r * 0.34);
    ctx.fillStyle = body;
    ellipse(ctx, cx, cy, r, r * 0.36);
    ellipse(ctx, cx - r * 0.52, cy + 5, r * 0.62, r * 0.30);
    ellipse(ctx, cx + r * 0.54, cy + 4, r * 0.66, r * 0.32);
    ellipse(ctx, cx - r * 0.08, cy - r * 0.22, r * 0.55, r * 0.30);
  }
}

function drawGulls(ctx, g, W) {
  if (nightFactor(g.dayPhase) > 0.6) return;
  ctx.strokeStyle = 'rgba(28,48,68,0.72)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const gx = ((i * 257 + g.time * 23) % (W + 90)) - 45;
    const gy = 68 + i * 27 + Math.sin(g.time * 2 + i * 1.3) * 6;
    const flap = Math.sin(g.time * 7 + i * 1.4) * 5;
    ctx.beginPath();
    ctx.moveTo(gx - 9, gy + flap);
    ctx.quadraticCurveTo(gx - 3, gy - 5, gx, gy);
    ctx.quadraticCurveTo(gx + 3, gy - 5, gx + 9, gy + flap);
    ctx.stroke();
  }
}

// ---------------------------------------------------------------------------
// Terrain. Colour is a smooth ramp over (height - tide) below the waterline
// and over absolute height above it, so a beach visibly becomes shallows,
// then sea, as the player raises the tide across it. A cheap slope shade
// (height difference toward the north-west) gives hills their relief.
// ---------------------------------------------------------------------------
const SEA_RAMP = [           // depth below the tide plane -> colour
  [-16, '#0d4d78'], [-8, '#12648f'], [-3.5, '#1a84b4'],
  [-1.2, '#2fa3c9'], [0, '#5fc4d8'],
];
const LAND_RAMP = [          // absolute height -> colour
  [0, '#eedd9e'], [4, '#cfe08a'], [9, '#84c95a'], [15, '#5cab48'],
  [22, '#418544'], [30, '#5d7d52'], [38, '#8a7a63'], [48, '#75685c'],
  [58, '#c8cfd4'], [72, '#f2f6f9'],
];

function groundColour(h, tide) {
  if (h < tide) return ramp(SEA_RAMP, h - tide);
  // wet sand hugs the waterline wherever the tide currently sits
  if (h < tide + 1.7) return mix('#f4e2a4', ramp(LAND_RAMP, h), (h - tide) / 1.7);
  return ramp(LAND_RAMP, h);
}

export function drawTerrain(ctx, g, W, H, project) {
  // open-sea backdrop below the horizon, deepening toward the bottom
  const sea = ctx.createLinearGradient(0, H * 0.30, 0, H);
  sea.addColorStop(0, '#1a7fae');
  sea.addColorStop(0.5, '#146a96');
  sea.addColorStop(1, '#0d4d78');
  ctx.fillStyle = sea;
  ctx.fillRect(0, H * 0.30, W, H * 0.70);

  const step = 34;
  const viewW = W / g.cam.zoom + 300;
  const viewH = H / (g.cam.zoom * 0.74) + 460;
  const x0 = Math.max(0, Math.floor((g.cam.x - viewW / 2) / step) * step);
  const x1 = Math.min(2400, g.cam.x + viewW / 2);
  const y0 = Math.max(0, Math.floor((g.cam.y - viewH / 2) / step) * step);
  const y1 = Math.min(1800, g.cam.y + viewH / 2);
  const lift = (px, py) => Math.max(heightAt(px, py), g.tide);

  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const cx = x + step / 2;
      const cy = y + step / 2;
      const h = heightAt(cx, cy);
      const corners = [
        project(x, y, lift(x, y)),
        project(x + step, y, lift(x + step, y)),
        project(x + step, y + step, lift(x + step, y + step)),
        project(x, y + step, lift(x, y + step)),
      ];
      ctx.fillStyle = groundColour(h, g.tide);
      ctx.beginPath();
      ctx.moveTo(corners[0][0], corners[0][1]);
      ctx.lineTo(corners[1][0], corners[1][1]);
      ctx.lineTo(corners[2][0], corners[2][1]);
      ctx.lineTo(corners[3][0], corners[3][1]);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ctx.fillStyle; // hairline of the same colour: no grid
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // slope shading: faces tilted away from the light sit a touch darker
      if (h >= g.tide) {
        const slope = heightAt(cx - step, cy - step) - h;
        if (slope > 1.6) {
          ctx.fillStyle = `rgba(24,44,30,${Math.min(0.20, slope * 0.016)})`;
          ctx.beginPath();
          ctx.moveTo(corners[0][0], corners[0][1]);
          ctx.lineTo(corners[1][0], corners[1][1]);
          ctx.lineTo(corners[2][0], corners[2][1]);
          ctx.lineTo(corners[3][0], corners[3][1]);
          ctx.closePath();
          ctx.fill();
        }
      }
      decorateTile(ctx, g, cx, cy, h, project, step);
    }
  }
  drawSunkenRoad(ctx, g, project);
}

// Per-tile sparkle: grass flecks on land, travelling wavelets at sea, and a
// breathing foam ellipse exactly where the ground crosses the tide line.
function decorateTile(ctx, g, cx, cy, h, project, step) {
  const vary = hash2(cx, cy);
  if (h >= g.tide) {
    if (vary > 0.70) {
      const [fx, fy] = project(cx + (vary - 0.5) * 16, cy, h);
      ctx.fillStyle = vary > 0.88 ? 'rgba(255,246,200,0.5)' : 'rgba(255,255,255,0.14)';
      ctx.fillRect(fx - 2, fy - 2, 4, 3);
    }
  } else if (vary > 0.58) {
    const drift = Math.sin(g.time * 1.5 + cx * 0.045 + cy * 0.03) * 8;
    const [fx, fy] = project(cx + drift, cy, g.tide);
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fx - 9, fy);
    ctx.quadraticCurveTo(fx, fy - 3.5, fx + 9, fy);
    ctx.stroke();
  }
  if (Math.abs(h - g.tide) < 1.7) {
    const [fx, fy] = project(cx, cy, g.tide);
    const pulse = 0.32 + 0.24 * Math.sin(g.time * 2.4 + cx * 0.08 + cy * 0.05);
    ctx.fillStyle = `rgba(255,255,255,${pulse.toFixed(3)})`;
    ellipse(ctx, fx, fy, step * g.cam.zoom * 0.44, step * g.cam.zoom * 0.17);
  }
}

// The old king's causeway: flat stepping stones at height +1. They surface
// as a walkable road at low tide and ghost under the water when it rises,
// with little guide posts so the route still reads while submerged.
function drawSunkenRoad(ctx, g, project) {
  const submerged = g.tide > 1;
  for (let i = 0; i < SUNKEN_ROAD.length - 1; i++) {
    const [ax, ay] = SUNKEN_ROAD[i];
    const [bx, by] = SUNKEN_ROAD[i + 1];
    const tilt = Math.atan2(by - ay, bx - ax) * 0.4;
    for (let sIdx = 0; sIdx < 7; sIdx++) {
      const t = sIdx / 7;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      const wobble = (hash2(x, y) - 0.5) * 7;
      const [sx, sy] = project(x + wobble, y, submerged ? g.tide - 0.4 : 1);
      const rx = 21 * g.cam.zoom;
      const ry = 10 * g.cam.zoom;
      ctx.fillStyle = submerged ? 'rgba(116,152,162,0.55)' : '#bfae8e';
      ellipse(ctx, sx, sy, rx, ry, tilt);
      ctx.strokeStyle = submerged ? 'rgba(255,255,255,0.28)' : '#8a7a5c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx, ry, tilt, 0, TAU);
      ctx.stroke();
      if (!submerged) { // worn pale centre where feet have polished the stone
        ctx.fillStyle = 'rgba(238,228,196,0.65)';
        ellipse(ctx, sx, sy - ry * 0.18, rx * 0.55, ry * 0.5, tilt);
      }
    }
    // guide post at each joint of the road
    const [px, py] = project(ax, ay, Math.max(1, g.tide));
    ctx.strokeStyle = '#6e5232';
    ctx.lineWidth = 3 * g.cam.zoom;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px, py - 17 * g.cam.zoom);
    ctx.stroke();
    ctx.fillStyle = submerged ? '#8fe3ff' : '#ffd23e';
    disc(ctx, px, py - 20 * g.cam.zoom, 3.6 * g.cam.zoom);
  }
}

// ---------------------------------------------------------------------------
// The route: an animated dashed gold arc from the traveller to the current
// objective, ending in a light pillar and a bobbing marker so the goal is
// findable from anywhere on the coast.
// ---------------------------------------------------------------------------
export function drawRoute(ctx, g, project) {
  if (!g.routeTarget) return;
  const from = g.sailing ? g.boat : g.player;
  const [tx, ty] = g.routeTarget;
  const fromH = Math.max(heightAt(from.x, from.y), g.tide);
  const toH = Math.max(heightAt(tx, ty), g.tide);
  const [x1, y1] = project(from.x, from.y, fromH + 6);
  const [x2, y2] = project(tx, ty, toH + 6);

  ctx.save();
  // soft dark underlay first, so the gold dashes survive bright sand
  for (const [colour, width] of [['rgba(70,48,0,0.55)', 7], ['#ffd23e', 4]]) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.setLineDash([12, 9]);
    ctx.lineDashOffset = -g.time * 46;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) / 2, Math.min(y1, y2) - 48, x2, y2);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  const beam = ctx.createLinearGradient(x2, y2 - 196, x2, y2);
  beam.addColorStop(0, 'rgba(255,210,62,0)');
  beam.addColorStop(0.75, 'rgba(255,210,62,0.30)');
  beam.addColorStop(1, 'rgba(255,210,62,0.58)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(x2 - 14, y2);
  ctx.lineTo(x2, y2 - 196);
  ctx.lineTo(x2 + 14, y2);
  ctx.closePath();
  ctx.fill();

  const bobY = y2 - 18 + Math.sin(g.time * 3) * 5;
  const ringR = 13 + Math.sin(g.time * 3) * 2.5;
  ctx.strokeStyle = 'rgba(255,210,62,0.85)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(x2, y2 + 2, ringR, ringR * 0.38, 0, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = '#ffd23e';
  disc(ctx, x2, bobY, 10);
  ctx.strokeStyle = '#7a5200';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x2, bobY, 10, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = '#5a3d00';
  ctx.font = '900 13px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText('!', x2, bobY + 4.5);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Standing things. Each painter takes a screen position and a scale s
// (roughly the camera zoom) and draws one layered little portrait.
// ---------------------------------------------------------------------------

export function drawTree(ctx, sx, sy, s, v, snowy) {
  groundShadow(ctx, sx, sy, 13 * s);
  ctx.fillStyle = '#6b4626';
  ctx.fillRect(sx - 2.4 * s, sy - 13 * s, 4.8 * s, 13 * s);
  const tiers = snowy
    ? ['#2c6a5c', '#38856e', '#54a488']
    : ['#1e6c34', '#2d8943', '#47a856'];
  for (let i = 0; i < 3; i++) {
    const halfW = (21 - i * 5) * s * 0.5;
    const topY = sy - (20 + i * 13) * s;
    const baseY = topY + 16 * s;
    ctx.fillStyle = tiers[i];
    ctx.beginPath();
    ctx.moveTo(sx - halfW, baseY);
    ctx.quadraticCurveTo(sx - halfW * 0.35, topY + 7 * s, sx, topY);
    ctx.quadraticCurveTo(sx + halfW * 0.35, topY + 7 * s, sx + halfW, baseY);
    ctx.quadraticCurveTo(sx, baseY - 4 * s, sx - halfW, baseY);
    ctx.fill();
    if (snowy) { // snow resting on each tier's shoulders
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ellipse(ctx, sx - halfW * 0.45, baseY - 3 * s, halfW * 0.4, 2.2 * s);
      ellipse(ctx, sx + halfW * 0.45, baseY - 3 * s, halfW * 0.4, 2.2 * s);
    }
  }
  if (snowy) {
    ctx.fillStyle = '#ffffff';
    disc(ctx, sx, sy - 45 * s, 4.2 * s);
  } else if (v > 0.72) { // a few pines carry amber cones
    ctx.fillStyle = '#e8a33e';
    disc(ctx, sx - 5 * s, sy - 26 * s, 2 * s);
    disc(ctx, sx + 6 * s, sy - 34 * s, 2 * s);
  }
}

export function drawHouse(ctx, sx, sy, s, v) {
  groundShadow(ctx, sx, sy, 31 * s);
  const wall = ['#fff3da', '#ffe3c2', '#e8f2ff', '#ffe9ec'][Math.floor(v * 4) % 4];
  const roof = ['#c94f38', '#8a5aa8', '#2e7d9e', '#d98a2e'][Math.floor(v * 7) % 4];
  ctx.fillStyle = wall;
  ctx.fillRect(sx - 24 * s, sy - 30 * s, 48 * s, 30 * s);
  ctx.fillStyle = 'rgba(60,40,20,0.13)'; // shaded east wall
  ctx.fillRect(sx + 9 * s, sy - 30 * s, 15 * s, 30 * s);
  // stone footing + chimney with a curl of smoke
  ctx.fillStyle = '#9a8d7a';
  ctx.fillRect(sx - 25 * s, sy - 5 * s, 50 * s, 5 * s);
  ctx.fillStyle = '#8d7c68';
  ctx.fillRect(sx + 13 * s, sy - 52 * s, 8 * s, 16 * s);
  ctx.fillStyle = roof;
  ctx.beginPath();
  ctx.moveTo(sx - 31 * s, sy - 29 * s);
  ctx.lineTo(sx, sy - 53 * s);
  ctx.lineTo(sx + 31 * s, sy - 29 * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 2 * s;
  ctx.beginPath();
  ctx.moveTo(sx - 31 * s, sy - 29 * s);
  ctx.lineTo(sx + 31 * s, sy - 29 * s);
  ctx.stroke();
  // door, then two lamplit windows with cross frames
  ctx.fillStyle = '#6e4a26';
  ctx.beginPath();
  ctx.roundRect(sx - 6 * s, sy - 19 * s, 12 * s, 19 * s, 5 * s);
  ctx.fill();
  ctx.fillStyle = '#ffd23e';
  disc(ctx, sx + 3.4 * s, sy - 9 * s, 1.6 * s);
  for (const wx of [-19, 11]) {
    ctx.fillStyle = '#ffdf8a';
    ctx.fillRect(sx + wx * s, sy - 24 * s, 9 * s, 9 * s);
    ctx.strokeStyle = '#6e4a26';
    ctx.lineWidth = 1.3 * s;
    ctx.strokeRect(sx + wx * s, sy - 24 * s, 9 * s, 9 * s);
    ctx.beginPath();
    ctx.moveTo(sx + (wx + 4.5) * s, sy - 24 * s);
    ctx.lineTo(sx + (wx + 4.5) * s, sy - 15 * s);
    ctx.stroke();
  }
}

export function drawPerson(ctx, sx, sy, s, colour, hat, walkPhase, facing) {
  groundShadow(ctx, sx, sy, 11 * s);
  const bob = Math.abs(Math.sin(walkPhase)) * 3 * s;
  const swing = Math.sin(walkPhase) * 7 * s;
  const hipY = sy - 14 * s - bob;
  // legs mid-stride, boots darker than trousers
  ctx.strokeStyle = '#33404f';
  ctx.lineWidth = 4.4 * s;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(sx, hipY); ctx.lineTo(sx - swing, sy - 1 * s); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(sx, hipY); ctx.lineTo(sx + swing, sy - 1 * s); ctx.stroke();
  ctx.fillStyle = '#4a3421';
  ellipse(ctx, sx - swing, sy, 3.4 * s, 1.8 * s);
  ellipse(ctx, sx + swing, sy, 3.4 * s, 1.8 * s);
  // coat with a pale front panel and a swinging arm on the facing side
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(sx - 9 * s, sy - 13 * s - bob);
  ctx.quadraticCurveTo(sx - 11.5 * s, sy - 32 * s - bob, sx, sy - 34.5 * s - bob);
  ctx.quadraticCurveTo(sx + 11.5 * s, sy - 32 * s - bob, sx + 9 * s, sy - 13 * s - bob);
  ctx.quadraticCurveTo(sx, sy - 10.5 * s - bob, sx - 9 * s, sy - 13 * s - bob);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.38)';
  ctx.fillRect(sx - 2 * s, sy - 33 * s - bob, 4 * s, 18 * s);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 4 * s;
  ctx.beginPath();
  ctx.moveTo(sx + facing * 8 * s, sy - 29 * s - bob);
  ctx.lineTo(sx + facing * 11 * s, sy - 17 * s - bob + swing * 0.35);
  ctx.stroke();
  // head, rosy cheek, wide-brimmed hat with a band
  ctx.fillStyle = '#f2c49b';
  disc(ctx, sx, sy - 40 * s - bob, 7.5 * s);
  ctx.fillStyle = 'rgba(240,140,110,0.55)';
  disc(ctx, sx + facing * 4.6 * s, sy - 37.5 * s - bob, 1.9 * s);
  ctx.fillStyle = '#26313d';
  disc(ctx, sx + facing * 3 * s, sy - 40.5 * s - bob, 1.3 * s);
  ctx.fillStyle = hat;
  ellipse(ctx, sx, sy - 45 * s - bob, 13 * s, 4 * s);
  ctx.beginPath();
  ctx.arc(sx, sy - 45.5 * s - bob, 7 * s, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(sx - 7 * s, sy - 47 * s - bob, 14 * s, 2 * s);
}

export function drawBoat(ctx, g, sx, sy, s, angle) {
  groundShadow(ctx, sx, sy + 5 * s, 35 * s);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(Math.sin(g.time * 1.8) * 0.03); // gentle roll on the swell
  ctx.scale(s * (Math.cos(angle) < 0 ? -1 : 1), s);
  // foaming wake trailing the stern
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  for (const [yOff, len] of [[8, 82], [13, 72]]) {
    ctx.beginPath();
    ctx.moveTo(-34, yOff);
    ctx.quadraticCurveTo(-58, yOff + 6, -len, yOff - 2);
    ctx.stroke();
  }
  // hull with plank lines and a painted waterline stripe
  ctx.fillStyle = '#8a5a30';
  ctx.beginPath();
  ctx.moveTo(-36, -2); ctx.lineTo(38, -2); ctx.lineTo(27, 13); ctx.lineTo(-24, 13);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(70,42,18,0.55)';
  ctx.lineWidth = 1.4;
  for (const py of [3, 8]) {
    ctx.beginPath(); ctx.moveTo(-33 + py, py); ctx.lineTo(35 - py, py); ctx.stroke();
  }
  ctx.fillStyle = '#c94f38';
  ctx.fillRect(-36, -2, 74, 4);
  ctx.fillStyle = '#b07a42';
  ctx.fillRect(-37, -7, 76, 6); // gunwale cap
  // mast, two sails bellied by the breeze, pennant snapping at the top
  ctx.strokeStyle = '#5a3d1e';
  ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(2, -6); ctx.lineTo(2, -66); ctx.stroke();
  const belly = g.weather === 'breeze' ? 7 : 3;
  ctx.fillStyle = '#fff7e6';
  ctx.beginPath();
  ctx.moveTo(4, -64);
  ctx.quadraticCurveTo(34 + belly, -40, 6, -12);
  ctx.quadraticCurveTo(12, -38, 4, -64);
  ctx.fill();
  ctx.fillStyle = '#e4572e';
  ctx.beginPath();
  ctx.moveTo(4, -52);
  ctx.quadraticCurveTo(24 + belly * 0.7, -40, 5, -26);
  ctx.quadraticCurveTo(10, -39, 4, -52);
  ctx.fill();
  ctx.fillStyle = '#2e7d9e';
  ctx.beginPath();
  ctx.moveTo(0, -62);
  ctx.quadraticCurveTo(-24 - belly * 0.6, -42, -2, -14);
  ctx.quadraticCurveTo(-8, -38, 0, -62);
  ctx.fill();
  ctx.fillStyle = '#ffd23e';
  ctx.beginPath();
  ctx.moveTo(2, -66);
  ctx.lineTo(21, -61 + Math.sin(g.time * 6) * 2.2);
  ctx.lineTo(2, -56);
  ctx.closePath();
  ctx.fill();
  // stern lantern: a warm halo that only matters once dusk falls
  const nf = nightFactor(g.dayPhase);
  if (nf > 0.03) {
    const halo = ctx.createRadialGradient(-32, -21, 2, -32, -21, 46);
    halo.addColorStop(0, `rgba(255,214,120,${0.85 * nf})`);
    halo.addColorStop(1, 'rgba(255,214,120,0)');
    ctx.fillStyle = halo;
    disc(ctx, -32, -21, 46);
  }
  ctx.strokeStyle = '#5a3d1e';
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(-30, -6); ctx.lineTo(-32, -26); ctx.stroke();
  ctx.fillStyle = '#ffd23e';
  disc(ctx, -32, -21, 5);
  ctx.strokeStyle = '#8a5a10';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(-32, -21, 5, 0, TAU); ctx.stroke();
  ctx.restore();
}

// Saltmane, the tide pony: sturdy, seaweed-maned, and entirely unbothered.
// `gallop` is her leg phase; when `rider` is set the hero sits the saddle.
export function drawPony(ctx, sx, sy, s, facing, gallop, rider) {
  groundShadow(ctx, sx, sy, 27 * s);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(facing * s, s);
  const bounce = Math.abs(Math.sin(gallop)) * 2.2;
  // legs in diagonal pairs, hooves dark
  ctx.strokeStyle = '#7a5230';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (const [lx, ph] of [[-16, 0], [-11, Math.PI], [14, Math.PI], [19, 0]]) {
    const footX = lx + Math.sin(gallop + ph) * 8;
    const footY = -2 - Math.max(0, Math.cos(gallop + ph)) * 4;
    ctx.beginPath();
    ctx.moveTo(lx, -18 - bounce);
    ctx.lineTo(footX, footY);
    ctx.stroke();
    ctx.fillStyle = '#4a3421';
    ellipse(ctx, footX, footY + 1, 3, 1.8);
  }
  // barrel body with a pale belly highlight
  ctx.fillStyle = '#a8763e';
  ellipse(ctx, 0, -26 - bounce, 27, 14);
  ctx.fillStyle = 'rgba(255,244,220,0.22)';
  ellipse(ctx, -3, -32 - bounce, 20, 8);
  ctx.fillStyle = 'rgba(90,58,28,0.35)';
  ellipse(ctx, 12, -22 - bounce, 7, 5); // dapple patch
  // neck, head, muzzle, ear, kind eye
  ctx.fillStyle = '#a8763e';
  ctx.beginPath();
  ctx.moveTo(16, -34 - bounce); ctx.lineTo(34, -52 - bounce);
  ctx.lineTo(44, -46 - bounce); ctx.lineTo(30, -26 - bounce);
  ctx.closePath();
  ctx.fill();
  ellipse(ctx, 42, -47 - bounce, 11, 6.5, 0.5);
  ctx.fillStyle = '#8a5f30';
  ellipse(ctx, 50, -43 - bounce, 5, 4, 0.5);
  ctx.fillStyle = '#5a3d1e';
  disc(ctx, 52, -42 - bounce, 1.4); // nostril
  ctx.fillStyle = '#26313d';
  disc(ctx, 38, -50 - bounce, 1.9);
  ctx.fillStyle = '#ffffff';
  disc(ctx, 38.7, -50.7 - bounce, 0.7);
  ctx.fillStyle = '#8a5f30';
  ctx.beginPath();
  ctx.moveTo(30, -54 - bounce); ctx.lineTo(33, -62 - bounce); ctx.lineTo(36, -54 - bounce);
  ctx.closePath();
  ctx.fill();
  // seaweed-green mane and tail, both streaming with the gallop
  ctx.strokeStyle = '#2e8a6e';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(20, -38 - bounce);
  ctx.quadraticCurveTo(27, -53 - bounce, 36, -57 - bounce);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-26, -32 - bounce);
  ctx.quadraticCurveTo(-39, -25 - bounce, -37, -8 + Math.sin(gallop * 0.7) * 3.4);
  ctx.stroke();
  ctx.strokeStyle = '#3aa884';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(22, -36 - bounce);
  ctx.quadraticCurveTo(29, -50 - bounce, 37, -54 - bounce);
  ctx.stroke();
  // saddle blanket with a gold hem, leather saddle over it
  ctx.fillStyle = '#2e7d9e';
  ctx.fillRect(-13, -40 - bounce, 26, 13);
  ctx.fillStyle = '#ffd23e';
  ctx.fillRect(-13, -29 - bounce, 26, 3);
  ctx.fillStyle = '#6e4a26';
  ellipse(ctx, 0, -41 - bounce, 11, 5);
  ctx.restore();
  if (rider) {
    drawPerson(ctx, sx, sy - (34 + bounce) * s, s * 1.18, '#e4572e', '#ffd23e', 0, facing);
  }
}

// A tide-wisp: drowned lantern-light with a small frightened face, trailing
// cold fire. One lantern-lash hit cracks it; the second disperses it.
export function drawWisp(ctx, g, sx, sy, s, wisp) {
  const bob = Math.sin(g.time * 3.1 + wisp.seed) * 5 * s;
  const flicker = 0.9 + 0.1 * Math.sin(g.time * 9 + wisp.seed * 3);
  const glow = ctx.createRadialGradient(sx, sy + bob, 2, sx, sy + bob, 44 * s);
  glow.addColorStop(0, 'rgba(150,242,255,0.78)');
  glow.addColorStop(0.45, 'rgba(92,182,255,0.32)');
  glow.addColorStop(1, 'rgba(92,182,255,0)');
  ctx.fillStyle = glow;
  disc(ctx, sx, sy + bob, 44 * s * flicker);
  // flame body with a wavy tail
  ctx.fillStyle = '#e2f7ff';
  ctx.beginPath();
  ctx.moveTo(sx, sy - 18 * s + bob);
  ctx.quadraticCurveTo(sx + 13 * s, sy - 3 * s + bob, sx + 7.5 * s, sy + 11 * s + bob);
  ctx.quadraticCurveTo(sx + 3.5 * s, sy + 5 * s + bob, sx, sy + 16 * s + bob);
  ctx.quadraticCurveTo(sx - 3.5 * s, sy + 5 * s + bob, sx - 7.5 * s, sy + 11 * s + bob);
  ctx.quadraticCurveTo(sx - 13 * s, sy - 3 * s + bob, sx, sy - 18 * s + bob);
  ctx.fill();
  ctx.fillStyle = 'rgba(140,220,255,0.55)'; // cold core
  ellipse(ctx, sx, sy + 2 * s + bob, 5.5 * s, 8 * s);
  // face
  ctx.fillStyle = '#12405e';
  disc(ctx, sx - 4.4 * s, sy - 2 * s + bob, 1.9 * s);
  disc(ctx, sx + 4.4 * s, sy - 2 * s + bob, 1.9 * s);
  ellipse(ctx, sx, sy + 4.6 * s + bob, 2.4 * s, 3.4 * s);
  if (wisp.hp < 2) { // the crack from the first lash
    ctx.strokeStyle = 'rgba(18,64,94,0.85)';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(sx - 2 * s, sy - 14 * s + bob);
    ctx.lineTo(sx + 3 * s, sy - 5 * s + bob);
    ctx.lineTo(sx - 1 * s, sy + 5 * s + bob);
    ctx.stroke();
  }
  // drifting sparks
  ctx.fillStyle = 'rgba(170,240,255,0.8)';
  for (let i = 0; i < 3; i++) {
    const a = g.time * 2.2 + wisp.seed + i * 2.1;
    disc(ctx, sx + Math.cos(a) * 17 * s, sy + bob + Math.sin(a) * 11 * s, 1.5 * s);
  }
}

// ---------------------------------------------------------------------------
// The 16 landmarks. Each kind gets its own silhouette so a player can
// navigate by shape alone: striped lighthouse, three-sail windmill, smoking
// crater, whalebone ribs, reef-gate pillars, lantern jetty and friends.
// A discovered landmark also wears its name on a small dark plate.
// ---------------------------------------------------------------------------
function drawLandmark(ctx, g, lm, sx, sy, s) {
  groundShadow(ctx, sx, sy, 30 * s);
  const t = g.time;
  const painters = {
    lighthouse() {
      for (let i = 0; i < 5; i++) {
        const w = (26 - i * 2.4) * s;
        ctx.fillStyle = i % 2 ? '#e4572e' : '#fff7e6';
        ctx.fillRect(sx - w / 2, sy - (i + 1) * 22 * s, w, 22 * s);
        ctx.fillStyle = 'rgba(0,0,0,0.10)';
        ctx.fillRect(sx + w * 0.18, sy - (i + 1) * 22 * s, w * 0.32, 22 * s);
      }
      ctx.fillStyle = '#33404f';
      ctx.fillRect(sx - 11 * s, sy - 124 * s, 22 * s, 14 * s);
      ctx.beginPath(); // gallery roof
      ctx.moveTo(sx - 14 * s, sy - 124 * s);
      ctx.lineTo(sx, sy - 136 * s);
      ctx.lineTo(sx + 14 * s, sy - 124 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd23e';
      disc(ctx, sx, sy - 117 * s, 6.5 * s);
      // rotating beam, stronger as night falls
      const beamA = t * 0.55;
      const reach = 245 * s;
      const tipX = sx + Math.cos(beamA) * reach;
      const tipY = sy - 117 * s + Math.sin(beamA) * 62 * s;
      const beam = ctx.createLinearGradient(sx, sy - 117 * s, tipX, tipY);
      const strength = 0.22 + nightFactor(g.dayPhase) * 0.4;
      beam.addColorStop(0, `rgba(255,224,130,${strength})`);
      beam.addColorStop(1, 'rgba(255,224,130,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(sx, sy - 117 * s);
      ctx.lineTo(tipX, tipY - 24 * s);
      ctx.lineTo(tipX, tipY + 24 * s);
      ctx.closePath();
      ctx.fill();
    },
    windmill() {
      ctx.fillStyle = '#f4e8d4';
      ctx.beginPath();
      ctx.moveTo(sx - 20 * s, sy); ctx.lineTo(sx - 11 * s, sy - 78 * s);
      ctx.lineTo(sx + 11 * s, sy - 78 * s); ctx.lineTo(sx + 20 * s, sy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(120,90,50,0.18)';
      ctx.beginPath();
      ctx.moveTo(sx + 3 * s, sy); ctx.lineTo(sx + 11 * s, sy - 78 * s);
      ctx.lineTo(sx + 20 * s, sy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#c94f38';
      ctx.beginPath();
      ctx.moveTo(sx - 15 * s, sy - 78 * s); ctx.lineTo(sx, sy - 98 * s);
      ctx.lineTo(sx + 15 * s, sy - 78 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#6e4a26';
      ctx.fillRect(sx - 6 * s, sy - 22 * s, 12 * s, 22 * s);
      ctx.fillStyle = '#ffdf8a';
      ctx.fillRect(sx - 4 * s, sy - 58 * s, 8 * s, 9 * s);
      // three great sails turning over a fourth shadowed one
      ctx.save();
      ctx.translate(sx, sy - 82 * s);
      ctx.rotate(t * 0.7);
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = '#fff7e6';
        ctx.fillRect(-3 * s, -52 * s, 13 * s, 48 * s);
        ctx.strokeStyle = '#8a7a5c';
        ctx.lineWidth = 1.4 * s;
        ctx.strokeRect(-3 * s, -52 * s, 13 * s, 48 * s);
        ctx.beginPath(); // sail lattice
        ctx.moveTo(-3 * s, -38 * s); ctx.lineTo(10 * s, -38 * s);
        ctx.moveTo(-3 * s, -24 * s); ctx.lineTo(10 * s, -24 * s);
        ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = '#6e4a26';
      disc(ctx, sx, sy - 82 * s, 4.5 * s);
    },
    volcano() {
      ctx.fillStyle = '#5c4a42';
      ctx.beginPath();
      ctx.moveTo(sx - 86 * s, sy); ctx.lineTo(sx - 22 * s, sy - 105 * s);
      ctx.lineTo(sx + 22 * s, sy - 105 * s); ctx.lineTo(sx + 86 * s, sy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,190,140,0.16)'; // sunlit western flank
      ctx.beginPath();
      ctx.moveTo(sx - 86 * s, sy); ctx.lineTo(sx - 22 * s, sy - 105 * s);
      ctx.lineTo(sx - 4 * s, sy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ff7a2e';
      ellipse(ctx, sx, sy - 105 * s, 23 * s, 8 * s);
      ctx.fillStyle = '#ffd23e';
      ellipse(ctx, sx, sy - 106 * s, 12 * s, 4.5 * s);
      // lava tongue crawling down the eastern slope
      ctx.strokeStyle = '#ff8a3e';
      ctx.lineWidth = 5 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx + 8 * s, sy - 100 * s);
      ctx.quadraticCurveTo(sx + 30 * s, sy - 60 * s, sx + 45 * s, sy - 8 * s);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,210,90,0.8)';
      ctx.lineWidth = 2 * s;
      ctx.beginPath();
      ctx.moveTo(sx + 8 * s, sy - 100 * s);
      ctx.quadraticCurveTo(sx + 29 * s, sy - 62 * s, sx + 43 * s, sy - 12 * s);
      ctx.stroke();
      // smoke puffs rising and thinning
      for (let i = 0; i < 4; i++) {
        const rise = (t * 14 + i * 22) % 72;
        ctx.fillStyle = `rgba(242,242,242,${0.55 - rise / 150})`;
        disc(ctx, sx + Math.sin(t + i) * 8 * s + i * 5 * s,
          sy - (118 + rise) * s, (8 + i * 3.4) * s);
      }
    },
    ruin() { standingStones(ctx, sx, sy, s, 6, '#cfc4ae', t, true); },
    stones() { standingStones(ctx, sx, sy, s, 5, '#b9c4c9', t, false); },
    shrine() { standingStones(ctx, sx, sy, s, 5, '#7fb8a8', t, false); },
    bell() {
      ctx.fillStyle = '#8a7a63';
      ctx.fillRect(sx - 34 * s, sy - 92 * s, 11 * s, 92 * s);
      ctx.fillRect(sx + 23 * s, sy - 92 * s, 11 * s, 92 * s);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(sx + 29 * s, sy - 92 * s, 5 * s, 92 * s);
      ctx.fillStyle = '#6e5c46';
      ctx.fillRect(sx - 42 * s, sy - 104 * s, 84 * s, 14 * s);
      ctx.fillStyle = '#c94f38';
      ctx.beginPath();
      ctx.moveTo(sx - 49 * s, sy - 104 * s); ctx.lineTo(sx, sy - 129 * s);
      ctx.lineTo(sx + 49 * s, sy - 104 * s);
      ctx.closePath();
      ctx.fill();
      // the great bell itself: still until rung, swinging after victory
      const swing = Math.sin(t * (g.won ? 2.6 : 0.7)) * (g.won ? 0.32 : 0.06);
      ctx.save();
      ctx.translate(sx, sy - 90 * s);
      ctx.rotate(swing);
      const bellGrad = ctx.createLinearGradient(-24 * s, 0, 24 * s, 0);
      bellGrad.addColorStop(0, '#c98f1e');
      bellGrad.addColorStop(0.45, '#f6c44e');
      bellGrad.addColorStop(1, '#b57e16');
      ctx.fillStyle = bellGrad;
      ctx.beginPath();
      ctx.moveTo(-7 * s, 0);
      ctx.quadraticCurveTo(-20 * s, 26 * s, -24 * s, 42 * s);
      ctx.lineTo(24 * s, 42 * s);
      ctx.quadraticCurveTo(20 * s, 26 * s, 7 * s, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d9941e';
      ctx.fillRect(-24 * s, 38 * s, 48 * s, 7 * s);
      ctx.fillStyle = '#8a5a10';
      disc(ctx, 0, 50 * s, 6 * s);
      ctx.restore();
      if (g.won) { // golden motes around the rung bell
        ctx.fillStyle = 'rgba(255,220,120,0.9)';
        for (let i = 0; i < 6; i++) {
          const a = t * 1.8 + i * 1.05;
          disc(ctx, sx + Math.cos(a) * 40 * s, sy - 62 * s + Math.sin(a) * 16 * s, 2.2 * s);
        }
      }
    },
    arch() {
      // whale ribs curving over the road, tallest in the middle
      ctx.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const off = (i - 2) * 17 * s;
        const hh = (64 - Math.abs(i - 2) * 9) * s;
        ctx.strokeStyle = 'rgba(120,105,80,0.5)';
        ctx.lineWidth = 11 * s;
        ctx.beginPath();
        ctx.moveTo(sx + off - 20 * s, sy + 2 * s);
        ctx.quadraticCurveTo(sx + off, sy - hh + 2 * s, sx + off + 20 * s, sy + 2 * s);
        ctx.stroke();
        ctx.strokeStyle = '#f4ecd8';
        ctx.lineWidth = 9 * s;
        ctx.beginPath();
        ctx.moveTo(sx + off - 20 * s, sy);
        ctx.quadraticCurveTo(sx + off, sy - hh, sx + off + 20 * s, sy);
        ctx.stroke();
      }
    },
    tower() {
      ctx.fillStyle = '#a89a80';
      ctx.fillRect(sx - 15 * s, sy - 84 * s, 30 * s, 84 * s);
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      ctx.fillRect(sx + 4 * s, sy - 84 * s, 11 * s, 84 * s);
      ctx.strokeStyle = 'rgba(90,78,58,0.5)'; // stone courses
      ctx.lineWidth = 1.4 * s;
      for (let i = 1; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(sx - 15 * s, sy - i * 16 * s);
        ctx.lineTo(sx + 15 * s, sy - i * 16 * s);
        ctx.stroke();
      }
      ctx.fillStyle = '#8a7a63';
      ctx.fillRect(sx - 20 * s, sy - 96 * s, 40 * s, 13 * s);
      ctx.fillStyle = '#2e7d9e';
      ctx.beginPath();
      ctx.moveTo(sx - 24 * s, sy - 96 * s); ctx.lineTo(sx, sy - 122 * s);
      ctx.lineTo(sx + 24 * s, sy - 96 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd23e';
      ctx.fillRect(sx - 5 * s, sy - 74 * s, 10 * s, 13 * s);
      ctx.fillStyle = '#e4572e'; // watch pennant
      ctx.beginPath();
      ctx.moveTo(sx, sy - 122 * s);
      ctx.lineTo(sx + 24 * s, sy - 116 * s + Math.sin(t * 5) * 2 * s);
      ctx.lineTo(sx, sy - 110 * s);
      ctx.closePath();
      ctx.fill();
    },
    wreck() {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(-0.16);
      ctx.fillStyle = '#7a5a38';
      ctx.beginPath();
      ctx.moveTo(-52 * s, 0); ctx.lineTo(52 * s, 0);
      ctx.lineTo(34 * s, 18 * s); ctx.lineTo(-36 * s, 18 * s);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,38,18,0.6)';
      ctx.lineWidth = 2 * s;
      ctx.beginPath(); ctx.moveTo(-48 * s, 7 * s); ctx.lineTo(46 * s, 7 * s); ctx.stroke();
      ctx.strokeStyle = '#5a3d1e';
      ctx.lineWidth = 4 * s;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-8 * s, 0); ctx.lineTo(-20 * s, -62 * s); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(18 * s, 0); ctx.lineTo(26 * s, -40 * s); ctx.stroke();
      ctx.fillStyle = 'rgba(255,247,230,0.88)'; // torn sail still clinging on
      ctx.beginPath();
      ctx.moveTo(-20 * s, -60 * s); ctx.lineTo(14 * s, -34 * s);
      ctx.lineTo(-4 * s, -30 * s); ctx.lineTo(-14 * s, -16 * s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // foam licking the hull
      ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.2 * Math.sin(t * 2.2)})`;
      ellipse(ctx, sx, sy + 15 * s, 52 * s, 7 * s);
    },
    falls() {
      ctx.fillStyle = '#8a9aa8';
      ctx.beginPath();
      ctx.moveTo(sx - 44 * s, sy); ctx.lineTo(sx - 26 * s, sy - 78 * s);
      ctx.lineTo(sx + 30 * s, sy - 78 * s); ctx.lineTo(sx + 48 * s, sy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.20)';
      ctx.beginPath();
      ctx.moveTo(sx - 44 * s, sy); ctx.lineTo(sx - 26 * s, sy - 78 * s);
      ctx.lineTo(sx - 8 * s, sy);
      ctx.closePath();
      ctx.fill();
      const fall = ctx.createLinearGradient(sx, sy - 78 * s, sx, sy);
      fall.addColorStop(0, 'rgba(196,238,255,0.96)');
      fall.addColorStop(1, 'rgba(116,198,240,0.78)');
      ctx.fillStyle = fall;
      ctx.fillRect(sx - 11 * s, sy - 78 * s, 22 * s, 78 * s);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 2 * s;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const off = ((t * 95 + i * 26) % 78) * s;
        ctx.beginPath();
        ctx.moveTo(sx - 7 * s + i * 7 * s, sy - 78 * s + off);
        ctx.lineTo(sx - 7 * s + i * 7 * s, sy - 60 * s + off);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ellipse(ctx, sx, sy + 3 * s, 27 * s, 7 * s);
      ctx.fillStyle = 'rgba(255,255,255,0.45)'; // spray mist
      ellipse(ctx, sx - 14 * s, sy - 6 * s, 12 * s, 5 * s);
      ellipse(ctx, sx + 15 * s, sy - 5 * s, 10 * s, 4.5 * s);
    },
    gate() {
      for (const side of [-1, 1]) {
        ctx.fillStyle = '#6e7f8c';
        ctx.beginPath();
        ctx.moveTo(sx + side * 46 * s, sy);
        ctx.lineTo(sx + side * 30 * s, sy - 74 * s);
        ctx.lineTo(sx + side * 14 * s, sy - 60 * s);
        ctx.lineTo(sx + side * 20 * s, sy);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.moveTo(sx + side * 30 * s, sy - 74 * s);
        ctx.lineTo(sx + side * 14 * s, sy - 60 * s);
        ctx.lineTo(sx + side * 24 * s, sy - 40 * s);
        ctx.closePath();
        ctx.fill();
        // beacon lamp on each pillar, glowing harder at night
        const nf = nightFactor(g.dayPhase);
        if (nf > 0.05) {
          const halo = ctx.createRadialGradient(
            sx + side * 27 * s, sy - 66 * s, 2, sx + side * 27 * s, sy - 66 * s, 30 * s);
          halo.addColorStop(0, `rgba(255,214,120,${0.7 * nf})`);
          halo.addColorStop(1, 'rgba(255,214,120,0)');
          ctx.fillStyle = halo;
          disc(ctx, sx + side * 27 * s, sy - 66 * s, 30 * s);
        }
        ctx.fillStyle = '#ffd23e';
        disc(ctx, sx + side * 27 * s, sy - 66 * s, 5.5 * s);
      }
      // the dashed gold chain that says "sail through here"
      ctx.strokeStyle = 'rgba(255,210,62,0.8)';
      ctx.lineWidth = 3 * s;
      ctx.setLineDash([7, 6]);
      ctx.lineDashOffset = -t * 18;
      ctx.beginPath();
      ctx.moveTo(sx - 27 * s, sy - 66 * s);
      ctx.quadraticCurveTo(sx, sy - 94 * s, sx + 27 * s, sy - 66 * s);
      ctx.stroke();
      ctx.setLineDash([]);
    },
    market() {
      const awnings = ['#e4572e', '#2e9e7d', '#8a5aa8'];
      for (let i = 0; i < 3; i++) {
        const px = sx + (i - 1) * 52 * s;
        ctx.fillStyle = '#a8763e';
        ctx.fillRect(px - 20 * s, sy - 20 * s, 40 * s, 20 * s);
        ctx.fillStyle = 'rgba(0,0,0,0.14)';
        ctx.fillRect(px + 8 * s, sy - 20 * s, 12 * s, 20 * s);
        for (let k = 0; k < 4; k++) { // striped awning, scalloped edge
          ctx.fillStyle = k % 2 ? '#fff3da' : awnings[i];
          ctx.fillRect(px - 24 * s + k * 12 * s, sy - 43 * s, 12 * s, 11 * s);
          ctx.beginPath();
          ctx.arc(px - 18 * s + k * 12 * s, sy - 32 * s, 6 * s, 0, Math.PI);
          ctx.fill();
        }
        ctx.fillStyle = '#ffd23e'; // produce heaped on the counter
        for (let k = 0; k < 4; k++) disc(ctx, px - 14 * s + k * 9 * s, sy - 24 * s, 3.6 * s);
        ctx.fillStyle = '#ff8fb2';
        disc(ctx, px - 5 * s, sy - 27 * s, 3.2 * s);
        disc(ctx, px + 6 * s, sy - 27 * s, 3.2 * s);
      }
      // bunting strung over the square
      ctx.strokeStyle = 'rgba(90,64,36,0.8)';
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.moveTo(sx - 78 * s, sy - 58 * s);
      ctx.quadraticCurveTo(sx, sy - 40 * s, sx + 78 * s, sy - 58 * s);
      ctx.stroke();
      const flagCols = ['#e4572e', '#ffd23e', '#2e9e7d', '#5cc8ff', '#ff8fb2'];
      for (let i = 0; i < 9; i++) {
        const fx = sx + (i - 4) * 17 * s;
        const fy = sy - (52 - Math.abs(i - 4) * 2.4) * s + Math.sin(t * 3 + i) * 1.6 * s;
        ctx.fillStyle = flagCols[i % flagCols.length];
        ctx.beginPath();
        ctx.moveTo(fx - 5 * s, fy); ctx.lineTo(fx + 5 * s, fy); ctx.lineTo(fx, fy + 9 * s);
        ctx.closePath();
        ctx.fill();
      }
    },
    harbour() {
      ctx.fillStyle = '#8a6a44'; // plank deck
      for (let i = 0; i < 5; i++) ctx.fillRect(sx - 46 * s + i * 19 * s, sy - 8 * s, 15 * s, 8 * s);
      for (const px of [-40, 0, 40]) {
        ctx.fillStyle = '#6e4a26';
        ctx.fillRect(sx + px * s, sy - 4 * s, 6 * s, 22 * s);
      }
      // little red-and-white harbour beacon
      ctx.fillStyle = '#c94f38';
      ctx.fillRect(sx - 8 * s, sy - 34 * s, 16 * s, 26 * s);
      ctx.fillStyle = '#fff7e6';
      ctx.fillRect(sx - 8 * s, sy - 26 * s, 16 * s, 6 * s);
      ctx.fillStyle = '#33404f';
      ctx.beginPath();
      ctx.moveTo(sx - 11 * s, sy - 34 * s); ctx.lineTo(sx, sy - 44 * s);
      ctx.lineTo(sx + 11 * s, sy - 34 * s);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd23e';
      disc(ctx, sx, sy - 30 * s, 3.4 * s);
      // crates and barrels waiting for the tide
      ctx.fillStyle = '#b07a42';
      ctx.fillRect(sx - 38 * s, sy - 22 * s, 15 * s, 14 * s);
      ctx.strokeStyle = '#7a5230';
      ctx.lineWidth = 1.6 * s;
      ctx.strokeRect(sx - 38 * s, sy - 22 * s, 15 * s, 14 * s);
      ctx.fillStyle = '#8a5a30';
      ellipse(ctx, sx + 32 * s, sy - 14 * s, 8 * s, 10 * s);
      ctx.strokeStyle = '#5a3d1e';
      ctx.beginPath(); ctx.ellipse(sx + 32 * s, sy - 14 * s, 8 * s, 10 * s, 0, 0, TAU); ctx.stroke();
    },
    stable() {
      ctx.fillStyle = '#c99a5e'; // plank walls
      ctx.fillRect(sx - 44 * s, sy - 40 * s, 88 * s, 40 * s);
      ctx.strokeStyle = 'rgba(110,74,38,0.55)';
      ctx.lineWidth = 1.6 * s;
      for (let i = 1; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(sx - 44 * s, sy - i * 10 * s);
        ctx.lineTo(sx + 44 * s, sy - i * 10 * s);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(46,30,16,0.85)'; // dark open doorway
      ctx.fillRect(sx - 20 * s, sy - 32 * s, 40 * s, 32 * s);
      ctx.fillStyle = '#8a6a44';
      for (const px of [-38, 38]) ctx.fillRect(sx + px * s - 4 * s, sy - 46 * s, 8 * s, 46 * s);
      ctx.fillStyle = '#d9a441'; // thatched roof
      ctx.beginPath();
      ctx.moveTo(sx - 52 * s, sy - 44 * s); ctx.lineTo(sx, sy - 72 * s);
      ctx.lineTo(sx + 52 * s, sy - 44 * s);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#b07f2a';
      ctx.lineWidth = 2 * s;
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath();
        ctx.moveTo(sx + i * 13 * s, sy - 46 * s);
        ctx.lineTo(sx + i * 5 * s, sy - 68 * s);
        ctx.stroke();
      }
      for (const hx of [-30, 26]) { // hay bales
        ctx.fillStyle = '#f2cf6e';
        disc(ctx, sx + hx * s, sy - 8 * s, 10 * s);
        ctx.strokeStyle = '#c9a23e';
        ctx.lineWidth = 1.8 * s;
        ctx.beginPath(); ctx.arc(sx + hx * s, sy - 8 * s, 6 * s, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.arc(sx + hx * s, sy - 8 * s, 2.6 * s, 0, TAU); ctx.stroke();
      }
      ctx.fillStyle = '#5a7d8c'; // water trough
      ctx.fillRect(sx - 14 * s, sy - 9 * s, 28 * s, 9 * s);
      ctx.fillStyle = '#8fe3ff';
      ctx.fillRect(sx - 14 * s, sy - 9 * s, 28 * s, 3 * s);
    },
    jetty() {
      ctx.fillStyle = '#8a6a44'; // plank pier
      for (let i = 0; i < 6; i++) ctx.fillRect(sx - 52 * s + i * 18 * s, sy - 6 * s, 15 * s, 7 * s);
      for (const px of [-46, -12, 24, 48]) {
        ctx.fillStyle = '#6e4a26';
        ctx.fillRect(sx + px * s, sy - 2 * s, 6 * s, 24 * s);
      }
      // three paper lanterns, each with its own halo and flicker
      for (const [px, col] of [[-40, '#ff8fb2'], [0, '#ffd23e'], [40, '#8fe3ff']]) {
        ctx.strokeStyle = '#5a3d1e';
        ctx.lineWidth = 3 * s;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx + px * s, sy - 6 * s);
        ctx.lineTo(sx + px * s, sy - 52 * s);
        ctx.stroke();
        const flick = 0.88 + 0.12 * Math.sin(t * 5 + px);
        const halo = ctx.createRadialGradient(sx + px * s, sy - 58 * s, 2, sx + px * s, sy - 58 * s, 35 * s);
        halo.addColorStop(0, 'rgba(255,222,146,0.82)');
        halo.addColorStop(1, 'rgba(255,222,146,0)');
        ctx.fillStyle = halo;
        disc(ctx, sx + px * s, sy - 58 * s, 35 * s);
        ctx.fillStyle = col;
        ellipse(ctx, sx + px * s, sy - 58 * s, 9 * s * flick, 11 * s);
        ctx.strokeStyle = 'rgba(122,58,30,0.55)';
        ctx.lineWidth = 1.2 * s;
        ctx.beginPath();
        ctx.ellipse(sx + px * s, sy - 58 * s, 4.5 * s * flick, 11 * s, 0, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = '#7a3a1e';
        ctx.fillRect(sx + px * s - 4 * s, sy - 70 * s, 8 * s, 4 * s);
        ctx.fillRect(sx + px * s - 4 * s, sy - 49 * s, 8 * s, 3.4 * s);
      }
    },
  };
  const paint = painters[lm.kind];
  if (paint) paint();

  // Name plate under a discovered landmark, only when fully on screen.
  if (g.discovered.has(lm.id) && sx > 96 && sx < ctx.canvas.width - 96 && sy > 104) {
    namePlate(ctx, lm.name, sx, sy + 8 * s, s, 'rgba(10,30,45,0.74)', '#ffe9a8');
  }
}

// Shared by the Sunken Crown ruins, Frostfall stones and the low-water shrine.
function standingStones(ctx, sx, sy, s, count, colour, t, crowned) {
  for (let i = 0; i < count; i++) {
    const px = sx + (i - (count - 1) / 2) * 21 * s;
    const ph = (44 + ((i * 37) % 30)) * s;
    ctx.fillStyle = colour;
    ctx.beginPath(); // slightly tapered pillar
    ctx.moveTo(px - 6.5 * s, sy);
    ctx.lineTo(px - 5 * s, sy - ph);
    ctx.lineTo(px + 5 * s, sy - ph);
    ctx.lineTo(px + 6.5 * s, sy);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.fillRect(px + 2 * s, sy - ph, 3.6 * s, ph);
    ctx.fillStyle = '#ece2cc'; // capstone
    ctx.fillRect(px - 8 * s, sy - ph - 6 * s, 16 * s, 7 * s);
    ctx.fillStyle = 'rgba(90,140,90,0.5)'; // moss at the foot
    ellipse(ctx, px - 4 * s, sy - 3 * s, 5 * s, 2.6 * s);
  }
  if (crowned) { // the drowned crown itself, hovering over the ruins
    const cy = sy - 90 * s + Math.sin(t * 2) * 3 * s;
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.moveTo(sx - 11 * s, cy + 6 * s);
    ctx.lineTo(sx - 11 * s, cy - 4 * s); ctx.lineTo(sx - 5 * s, cy + 1 * s);
    ctx.lineTo(sx, cy - 8 * s); ctx.lineTo(sx + 5 * s, cy + 1 * s);
    ctx.lineTo(sx + 11 * s, cy - 4 * s); ctx.lineTo(sx + 11 * s, cy + 6 * s);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#c99400';
    ctx.lineWidth = 2 * s;
    ctx.stroke();
    ctx.fillStyle = '#e4572e';
    disc(ctx, sx, cy + 3 * s, 2.4 * s);
  }
}

// A rounded dark plate with centred text — the label style for the world.
function namePlate(ctx, text, sx, topY, s, bg, fg) {
  ctx.font = `bold ${Math.max(11, 12.5 * s)}px system-ui`;
  ctx.textAlign = 'center';
  const w = ctx.measureText(text).width + 16;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(sx - w / 2, topY, w, 20, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.fillText(text, sx, topY + 14.5);
}

// Labels only when they would sit fully on screen: no half-plates bleeding
// off an edge or hiding underneath the HUD.
function labelVisible(ctx, sx, sy) {
  return sx > 100 && sx < ctx.canvas.width - 100
    && sy > 112 && sy < ctx.canvas.height - 26;
}

// ---------------------------------------------------------------------------
// Everything standing in the world, gathered into one depth-sorted list:
// pines and rocks, houses, the 16 landmarks, 30 pearls, 6 quest givers,
// 8 wandering villagers, 12 tide-wisps, Saltmane, the boat and the hero.
// ---------------------------------------------------------------------------
export function drawWorldObjects(ctx, g, W, H, project) {
  const items = [];
  const z = g.cam.zoom;
  const inView = (x, y, pad = 420) =>
    Math.abs(x - g.cam.x) < W / z / 2 + pad
    && Math.abs(y - g.cam.y) < H / z + pad;
  const add = (y, draw) => items.push({ y, draw });

  for (const tree of TREES) {
    if (!inView(tree.x, tree.y, 90)) continue;
    add(tree.y, () => {
      const [sx, sy] = project(tree.x, tree.y, tree.h);
      drawTree(ctx, sx, sy, z * (0.85 + tree.v * 0.5), tree.v, tree.h > 30);
    });
  }
  for (const rock of ROCKS) {
    if (!inView(rock.x, rock.y, 70)) continue;
    add(rock.y, () => {
      const [sx, sy] = project(rock.x, rock.y, Math.max(rock.h, g.tide - 1));
      const s = z * (0.7 + rock.v);
      ctx.fillStyle = '#8d99a4';
      ctx.beginPath();
      ctx.moveTo(sx - 13 * s, sy); ctx.lineTo(sx - 6 * s, sy - 13 * s);
      ctx.lineTo(sx + 5 * s, sy - 17 * s); ctx.lineTo(sx + 14 * s, sy - 5 * s);
      ctx.lineTo(sx + 11 * s, sy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.moveTo(sx - 6 * s, sy - 13 * s); ctx.lineTo(sx + 5 * s, sy - 17 * s);
      ctx.lineTo(sx + 3 * s, sy - 6 * s);
      ctx.closePath();
      ctx.fill();
      if (rock.h < g.tide + 1) { // foam ring on a half-drowned rock
        ctx.fillStyle = `rgba(255,255,255,${0.3 + 0.18 * Math.sin(g.time * 2.6 + rock.x)})`;
        ellipse(ctx, sx, sy + 2 * s, 15 * s, 4.5 * s);
      }
    });
  }
  for (const house of HOUSES) {
    if (!inView(house.x, house.y)) continue;
    add(house.y, () => {
      const [sx, sy] = project(house.x, house.y, house.h);
      drawHouse(ctx, sx, sy, z * 1.05, house.v);
    });
  }
  for (const lm of LANDMARKS) {
    if (!inView(lm.x, lm.y, 540)) continue;
    add(lm.y, () => {
      const [sx, sy] = project(lm.x, lm.y, Math.max(heightAt(lm.x, lm.y), g.tide));
      drawLandmark(ctx, g, lm, sx, sy, z);
    });
  }
  for (const pearl of PEARLS) {
    if (pearl.taken || !inView(pearl.x, pearl.y, 70)) continue;
    add(pearl.y, () => {
      const baseH = Math.max(heightAt(pearl.x, pearl.y), g.tide);
      const hover = 4 + Math.sin(g.time * 3 + pearl.id * 1.7) * 1.3;
      const [sx, sy] = project(pearl.x, pearl.y, baseH + hover);
      const glow = ctx.createRadialGradient(sx, sy, 1, sx, sy, 21 * z);
      glow.addColorStop(0, 'rgba(255,242,196,0.92)');
      glow.addColorStop(1, 'rgba(255,242,196,0)');
      ctx.fillStyle = glow;
      disc(ctx, sx, sy, 21 * z);
      ctx.fillStyle = '#fff6dd';
      disc(ctx, sx, sy, 6 * z);
      ctx.fillStyle = '#f2b63e';
      disc(ctx, sx - 2 * z, sy - 2 * z, 2.2 * z);
      // sparkle cross so pearls read as collectibles at a glance
      ctx.strokeStyle = 'rgba(255,240,190,0.9)';
      ctx.lineWidth = 1.6 * z;
      ctx.lineCap = 'round';
      const tw = (7 + Math.sin(g.time * 4 + pearl.id) * 2) * z;
      ctx.beginPath();
      ctx.moveTo(sx - tw, sy - 8 * z); ctx.lineTo(sx + tw, sy - 8 * z);
      ctx.moveTo(sx, sy - 8 * z - tw * 0.6); ctx.lineTo(sx, sy - 8 * z + tw * 0.6);
      ctx.stroke();
    });
  }
  for (const npc of NPCS) {
    if (!inView(npc.x, npc.y)) continue;
    add(npc.y, () => {
      const [sx, sy] = project(npc.x, npc.y, heightAt(npc.x, npc.y));
      drawPerson(ctx, sx, sy, z * 1.05, npc.colour, npc.hat, g.time * 2 + npc.x, 1);
      if (!labelVisible(ctx, sx, sy)) return;
      const isGiver = g.quest && g.quest.giver === npc.id && !g.questAccepted;
      const label = isGiver ? `! ${npc.name}` : npc.name;
      namePlate(ctx, label, sx, sy - 76 * z, z,
        isGiver ? 'rgba(122,82,0,0.9)' : 'rgba(10,30,45,0.68)',
        isGiver ? '#ffe9a8' : '#dff2ff');
      if (isGiver) { // bouncing quest marker over the giver's head
        const my = sy - 92 * z + Math.sin(g.time * 4) * 3;
        ctx.fillStyle = '#ffd23e';
        disc(ctx, sx, my, 9);
        ctx.fillStyle = '#5a3d00';
        ctx.font = '900 12px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText('!', sx, my + 4);
      }
    });
  }
  // Villagers wander their home patch. Their plate carries the errand state:
  // ? = work waiting, ◆ = errand under way, ! = reward ready to collect.
  for (const villager of g.villagers) {
    if (!inView(villager.x, villager.y)) continue;
    add(villager.y, () => {
      const [sx, sy] = project(villager.x, villager.y, heightAt(villager.x, villager.y));
      drawPerson(ctx, sx, sy, z * 1.02, villager.colour, villager.hat,
        villager.walkPhase, villager.facing);
      if (!labelVisible(ctx, sx, sy)) return;
      const onErrand = g.errand && g.errand.giver === villager.id;
      const mark = onErrand
        ? (g.errandReady ? '! ' : '◆ ')
        : g.errandsDone.has(villager.id) ? '' : '? ';
      namePlate(ctx, mark + villager.name, sx, sy - 74 * z, z,
        onErrand ? 'rgba(122,82,0,0.9)' : 'rgba(10,30,45,0.62)',
        onErrand ? '#ffe9a8' : '#dff2ff');
    });
  }
  for (const wisp of g.wisps) {
    if (!wisp.alive || !inView(wisp.x, wisp.y, 130)) continue;
    add(wisp.y + 2, () => {
      const h = Math.max(heightAt(wisp.x, wisp.y), g.tide) + 10;
      const [sx, sy] = project(wisp.x, wisp.y, h);
      drawWisp(ctx, g, sx, sy, z * 1.1, wisp);
    });
  }
  // Saltmane the pony, hero in the saddle while riding
  add(g.pony.y + 1, () => {
    const h = Math.max(heightAt(g.pony.x, g.pony.y), g.tide - 2);
    const [sx, sy] = project(g.pony.x, g.pony.y, h);
    if (g.riding) { // gold ring under the mounted hero, same as on foot
      ctx.strokeStyle = 'rgba(255,210,62,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(sx, sy + 2, 30 * z, 10 * z, 0, 0, TAU);
      ctx.stroke();
    }
    drawPony(ctx, sx, sy, z * 1.12, g.pony.facing, g.pony.gallop, g.riding);
    if (!g.riding && inView(g.pony.x, g.pony.y) && labelVisible(ctx, sx, sy)) {
      namePlate(ctx, '🐴 Saltmane · H to ride', sx, sy - 90 * z, z,
        'rgba(10,30,45,0.68)', '#ffe9a8');
    }
  });
  // the boat, hero aboard while sailing
  add(g.boat.y, () => {
    const [sx, sy] = project(g.boat.x, g.boat.y, g.tide);
    drawBoat(ctx, g, sx, sy, z * 1.15, g.boat.angle);
    if (g.sailing) {
      drawPerson(ctx, sx - 8 * z, sy - 2, z * 1.05, '#e4572e', '#ffd23e', 0,
        Math.cos(g.boat.angle) < 0 ? -1 : 1);
    } else if (inView(g.boat.x, g.boat.y) && labelVisible(ctx, sx, sy)) {
      namePlate(ctx, '⛵ Your boat · F to sail', sx, sy - 84 * z, z,
        'rgba(10,30,45,0.62)', '#dff2ff');
    }
  });
  // the hero on foot, ringed in gold so they read at thumbnail size
  if (!g.sailing && !g.riding) {
    add(g.player.y + 1, () => {
      const h = Math.max(heightAt(g.player.x, g.player.y), g.tide - 2);
      const jumpLift = Math.sin(Math.min(1, g.player.jump) * Math.PI) * 14;
      const [sx, sy] = project(g.player.x, g.player.y, h);
      ctx.strokeStyle = 'rgba(255,210,62,0.92)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(sx, sy + 2, 17 * z, 7 * z, 0, 0, TAU);
      ctx.stroke();
      drawPerson(ctx, sx, sy - jumpLift * z, z * 1.22, '#e4572e', '#ffd23e',
        g.player.walkPhase, g.player.facing);
      // the hero's own lantern, swinging at their side
      const lx = sx + g.player.facing * 14 * z;
      const ly = sy - 22 * z - jumpLift * z + Math.sin(g.time * 3.2) * 2 * z;
      const nf = nightFactor(g.dayPhase);
      if (nf > 0.04) {
        const halo = ctx.createRadialGradient(lx, ly, 2, lx, ly, 40 * z);
        halo.addColorStop(0, `rgba(255,214,120,${0.75 * nf})`);
        halo.addColorStop(1, 'rgba(255,214,120,0)');
        ctx.fillStyle = halo;
        disc(ctx, lx, ly, 40 * z);
      }
      ctx.fillStyle = '#ffd23e';
      disc(ctx, lx, ly, 4.6 * z);
      ctx.strokeStyle = '#8a5a10';
      ctx.lineWidth = 1.5 * z;
      ctx.beginPath(); ctx.arc(lx, ly, 4.6 * z, 0, TAU); ctx.stroke();
    });
  }

  items.sort((a, b) => a.y - b.y);
  for (const item of items) item.draw();

  // Lantern lash (J): a swing of light that disperses tide-wisps.
  if (g.time - g.lashAt < 0.28 && !g.sailing) {
    const p = g.player;
    const h = Math.max(heightAt(p.x, p.y), g.tide - 2);
    const [sx, sy] = project(p.x, p.y, h);
    const a = (g.time - g.lashAt) / 0.28;
    const r = (46 + a * 48) * z;
    ctx.save();
    ctx.strokeStyle = `rgba(255,216,116,${0.95 * (1 - a)})`;
    ctx.lineWidth = 7 * z;
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(255,190,60,0.9)';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(sx, sy - 26 * z, r, -0.4 - a * 1.6, 1.5 - a * 1.6);
    ctx.stroke();
    // sparks flying off the arc's leading edge
    ctx.fillStyle = `rgba(255,230,160,${1 - a})`;
    for (let i = 0; i < 4; i++) {
      const ang = 1.5 - a * 1.6 - i * 0.32;
      disc(ctx, sx + Math.cos(ang) * r, sy - 26 * z + Math.sin(ang) * r, 2.6 * z);
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Night: a deep-blue veil over the whole coast, pushed back wherever a
// lantern burns — the hero's, people's, house windows, lighthouse, bell and
// jetty — plus fireflies drifting over the meadows.
// ---------------------------------------------------------------------------
export function drawNight(ctx, g, W, H, project) {
  const nf = nightFactor(g.dayPhase);
  if (nf <= 0.02) return;
  const veil = ctx.createLinearGradient(0, 0, 0, H);
  veil.addColorStop(0, `rgba(8,14,42,${0.58 * nf})`);
  veil.addColorStop(1, `rgba(10,20,50,${0.46 * nf})`);
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const lantern = (x, y, h, r, strength) => {
    const [sx, sy] = project(x, y, h);
    if (sx < -r || sx > W + r || sy < -r || sy > H + r) return;
    const grad = ctx.createRadialGradient(sx, sy, 2, sx, sy, r);
    grad.addColorStop(0, `rgba(255,206,112,${strength * nf})`);
    grad.addColorStop(0.55, `rgba(255,190,96,${strength * 0.45 * nf})`);
    grad.addColorStop(1, 'rgba(255,190,96,0)');
    ctx.fillStyle = grad;
    disc(ctx, sx, sy, r);
  };
  const hero = g.sailing ? g.boat : g.player;
  lantern(hero.x, hero.y, Math.max(heightAt(hero.x, hero.y), g.tide) + 14,
    170 * g.cam.zoom, 0.32);
  for (const npc of NPCS) {
    lantern(npc.x, npc.y, heightAt(npc.x, npc.y) + 12, 82 * g.cam.zoom, 0.22);
  }
  for (const villager of g.villagers) {
    lantern(villager.x, villager.y, heightAt(villager.x, villager.y) + 12,
      70 * g.cam.zoom, 0.2);
  }
  for (const house of HOUSES) {
    lantern(house.x, house.y, house.h + 10, 92 * g.cam.zoom, 0.2);
  }
  for (const lm of LANDMARKS) {
    if (lm.kind === 'lighthouse' || lm.kind === 'bell' || lm.kind === 'jetty') {
      lantern(lm.x, lm.y, Math.max(heightAt(lm.x, lm.y), g.tide) + 30,
        190 * g.cam.zoom, 0.25);
    }
  }
  // fireflies: slow Lissajous drifts around the camera, land only
  for (let i = 0; i < 26; i++) {
    const fx = g.cam.x + Math.sin(i * 37.7 + g.time * 0.35) * 620;
    const fy = g.cam.y + Math.cos(i * 53.1 + g.time * 0.27) * 420;
    if (heightAt(fx, fy) < g.tide) continue;
    const [sx, sy] = project(fx, fy, heightAt(fx, fy) + 8 + Math.sin(g.time * 2 + i) * 3);
    const blink = 0.3 + 0.5 * Math.abs(Math.sin(g.time * 2.4 + i * 1.9));
    ctx.fillStyle = `rgba(222,255,150,${(nf * blink).toFixed(3)})`;
    disc(ctx, sx, sy, 2.2);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Weather overlay: the rotating calm / breeze / rain / fog cycle, and the
// storm that overrides it all — slanted rain, darkened air, the works.
// ---------------------------------------------------------------------------
export function drawWeather(ctx, g, W, H) {
  if (g.storm > 0) {
    ctx.fillStyle = 'rgba(28,42,62,0.30)';
    ctx.fillRect(0, 0, W, H);
    rainStreaks(ctx, g, W, H, 140, 620, 880, 'rgba(200,230,255,0.55)', 1.6, 9, 17);
    // occasional lightning wash
    if (Math.sin(g.time * 0.9) > 0.985) {
      ctx.fillStyle = 'rgba(230,240,255,0.20)';
      ctx.fillRect(0, 0, W, H);
    }
    return;
  }
  if (g.weather === 'rain') {
    ctx.fillStyle = 'rgba(40,60,85,0.16)';
    ctx.fillRect(0, 0, W, H);
    rainStreaks(ctx, g, W, H, 95, 260, 640, 'rgba(190,225,255,0.45)', 1.3, 4, 13);
    // ripple rings where rain hits the ground plane
    ctx.strokeStyle = 'rgba(220,240,255,0.35)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 16; i++) {
      const rx = (i * 173 + 60) % W;
      const ry = H * 0.45 + ((i * 211) % (H * 0.5));
      const rr = 3 + ((g.time * 22 + i * 7) % 9);
      ctx.beginPath();
      ctx.ellipse(rx, ry, rr, rr * 0.36, 0, 0, TAU);
      ctx.stroke();
    }
  } else if (g.weather === 'fog') {
    for (let i = 0; i < 6; i++) {
      const fy = H * (0.32 + i * 0.11) + Math.sin(g.time * 0.22 + i * 1.7) * 16;
      const band = ctx.createLinearGradient(0, fy - 44, 0, fy + 44);
      band.addColorStop(0, 'rgba(236,246,250,0)');
      band.addColorStop(0.5, 'rgba(236,246,250,0.36)');
      band.addColorStop(1, 'rgba(236,246,250,0)');
      ctx.fillStyle = band;
      ctx.fillRect(0, fy - 44, W, 88);
    }
  } else if (g.weather === 'breeze') {
    // visible wind racing over the water — and it really does speed the boat
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const x = ((i * 211 + g.time * 340) % (W + 190)) - 95;
      const y = H * 0.42 + ((i * 97) % (H * 0.5));
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 34, y - 6, x + 68, y);
      ctx.stroke();
    }
    // a few leaves / spray motes carried on the wind
    ctx.fillStyle = 'rgba(255,250,225,0.75)';
    for (let i = 0; i < 10; i++) {
      const x = ((i * 281 + g.time * 390) % (W + 60)) - 30;
      const y = H * 0.4 + ((i * 131) % (H * 0.45)) + Math.sin(g.time * 3 + i) * 7;
      disc(ctx, x, y, 1.9);
    }
  }
}

function rainStreaks(ctx, g, W, H, count, vx, vy, colour, width, slant, len) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const x = ((i * 173 + g.time * vx) % (W + 60)) - 30;
    const y = ((i * 291 + g.time * vy) % (H + 40)) - 20;
    ctx.moveTo(x, y);
    ctx.lineTo(x - slant, y + len);
  }
  ctx.stroke();
}
