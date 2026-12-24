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
  // pennant
  ctx.fillStyle = '#ffd23e';
  ctx.beginPath(); ctx.moveTo(2, -66); ctx.lineTo(20, -61 + Math.sin(g.time * 6) * 2); ctx.lineTo(2, -56); ctx.closePath(); ctx.fill();
  ctx.restore();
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
    default: break;
  }
  // name plate once discovered (or always for the big silhouettes)
  if (g.discovered.has(lm.id)) {
    ctx.font = `bold ${Math.max(11, 13 * s)}px system-ui`;
    ctx.textAlign = 'center';
    const w = ctx.measureText(lm.name).width + 16;
    ctx.fillStyle = 'rgba(10,30,45,0.72)';
    ctx.beginPath(); ctx.roundRect(sx - w / 2, sy + 8 * s, w, 20, 9); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.fillText(lm.name, sx, sy + 8 * s + 14);
  }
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
    const isGiver = g.quest && g.quest.giver === npc.id && !g.questAccepted;
    ctx.font = `bold ${Math.max(11, 12 * g.cam.zoom)}px system-ui`; ctx.textAlign = 'center';
    const label = isGiver ? `! ${npc.name}` : npc.name;
    const w = ctx.measureText(label).width + 14;
    ctx.fillStyle = isGiver ? 'rgba(122,82,0,0.88)' : 'rgba(10,30,45,0.66)';
    ctx.beginPath(); ctx.roundRect(sx - w / 2, sy - 74 * g.cam.zoom, w, 19, 9); ctx.fill();
    ctx.fillStyle = isGiver ? '#ffe9a8' : '#dff2ff';
    ctx.fillText(label, sx, sy - 74 * g.cam.zoom + 14);
  }});
  // boat (with the player aboard when sailing)
  items.push({ y: g.boat.y, draw: () => {
    const [sx, sy] = project(g.boat.x, g.boat.y, g.tide);
    drawBoat(ctx, g, sx, sy, g.cam.zoom * 1.15, g.boat.angle);
    if (g.sailing) drawPerson(ctx, sx - 8 * g.cam.zoom, sy - 2, g.cam.zoom * 1.05, '#e4572e', '#ffd23e', 0, Math.cos(g.boat.angle) < 0 ? -1 : 1);
  }});
  if (!g.sailing) items.push({ y: g.player.y + 1, draw: () => {
    const h = Math.max(heightAt(g.player.x, g.player.y), g.tide - 2);
    const [sx, sy] = project(g.player.x, g.player.y, h);
    // selection ring so the hero reads at thumbnail size
    ctx.strokeStyle = 'rgba(255,210,62,0.9)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(sx, sy + 2, 17 * g.cam.zoom, 7 * g.cam.zoom, 0, 0, 7); ctx.stroke();
    drawPerson(ctx, sx, sy, g.cam.zoom * 1.22, '#e4572e', '#ffd23e', g.player.walkPhase, g.player.facing);
  }});
  items.sort((a, b) => a.y - b.y);
  for (const it of items) it.draw();
}

export function drawWeather(ctx, g, W, H) {
  if (g.storm <= 0) return;
  ctx.fillStyle = 'rgba(30,45,65,0.28)'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(200,230,255,0.55)'; ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i < 130; i++) {
    const x = ((i * 173 + g.time * 620) % (W + 60)) - 30;
    const y = ((i * 291 + g.time * 880) % (H + 40)) - 20;
    ctx.moveTo(x, y); ctx.lineTo(x - 9, y + 17);
  }
  ctx.stroke();
}

export { distToRoad };
