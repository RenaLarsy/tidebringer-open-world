// render.js — the oblique coast renderer. Terrain is a heightfield of coloured
// tiles lifted by elevation; the sea is a flat animated plane at the tide level, so
// raising/lowering the tide visibly floods beaches and drains the sunken road.
// Landmarks, trees, houses, people, the boat and the player are drawn as layered
// canvas shapes sorted by depth. No images, no libraries.

import { heightAt, SUNKEN_ROAD, LANDMARKS, NPCS, PEARLS, TREES, ROCKS, HOUSES, distToRoad } from './world.js';

export function makeProjector(g, W, H) {
  const z = g.cam.zoom;
  return (x, y, h = 0) => [
    W / 2 + (x - g.cam.x) * z,
    H / 2 + ((y - g.cam.y) * 0.74 - h * 1.12) * z,
  ];
}

function lerpColour(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(',')})`;
}

// How dark it is: 0 in full day, 1 in deep night. Drives the night overlay,
// lantern glow, stars, and when tide-wisps grow bold.
export function nightFactor(phase) {
  if (phase < 0.52) return 0;
  if (phase < 0.72) return (phase - 0.52) / 0.2;        // dusk falls
  if (phase < 0.94) return 1;                            // deep night
  return Math.max(0, 1 - (phase - 0.94) / 0.06);         // dawn breaks
}
export function clockLabel(phase) {
  if (phase < 0.1) return '🌅 Dawn';
  if (phase < 0.42) return '☀️ Day';
  if (phase < 0.58) return '🌇 Golden hour';
  if (phase < 0.72) return '🌆 Dusk';
  return '🌙 Night';
}

// dayPhase 0..1 (0 dawn, 0.5 dusk-ish, 1 night). Returns sky + light tint.
export function skyPalette(phase) {
  const stops = [
    [0.0, '#7ec8e8', '#dff4ff'], [0.35, '#5db4e6', '#cdeffd'],
    [0.55, '#f2a56b', '#ffd9a8'], [0.72, '#5a5a9e', '#b08ac9'],
    [0.88, '#14213d', '#2c3e63'], [1.0, '#7ec8e8', '#dff4ff'],
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const [p0, t0, b0] = stops[i], [p1, t1, b1] = stops[i + 1];
    if (phase >= p0 && phase <= p1) {
      const t = (phase - p0) / (p1 - p0);
      return { top: lerpColour(t0, t1, t), bottom: lerpColour(b0, b1, t) };
    }
  }
  return { top: '#5db4e6', bottom: '#cdeffd' };
}

export function drawSky(ctx, g, W, H) {
  const pal = skyPalette(g.dayPhase);
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  grad.addColorStop(0, g.storm > 0 ? '#3d4a5c' : pal.top);
  grad.addColorStop(1, g.storm > 0 ? '#6b7c8c' : pal.bottom);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  // sun travelling the sky; at dusk it sits big and low over the sea
  const sx = W * (0.12 + g.dayPhase * 0.76);
  const sy = H * 0.34 - Math.sin(Math.min(1, g.dayPhase / 0.72) * Math.PI) * H * 0.24;
  const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 130);
  glow.addColorStop(0, 'rgba(255,236,170,0.95)');
  glow.addColorStop(0.25, 'rgba(255,205,110,0.55)');
  glow.addColorStop(1, 'rgba(255,205,110,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(sx, sy, 130, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.arc(sx, sy, 26, 0, 7); ctx.fill();
  // stars and a crescent moon fade in as night falls
  const nf = nightFactor(g.dayPhase);
  if (nf > 0.05 && g.storm <= 0) {
    for (let i = 0; i < 90; i++) {
      const px = ((i * 197.3) % W), py = ((i * 89.7) % (H * 0.42));
      const tw = 0.45 + 0.55 * Math.abs(Math.sin(g.time * 1.7 + i * 2.3));
      ctx.fillStyle = `rgba(255,248,220,${nf * tw})`;
      ctx.beginPath(); ctx.arc(px, py, i % 7 === 0 ? 2.1 : 1.2, 0, 7); ctx.fill();
    }
    const mx = W * 0.82, my = H * 0.13;
    const mGlow = ctx.createRadialGradient(mx, my, 4, mx, my, 90);
    mGlow.addColorStop(0, `rgba(220,232,255,${0.5 * nf})`); mGlow.addColorStop(1, 'rgba(220,232,255,0)');
    ctx.fillStyle = mGlow; ctx.beginPath(); ctx.arc(mx, my, 90, 0, 7); ctx.fill();
    ctx.fillStyle = `rgba(244,248,255,${nf})`;
    ctx.beginPath(); ctx.arc(mx, my, 21, 0, 7); ctx.fill();
    ctx.fillStyle = skyPalette(g.dayPhase).top;
    ctx.beginPath(); ctx.arc(mx + 10, my - 5, 18, 0, 7); ctx.fill();
  }
  // distant headlands, parallax against the camera
  ctx.fillStyle = 'rgba(70,110,140,0.45)';
  ctx.beginPath(); ctx.moveTo(0, H * 0.40);
  for (let i = 0; i <= 8; i++) {
    const x = (i / 8) * W;
    const y = H * 0.40 - (Math.sin(i * 1.7 + g.cam.x * 0.0006) * 0.5 + 0.5) * H * 0.10 - (i % 3) * 14;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, H * 0.44); ctx.lineTo(0, H * 0.44); ctx.closePath(); ctx.fill();
  // drifting clouds
  ctx.fillStyle = g.storm > 0 ? 'rgba(60,70,84,0.85)' : 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 7; i++) {
    const cx = ((i * 331 + g.time * (6 + i * 2) - g.cam.x * 0.12) % (W + 260)) - 130;
    const cy = 36 + (i % 3) * 44 + Math.sin(i * 2.1) * 10;
    cloud(ctx, cx, cy, 46 + (i % 3) * 16);
  }
  // gulls
  ctx.strokeStyle = 'rgba(30,50,70,0.7)'; ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    const gx = ((i * 257 + g.time * 22) % (W + 80)) - 40;
    const gy = 70 + i * 26 + Math.sin(g.time * 2 + i) * 6;
    const flap = Math.sin(g.time * 7 + i * 1.4) * 5;
    ctx.beginPath();
    ctx.moveTo(gx - 9, gy + flap); ctx.quadraticCurveTo(gx, gy - 4, gx, gy);
    ctx.quadraticCurveTo(gx, gy - 4, gx + 9, gy + flap); ctx.stroke();
  }
}

function cloud(ctx, x, y, r) {
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.36, 0, 0, 7);
  ctx.ellipse(x - r * 0.5, y + 5, r * 0.62, r * 0.3, 0, 0, 7);
  ctx.ellipse(x + r * 0.52, y + 4, r * 0.66, r * 0.32, 0, 0, 7);
  ctx.fill();
}

function tileColour(h, tide, x, y) {
  if (h < tide - 7) return '#14608c';                    // deep sea
  if (h < tide - 2.5) return '#1d7fae';                  // sea
  if (h < tide) return '#39a8c9';                        // shallows
  if (h < tide + 2.2) return '#f2dd9e';                  // wet sand / beach
  if (h < 12) return '#7ec850';                          // meadow
  if (h < 20) return '#58a83e';                          // grassland
  if (h < 30) return '#3e7d46';                          // pine forest floor
  if (h < 40) return '#8a7a63';                          // rocky highland
  if (h < 54) return '#6e6257';                          // crag
  return '#eef4f8';                                      // snow / ash cap
}

export function drawTerrain(ctx, g, W, H, project) {
  ctx.fillStyle = '#14608c'; ctx.fillRect(0, H * 0.3, W, H * 0.7);
  const step = 34;
  const viewW = W / g.cam.zoom + 260, viewH = H / (g.cam.zoom * 0.74) + 420;
  const x0 = Math.max(0, Math.floor((g.cam.x - viewW / 2) / step) * step);
  const x1 = Math.min(2400, g.cam.x + viewW / 2);
  const y0 = Math.max(0, Math.floor((g.cam.y - viewH / 2) / step) * step);
  const y1 = Math.min(1800, g.cam.y + viewH / 2);
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const cx = x + step / 2, cy = y + step / 2;
      const h = heightAt(cx, cy);
      const lift = (px, py) => Math.max(heightAt(px, py), g.tide);
      const corners = [
        project(x, y, lift(x, y)), project(x + step, y, lift(x + step, y)),
        project(x + step, y + step, lift(x + step, y + step)), project(x, y + step, lift(x, y + step)),
      ];
      // checker-free subtle variation so the ground has texture, not a grid
      const vary = ((Math.sin(cx * 12.9898 + cy * 78.233) * 43758.5453) % 1 + 1) % 1;
      ctx.fillStyle = tileColour(h, g.tide, cx, cy);
      ctx.beginPath();
      ctx.moveTo(corners[0][0], corners[0][1]);
      for (let i = 1; i < 4; i++) ctx.lineTo(corners[i][0], corners[i][1]);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1.4; ctx.stroke();
      if (vary > 0.72 && h >= g.tide) { // grass flecks / sparkle
        ctx.fillStyle = 'rgba(255,255,255,0.13)';
        const [fx, fy] = project(cx, cy, h);
        ctx.fillRect(fx - 2, fy - 2, 4, 3);
      }
      if (h < g.tide && vary > 0.6) { // moving wavelets on the sea plane
        const [fx, fy] = project(cx + Math.sin(g.time * 1.6 + cx * 0.05) * 8, cy, g.tide);
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(fx - 9, fy); ctx.quadraticCurveTo(fx, fy - 3, fx + 9, fy); ctx.stroke();
      }
      // foam where land meets the tide line
      if (Math.abs(h - g.tide) < 1.6) {
        const [fx, fy] = project(cx, cy, g.tide);
        ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.25 * Math.sin(g.time * 2.4 + cx * 0.08)})`;
        ctx.beginPath(); ctx.ellipse(fx, fy, step * g.cam.zoom * 0.42, step * g.cam.zoom * 0.16, 0, 0, 7); ctx.fill();
      }
    }
  }
  drawSunkenRoad(ctx, g, project);
}

