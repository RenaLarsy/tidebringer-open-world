// hud.js — everything the player reads at a glance: title block with the quantified
// scope, quest tracker, tide gauge, compass, minimap, full map, dialogue, toasts.
// Big type and dark plates so it stays readable shrunk to a thumbnail.

import { WORLD_W, WORLD_H, REGIONS, LANDMARKS, heightAt, TIDE_MIN, TIDE_MAX, regionAt } from './world.js';
import { clockLabel } from './render.js';

export const WEATHER_LABEL = {
  calm: '🌤️ Calm sea', breeze: '🍃 Sea breeze · sail faster',
  rain: '🌧️ Rain', fog: '🌫️ Sea fog',
};

function plate(ctx, x, y, w, h, r = 12) {
  ctx.fillStyle = 'rgba(8,28,42,0.78)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
}

export function drawHud(ctx, g, W, H) {
  // ---- title block (top-left): the quantified scope, readable at thumbnail ----
  plate(ctx, 14, 14, 392, 94);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23e'; ctx.font = '900 31px system-ui';
  ctx.fillText('🌊 TIDEBRINGER', 28, 50);
  ctx.fillStyle = '#dff2ff'; ctx.font = '700 14.5px system-ui';
  ctx.fillText('Raise & lower the sea · 6 regions · 16 landmarks', 28, 73);
  ctx.fillText('15 tasks · 14 people · 30 pearls · boat + pony', 28, 93);

  // ---- quest + errand tracker (below title), with route distance ----
  plate(ctx, 14, 116, 392, 126);
  ctx.fillStyle = '#8fe3ff'; ctx.font = '800 13px system-ui';
  const from = g.sailing ? g.boat : g.player;
  const dist = g.routeTarget ? Math.round(Math.hypot(g.routeTarget[0] - from.x, g.routeTarget[1] - from.y)) : null;
  ctx.fillText(g.won ? '★ FREE ROAM — THE BELL HAS RUNG' : `QUEST ${Math.min(g.questIndex + 1, 7)} / 7${dist !== null ? ` · ◆ route ${dist}m` : ''}`, 28, 140);
  ctx.fillStyle = '#ffffff'; ctx.font = '800 19px system-ui';
  ctx.fillText(g.won ? 'Explore the coast you saved' : (g.quest ? g.quest.title : '—'), 28, 164);
  ctx.fillStyle = '#ffe9a8'; ctx.font = '600 14px system-ui';
  wrapText(ctx, g.won ? 'All 7 quests complete. Find the last pearls & landmarks!' : g.objectiveText, 28, 186, 362, 18);
  ctx.fillStyle = g.errand ? '#a8e6ff' : 'rgba(190,220,240,0.75)'; ctx.font = '700 13.5px system-ui';
  const errandLine = g.errand
    ? `✉️ ${g.errand.title}${g.errandReady ? ' — done! Talk to them (T)' : ''} · errands ${g.errandsDone.size}/8`
    : `✉️ Villager errands ${g.errandsDone.size}/8 — talk to people (T)`;
  ctx.fillText(errandLine, 28, 230);

  // ---- hearts / pearls / shards / place / clock / weather (top centre) ----
  plate(ctx, 418, 14, 478, 68);
  ctx.font = '20px system-ui'; ctx.textAlign = 'left';
  let hearts = '';
  for (let i = 0; i < 5; i++) hearts += i < Math.ceil(g.hp / 20) ? '❤️' : '🖤';
  ctx.fillText(hearts, 432, 42);
  ctx.fillStyle = '#dff2ff'; ctx.font = '700 15px system-ui';
  ctx.fillText(`⚪ ${g.pearls}/30`, 566, 42);
  ctx.fillText(`🔷 ${g.shards} shards`, 644, 42);
  ctx.fillText(`📍 ${g.discovered.size}/16`, 762, 42);
  ctx.font = '700 14px system-ui'; ctx.fillStyle = '#ffe9a8';
  const place = regionAt(g.sailing ? g.boat.x : g.player.x, g.sailing ? g.boat.y : g.player.y);
  ctx.fillText(`🗺️ ${place} · ${clockLabel(g.dayPhase)} · ${g.storm > 0 ? '⛈️ Storm' : WEATHER_LABEL[g.weather]}`, 432, 68);
  // stamina bar
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath(); ctx.roundRect(432, 48, 150, 5, 3); ctx.fill();
  ctx.fillStyle = '#8fe388';
  ctx.beginPath(); ctx.roundRect(432, 48, 150 * Math.max(0, g.stamina / 100), 5, 3); ctx.fill();

  drawCompass(ctx, g, W);
  drawMinimap(ctx, g, W, H);
  drawTideGauge(ctx, g, W, H);

  // ---- controls hint (bottom-left) ----
  plate(ctx, 14, H - 58, 664, 44);
  ctx.fillStyle = '#dff2ff'; ctx.font = '600 14px system-ui'; ctx.textAlign = 'left';
  ctx.fillText('WASD move · Shift sprint · Q/E lower/raise tide · F boat · H pony · T talk', 28, H - 37);
  ctx.fillText('M map (click gold landmark = fast-travel) · Click route · J lantern lash vs wisps', 28, H - 18);

  // ---- storm warning ----
  if (g.storm > 0) {
    plate(ctx, W / 2 - 230, 66, 460, 40);
    ctx.fillStyle = '#ffb08a'; ctx.font = '800 17px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(`⛈️ STORM! Get off the water — ${Math.ceil(g.storm)}s`, W / 2, 92);
  } else if (g.stormIn < 20 && !g.shot) {
    ctx.fillStyle = 'rgba(8,28,42,0.7)';
    ctx.beginPath(); ctx.roundRect(W / 2 - 170, 66, 340, 34, 10); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.font = '700 15px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(`🔔 Storm bell in ${Math.ceil(g.stormIn)}s`, W / 2, 88);
  }

  // ---- region banner ----
  if (g.banner && g.time - g.bannerAt < 3.2) {
    const a = Math.min(1, (3.2 - (g.time - g.bannerAt)) / 0.8);
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(8,28,42,0.66)';
    ctx.beginPath(); ctx.roundRect(W / 2 - 250, H * 0.185, 500, 74, 16); ctx.fill();
    ctx.fillStyle = '#ffd23e'; ctx.font = '900 36px system-ui';
    ctx.fillText(g.banner.toUpperCase(), W / 2, H * 0.185 + 38);
    ctx.fillStyle = '#dff2ff'; ctx.font = '600 15px system-ui';
    ctx.fillText(g.bannerSub || '', W / 2, H * 0.185 + 62);
    ctx.globalAlpha = 1;
  }

  // ---- toast ----
  if (g.toast && g.time - g.toastAt < 3.6) {
    ctx.font = '800 17px system-ui';
    const w = ctx.measureText(g.toast).width + 44;
    plate(ctx, W / 2 - w / 2, H - 118, w, 42);
    ctx.fillStyle = '#ffe9a8'; ctx.textAlign = 'center';
    ctx.fillText(g.toast, W / 2, H - 91);
  }

  if (g.dialogue) drawDialogue(ctx, g, W, H);
  if (g.mapOpen) drawFullMap(ctx, g, W, H);
  if (g.won && g.showWin) drawWin(ctx, g, W, H);
}

