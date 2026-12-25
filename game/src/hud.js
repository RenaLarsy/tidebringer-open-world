// hud.js — everything the player reads at a glance, drawn over the world:
// title block with the quantified scope, quest + errand tracker with
// progress dots, hearts/pearls/shards chips, compass strip, minimap,
// tide gauge, full fast-travel map, dialogue, toasts and the win panel.
// Big type on dark glass plates, so it stays readable shrunk to a thumbnail.

import {
  WORLD_W, WORLD_H, REGIONS, LANDMARKS, SUNKEN_ROAD, heightAt,
  TIDE_MIN, TIDE_MAX, regionAt,
} from './world.js';
import { clockLabel } from './render.js';

export const WEATHER_LABEL = {
  calm: '🌤️ Calm sea',
  breeze: '🍃 Sea breeze · sail faster',
  rain: '🌧️ Rain',
  fog: '🌫️ Sea fog',
};

const INK = '#dff2ff';        // primary pale text
const GOLD = '#ffd23e';       // accents, route, rewards
const CREAM = '#ffe9a8';      // secondary warm text
const SKY = '#8fe3ff';        // labels and hints

// A dark glass plate with a thin gold rim — the HUD's one container style.
function plate(ctx, x, y, w, h, r = 12) {
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, 'rgba(10,34,50,0.82)');
  grad.addColorStop(1, 'rgba(6,24,38,0.82)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'; // top edge highlight
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + r, y + 1);
  ctx.lineTo(x + w - r, y + 1);
  ctx.stroke();
}

// A small pill badge with centred text; returns its width for chaining.
function badge(ctx, x, y, text, bg, fg, font = '800 13px system-ui') {
  ctx.font = font;
  const w = ctx.measureText(text).width + 20;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x, y, w, 24, 12);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = 'left';
  ctx.fillText(text, x + 10, y + 16.5);
  return w;
}