function drawSunkenRoad(ctx, g, project) {
  // flat causeway stones; they sit at height +1, so they surface when tide < +1
  ctx.lineCap = 'round';
  for (let i = 0; i < SUNKEN_ROAD.length - 1; i++) {
    const [ax, ay] = SUNKEN_ROAD[i], [bx, by] = SUNKEN_ROAD[i + 1];
    const segs = 7;
    for (let s = 0; s < segs; s++) {
      const t = s / segs;
      const x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      const submerged = g.tide > 1;
      const [sx, sy] = project(x, y, submerged ? g.tide - 0.4 : 1);
      ctx.fillStyle = submerged ? 'rgba(120,150,160,0.55)' : '#b8a888';
      ctx.strokeStyle = submerged ? 'rgba(255,255,255,0.25)' : '#8a7a5c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(sx, sy, 21 * g.cam.zoom, 10 * g.cam.zoom, Math.atan2(by - ay, bx - ax) * 0.4, 0, 7);
      ctx.fill(); ctx.stroke();
    }
  }
}

export function drawRoute(ctx, g, project) {
  const target = g.routeTarget;
  if (!target) return;
  const from = g.sailing ? g.boat : g.player;
  const fh = Math.max(heightAt(from.x, from.y), g.tide);
  const th = Math.max(heightAt(target[0], target[1]), g.tide);
  const [x1, y1] = project(from.x, from.y, fh + 6);
  const [x2, y2] = project(target[0], target[1], th + 6);
  ctx.save();
  ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 4; ctx.setLineDash([12, 9]);
  ctx.lineDashOffset = -g.time * 46;
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 4;
  ctx.beginPath(); ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo((x1 + x2) / 2, Math.min(y1, y2) - 46, x2, y2); ctx.stroke();
  ctx.setLineDash([]);
  // beacon pillar at the objective so it reads from across the map
  const beam = ctx.createLinearGradient(x2, y2 - 190, x2, y2);
  beam.addColorStop(0, 'rgba(255,210,62,0)');
  beam.addColorStop(1, 'rgba(255,210,62,0.55)');
  ctx.fillStyle = beam;
  ctx.beginPath(); ctx.moveTo(x2 - 13, y2); ctx.lineTo(x2, y2 - 190); ctx.lineTo(x2 + 13, y2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd23e';
  ctx.beginPath(); ctx.arc(x2, y2 - 16 + Math.sin(g.time * 3) * 5, 9, 0, 7); ctx.fill();
  ctx.fillStyle = '#7a5200'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('!', x2, y2 - 11 + Math.sin(g.time * 3) * 5);
  ctx.restore();
}

// ---- individual drawable things, each a small layered shape ----

function shadow(ctx, sx, sy, r) {
  ctx.fillStyle = 'rgba(20,40,30,0.28)';
  ctx.beginPath(); ctx.ellipse(sx, sy, r, r * 0.36, 0, 0, 7); ctx.fill();
}

export function drawTree(ctx, sx, sy, s, v, snowy) {
  shadow(ctx, sx, sy, 13 * s);
  ctx.fillStyle = '#6e4a26'; ctx.fillRect(sx - 2.4 * s, sy - 13 * s, 4.8 * s, 13 * s);
  const greens = snowy ? ['#2e6e5e', '#3a8a72', '#57a88c'] : ['#1f6e35', '#2e8a44', '#46a855'];
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = greens[i];
    const w = (21 - i * 5) * s, top = sy - (20 + i * 13) * s;
    ctx.beginPath();
    ctx.moveTo(sx - w / 2, top + 16 * s); ctx.lineTo(sx, top); ctx.lineTo(sx + w / 2, top + 16 * s);
    ctx.closePath(); ctx.fill();
  }
  if (snowy) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(sx, sy - 44 * s, 4.5 * s, 0, 7); ctx.fill(); }
}