function wrapText(ctx, text, x, y, maxW, lineH) {
  const words = String(text).split(' ');
  let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) { ctx.fillText(line, x, yy); line = ''; yy += lineH; }
    line += word + ' ';
  }
  if (line) ctx.fillText(line, x, yy);
}

function drawCompass(ctx, g, W) {
  const cx = W - 150, cy = 44;
  plate(ctx, cx - 132, 14, 264, 44);
  ctx.textAlign = 'center';
  const pts = [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]];
  const heading = g.heading; // degrees, 0 = north
  for (const [label, deg] of pts) {
    let rel = ((deg - heading + 540) % 360) - 180;
    if (Math.abs(rel) > 70) continue;
    const x = cx + rel * 1.9;
    ctx.fillStyle = label === 'N' ? '#ff8a6b' : '#dff2ff';
    ctx.font = label.length === 1 ? '900 19px system-ui' : '700 13px system-ui';
    ctx.fillText(label, x, cy + 2);
    ctx.fillRect(x - 1, cy + 6, 2, 6);
  }
  ctx.fillStyle = '#ffd23e';
  ctx.beginPath(); ctx.moveTo(cx - 7, 20); ctx.lineTo(cx + 7, 20); ctx.lineTo(cx, 30); ctx.closePath(); ctx.fill();
  // objective bearing tick
  if (g.routeTarget) {
    const from = g.sailing ? g.boat : g.player;
    const bearing = (Math.atan2(g.routeTarget[0] - from.x, -(g.routeTarget[1] - from.y)) * 180 / Math.PI + 360) % 360;
    let rel = ((bearing - heading + 540) % 360) - 180;
    rel = Math.max(-72, Math.min(72, rel));
    ctx.fillStyle = '#ffd23e'; ctx.font = '15px system-ui';
    ctx.fillText('◆', cx + rel * 1.9, 54);
  }
}