// Row of progress dots, right-aligned to x: filled = done, ring = current.
function progressDots(ctx, x, y, total, done, current) {
  for (let i = 0; i < total; i++) {
    const cx = x - (total - 1 - i) * 15;
    if (i < done) {
      ctx.fillStyle = GOLD;
      ctx.beginPath(); ctx.arc(cx, y, 5, 0, Math.PI * 2); ctx.fill();
    } else if (i === current) {
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(cx, y, 5.5, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = GOLD;
      ctx.beginPath(); ctx.arc(cx, y, 2.2, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(190,220,240,0.35)';
      ctx.beginPath(); ctx.arc(cx, y, 4, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function wrapText(ctx, text, x, y, maxW, lineH) {
  const words = String(text).split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    if (line && ctx.measureText(line + word).width > maxW) {
      ctx.fillText(line.trim(), x, yy);
      line = '';
      yy += lineH;
    }
    line += word + ' ';
  }
  if (line.trim()) ctx.fillText(line.trim(), x, yy);
  return yy;
}

export function drawHud(ctx, g, W, H) {
  drawTitleBlock(ctx);
  drawTracker(ctx, g);
  drawStatusChips(ctx, g);
  drawCompass(ctx, g, W);
  drawMinimap(ctx, g, W, H);
  drawTideGauge(ctx, g, W, H);
  drawControlsHint(ctx, H);
  drawStormWarning(ctx, g, W);
  drawBanner(ctx, g, W, H);
  drawToast(ctx, g, W, H);
  if (g.dialogue) drawDialogue(ctx, g, W, H);
  if (g.mapOpen) drawFullMap(ctx, g, W, H);
  if (g.won && g.showWin) drawWinPanel(ctx, g, W, H);
}

// Top-left: the game's name and its honest, quantified scope.
function drawTitleBlock(ctx) {
  plate(ctx, 14, 14, 392, 94);
  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD;
  ctx.font = '900 31px system-ui';
  ctx.fillText('🌊 TIDEBRINGER', 28, 50);
  ctx.fillStyle = INK;
  ctx.font = '700 14.5px system-ui';
  ctx.fillText('Raise & lower the sea · 6 regions · 16 landmarks', 28, 73);
  ctx.fillText('15 tasks · 14 people · 30 pearls · boat + pony', 28, 93);
}

// Below the title: current quest (with 7 progress dots and route distance)
// and the villager-errand line (with its own 8-dot progress).
function drawTracker(ctx, g) {
  plate(ctx, 14, 116, 392, 134);
  const from = g.sailing ? g.boat : g.player;
  const dist = g.routeTarget
    ? Math.round(Math.hypot(g.routeTarget[0] - from.x, g.routeTarget[1] - from.y))
    : null;
  ctx.textAlign = 'left';
  ctx.fillStyle = SKY;
  ctx.font = '800 13px system-ui';
  ctx.fillText(
    g.won
      ? '★ FREE ROAM — THE BELL HAS RUNG'
      : `QUEST ${Math.min(g.questIndex + 1, 7)} / 7${dist !== null ? ` · ◆ route ${dist}m` : ''}`,
    28, 139);
  progressDots(ctx, 390, 134, 7, g.won ? 7 : g.questIndex, g.won ? -1 : g.questIndex);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 19px system-ui';
  ctx.fillText(g.won ? 'Explore the coast you saved' : (g.quest ? g.quest.title : '—'), 28, 164);
  ctx.fillStyle = CREAM;
  ctx.font = '600 14px system-ui';
  wrapText(ctx,
    g.won
      ? 'All 7 quests complete. Find the last pearls & landmarks!'
      : g.objectiveText,
    28, 186, 362, 18);
  // errand strip along the bottom of the tracker plate
  ctx.fillStyle = 'rgba(255,217,138,0.25)';
  ctx.fillRect(28, 212, 364, 1.4);
  ctx.fillStyle = g.errand ? '#a8e6ff' : 'rgba(190,220,240,0.78)';
  ctx.font = '700 13.5px system-ui';
  ctx.fillText(
    g.errand
      ? `✉️ ${g.errand.title}${g.errandReady ? ' — done! Talk to them (T)' : ''}`
      : '✉️ Villager errands — talk to people (T)',
    28, 232);
  progressDots(ctx, 390, 227, 8, g.errandsDone.size, g.errand ? g.errandsDone.size : -1);
  ctx.fillStyle = 'rgba(190,220,240,0.78)';
  ctx.font = '700 12px system-ui';
  ctx.fillText(`${g.errandsDone.size}/8`, 372, 246);
}

// Top-centre chips: hearts, pearls, shards, landmarks; place/clock/weather
// and the stamina bar underneath.
function drawStatusChips(ctx, g) {
  plate(ctx, 418, 14, 478, 68);
  ctx.textAlign = 'left';
  ctx.font = '20px system-ui';
  let hearts = '';
  for (let i = 0; i < 5; i++) hearts += i < Math.ceil(g.hp / 20) ? '❤️' : '🖤';
  ctx.fillText(hearts, 432, 42);
  let bx = 560;
  bx += badge(ctx, bx, 20, `⚪ ${g.pearls}/30`, 'rgba(255,240,200,0.16)', INK) + 8;
  bx += badge(ctx, bx, 20, `🔷 ${g.shards} shards`, 'rgba(140,220,255,0.16)', INK) + 8;
  badge(ctx, bx, 20, `📍 ${g.discovered.size}/16`, 'rgba(255,210,62,0.18)', CREAM);
  const place = regionAt(g.sailing ? g.boat.x : g.player.x,
    g.sailing ? g.boat.y : g.player.y);
  const weather = g.storm > 0 ? '⛈️ Storm' : WEATHER_LABEL[g.weather];
  const mode = g.sailing ? ' · ⛵ sailing' : g.riding ? ' · 🐴 riding Saltmane' : '';
  ctx.fillStyle = CREAM;
  ctx.font = '700 14px system-ui';
  ctx.fillText(`🗺️ ${place} · ${clockLabel(g.dayPhase)} · ${weather}${mode}`, 432, 68);
  // stamina bar tucked under the hearts, green while healthy, amber spent
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  ctx.beginPath(); ctx.roundRect(432, 49, 118, 6, 3); ctx.fill();
  ctx.fillStyle = g.stamina > 30 ? '#8fe388' : '#ffb35c';
  ctx.beginPath();
  ctx.roundRect(432, 49, 118 * Math.max(0, Math.min(1, g.stamina / 100)), 6, 3);
  ctx.fill();
}

function drawControlsHint(ctx, H) {
  plate(ctx, 14, H - 58, 664, 44);
  ctx.fillStyle = INK;
  ctx.font = '600 14px system-ui';
  ctx.textAlign = 'left';
  ctx.fillText('WASD move · Shift sprint · Q/E lower/raise tide · F boat · H pony · T talk', 28, H - 37);
  ctx.fillText('M map (click gold landmark = fast-travel) · Click route · J lantern lash vs wisps', 28, H - 18);
}

function drawStormWarning(ctx, g, W) {
  if (g.storm > 0) {
    plate(ctx, W / 2 - 230, 92, 460, 40);
    ctx.fillStyle = '#ffb08a';
    ctx.font = '800 17px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(`⛈️ STORM! Get off the water — ${Math.ceil(g.storm)}s`, W / 2, 118);
  } else if (g.stormIn < 20 && !g.shot) {
    plate(ctx, W / 2 - 170, 92, 340, 36);
    ctx.fillStyle = CREAM;
    ctx.font = '700 15px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(`🔔 Storm bell in ${Math.ceil(g.stormIn)}s`, W / 2, 115);
  }
}

// Big centred region / event banner that fades after a few seconds.
function drawBanner(ctx, g, W, H) {
  if (!g.banner || g.time - g.bannerAt >= 3.2) return;
  const age = g.time - g.bannerAt;
  const alpha = Math.min(1, age / 0.25, (3.2 - age) / 0.8);
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);
  const y = H * 0.185;
  plate(ctx, W / 2 - 256, y, 512, 78, 16);
  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD;
  ctx.font = '900 36px system-ui';
  ctx.fillText(g.banner.toUpperCase(), W / 2, y + 40);
  ctx.fillStyle = INK;
  ctx.font = '600 15px system-ui';
  ctx.fillText(g.bannerSub || '', W / 2, y + 64);
  ctx.restore();
}

// Transient message pill above the controls hint.
function drawToast(ctx, g, W, H) {
  if (!g.toast || g.time - g.toastAt >= 3.6) return;
  const age = g.time - g.toastAt;
  ctx.save();
  ctx.globalAlpha = Math.min(1, age / 0.15, (3.6 - age) / 0.6);
  ctx.font = '800 17px system-ui';
  const w = ctx.measureText(g.toast).width + 48;
  plate(ctx, W / 2 - w / 2, H - 120, w, 42, 21);
  ctx.fillStyle = CREAM;
  ctx.textAlign = 'center';
  ctx.fillText(g.toast, W / 2, H - 93);
  ctx.restore();
}

// Compass strip (top-right): cardinal points slide with your heading, a
// gold caret marks straight ahead, and a ◆ shows the objective bearing.
function drawCompass(ctx, g, W) {
  const cx = W - 150;
  const cy = 44;
  plate(ctx, cx - 132, 14, 264, 44);
  ctx.textAlign = 'center';
  const points = [
    ['N', 0], ['NE', 45], ['E', 90], ['SE', 135],
    ['S', 180], ['SW', 225], ['W', 270], ['NW', 315],
  ];
  for (const [label, deg] of points) {
    const rel = ((deg - g.heading + 540) % 360) - 180;
    if (Math.abs(rel) > 70) continue;
    const x = cx + rel * 1.9;
    const fade = 1 - Math.abs(rel) / 95;
    ctx.globalAlpha = Math.max(0.35, fade);
    ctx.fillStyle = label === 'N' ? '#ff8a6b' : INK;
    ctx.font = label.length === 1 ? '900 19px system-ui' : '700 13px system-ui';
    ctx.fillText(label, x, cy + 2);
    ctx.fillRect(x - 1, cy + 6, 2, 6);
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = GOLD; // ahead caret
  ctx.beginPath();
  ctx.moveTo(cx - 7, 20); ctx.lineTo(cx + 7, 20); ctx.lineTo(cx, 30);
  ctx.closePath();
  ctx.fill();
  if (g.routeTarget) {
    const from = g.sailing ? g.boat : g.player;
    const bearing = (Math.atan2(g.routeTarget[0] - from.x,
      -(g.routeTarget[1] - from.y)) * 180 / Math.PI + 360) % 360;
    let rel = ((bearing - g.heading + 540) % 360) - 180;
    rel = Math.max(-72, Math.min(72, rel));
    ctx.fillStyle = GOLD;
    ctx.font = '15px system-ui';
    ctx.fillText('◆', cx + rel * 1.9, 54);
  }
}

export function drawMinimap(ctx, g, W, H) {
  const mw = 252;
  const mh = 189;
  const mx = W - mw - 16;
  const my = 68;
  plate(ctx, mx - 6, my - 6, mw + 12, mh + 34);
  drawMapCanvas(ctx, g, mx, my, mw, mh, true);
  ctx.fillStyle = SKY;
  ctx.font = '800 12.5px system-ui';
  ctx.textAlign = 'left';
  ctx.fillText('🗺️ DROWNED COAST · M map', mx, my + mh + 20);
  ctx.fillStyle = CREAM;
  ctx.textAlign = 'right';
  ctx.fillText(`tide ${g.tide >= 0 ? '+' : ''}${g.tide.toFixed(0)}m`, mx + mw, my + mh + 20);
}

// One map painter for both the minimap and the full map. Land is sampled
// from the same heightfield the world uses, flooded at the current tide,
// so the map always matches the coast you are standing on.
function drawMapCanvas(ctx, g, mx, my, mw, mh, mini) {
  const sx = mw / WORLD_W;
  const sy = mh / WORLD_H;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(mx, my, mw, mh, 8);
  ctx.clip();
  const seaGrad = ctx.createLinearGradient(mx, my, mx, my + mh);
  seaGrad.addColorStop(0, '#1a7fae');
  seaGrad.addColorStop(1, '#0f557f');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(mx, my, mw, mh);

  const cell = mini ? 60 : 40;
  for (let y = 0; y < WORLD_H; y += cell) {
    for (let x = 0; x < WORLD_W; x += cell) {
      const h = heightAt(x + cell / 2, y + cell / 2);
      if (h < g.tide) continue;
      ctx.fillStyle = h < g.tide + 2.2 ? '#f2dd9e'
        : h < 12 ? '#7ec850'
        : h < 24 ? '#4c9a44'
        : h < 46 ? '#8a7a63'
        : '#eef4f8';
      ctx.fillRect(mx + x * sx, my + y * sy, cell * sx + 1, cell * sy + 1);
    }
  }

  // the Sunken Road, bright when surfaced, ghosted when drowned
  ctx.strokeStyle = g.tide <= 1 ? '#fff3c4' : 'rgba(255,243,196,0.42)';
  ctx.lineWidth = mini ? 2 : 3.4;
  ctx.setLineDash([5, 4]);
  ctx.lineCap = 'round';
  ctx.beginPath();
  SUNKEN_ROAD.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(mx + x * sx, my + y * sy);
    else ctx.lineTo(mx + x * sx, my + y * sy);
  });
  ctx.stroke();
  ctx.setLineDash([]);

  if (!mini) {
    ctx.font = '800 17px system-ui';
    ctx.textAlign = 'center';
    // per-region label offsets keep region names clear of landmark plates
    const labelShift = {
      Brinemarket: -92, Gullmarsh: 40, 'The Sunken Crown': -94,
      Emberpeak: -58, Pinewatch: -58, 'Windmill Downs': -58,
    };
    for (const region of REGIONS) {
      const w = ctx.measureText(region.name).width + 18;
      const ly = my + region.y * sy + (labelShift[region.name] ?? -58);
      ctx.fillStyle = 'rgba(8,28,42,0.78)';
      ctx.beginPath();
      ctx.roundRect(mx + region.x * sx - w / 2, ly, w, 26, 8);
      ctx.fill();
      ctx.fillStyle = region.tint;
      ctx.fillText(region.name, mx + region.x * sx, ly + 18);
    }
  }

  // landmarks: pulsing gold once discovered (fast-travel points), ? before
  for (const lm of LANDMARKS) {
    const x = mx + lm.x * sx;
    const y = my + lm.y * sy;
    if (g.discovered.has(lm.id)) {
      if (!mini) {
        ctx.strokeStyle = `rgba(255,210,62,${0.5 + 0.35 * Math.sin(g.time * 3)})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(x, y, 11 + Math.sin(g.time * 3) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = GOLD;
      ctx.beginPath(); ctx.arc(x, y, mini ? 3.4 : 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a5200';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      if (!mini) {
        ctx.font = '700 13px system-ui';
        ctx.textAlign = 'left';
        const labelW = ctx.measureText(lm.name).width;
        ctx.fillStyle = 'rgba(8,28,42,0.66)';
        ctx.beginPath();
        ctx.roundRect(x + 8, y - 10, labelW + 10, 19, 6);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(lm.name, x + 13, y + 4);
      }
    } else if (!mini) {
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.font = '800 15px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('?', x, y + 5);
    }
  }

  // route line + objective diamond
  const from = g.sailing ? g.boat : g.player;
  if (g.routeTarget) {
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = mini ? 2.4 : 3.6;
    ctx.setLineDash([7, 5]);
    ctx.lineDashOffset = -g.time * 22;
    ctx.beginPath();
    ctx.moveTo(mx + from.x * sx, my + from.y * sy);
    ctx.lineTo(mx + g.routeTarget[0] * sx, my + g.routeTarget[1] * sy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = GOLD;
    ctx.font = `${mini ? 15 : 22}px system-ui`;
    ctx.textAlign = 'center';
    ctx.fillText('◆', mx + g.routeTarget[0] * sx, my + g.routeTarget[1] * sy + 6);
  }

  if (!mini) {
    // the living coast on the full map: villagers, wisp haunts, the pony
    for (const villager of g.villagers) {
      ctx.fillStyle = villager.colour;
      ctx.beginPath();
      ctx.arc(mx + villager.x * sx, my + villager.y * sy, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(8,28,42,0.85)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(150,242,255,0.9)';
    ctx.font = '13px system-ui';
    ctx.textAlign = 'center';
    for (const wisp of g.wisps) {
      if (wisp.alive) ctx.fillText('✦', mx + wisp.x * sx, my + wisp.y * sy + 4);
    }
    ctx.font = '17px system-ui';
    ctx.fillText('🐴', mx + g.pony.x * sx, my + g.pony.y * sy + 6);
  }

  ctx.font = `${mini ? 13 : 19}px system-ui`;
  ctx.textAlign = 'center';
  ctx.fillText('⛵', mx + g.boat.x * sx, my + g.boat.y * sy + 5);
  // player marker with a soft pulse ring
  const px = mx + g.player.x * sx;
  const py = my + g.player.y * sy;
  ctx.strokeStyle = `rgba(255,92,57,${0.45 + 0.3 * Math.sin(g.time * 4)})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px, py, (mini ? 8 : 12) + Math.sin(g.time * 4) * 1.6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ff5c39';
  ctx.beginPath(); ctx.arc(px, py, mini ? 4.6 : 7, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,217,138,0.6)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(mx, my, mw, mh, 8);
  ctx.stroke();
}

// Shared by the full-map drawing and main.js fast-travel clicks, so the
// click target and the painted landmark can never drift apart.
export function fullMapRect(W, H) {
  const mw = Math.min(W - 180, 880);
  const mh = mw * (WORLD_H / WORLD_W);
  return { mx: (W - mw) / 2, my: (H - mh) / 2 - 16, mw, mh };
}

function drawFullMap(ctx, g, W, H) {
  ctx.fillStyle = 'rgba(4,18,30,0.84)';
  ctx.fillRect(0, 0, W, H);
  const { mx, my, mw, mh } = fullMapRect(W, H);
  plate(ctx, mx - 18, my - 58, mw + 36, mh + 116, 18);
  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD;
  ctx.font = '900 30px system-ui';
  ctx.fillText('🗺️ THE DROWNED COAST', W / 2, my - 20);
  drawMapCanvas(ctx, g, mx, my, mw, mh, false);
  ctx.fillStyle = CREAM;
  ctx.font = '800 16px system-ui';
  ctx.fillText(
    `⚡ FAST-TRAVEL: click a gold landmark (${g.discovered.size}/16 found) · dashed line = route · tide ${g.tide >= 0 ? '+' : ''}${g.tide.toFixed(0)}m · M to close`,
    W / 2, my + mh + 34);
  // legend row: what every mark on the map means
  ctx.font = '700 13.5px system-ui';
  ctx.fillStyle = INK;
  ctx.fillText(
    '● gold = discovered / fast-travel   ? = undiscovered   ◆ = objective   ✦ = tide-wisp   🐴 Saltmane   ⛵ boat   ● you',
    W / 2, my + mh + 56);
}

// Vertical tide gauge (bottom-right): the sea in a tube, with the two
// levels that matter marked — the road surfacing and the reef crossing.
function drawTideGauge(ctx, g, W, H) {
  const gx = W - 104;
  const gy = H - 300;
  const gh = 232;
  plate(ctx, gx - 14, gy - 44, 92, gh + 92);
  ctx.textAlign = 'center';
  ctx.fillStyle = SKY;
  ctx.font = '800 13px system-ui';
  ctx.fillText('🌊 TIDE', gx + 24, gy - 22);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 19px system-ui';
  ctx.fillText(`${g.tide >= 0 ? '+' : ''}${g.tide.toFixed(0)}m`, gx + 24, gy - 2);

  const trackX = gx + 12;
  const trackY = gy + 8;
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(trackX, trackY, 24, gh, 10); ctx.fill();
  const frac = (g.tide - TIDE_MIN) / (TIDE_MAX - TIDE_MIN);
  const fillH = Math.max(6, gh * frac);
  const grad = ctx.createLinearGradient(0, trackY + gh - fillH, 0, trackY + gh);
  grad.addColorStop(0, '#4fd4f0');
  grad.addColorStop(0.5, '#1d8fc0');
  grad.addColorStop(1, '#14608c');
  ctx.save();
  ctx.beginPath(); ctx.roundRect(trackX, trackY, 24, gh, 10); ctx.clip();
  ctx.fillStyle = grad;
  ctx.fillRect(trackX, trackY + gh - fillH, 24, fillH);
  // animated surface wave on top of the fill
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  const surfY = trackY + gh - fillH;
  ctx.moveTo(trackX, surfY + 3);
  for (let i = 0; i <= 4; i++) {
    ctx.quadraticCurveTo(
      trackX + i * 6 + 3, surfY - 2 + Math.sin(g.time * 4 + i * 1.6) * 1.6,
      trackX + (i + 1) * 6, surfY + 3);
  }
  ctx.lineTo(trackX + 24, surfY + 7);
  ctx.lineTo(trackX, surfY + 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(trackX, trackY, 24, gh, 10); ctx.stroke();

  // threshold markers: road surfaces at +1, reef crossing needs +12
  for (const [value, label] of [[1, 'road'], [12, 'reef']]) {
    const y = trackY + gh - gh * ((value - TIDE_MIN) / (TIDE_MAX - TIDE_MIN));
    const reached = label === 'road' ? g.tide <= 1 : g.tide >= 12;
    ctx.strokeStyle = reached ? '#8fe388' : GOLD;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(gx + 6, y);
    ctx.lineTo(gx + 42, y);
    ctx.stroke();
    ctx.fillStyle = reached ? '#b8f0ae' : CREAM;
    ctx.font = '700 10.5px system-ui';
    ctx.textAlign = 'left';
    ctx.fillText(label, gx + 45, y + 3.5);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = '700 12.5px system-ui';
  ctx.fillText('E ▲ raise', gx + 24, gy + gh + 30);
  ctx.fillText('Q ▼ lower', gx + 24, gy + gh + 47);
}

// Dialogue plate with a portrait medallion carrying the speaker's initial.
function drawDialogue(ctx, g, W, H) {
  const w = Math.min(760, W - 80);
  const x = (W - w) / 2;
  const y = H - 196;
  plate(ctx, x, y, w, 118, 16);
  // portrait medallion
  const medX = x + 46;
  const medY = y + 52;
  const medGrad = ctx.createRadialGradient(medX - 8, medY - 10, 4, medX, medY, 30);
  medGrad.addColorStop(0, '#2e7d9e');
  medGrad.addColorStop(1, '#123a52');
  ctx.fillStyle = medGrad;
  ctx.beginPath(); ctx.arc(medX, medY, 29, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = CREAM;
  ctx.font = '900 26px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText((g.dialogue.name || '?').charAt(0), medX, medY + 9);
  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD;
  ctx.font = '800 15px system-ui';
  ctx.fillText(g.dialogue.name, x + 92, y + 32);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 18px system-ui';
  wrapText(ctx, g.dialogue.line, x + 92, y + 62, w - 116, 24);
  ctx.fillStyle = SKY;
  ctx.font = '700 13.5px system-ui';
  ctx.fillText(g.dialogue.hint || 'T / click — continue', x + 92, y + 102);
}

// Victory panel once the Great Tide Bell has rung.
function drawWinPanel(ctx, g, W, H) {
  ctx.fillStyle = 'rgba(4,18,30,0.58)';
  ctx.fillRect(0, 0, W, H);
  const w = 640;
  const x = (W - w) / 2;
  const y = H / 2 - 170;
  plate(ctx, x, y, w, 340, 20);
  ctx.textAlign = 'center';
  // confetti motes drifting behind the bell
  for (let i = 0; i < 26; i++) {
    const mxp = x + 30 + ((i * 97) % (w - 60));
    const myp = y + 24 + ((i * 61 + g.time * 26) % 290);
    ctx.fillStyle = ['#ffd23e', '#8fe3ff', '#ff8fb2', '#8fe388'][i % 4];
    ctx.globalAlpha = 0.75;
    ctx.beginPath(); ctx.arc(mxp, myp, 3, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.font = '54px system-ui';
  ctx.fillText('🔔', W / 2, y + 78);
  ctx.fillStyle = GOLD;
  ctx.font = '900 40px system-ui';
  ctx.fillText('THE BELL HAS RUNG!', W / 2, y + 132);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 18px system-ui';
  ctx.fillText('The drowning years are over. The coast is yours.', W / 2, y + 166);
  ctx.fillStyle = CREAM;
  ctx.font = '700 17px system-ui';
  ctx.fillText(
    `Quests 7/7 · Errands ${g.errandsDone.size}/8 · Landmarks ${g.discovered.size}/16 · Pearls ${g.pearls}/30 · Shards ${g.shards}`,
    W / 2, y + 204);
  const minutes = Math.floor(g.elapsed / 60);
  const seconds = String(Math.floor(g.elapsed % 60)).padStart(2, '0');
  ctx.fillText(
    `Time ${minutes}:${seconds} · Regions visited ${g.regionsSeen.size}/6`,
    W / 2, y + 232);
  // completion bar across everything countable
  const doneFrac = (7 + g.errandsDone.size + g.discovered.size + g.pearls)
    / (7 + 8 + 16 + 30);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.roundRect(W / 2 - 220, y + 248, 440, 10, 5); ctx.fill();
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.roundRect(W / 2 - 220, y + 248, 440 * doneFrac, 10, 5); ctx.fill();
  ctx.fillStyle = SKY;
  ctx.font = '700 15px system-ui';
  ctx.fillText('Press Enter to keep exploring in free roam', W / 2, y + 292);
}