export function drawHouse(ctx, sx, sy, s, v) {
  shadow(ctx, sx, sy, 30 * s);
  const walls = ['#fff3da', '#ffe3c2', '#e8f2ff', '#ffe9ec'][Math.floor(v * 4) % 4];
  const roofs = ['#c94f38', '#8a5aa8', '#2e7d9e', '#d98a2e'][Math.floor(v * 7) % 4];
  ctx.fillStyle = walls; ctx.fillRect(sx - 24 * s, sy - 30 * s, 48 * s, 30 * s);
  ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(sx + 8 * s, sy - 30 * s, 16 * s, 30 * s);
  ctx.fillStyle = roofs;
  ctx.beginPath();
  ctx.moveTo(sx - 30 * s, sy - 29 * s); ctx.lineTo(sx, sy - 52 * s); ctx.lineTo(sx + 30 * s, sy - 29 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6e4a26'; ctx.fillRect(sx - 6 * s, sy - 19 * s, 12 * s, 19 * s);
  ctx.fillStyle = '#ffd23e';
  ctx.fillRect(sx - 19 * s, sy - 24 * s, 9 * s, 9 * s);
  ctx.fillRect(sx + 11 * s, sy - 24 * s, 9 * s, 9 * s);
  ctx.strokeStyle = '#6e4a26'; ctx.lineWidth = 1.4 * s;
  ctx.strokeRect(sx - 19 * s, sy - 24 * s, 9 * s, 9 * s);
  ctx.strokeRect(sx + 11 * s, sy - 24 * s, 9 * s, 9 * s);
}

export function drawPerson(ctx, sx, sy, s, colour, hat, walkPhase, facing) {
  shadow(ctx, sx, sy, 11 * s);
  const bob = Math.abs(Math.sin(walkPhase)) * 3 * s;
  const legSwing = Math.sin(walkPhase) * 7 * s;
  ctx.strokeStyle = '#33404f'; ctx.lineWidth = 4.4 * s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(sx, sy - 14 * s - bob); ctx.lineTo(sx - legSwing, sy); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(sx, sy - 14 * s - bob); ctx.lineTo(sx + legSwing, sy); ctx.stroke();
  // cloak / coat
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(sx - 9 * s, sy - 13 * s - bob);
  ctx.quadraticCurveTo(sx - 11 * s, sy - 32 * s - bob, sx, sy - 34 * s - bob);
  ctx.quadraticCurveTo(sx + 11 * s, sy - 32 * s - bob, sx + 9 * s, sy - 13 * s - bob);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(sx - 2 * s, sy - 33 * s - bob, 4 * s, 18 * s);
  // head + wide hat
  ctx.fillStyle = '#f2c49b'; ctx.beginPath(); ctx.arc(sx, sy - 40 * s - bob, 7.5 * s, 0, 7); ctx.fill();
  ctx.fillStyle = hat;
  ctx.beginPath(); ctx.ellipse(sx, sy - 45 * s - bob, 13 * s, 4 * s, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(sx, sy - 46 * s - bob, 7 * s, Math.PI, 0); ctx.fill();
  if (facing) { ctx.fillStyle = '#26313d'; ctx.beginPath(); ctx.arc(sx + facing * 3 * s, sy - 40 * s - bob, 1.3 * s, 0, 7); ctx.fill(); }
}

export function drawBoat(ctx, g, sx, sy, s, angle) {
  shadow(ctx, sx, sy + 4 * s, 34 * s);
  ctx.save(); ctx.translate(sx, sy); ctx.rotate(Math.sin(g.time * 1.8) * 0.03);
  ctx.scale(s * (Math.cos(angle) < 0 ? -1 : 1), s);
  // wake
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-34, 8); ctx.quadraticCurveTo(-58, 14, -82, 6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-30, 13); ctx.quadraticCurveTo(-52, 20, -74, 15); ctx.stroke();
  // hull
  ctx.fillStyle = '#8a5a30';
  ctx.beginPath();
  ctx.moveTo(-36, -2); ctx.lineTo(38, -2); ctx.lineTo(27, 13); ctx.lineTo(-24, 13);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#b07a42'; ctx.fillRect(-36, -7, 74, 6);
  ctx.fillStyle = '#c94f38'; ctx.fillRect(-36, -2, 74, 4);
  // mast + striped sail
  ctx.strokeStyle = '#5a3d1e'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(2, -6); ctx.lineTo(2, -66); ctx.stroke();
  ctx.fillStyle = '#fff7e6';
  ctx.beginPath(); ctx.moveTo(4, -64); ctx.quadraticCurveTo(34, -40, 6, -12); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e4572e';
  ctx.beginPath(); ctx.moveTo(4, -52); ctx.quadraticCurveTo(24, -40, 5, -26); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2e7d9e';
  ctx.beginPath(); ctx.moveTo(0, -62); ctx.quadraticCurveTo(-24, -42, -2, -14); ctx.closePath(); ctx.fill();
  // stern lantern, lit at dusk and night
  const nf = nightFactor(g.dayPhase);
  if (nf > 0.03) {
    const lg = ctx.createRadialGradient(-32, -22, 2, -32, -22, 44);
    lg.addColorStop(0, `rgba(255,214,120,${0.85 * nf})`); lg.addColorStop(1, 'rgba(255,214,120,0)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(-32, -22, 44, 0, 7); ctx.fill();
  }
  ctx.strokeStyle = '#5a3d1e'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(-30, -6); ctx.lineTo(-32, -26); ctx.stroke();
  ctx.fillStyle = '#ffd23e'; ctx.beginPath(); ctx.arc(-32, -21, 5, 0, 7); ctx.fill();
  ctx.strokeStyle = '#8a5a10'; ctx.lineWidth = 1.6; ctx.stroke();
  // pennant
  ctx.fillStyle = '#ffd23e';
  ctx.beginPath(); ctx.moveTo(2, -66); ctx.lineTo(20, -61 + Math.sin(g.time * 6) * 2); ctx.lineTo(2, -56); ctx.closePath(); ctx.fill();
  ctx.restore();
}

// Saltmane the tide pony: a sturdy little horse with a seaweed-green mane.
// gallop is her leg phase; rider draws the hero in the saddle.
export function drawPony(ctx, sx, sy, s, facing, gallop, rider) {
  shadow(ctx, sx, sy, 26 * s);
  ctx.save(); ctx.translate(sx, sy); ctx.scale(facing * s, s);
  const leg = Math.sin(gallop) * 9;
  ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  for (const [lx, ph] of [[-16, 0], [-11, Math.PI], [14, Math.PI], [19, 0]]) {
    ctx.beginPath(); ctx.moveTo(lx, -18);
    ctx.lineTo(lx + Math.sin(gallop + ph) * 8, -2 - Math.max(0, Math.cos(gallop + ph)) * 4); ctx.stroke();
  }
  void leg;
  // body
  ctx.fillStyle = '#a8763e';
  ctx.beginPath(); ctx.ellipse(0, -26, 27, 14, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.ellipse(-3, -32, 20, 8, 0, 0, 7); ctx.fill();
  // neck + head
  ctx.fillStyle = '#a8763e';
  ctx.beginPath(); ctx.moveTo(16, -34); ctx.lineTo(34, -52); ctx.lineTo(44, -46); ctx.lineTo(30, -26); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.ellipse(42, -47, 11, 6.5, 0.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#8a5f30'; ctx.beginPath(); ctx.ellipse(50, -43, 5, 4, 0.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#26313d'; ctx.beginPath(); ctx.arc(38, -50, 1.8, 0, 7); ctx.fill();
  // seaweed mane + tail
  ctx.strokeStyle = '#2e8a6e'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(20, -38); ctx.quadraticCurveTo(28, -52, 36, -56); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-26, -32); ctx.quadraticCurveTo(-38, -24, -36, -8 + Math.sin(gallop * 0.7) * 3); ctx.stroke();
  // saddle blanket + saddle
  ctx.fillStyle = '#2e7d9e'; ctx.fillRect(-13, -40, 26, 13);
  ctx.fillStyle = '#ffd23e'; ctx.fillRect(-13, -29, 26, 3);
  ctx.fillStyle = '#6e4a26'; ctx.beginPath(); ctx.ellipse(0, -41, 11, 5, 0, 0, 7); ctx.fill();
  ctx.restore();
  if (rider) drawPerson(ctx, sx, sy - 34 * s, s * 1.18, '#e4572e', '#ffd23e', 0, facing);
}

// A tide-wisp: a drowned lantern-light with a face, trailing cold fire.
export function drawWisp(ctx, g, sx, sy, s, wisp) {
  const bob = Math.sin(g.time * 3.1 + wisp.seed) * 5 * s;
  const glow = ctx.createRadialGradient(sx, sy + bob, 2, sx, sy + bob, 42 * s);
  glow.addColorStop(0, 'rgba(140,240,255,0.75)');
  glow.addColorStop(0.45, 'rgba(90,180,255,0.32)');
  glow.addColorStop(1, 'rgba(90,180,255,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(sx, sy + bob, 42 * s, 0, 7); ctx.fill();
  ctx.fillStyle = '#dff6ff';
  ctx.beginPath();
  ctx.moveTo(sx, sy - 17 * s + bob);
  ctx.quadraticCurveTo(sx + 13 * s, sy - 2 * s + bob, sx + 7 * s, sy + 12 * s + bob);
  ctx.quadraticCurveTo(sx + 3 * s, sy + 6 * s + bob, sx, sy + 15 * s + bob);
  ctx.quadraticCurveTo(sx - 3 * s, sy + 6 * s + bob, sx - 7 * s, sy + 12 * s + bob);
  ctx.quadraticCurveTo(sx - 13 * s, sy - 2 * s + bob, sx, sy - 17 * s + bob);
  ctx.fill();
  ctx.fillStyle = '#12405e';
  ctx.beginPath(); ctx.arc(sx - 4.4 * s, sy - 2 * s + bob, 1.9 * s, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(sx + 4.4 * s, sy - 2 * s + bob, 1.9 * s, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(sx, sy + 4.5 * s + bob, 2.4 * s, 3.4 * s, 0, 0, 7); ctx.fill();
  if (wisp.hp < 2) { // cracked after the first lantern lash
    ctx.strokeStyle = 'rgba(18,64,94,0.8)'; ctx.lineWidth = 1.6 * s;
    ctx.beginPath(); ctx.moveTo(sx - 2 * s, sy - 13 * s + bob);
    ctx.lineTo(sx + 3 * s, sy - 4 * s + bob); ctx.lineTo(sx - 1 * s, sy + 5 * s + bob); ctx.stroke();
  }
}

function drawLandmark(ctx, g, lm, sx, sy, s) {
  shadow(ctx, sx, sy, 30 * s);
  const t = g.time;
  switch (lm.kind) {
    case 'lighthouse': {
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i % 2 ? '#e4572e' : '#fff7e6';
        const w = (26 - i * 2.4) * s;
        ctx.fillRect(sx - w / 2, sy - (i + 1) * 22 * s, w, 22 * s);
      }
      ctx.fillStyle = '#33404f'; ctx.fillRect(sx - 11 * s, sy - 124 * s, 22 * s, 14 * s);
      ctx.fillStyle = '#ffd23e'; ctx.beginPath(); ctx.arc(sx, sy - 117 * s, 6.5 * s, 0, 7); ctx.fill();
      const beamA = t * 0.55;
      const beam = ctx.createLinearGradient(sx, sy - 117 * s, sx + Math.cos(beamA) * 240 * s, sy - 117 * s + Math.sin(beamA) * 60 * s);
      beam.addColorStop(0, 'rgba(255,220,110,0.5)'); beam.addColorStop(1, 'rgba(255,220,110,0)');
      ctx.fillStyle = beam;
      ctx.beginPath(); ctx.moveTo(sx, sy - 117 * s);
      ctx.lineTo(sx + Math.cos(beamA) * 240 * s, sy - 140 * s + Math.sin(beamA) * 60 * s);
      ctx.lineTo(sx + Math.cos(beamA) * 240 * s, sy - 94 * s + Math.sin(beamA) * 60 * s);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'windmill': {
      ctx.fillStyle = '#f4e8d4';
      ctx.beginPath(); ctx.moveTo(sx - 20 * s, sy); ctx.lineTo(sx - 11 * s, sy - 78 * s);
      ctx.lineTo(sx + 11 * s, sy - 78 * s); ctx.lineTo(sx + 20 * s, sy); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c94f38';
      ctx.beginPath(); ctx.moveTo(sx - 15 * s, sy - 78 * s); ctx.lineTo(sx, sy - 98 * s); ctx.lineTo(sx + 15 * s, sy - 78 * s); ctx.closePath(); ctx.fill();
      ctx.save(); ctx.translate(sx, sy - 82 * s); ctx.rotate(t * 0.7);
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = '#fff7e6'; ctx.fillRect(-3 * s, -52 * s, 13 * s, 48 * s);
        ctx.strokeStyle = '#8a7a5c'; ctx.strokeRect(-3 * s, -52 * s, 13 * s, 48 * s);
      }
      ctx.restore();
      ctx.fillStyle = '#6e4a26'; ctx.fillRect(sx - 6 * s, sy - 22 * s, 12 * s, 22 * s);
      break;
    }
    case 'volcano': {
      ctx.fillStyle = '#5c4a42';
      ctx.beginPath(); ctx.moveTo(sx - 85 * s, sy); ctx.lineTo(sx - 22 * s, sy - 105 * s);
      ctx.lineTo(sx + 22 * s, sy - 105 * s); ctx.lineTo(sx + 85 * s, sy); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff7a2e';
      ctx.beginPath(); ctx.ellipse(sx, sy - 105 * s, 23 * s, 8 * s, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath(); ctx.ellipse(sx, sy - 106 * s, 12 * s, 4.5 * s, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#ff8a3e'; ctx.lineWidth = 5 * s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx + 8 * s, sy - 100 * s);
      ctx.quadraticCurveTo(sx + 30 * s, sy - 60 * s, sx + 44 * s, sy - 8 * s); ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const py = sy - (118 + ((t * 14 + i * 22) % 70)) * s;
        ctx.fillStyle = `rgba(240,240,240,${0.55 - ((t * 14 + i * 22) % 70) / 140})`;
        ctx.beginPath(); ctx.arc(sx + Math.sin(t + i) * 8 * s + i * 4 * s, py, (8 + i * 3.4) * s, 0, 7); ctx.fill();
      }
      break;
    }
    case 'ruin': case 'stones': case 'shrine': {
      const n = lm.kind === 'ruin' ? 6 : 5;
      for (let i = 0; i < n; i++) {
        const px = sx + (i - (n - 1) / 2) * 21 * s;
        const ph = (44 + ((i * 37) % 30)) * s;
        ctx.fillStyle = lm.kind === 'shrine' ? '#7fb8a8' : '#cfc4ae';
        ctx.fillRect(px - 6 * s, sy - ph, 12 * s, ph);
        ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fillRect(px + 2 * s, sy - ph, 4 * s, ph);
        ctx.fillStyle = '#e8dfca'; ctx.fillRect(px - 8 * s, sy - ph - 6 * s, 16 * s, 7 * s);
      }
      if (lm.kind === 'ruin') {
        ctx.fillStyle = '#ffd23e';
        ctx.beginPath(); ctx.arc(sx, sy - 88 * s + Math.sin(t * 2) * 3 * s, 8 * s, 0, 7); ctx.fill();
        ctx.strokeStyle = '#c99400'; ctx.lineWidth = 2.4 * s; ctx.stroke();
      }
      break;
    }
    case 'bell': {
      ctx.fillStyle = '#8a7a63';
      ctx.fillRect(sx - 34 * s, sy - 92 * s, 11 * s, 92 * s);
      ctx.fillRect(sx + 23 * s, sy - 92 * s, 11 * s, 92 * s);
      ctx.fillStyle = '#6e5c46'; ctx.fillRect(sx - 42 * s, sy - 104 * s, 84 * s, 14 * s);
      ctx.fillStyle = '#c94f38';
      ctx.beginPath(); ctx.moveTo(sx - 48 * s, sy - 104 * s); ctx.lineTo(sx, sy - 128 * s); ctx.lineTo(sx + 48 * s, sy - 104 * s); ctx.closePath(); ctx.fill();
      const swing = Math.sin(t * (g.won ? 2.6 : 0.7)) * (g.won ? 0.32 : 0.06);
      ctx.save(); ctx.translate(sx, sy - 90 * s); ctx.rotate(swing);
      ctx.fillStyle = '#f2b63e';
      ctx.beginPath();
      ctx.moveTo(-7 * s, 0); ctx.quadraticCurveTo(-20 * s, 26 * s, -24 * s, 42 * s);
      ctx.lineTo(24 * s, 42 * s); ctx.quadraticCurveTo(20 * s, 26 * s, 7 * s, 0);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#d9941e'; ctx.fillRect(-24 * s, 38 * s, 48 * s, 7 * s);
      ctx.fillStyle = '#8a5a10'; ctx.beginPath(); ctx.arc(0, 50 * s, 6 * s, 0, 7); ctx.fill();
      ctx.restore();
      break;
    }
    case 'arch': {
      ctx.strokeStyle = '#f4ecd8'; ctx.lineWidth = 9 * s; ctx.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const off = (i - 2) * 17 * s, hh = (62 - Math.abs(i - 2) * 9) * s;
        ctx.beginPath(); ctx.moveTo(sx + off - 20 * s, sy);
        ctx.quadraticCurveTo(sx + off, sy - hh, sx + off + 20 * s, sy); ctx.stroke();
      }
      break;
    }
    case 'tower': {
      ctx.fillStyle = '#a89a80'; ctx.fillRect(sx - 15 * s, sy - 84 * s, 30 * s, 84 * s);
      ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.fillRect(sx + 4 * s, sy - 84 * s, 11 * s, 84 * s);
      ctx.fillStyle = '#8a7a63'; ctx.fillRect(sx - 20 * s, sy - 96 * s, 40 * s, 13 * s);
      ctx.fillStyle = '#2e7d9e';
      ctx.beginPath(); ctx.moveTo(sx - 24 * s, sy - 96 * s); ctx.lineTo(sx, sy - 122 * s); ctx.lineTo(sx + 24 * s, sy - 96 * s); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd23e'; ctx.fillRect(sx - 5 * s, sy - 74 * s, 10 * s, 13 * s);
      ctx.fillStyle = '#e4572e';
      ctx.beginPath(); ctx.moveTo(sx, sy - 122 * s); ctx.lineTo(sx + 24 * s, sy - 116 * s + Math.sin(t * 5) * 2 * s); ctx.lineTo(sx, sy - 110 * s); ctx.closePath(); ctx.fill();
      break;
    }
    case 'wreck': {
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(-0.16);
      ctx.fillStyle = '#7a5a38';
      ctx.beginPath(); ctx.moveTo(-52 * s, 0); ctx.lineTo(52 * s, 0); ctx.lineTo(34 * s, 18 * s); ctx.lineTo(-36 * s, 18 * s); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#5a3d1e'; ctx.lineWidth = 4 * s;
      ctx.beginPath(); ctx.moveTo(-8 * s, 0); ctx.lineTo(-20 * s, -62 * s); ctx.stroke();
      ctx.fillStyle = 'rgba(255,247,230,0.85)';
      ctx.beginPath(); ctx.moveTo(-20 * s, -60 * s); ctx.lineTo(14 * s, -34 * s); ctx.lineTo(-14 * s, -16 * s); ctx.closePath(); ctx.fill();
      ctx.restore();
      break;
    }
    case 'falls': {
      ctx.fillStyle = '#8a9aa8';
      ctx.beginPath(); ctx.moveTo(sx - 44 * s, sy); ctx.lineTo(sx - 26 * s, sy - 78 * s);
      ctx.lineTo(sx + 30 * s, sy - 78 * s); ctx.lineTo(sx + 48 * s, sy); ctx.closePath(); ctx.fill();
      const fall = ctx.createLinearGradient(sx, sy - 78 * s, sx, sy);
      fall.addColorStop(0, 'rgba(190,235,255,0.95)'); fall.addColorStop(1, 'rgba(120,200,240,0.75)');
      ctx.fillStyle = fall; ctx.fillRect(sx - 11 * s, sy - 78 * s, 22 * s, 78 * s);
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2 * s;
      for (let i = 0; i < 3; i++) {
        const off = ((t * 90 + i * 26) % 78) * s;
        ctx.beginPath(); ctx.moveTo(sx - 7 * s + i * 7 * s, sy - 78 * s + off);
        ctx.lineTo(sx - 7 * s + i * 7 * s, sy - 62 * s + off); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.ellipse(sx, sy + 3 * s, 26 * s, 7 * s, 0, 0, 7); ctx.fill();
      break;
    }
    case 'gate': {
      for (const side of [-1, 1]) {
        ctx.fillStyle = '#6e7f8c';
        ctx.beginPath();
        ctx.moveTo(sx + side * 46 * s, sy); ctx.lineTo(sx + side * 30 * s, sy - 74 * s);
        ctx.lineTo(sx + side * 14 * s, sy - 60 * s); ctx.lineTo(sx + side * 20 * s, sy);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffd23e'; ctx.beginPath(); ctx.arc(sx + side * 27 * s, sy - 66 * s, 5.5 * s, 0, 7); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,210,62,0.75)'; ctx.lineWidth = 3 * s; ctx.setLineDash([7, 6]);
      ctx.beginPath(); ctx.moveTo(sx - 27 * s, sy - 66 * s);
      ctx.quadraticCurveTo(sx, sy - 92 * s, sx + 27 * s, sy - 66 * s); ctx.stroke(); ctx.setLineDash([]);
      break;
    }
    case 'market': {
      for (let i = 0; i < 3; i++) {
        const px = sx + (i - 1) * 52 * s;
        ctx.fillStyle = '#a8763e'; ctx.fillRect(px - 20 * s, sy - 20 * s, 40 * s, 20 * s);
        ctx.fillStyle = ['#e4572e', '#2e9e7d', '#8a5aa8'][i];
        for (let k = 0; k < 4; k++) ctx.fillRect(px - 24 * s + k * 12 * s, sy - 42 * s + (k % 2) * 3 * s, 12 * s, 12 * s);
        ctx.fillStyle = '#ffd23e';
        for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(px - 14 * s + k * 9 * s, sy - 24 * s, 3.6 * s, 0, 7); ctx.fill(); }
      }
      break;
    }
    case 'harbour': {
      ctx.fillStyle = '#8a6a44';
      for (let i = 0; i < 5; i++) ctx.fillRect(sx - 46 * s + i * 19 * s, sy - 8 * s, 15 * s, 8 * s);
      for (const px of [-40, 0, 40]) { ctx.fillStyle = '#6e4a26'; ctx.fillRect(sx + px * s, sy - 4 * s, 6 * s, 22 * s); }
      ctx.fillStyle = '#c94f38'; ctx.fillRect(sx - 8 * s, sy - 34 * s, 16 * s, 26 * s);
      ctx.fillStyle = '#fff7e6'; ctx.fillRect(sx - 8 * s, sy - 26 * s, 16 * s, 6 * s);
      break;
    }
    case 'stable': {
      // open-front stable: posts, hay roof, hay bales, a trough
      ctx.fillStyle = '#8a6a44';
      for (const px of [-38, 38]) ctx.fillRect(sx + px * s - 4 * s, sy - 46 * s, 8 * s, 46 * s);
      ctx.fillStyle = '#c99a5e'; ctx.fillRect(sx - 44 * s, sy - 40 * s, 88 * s, 40 * s);
      ctx.strokeStyle = 'rgba(110,74,38,0.55)'; ctx.lineWidth = 1.6 * s;
      for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(sx - 44 * s, sy - i * 10 * s); ctx.lineTo(sx + 44 * s, sy - i * 10 * s); ctx.stroke(); }
      ctx.fillStyle = 'rgba(46,30,16,0.82)'; ctx.fillRect(sx - 20 * s, sy - 32 * s, 40 * s, 32 * s);
      ctx.fillStyle = '#d9a441';
      ctx.beginPath(); ctx.moveTo(sx - 52 * s, sy - 44 * s); ctx.lineTo(sx, sy - 72 * s);
      ctx.lineTo(sx + 52 * s, sy - 44 * s); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#b07f2a'; ctx.lineWidth = 2 * s;
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath(); ctx.moveTo(sx + i * 13 * s, sy - 46 * s);
        ctx.lineTo(sx + i * 5 * s, sy - 68 * s); ctx.stroke();
      }
      for (const hx of [-30, 26]) { // hay bales
        ctx.fillStyle = '#f2cf6e'; ctx.beginPath(); ctx.arc(sx + hx * s, sy - 8 * s, 10 * s, 0, 7); ctx.fill();
        ctx.strokeStyle = '#c9a23e'; ctx.beginPath(); ctx.arc(sx + hx * s, sy - 8 * s, 6 * s, 0, 7); ctx.stroke();
      }
      ctx.fillStyle = '#5a7d8c'; ctx.fillRect(sx - 14 * s, sy - 9 * s, 28 * s, 9 * s); // trough
      ctx.fillStyle = '#8fe3ff'; ctx.fillRect(sx - 14 * s, sy - 9 * s, 28 * s, 3 * s);
      break;
    }
    case 'jetty': {
      // lantern jetty: plank pier on posts, three paper lanterns on poles
      ctx.fillStyle = '#8a6a44';
      for (let i = 0; i < 6; i++) ctx.fillRect(sx - 52 * s + i * 18 * s, sy - 6 * s, 15 * s, 7 * s);
      for (const px of [-46, -12, 24, 48]) { ctx.fillStyle = '#6e4a26'; ctx.fillRect(sx + px * s, sy - 2 * s, 6 * s, 24 * s); }
      for (const [px, col] of [[-40, '#ff8fb2'], [0, '#ffd23e'], [40, '#8fe3ff']]) {
        ctx.strokeStyle = '#5a3d1e'; ctx.lineWidth = 3 * s;
        ctx.beginPath(); ctx.moveTo(sx + px * s, sy - 6 * s); ctx.lineTo(sx + px * s, sy - 52 * s); ctx.stroke();
        const flick = 0.85 + 0.15 * Math.sin(t * 5 + px);
        const lg = ctx.createRadialGradient(sx + px * s, sy - 58 * s, 2, sx + px * s, sy - 58 * s, 34 * s);
        lg.addColorStop(0, 'rgba(255,220,140,0.8)'); lg.addColorStop(1, 'rgba(255,220,140,0)');
        ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(sx + px * s, sy - 58 * s, 34 * s, 0, 7); ctx.fill();
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.ellipse(sx + px * s, sy - 58 * s, 9 * s * flick, 11 * s, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#7a3a1e'; ctx.fillRect(sx + px * s - 4 * s, sy - 70 * s, 8 * s, 4 * s);
      }
      break;
    }
    default: break;
  }
  // name plate once discovered, only when it sits fully on screen
  if (g.discovered.has(lm.id) && sx > 90 && sx < ctx.canvas.width - 90 && sy > 96) {
    ctx.font = `bold ${Math.max(11, 13 * s)}px system-ui`;
    ctx.textAlign = 'center';
    const w = ctx.measureText(lm.name).width + 16;
    ctx.fillStyle = 'rgba(10,30,45,0.72)';
    ctx.beginPath(); ctx.roundRect(sx - w / 2, sy + 8 * s, w, 20, 9); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.fillText(lm.name, sx, sy + 8 * s + 14);
  }
}

// Name plates only when fully on screen — no half-labels bleeding off the edge
// or hiding under the HUD plates at the top.
function labelVisible(ctx, sx, sy) {
  return sx > 96 && sx < ctx.canvas.width - 96 && sy > 108 && sy < ctx.canvas.height - 24;
}

export function drawWorldObjects(ctx, g, W, H, project) {
  const items = [];
  const near = (x, y, pad = 420) => Math.abs(x - g.cam.x) < W / g.cam.zoom / 2 + pad && Math.abs(y - g.cam.y) < H / g.cam.zoom + pad;
  for (const tr of TREES) if (near(tr.x, tr.y, 80)) items.push({ y: tr.y, draw: () => {
    const [sx, sy] = project(tr.x, tr.y, tr.h);
    drawTree(ctx, sx, sy, g.cam.zoom * (0.85 + tr.v * 0.5), tr.v, tr.h > 30);
  }});
  for (const rk of ROCKS) if (near(rk.x, rk.y, 60)) items.push({ y: rk.y, draw: () => {
    const [sx, sy] = project(rk.x, rk.y, Math.max(rk.h, g.tide - 1));
    const s = g.cam.zoom * (0.7 + rk.v);
    ctx.fillStyle = '#8d99a4';
    ctx.beginPath();
    ctx.moveTo(sx - 13 * s, sy); ctx.lineTo(sx - 6 * s, sy - 13 * s); ctx.lineTo(sx + 5 * s, sy - 17 * s);
    ctx.lineTo(sx + 14 * s, sy - 5 * s); ctx.lineTo(sx + 11 * s, sy); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.moveTo(sx - 6 * s, sy - 13 * s); ctx.lineTo(sx + 5 * s, sy - 17 * s); ctx.lineTo(sx + 3 * s, sy - 6 * s); ctx.closePath(); ctx.fill();
  }});
  for (const hs of HOUSES) if (near(hs.x, hs.y)) items.push({ y: hs.y, draw: () => {
    const [sx, sy] = project(hs.x, hs.y, hs.h);
    drawHouse(ctx, sx, sy, g.cam.zoom * 1.05, hs.v);
  }});
  for (const lm of LANDMARKS) if (near(lm.x, lm.y, 520)) items.push({ y: lm.y, draw: () => {
    const [sx, sy] = project(lm.x, lm.y, Math.max(heightAt(lm.x, lm.y), g.tide));
    drawLandmark(ctx, g, lm, sx, sy, g.cam.zoom);
  }});
  for (const pearl of PEARLS) if (!pearl.taken && near(pearl.x, pearl.y, 60)) items.push({ y: pearl.y, draw: () => {
    const h = Math.max(heightAt(pearl.x, pearl.y), g.tide);
    const [sx, sy] = project(pearl.x, pearl.y, h + 4 + Math.sin(g.time * 3 + pearl.id) * 1.2);
    const s = g.cam.zoom;
    const glow = ctx.createRadialGradient(sx, sy, 1, sx, sy, 20 * s);
    glow.addColorStop(0, 'rgba(255,240,190,0.9)'); glow.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(sx, sy, 20 * s, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff6dd'; ctx.beginPath(); ctx.arc(sx, sy, 6 * s, 0, 7); ctx.fill();
    ctx.fillStyle = '#f2b63e'; ctx.beginPath(); ctx.arc(sx - 2 * s, sy - 2 * s, 2.2 * s, 0, 7); ctx.fill();
  }});
  for (const npc of NPCS) if (near(npc.x, npc.y)) items.push({ y: npc.y, draw: () => {
    const [sx, sy] = project(npc.x, npc.y, heightAt(npc.x, npc.y));
    drawPerson(ctx, sx, sy, g.cam.zoom * 1.05, npc.colour, npc.hat, g.time * 2 + npc.x, 1);
    if (!labelVisible(ctx, sx, sy)) return;
    const isGiver = g.quest && g.quest.giver === npc.id && !g.questAccepted;
    ctx.font = `bold ${Math.max(11, 12 * g.cam.zoom)}px system-ui`; ctx.textAlign = 'center';
    const label = isGiver ? `! ${npc.name}` : npc.name;
    const w = ctx.measureText(label).width + 14;
    ctx.fillStyle = isGiver ? 'rgba(122,82,0,0.88)' : 'rgba(10,30,45,0.66)';
    ctx.beginPath(); ctx.roundRect(sx - w / 2, sy - 74 * g.cam.zoom, w, 19, 9); ctx.fill();
    ctx.fillStyle = isGiver ? '#ffe9a8' : '#dff2ff';
    ctx.fillText(label, sx, sy - 74 * g.cam.zoom + 14);
  }});
  // villagers wandering their home patch, name plates like the quest givers;
  // a gold ? marks one whose errand you have not taken, ! one ready to reward
  for (const v of g.villagers) if (near(v.x, v.y)) items.push({ y: v.y, draw: () => {
    const [sx, sy] = project(v.x, v.y, heightAt(v.x, v.y));
    drawPerson(ctx, sx, sy, g.cam.zoom * 1.02, v.colour, v.hat, v.walkPhase, v.facing);
    if (!labelVisible(ctx, sx, sy)) return;
    const errand = g.errand && g.errand.giver === v.id;
    const label = `${errand ? (g.errandReady ? '! ' : '◆ ') : g.errandsDone.has(v.id) ? '' : '? '}${v.name}`;
    ctx.font = `bold ${Math.max(11, 12 * g.cam.zoom)}px system-ui`; ctx.textAlign = 'center';
    const w = ctx.measureText(label).width + 14;
    ctx.fillStyle = errand ? 'rgba(122,82,0,0.88)' : 'rgba(10,30,45,0.6)';
    ctx.beginPath(); ctx.roundRect(sx - w / 2, sy - 72 * g.cam.zoom, w, 19, 9); ctx.fill();
    ctx.fillStyle = errand ? '#ffe9a8' : '#dff2ff';
    ctx.fillText(label, sx, sy - 72 * g.cam.zoom + 14);
  }});
  // tide-wisps drifting over their haunts
  for (const wisp of g.wisps) if (wisp.alive && near(wisp.x, wisp.y, 120)) items.push({ y: wisp.y + 2, draw: () => {
    const h = Math.max(heightAt(wisp.x, wisp.y), g.tide) + 10;
    const [sx, sy] = project(wisp.x, wisp.y, h);
    drawWisp(ctx, g, sx, sy, g.cam.zoom * 1.1, wisp);
  }});
  // Saltmane the pony (the hero rides in her saddle when mounted)
  items.push({ y: g.pony.y + 1, draw: () => {
    const h = Math.max(heightAt(g.pony.x, g.pony.y), g.tide - 2);
    const [sx, sy] = project(g.pony.x, g.pony.y, h);
    drawPony(ctx, sx, sy, g.cam.zoom * 1.12, g.pony.facing, g.pony.gallop, g.riding);
    if (!g.riding && near(g.pony.x, g.pony.y) && labelVisible(ctx, sx, sy)) {
      ctx.font = `bold ${Math.max(11, 12 * g.cam.zoom)}px system-ui`; ctx.textAlign = 'center';
      const label = '🐴 Saltmane · H to ride';
      const w = ctx.measureText(label).width + 14;
      ctx.fillStyle = 'rgba(10,30,45,0.66)';
      ctx.beginPath(); ctx.roundRect(sx - w / 2, sy - 88 * g.cam.zoom, w, 19, 9); ctx.fill();
      ctx.fillStyle = '#ffe9a8'; ctx.fillText(label, sx, sy - 88 * g.cam.zoom + 14);
    }
  }});
  // boat (with the player aboard when sailing)
  items.push({ y: g.boat.y, draw: () => {
    const [sx, sy] = project(g.boat.x, g.boat.y, g.tide);
    drawBoat(ctx, g, sx, sy, g.cam.zoom * 1.15, g.boat.angle);
    if (g.sailing) drawPerson(ctx, sx - 8 * g.cam.zoom, sy - 2, g.cam.zoom * 1.05, '#e4572e', '#ffd23e', 0, Math.cos(g.boat.angle) < 0 ? -1 : 1);
  }});
  if (!g.sailing && !g.riding) items.push({ y: g.player.y + 1, draw: () => {
    const h = Math.max(heightAt(g.player.x, g.player.y), g.tide - 2);
    const [sx, sy] = project(g.player.x, g.player.y, h);
    // selection ring so the hero reads at thumbnail size
    ctx.strokeStyle = 'rgba(255,210,62,0.9)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(sx, sy + 2, 17 * g.cam.zoom, 7 * g.cam.zoom, 0, 0, 7); ctx.stroke();
    drawPerson(ctx, sx, sy, g.cam.zoom * 1.22, '#e4572e', '#ffd23e', g.player.walkPhase, g.player.facing);
  }});
  items.sort((a, b) => a.y - b.y);
  for (const it of items) it.draw();
  // lantern lash arc (J): a swing of light that disperses tide-wisps
  if (g.time - g.lashAt < 0.28 && !g.sailing) {
    const p = g.player;
    const h = Math.max(heightAt(p.x, p.y), g.tide - 2);
    const [sx, sy] = project(p.x, p.y, h);
    const a = (g.time - g.lashAt) / 0.28;
    const r = (46 + a * 46) * g.cam.zoom;
    ctx.save();
    ctx.strokeStyle = `rgba(255,214,110,${0.95 * (1 - a)})`;
    ctx.lineWidth = 7 * g.cam.zoom; ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(255,190,60,0.9)'; ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(sx, sy - 26 * g.cam.zoom, r, -0.4 - a * 1.6, 1.5 - a * 1.6);
    ctx.stroke();
    ctx.restore();
  }
}

// Night falls over the whole coast, but lanterns push it back: the hero's,
// villagers', house windows, the lighthouse and the bell all glow.
export function drawNight(ctx, g, W, H, project) {
  const nf = nightFactor(g.dayPhase);
  if (nf <= 0.02) return;
  ctx.fillStyle = `rgba(10,18,48,${0.52 * nf})`;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const lantern = (x, y, h, r, strength) => {
    const [sx, sy] = project(x, y, h);
    if (sx < -r || sx > W + r || sy < -r || sy > H + r) return;
    const grad = ctx.createRadialGradient(sx, sy, 2, sx, sy, r);
    grad.addColorStop(0, `rgba(255,205,110,${strength * nf})`);
    grad.addColorStop(1, 'rgba(255,205,110,0)');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(sx, sy, r, 0, 7); ctx.fill();
  };
  const hero = g.sailing ? g.boat : g.player;
  lantern(hero.x, hero.y, Math.max(heightAt(hero.x, hero.y), g.tide) + 14, 165 * g.cam.zoom, 0.3);
  for (const npc of NPCS) lantern(npc.x, npc.y, heightAt(npc.x, npc.y) + 12, 80 * g.cam.zoom, 0.22);
  for (const v of g.villagers) lantern(v.x, v.y, heightAt(v.x, v.y) + 12, 68 * g.cam.zoom, 0.2);
  for (const hs of HOUSES) lantern(hs.x, hs.y, hs.h + 10, 90 * g.cam.zoom, 0.2);
  for (const lm of LANDMARKS) {
    if (lm.kind === 'lighthouse' || lm.kind === 'bell' || lm.kind === 'jetty') {
      lantern(lm.x, lm.y, Math.max(heightAt(lm.x, lm.y), g.tide) + 30, 185 * g.cam.zoom, 0.24);
    }
  }
  // fireflies over the marsh and meadows
  for (let i = 0; i < 26; i++) {
    const fx = g.cam.x + Math.sin(i * 37.7 + g.time * 0.35) * 620;
    const fy = g.cam.y + Math.cos(i * 53.1 + g.time * 0.27) * 420;
    if (heightAt(fx, fy) < g.tide) continue;
    const [sx, sy] = project(fx, fy, heightAt(fx, fy) + 8 + Math.sin(g.time * 2 + i) * 3);
    ctx.fillStyle = `rgba(220,255,150,${nf * (0.35 + 0.4 * Math.abs(Math.sin(g.time * 2.4 + i * 1.9)))})`;
    ctx.beginPath(); ctx.arc(sx, sy, 2.2, 0, 7); ctx.fill();
  }
  ctx.restore();
}

// Weather variety: calm, sea breeze (faster sailing), rain, sea fog, and the
// storm that overrides them all. g.weather rotates on a timer in main.js.
export function drawWeather(ctx, g, W, H) {
  if (g.storm > 0) {
    ctx.fillStyle = 'rgba(30,45,65,0.28)'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(200,230,255,0.55)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 130; i++) {
      const x = ((i * 173 + g.time * 620) % (W + 60)) - 30;
      const y = ((i * 291 + g.time * 880) % (H + 40)) - 20;
      ctx.moveTo(x, y); ctx.lineTo(x - 9, y + 17);
    }
    ctx.stroke();
    return;
  }
  if (g.weather === 'rain') {
    ctx.fillStyle = 'rgba(40,60,85,0.16)'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(190,225,255,0.45)'; ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let i = 0; i < 90; i++) {
      const x = ((i * 173 + g.time * 260) % (W + 40)) - 20;
      const y = ((i * 291 + g.time * 640) % (H + 30)) - 15;
      ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 13);
    }
    ctx.stroke();
  } else if (g.weather === 'fog') {
    for (let i = 0; i < 6; i++) {
      const fy = H * (0.32 + i * 0.11) + Math.sin(g.time * 0.22 + i * 1.7) * 16;
      const grad = ctx.createLinearGradient(0, fy - 42, 0, fy + 42);
      grad.addColorStop(0, 'rgba(235,245,250,0)');
      grad.addColorStop(0.5, 'rgba(235,245,250,0.34)');
      grad.addColorStop(1, 'rgba(235,245,250,0)');
      ctx.fillStyle = grad; ctx.fillRect(0, fy - 42, W, 84);
    }
  } else if (g.weather === 'breeze') {
    // visible wind streaks racing over the water
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const x = ((i * 211 + g.time * 340) % (W + 180)) - 90;
      const y = H * 0.42 + ((i * 97) % (H * 0.5));
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 34, y - 6, x + 68, y); ctx.stroke();
    }
  }
}

export { distToRoad };