export function drawMinimap(ctx, g, W, H) {
  const mw = 252, mh = 189, mx = W - mw - 16, my = 68;
  plate(ctx, mx - 6, my - 6, mw + 12, mh + 34);
  ctx.fillStyle = '#8fe3ff'; ctx.font = '800 12.5px system-ui'; ctx.textAlign = 'left';
  ctx.fillText('🗺️ THE DROWNED COAST · M = map', mx, my + mh + 20);
  drawMapCanvas(ctx, g, mx, my, mw, mh, true);
}

function drawMapCanvas(ctx, g, mx, my, mw, mh, mini) {
  const sx = mw / WORLD_W, sy = mh / WORLD_H;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(mx, my, mw, mh, 8); ctx.clip();
  ctx.fillStyle = '#14608c'; ctx.fillRect(mx, my, mw, mh);
  const cell = mini ? 60 : 40;
  for (let y = 0; y < WORLD_H; y += cell) {
    for (let x = 0; x < WORLD_W; x += cell) {
      const h = heightAt(x + cell / 2, y + cell / 2);
      if (h < g.tide) continue;
      ctx.fillStyle = h < g.tide + 2.2 ? '#f2dd9e' : h < 12 ? '#7ec850' : h < 24 ? '#4c9a44' : h < 46 ? '#8a7a63' : '#eef4f8';
      ctx.fillRect(mx + x * sx, my + y * sy, cell * sx + 1, cell * sy + 1);
    }
  }
  // sunken road on the map
  ctx.strokeStyle = g.tide <= 1 ? '#fff3c4' : 'rgba(255,243,196,0.4)';
  ctx.lineWidth = mini ? 2 : 3.4; ctx.setLineDash([5, 4]);
  ctx.beginPath();
  const road = [[560, 1080], [700, 980], [850, 900], [1010, 850], [1180, 830], [1330, 880], [1430, 930], [1560, 1010], [1700, 1080], [1850, 1180], [1950, 1240]];
  road.forEach(([x, y], i) => i ? ctx.lineTo(mx + x * sx, my + y * sy) : ctx.moveTo(mx + x * sx, my + y * sy));
  ctx.stroke(); ctx.setLineDash([]);
  // region names
  if (!mini) {
    ctx.font = '800 17px system-ui'; ctx.textAlign = 'center';
    for (const r of REGIONS) {
      ctx.fillStyle = 'rgba(8,28,42,0.75)';
      const w = ctx.measureText(r.name).width + 18;
      ctx.beginPath(); ctx.roundRect(mx + r.x * sx - w / 2, my + r.y * sy - 56, w, 26, 8); ctx.fill();
      ctx.fillStyle = r.tint; ctx.fillText(r.name, mx + r.x * sx, my + r.y * sy - 38);
    }
  }
  // landmarks: gold once found, faint ? before
  for (const lm of LANDMARKS) {
    const x = mx + lm.x * sx, y = my + lm.y * sy;
    if (g.discovered.has(lm.id)) {
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath(); ctx.arc(x, y, mini ? 3.4 : 5.5, 0, 7); ctx.fill();
      ctx.strokeStyle = '#7a5200'; ctx.lineWidth = 1.4; ctx.stroke();
      if (!mini) { // pulsing ring: discovered landmarks are fast-travel points
        ctx.strokeStyle = `rgba(255,210,62,${0.55 + 0.35 * Math.sin(g.time * 3)})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(x, y, 11 + Math.sin(g.time * 3) * 2, 0, 7); ctx.stroke();
      }
      if (!mini) {
        ctx.fillStyle = '#ffffff'; ctx.font = '700 13px system-ui'; ctx.textAlign = 'left';
        ctx.fillText(lm.name, x + 9, y + 4);
      }
    } else if (!mini) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.font = '800 15px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('?', x, y + 5);
    }
  }
  // route + objective
  const from = g.sailing ? g.boat : g.player;
  if (g.routeTarget) {
    ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = mini ? 2.4 : 3.6; ctx.setLineDash([7, 5]);
    ctx.beginPath(); ctx.moveTo(mx + from.x * sx, my + from.y * sy);
    ctx.lineTo(mx + g.routeTarget[0] * sx, my + g.routeTarget[1] * sy); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#ffd23e'; ctx.font = `${mini ? 15 : 22}px system-ui`; ctx.textAlign = 'center';
    ctx.fillText('◆', mx + g.routeTarget[0] * sx, my + g.routeTarget[1] * sy + 6);
  }
  if (!mini) {
    // villagers, the pony, and wisp haunts live on the full map too
    for (const v of g.villagers) {
      ctx.fillStyle = v.colour;
      ctx.beginPath(); ctx.arc(mx + v.x * sx, my + v.y * sy, 4.2, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(8,28,42,0.8)'; ctx.lineWidth = 1.2; ctx.stroke();
    }
    for (const wisp of g.wisps) if (wisp.alive) {
      ctx.fillStyle = 'rgba(140,240,255,0.85)'; ctx.font = '13px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('✦', mx + wisp.x * sx, my + wisp.y * sy + 4);
    }
    ctx.font = '17px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('🐴', mx + g.pony.x * sx, my + g.pony.y * sy + 6);
  }
  // boat + player arrows
  ctx.fillStyle = '#ffffff'; ctx.font = `${mini ? 13 : 19}px system-ui`; ctx.textAlign = 'center';
  ctx.fillText('⛵', mx + g.boat.x * sx, my + g.boat.y * sy + 5);
  ctx.fillStyle = '#ff5c39';
  ctx.beginPath(); ctx.arc(mx + g.player.x * sx, my + g.player.y * sy, mini ? 4.6 : 7, 0, 7); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,217,138,0.6)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect(mx, my, mw, mh, 8); ctx.stroke();
}

// Shared by the map drawing and main.js fast-travel clicks, so they never drift.
export function fullMapRect(W, H) {
  const mw = Math.min(W - 180, 880), mh = mw * (WORLD_H / WORLD_W);
  return { mx: (W - mw) / 2, my: (H - mh) / 2 - 16, mw, mh };
}

function drawFullMap(ctx, g, W, H) {
  ctx.fillStyle = 'rgba(4,18,30,0.82)'; ctx.fillRect(0, 0, W, H);
  const { mx, my, mw, mh } = fullMapRect(W, H);
  plate(ctx, mx - 18, my - 58, mw + 36, mh + 108, 18);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e'; ctx.font = '900 30px system-ui';
  ctx.fillText('🗺️ THE DROWNED COAST', W / 2, my - 20);
  ctx.fillStyle = '#dff2ff'; ctx.font = '600 15px system-ui';
  ctx.fillStyle = '#ffe9a8'; ctx.font = '800 16px system-ui';
  ctx.fillText(`⚡ FAST-TRAVEL: click a gold landmark (${g.discovered.size}/16 found) · dashed line = route · tide ${g.tide >= 0 ? '+' : ''}${g.tide.toFixed(0)}m · M to close`, W / 2, my + mh + 34);
  drawMapCanvas(ctx, g, mx, my, mw, mh, false);
}

function drawTideGauge(ctx, g, W, H) {
  const gx = W - 104, gy = H - 300, gh = 232;
  plate(ctx, gx - 14, gy - 44, 92, gh + 92);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8fe3ff'; ctx.font = '800 13px system-ui';
  ctx.fillText('🌊 TIDE', gx + 24, gy - 22);
  ctx.fillStyle = '#ffffff'; ctx.font = '900 19px system-ui';
  ctx.fillText(`${g.tide >= 0 ? '+' : ''}${g.tide.toFixed(0)}m`, gx + 24, gy - 2);
  // gauge track
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(gx + 12, gy + 8, 24, gh, 10); ctx.fill();
  const frac = (g.tide - TIDE_MIN) / (TIDE_MAX - TIDE_MIN);
  const fillH = gh * frac;
  const grad = ctx.createLinearGradient(0, gy + 8 + gh - fillH, 0, gy + 8 + gh);
  grad.addColorStop(0, '#39c8e8'); grad.addColorStop(1, '#14608c');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.roundRect(gx + 12, gy + 8 + gh - fillH, 24, fillH, 10); ctx.fill();
  // markers: road surfaces, reef crossing
  for (const [v, label] of [[1, 'road'], [12, 'reef']]) {
    const y = gy + 8 + gh - gh * ((v - TIDE_MIN) / (TIDE_MAX - TIDE_MIN));
    ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(gx + 6, y); ctx.lineTo(gx + 42, y); ctx.stroke();
    ctx.fillStyle = '#ffe9a8'; ctx.font = '700 10.5px system-ui'; ctx.textAlign = 'left';
    ctx.fillText(label, gx + 44, y + 3);
  }
  ctx.textAlign = 'center'; ctx.fillStyle = '#dff2ff'; ctx.font = '700 12.5px system-ui';
  ctx.fillText('E ▲ raise', gx + 24, gy + gh + 30);
  ctx.fillText('Q ▼ lower', gx + 24, gy + gh + 47);
}

function drawDialogue(ctx, g, W, H) {
  const w = Math.min(760, W - 80), x = (W - w) / 2, y = H - 196;
  plate(ctx, x, y, w, 118, 16);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23e'; ctx.font = '800 15px system-ui';
  ctx.fillText(g.dialogue.name, x + 24, y + 32);
  ctx.fillStyle = '#ffffff'; ctx.font = '600 18px system-ui';
  wrapText(ctx, g.dialogue.line, x + 24, y + 62, w - 48, 24);
  ctx.fillStyle = '#8fe3ff'; ctx.font = '700 13.5px system-ui';
  ctx.fillText(g.dialogue.hint || 'T / click — continue', x + 24, y + 102);
}

function drawWin(ctx, g, W, H) {
  ctx.fillStyle = 'rgba(4,18,30,0.55)'; ctx.fillRect(0, 0, W, H);
  const w = 640, x = (W - w) / 2, y = H / 2 - 170;
  plate(ctx, x, y, w, 340, 20);
  ctx.textAlign = 'center';
  ctx.font = '54px system-ui'; ctx.fillText('🔔', W / 2, y + 78);
  ctx.fillStyle = '#ffd23e'; ctx.font = '900 40px system-ui';
  ctx.fillText('THE BELL HAS RUNG!', W / 2, y + 132);
  ctx.fillStyle = '#ffffff'; ctx.font = '600 18px system-ui';
  ctx.fillText('The drowning years are over. The coast is yours.', W / 2, y + 166);
  ctx.fillStyle = '#ffe9a8'; ctx.font = '700 17px system-ui';
  ctx.fillText(`Quests 7/7 · Errands ${g.errandsDone.size}/8 · Landmarks ${g.discovered.size}/16 · Pearls ${g.pearls}/30 · Shards ${g.shards}`, W / 2, y + 204);
  ctx.fillText(`Time ${Math.floor(g.elapsed / 60)}:${String(Math.floor(g.elapsed % 60)).padStart(2, '0')} · Regions visited ${g.regionsSeen.size}/6`, W / 2, y + 232);
  ctx.fillStyle = '#8fe3ff'; ctx.font = '700 15px system-ui';
  ctx.fillText('Press Enter to keep exploring in free roam', W / 2, y + 282);
}
