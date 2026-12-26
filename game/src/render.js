// AURORA POST — canvas renderer: 9 district terrains, paths & route line,
// landmarks, folk, sled/iceboat/balloon, companion owl, wolves, Aurora Warden,
// day/night aurora ribbons, weather, HUD, minimap, full map, quest log, title/win.
import { BADGES, DISTRICTS, LANDMARKS, QUESTS, STATIONS, TAGLINE, TITLE, UPGRADES, WORLD_H, WORLD_W, districtAt } from './config.js';
import { PATHS, activeQuest, isIce, questsDone, questTarget, rankTitle } from './world.js';
import { clamp, dist } from './random.js';

const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let camX = 2400, camY = 1900, scale = 1;
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize); resize();

  const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
  function panel(x, y, w, h, fill = 'rgba(16,26,44,0.88)') {
    ctx.fillStyle = 'rgba(0,0,0,0.28)'; rr(x + 3, y + 5, w, h, 14); ctx.fill();
    ctx.fillStyle = fill; rr(x, y, w, h, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(255,215,106,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
  }
  function text(str, x, y, size = 16, color = '#f4f7ff', align = 'left', weight = 600) {
    ctx.font = `${weight} ${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(8,14,28,0.55)'; ctx.fillText(str, x + 1.5, y + 1.5);
    ctx.fillStyle = color; ctx.fillText(str, x, y);
  }
  function wrap(str, x, y, maxW, size = 15, color = '#e8eefc', lh = 20) {
    ctx.font = `600 ${size}px ${FONT}`;
    const words = str.split(' '); let line = '', yy = y;
    for (const word of words) {
      if (ctx.measureText(`${line} ${word}`).width > maxW && line) { text(line, x, yy, size, color); line = word; yy += lh; }
      else line = line ? `${line} ${word}` : word;
    }
    if (line) text(line, x, yy, size, color);
    return yy + lh;
  }
  function button(w, x, y, bw, bh, label, action, fill = '#c0392b') {
    ctx.fillStyle = fill; rr(x, y, bw, bh, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.4; ctx.stroke();
    text(label, x + bw / 2, y + bh / 2, 16, '#ffffff', 'center', 800);
    w.buttons.push({ x, y, w: bw, h: bh, action });
  }
  const nightAmount = (w) => {
    const h = w.clock / 60;
    if (h >= 21 || h < 4) return 1;
    if (h >= 18) return (h - 18) / 3;
    if (h < 7) return 1 - (h - 4) / 3;
    return 0;
  };

  // ---------- world drawing ----------
  function drawTerrain(w, vw, vh) {
    DISTRICTS.forEach((d, i) => {
      const x = (i % 3) * 1600, y = Math.floor(i / 3) * 1200;
      ctx.fillStyle = d.base; ctx.fillRect(x, y, 1600, 1200);
    });
    for (const p of w.patches) {
      if (p.x < camX - vw / 2 - 260 || p.x > camX + vw / 2 + 260 || p.y < camY - vh / 2 - 260 || p.y > camY + vh / 2 + 260) continue;
      ctx.fillStyle = p.tone > 0.5 ? DISTRICTS[p.district].deep : 'rgba(255,255,255,0.5)';
      ctx.globalAlpha = 0.34;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r, p.r * 0.55, p.tone * 3, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // Glassmere Lake ice + frozen sea + springs
    const iceGrad = ctx.createRadialGradient(2400, 600, 80, 2400, 600, 740);
    iceGrad.addColorStop(0, '#e8f6fc'); iceGrad.addColorStop(0.7, '#bfe2f2'); iceGrad.addColorStop(1, '#93c6e2');
    ctx.fillStyle = iceGrad;
    ctx.beginPath(); ctx.ellipse(2400, 600, 720, 440, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      const a = i * 2.399, r1 = 90 + (i % 5) * 95;
      ctx.beginPath();
      ctx.moveTo(2400 + Math.cos(a) * r1, 600 + Math.sin(a) * r1 * 0.6);
      ctx.lineTo(2400 + Math.cos(a + 0.5) * (r1 + 170), 600 + Math.sin(a + 0.5) * (r1 + 170) * 0.6);
      ctx.lineTo(2400 + Math.cos(a + 0.9) * (r1 + 300), 600 + Math.sin(a + 0.9) * (r1 + 300) * 0.6);
      ctx.stroke();
    }
    ctx.fillStyle = '#a9cfe4'; ctx.fillRect(0, 3400, WORLD_W, 200);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 26; i++) ctx.fillRect((i * 197) % WORLD_W, 3430 + (i * 53) % 140, 90, 5);
    // Mail roads
    ctx.lineCap = 'round';
    for (const [ax, ay, bx, by] of PATHS) {
      ctx.strokeStyle = 'rgba(196,164,116,0.85)'; ctx.lineWidth = 44;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,248,225,0.9)'; ctx.lineWidth = 30;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.strokeStyle = 'rgba(160,120,70,0.55)'; ctx.lineWidth = 3; ctx.setLineDash([16, 22]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
    }
    // Fishing holes
    for (const h of w.holes) {
      ctx.fillStyle = '#1d4e68'; ctx.beginPath(); ctx.ellipse(h.x, h.y, 30, 19, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.stroke();
      ctx.fillStyle = '#9be7ff'; ctx.beginPath(); ctx.ellipse(h.x - 7, h.y - 4, 11, 6, -0.4, 0, Math.PI * 2); ctx.fill();
    }
  }
  function shadow(x, y, rx, ry = rx * 0.36) {
    ctx.fillStyle = 'rgba(30,45,75,0.26)';
    ctx.beginPath(); ctx.ellipse(x + 7, y + 5, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  }
  function drawProp(w, p) {
    const s = p.s, night = nightAmount(w);
    ctx.save(); ctx.translate(p.x, p.y);
    if (p.kind === 'pine') {
      shadow(0, 0, 30 * s);
      ctx.fillStyle = '#6e4a2f'; ctx.fillRect(-4 * s, -16 * s, 8 * s, 20 * s);
      const greens = ['#1f4d3a', '#2e6b4f', '#3d8560'];
      greens.forEach((g, i) => {
        ctx.fillStyle = g; ctx.beginPath();
        const wdt = (46 - i * 11) * s, top = (-86 + i * 24) * s, bot = (-18 + i * 4) * s;
        ctx.moveTo(0, top); ctx.lineTo(-wdt / 2, bot); ctx.lineTo(wdt / 2, bot); ctx.closePath(); ctx.fill();
      });
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath(); ctx.moveTo(0, -88 * s); ctx.lineTo(-11 * s, -66 * s); ctx.lineTo(11 * s, -66 * s); ctx.closePath(); ctx.fill();
      if (p.seed > 72) { ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(12 * s, -42 * s, 4.5 * s, 0, Math.PI * 2); ctx.fill(); }
    } else if (p.kind === 'house') {
      shadow(0, 18 * s, 62 * s);
      ctx.fillStyle = ['#f3e2c7', '#e8d3b5', '#f7ecd9'][Math.floor(p.seed) % 3];
      ctx.fillRect(-46 * s, -34 * s, 92 * s, 62 * s);
      ctx.fillStyle = ['#a63d2f', '#7d4a2d', '#31597a'][Math.floor(p.seed * 2) % 3];
      ctx.beginPath(); ctx.moveTo(-56 * s, -32 * s); ctx.lineTo(0, -74 * s); ctx.lineTo(56 * s, -32 * s); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath(); ctx.moveTo(-56 * s, -32 * s); ctx.lineTo(0, -74 * s); ctx.lineTo(56 * s, -32 * s); ctx.lineTo(42 * s, -32 * s); ctx.lineTo(0, -62 * s); ctx.lineTo(-42 * s, -32 * s); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5d3a22'; ctx.fillRect(-10 * s, -6 * s, 20 * s, 34 * s);
      ctx.fillStyle = night > 0.25 ? '#ffd76a' : '#bfe2f2';
      ctx.fillRect(-34 * s, -20 * s, 16 * s, 16 * s); ctx.fillRect(19 * s, -20 * s, 16 * s, 16 * s);
      ctx.strokeStyle = '#5d3a22'; ctx.lineWidth = 2 * s;
      ctx.strokeRect(-34 * s, -20 * s, 16 * s, 16 * s); ctx.strokeRect(19 * s, -20 * s, 16 * s, 16 * s);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.ellipse(28 * s, -84 * s - (w.time * 9 + p.seed) % 22, 9 * s, 6 * s, 0, 0, Math.PI * 2); ctx.fill();
    } else if (p.kind === 'lamp') {
      shadow(0, 0, 14 * s);
      ctx.strokeStyle = '#33404f'; ctx.lineWidth = 5 * s;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -58 * s); ctx.stroke();
      ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(0, -64 * s, 9 * s, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8a6a1f'; ctx.lineWidth = 2.4 * s; ctx.stroke();
    } else if (p.kind === 'crystal') {
      const ready = w.time - p.taken > 25;
      shadow(0, 0, 26 * s);
      const cols = ready ? ['#8e5cc9', '#b388eb', '#d9b3ff'] : ['#9aa3b5', '#b8c0d0', '#d5dbe8'];
      cols.forEach((c, i) => {
        ctx.fillStyle = c; ctx.beginPath();
        const ox = (i - 1) * 17 * s, h = (58 - Math.abs(i - 1) * 16) * s;
        ctx.moveTo(ox - 12 * s, 0); ctx.lineTo(ox, -h); ctx.lineTo(ox + 12 * s, 0); ctx.closePath(); ctx.fill();
      });
      if (ready) { ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.beginPath(); ctx.arc(0, -52 * s, 3.4 * s, 0, Math.PI * 2); ctx.fill(); }
    } else if (p.kind === 'rock' || p.kind === 'cairn' || p.kind === 'icechunk') {
      shadow(0, 0, 28 * s);
      ctx.fillStyle = p.kind === 'icechunk' ? '#dff2fb' : '#8d99ad';
      ctx.beginPath();
      ctx.moveTo(-28 * s, 2 * s); ctx.lineTo(-14 * s, -26 * s); ctx.lineTo(10 * s, -34 * s); ctx.lineTo(28 * s, -8 * s); ctx.lineTo(22 * s, 4 * s); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.moveTo(-14 * s, -26 * s); ctx.lineTo(10 * s, -34 * s); ctx.lineTo(18 * s, -18 * s); ctx.lineTo(-4 * s, -14 * s); ctx.closePath(); ctx.fill();
      if (p.kind === 'cairn') { ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(0, -40 * s, 5 * s, 0, Math.PI * 2); ctx.fill(); }
    } else if (p.kind === 'spring') {
      ctx.fillStyle = '#7fd4c1'; ctx.beginPath(); ctx.ellipse(0, 0, 52 * s, 30 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#b8f0e2'; ctx.beginPath(); ctx.ellipse(-10 * s, -6 * s, 30 * s, 15 * s, -0.3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3.4 * s;
      for (let i = 0; i < 3; i++) {
        const rise = ((w.time * 16 + p.seed * 3 + i * 19) % 52);
        ctx.globalAlpha = 0.75 - rise / 80;
        ctx.beginPath(); ctx.arc((i - 1) * 18 * s, -12 * s - rise, 7 * s + rise * 0.12, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (p.kind === 'reindeer') {
      shadow(0, 8 * s, 34 * s);
      const bob = Math.sin(w.time * 1.4 + p.seed) * 2.4;
      ctx.fillStyle = '#8a6a4a';
      ctx.beginPath(); ctx.ellipse(0, -18 * s + bob, 30 * s, 17 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(30 * s, -32 * s + bob, 11 * s, 9 * s, 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#6e5236'; ctx.lineWidth = 4.4 * s; ctx.lineCap = 'round';
      [-18, -6, 12, 22].forEach((lx) => { ctx.beginPath(); ctx.moveTo(lx * s, -6 * s); ctx.lineTo(lx * s, 14 * s); ctx.stroke(); });
      ctx.strokeStyle = '#d9c7a3'; ctx.lineWidth = 3 * s;
      ctx.beginPath(); ctx.moveTo(32 * s, -40 * s + bob); ctx.lineTo(42 * s, -58 * s + bob);
      ctx.moveTo(38 * s, -50 * s + bob); ctx.lineTo(50 * s, -52 * s + bob); ctx.stroke();
      ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(39 * s, -29 * s + bob, 3.6 * s, 0, Math.PI * 2); ctx.fill();
    } else if (p.kind === 'grass' || p.kind === 'reed') {
      ctx.strokeStyle = p.kind === 'grass' ? '#b8a44e' : '#4e7a5a'; ctx.lineWidth = 3 * s; ctx.lineCap = 'round';
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath(); ctx.moveTo(i * 7 * s, 0);
        ctx.quadraticCurveTo(i * 9 * s, -20 * s, i * 13 * s + Math.sin(w.time + p.seed) * 3, -34 * s); ctx.stroke();
      }
    } else if (p.kind === 'fence') {
      ctx.strokeStyle = '#7d5a36'; ctx.lineWidth = 5 * s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-34 * s, -22 * s); ctx.lineTo(34 * s, -22 * s);
      ctx.moveTo(-34 * s, -10 * s); ctx.lineTo(34 * s, -10 * s); ctx.stroke();
      [-30, 0, 30].forEach((lx) => { ctx.beginPath(); ctx.moveTo(lx * s, 4 * s); ctx.lineTo(lx * s, -30 * s); ctx.stroke(); });
    } else if (p.kind === 'crate') {
      shadow(0, 0, 26 * s);
      ctx.fillStyle = '#a97c50'; ctx.fillRect(-24 * s, -34 * s, 48 * s, 36 * s);
      ctx.strokeStyle = '#6e4a2f'; ctx.lineWidth = 3.4 * s; ctx.strokeRect(-24 * s, -34 * s, 48 * s, 36 * s);
      ctx.beginPath(); ctx.moveTo(-24 * s, -34 * s); ctx.lineTo(24 * s, 2 * s); ctx.moveTo(24 * s, -34 * s); ctx.lineTo(-24 * s, 2 * s); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.fillRect(-24 * s, -40 * s, 48 * s, 8 * s);
    }
    ctx.restore();
  }
  function person(x, y, color, face, walk, label, isPlayer = false) {
    shadow(x, y, 19);
    const bob = Math.abs(Math.sin(walk)) * 3.4;
    ctx.save(); ctx.translate(x, y - bob); ctx.scale(face, 1);
    ctx.strokeStyle = '#33404f'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    const swing = Math.sin(walk) * 9;
    ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(-6 + swing * 0.5, 2); ctx.moveTo(0, -16); ctx.lineTo(6 - swing * 0.5, 2); ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(-13, -46, 26, 34, 9); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(-13, -20, 26, 5);
    ctx.strokeStyle = color; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(9, -40); ctx.lineTo(18, -24 + swing * 0.4); ctx.stroke();
    ctx.fillStyle = '#f2c79b'; ctx.beginPath(); ctx.arc(0, -56, 11.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = isPlayer ? '#ffd76a' : color;
    ctx.beginPath(); ctx.arc(0, -60, 12.5, Math.PI, Math.PI * 2); ctx.fill();
    ctx.fillRect(-13, -62, 26, 5);
    ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(0, -74, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#26303f'; ctx.beginPath(); ctx.arc(4.5, -56, 1.9, 0, Math.PI * 2); ctx.fill();
    if (isPlayer) {
      ctx.fillStyle = '#7d4a2d'; ctx.fillRect(-20, -42, 13, 20);
      ctx.fillStyle = '#fff7e0'; ctx.fillRect(-18, -46, 10, 7);
      ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(-8, -48); ctx.lineTo(-17, -34 - swing * 0.3); ctx.stroke();
      ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(20, -20 + swing * 0.4, 5.4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8a6a1f'; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.restore();
    if (label) {
      ctx.font = `700 13px ${FONT}`;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(14,24,42,0.72)'; rr(x - tw / 2 - 7, y - 96, tw + 14, 20, 9); ctx.fill();
      text(label, x, y - 86, 13, '#ffffff', 'center', 700);
    }
  }
  function drawVehicle(w, v) {
    const p = w.player, riding = p.vehicle === v.id;
    const x = v.x, y = v.y, face = riding ? p.face : 1;
    ctx.save(); ctx.translate(x, y); ctx.scale(face, 1);
    if (v.id === 'sled') {
      shadow(0, 16, 74);
      ctx.strokeStyle = '#5d3a22'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-58, 14); ctx.lineTo(58, 14); ctx.quadraticCurveTo(76, 12, 74, -2); ctx.stroke();
      ctx.fillStyle = '#a0522d'; ctx.beginPath(); ctx.roundRect(-52, -14, 92, 26, 8); ctx.fill();
      ctx.fillStyle = '#c0392b'; ctx.fillRect(-52, -20, 92, 10);
      ctx.fillStyle = '#fff7e0'; ctx.fillRect(-38, -34, 30, 18);
      ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 2.4; ctx.strokeRect(-38, -34, 30, 18);
      // Two sled dogs ahead
      [86, 128].forEach((dx, i) => {
        const run = riding ? Math.sin(w.time * 11 + i * 2) * 5 : 0;
        ctx.fillStyle = i ? '#6b7c93' : '#8d99ad';
        ctx.beginPath(); ctx.ellipse(dx, -4 + run * 0.3, 24, 13, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(dx + 24, -14 + run * 0.3, 10, 8, 0.4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(dx + 18, -20); ctx.lineTo(dx + 22, -30); ctx.lineTo(dx + 27, -19); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#54657c'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(dx - 14, 6); ctx.lineTo(dx - 18 + run, 18);
        ctx.moveTo(dx + 14, 6); ctx.lineTo(dx + 18 - run, 18); ctx.stroke();
        ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(dx - 22, -6); ctx.lineTo(44, 2); ctx.stroke();
      });
    } else if (v.id === 'iceboat') {
      shadow(0, 20, 78);
      ctx.strokeStyle = '#7d8ea3'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-66, 18); ctx.lineTo(66, 18); ctx.stroke();
      ctx.fillStyle = '#31597a';
      ctx.beginPath(); ctx.moveTo(-58, 12); ctx.lineTo(58, 12); ctx.lineTo(38, -12); ctx.lineTo(-42, -12); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#5d3a22'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(2, -12); ctx.lineTo(2, -118); ctx.stroke();
      const billow = Math.sin(w.time * 2.2) * 9;
      ctx.fillStyle = '#fff7e0';
      ctx.beginPath(); ctx.moveTo(6, -116); ctx.quadraticCurveTo(64 + billow, -72, 8, -20); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c0392b';
      ctx.beginPath(); ctx.moveTo(6, -116); ctx.quadraticCurveTo(40 + billow * 0.6, -84, 7, -58); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd76a';
      ctx.beginPath(); ctx.moveTo(2, -118); ctx.lineTo(30, -110); ctx.lineTo(2, -102); ctx.closePath(); ctx.fill();
    } else {
      // Balloon: basket at player, envelope high above, long soft shadow
      shadow(46, 66, 62, 20);
      const sway = Math.sin(w.time * 0.9) * 7;
      ctx.strokeStyle = 'rgba(70,50,30,0.85)'; ctx.lineWidth = 2.6;
      [[-24, -30], [24, -30], [-14, -8], [14, -8]].forEach(([lx]) => {
        ctx.beginPath(); ctx.moveTo(lx * 0.5, -14); ctx.lineTo(sway + lx * 2.1, -118); ctx.stroke();
      });
      const grad = ctx.createLinearGradient(sway - 78, -250, sway + 78, -110);
      grad.addColorStop(0, '#e4573d'); grad.addColorStop(0.5, '#f2a541'); grad.addColorStop(1, '#c0392b');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.ellipse(sway, -186, 80, 72, 0, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.ellipse(sway, -186, 80, 72, 0, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = 'rgba(255,247,224,0.92)';
      [-48, 0, 48].forEach((ox) => ctx.fillRect(sway + ox - 11, -262, 22, 156));
      ctx.fillStyle = 'rgba(39,75,143,0.9)'; ctx.fillRect(sway - 82, -196, 164, 17);
      ctx.restore();
      ctx.strokeStyle = 'rgba(120,40,25,0.6)'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.ellipse(sway, -186, 80, 72, 0, 0, Math.PI * 2); ctx.stroke();
      text('✉', sway, -186, 34, '#274b8f', 'center', 900);
      ctx.fillStyle = '#8a5a33'; ctx.beginPath(); ctx.roundRect(-25, -16, 50, 34, 6); ctx.fill();
      ctx.strokeStyle = '#5d3a22'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(0, -34, 7 + Math.sin(w.time * 13) * 2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    if (!riding) text(`${v.name} [${v.key}]`, x, y - (v.id === 'balloon' ? 286 : 92), 14, '#ffffff', 'center', 800);
  }
  function drawOwl(w) {
    const o = w.owl, flap = Math.sin(w.time * 9) * 0.55;
    ctx.save(); ctx.translate(o.x, o.y);
    shadow(0, 66, 20, 7);
    ctx.fillStyle = '#7a6248';
    [-1, 1].forEach((side) => {
      ctx.save(); ctx.rotate(side * flap * 0.7);
      ctx.beginPath(); ctx.ellipse(side * 24, -2, 24, 10, side * -0.45, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
    ctx.beginPath(); ctx.ellipse(0, 0, 17, 20, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8dcc4'; ctx.beginPath(); ctx.ellipse(0, 5, 11, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5d4a33';
    ctx.beginPath(); ctx.moveTo(-13, -14); ctx.lineTo(-8, -26); ctx.lineTo(-3, -15); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(13, -14); ctx.lineTo(8, -26); ctx.lineTo(3, -15); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(-6, -8, 6.4, 0, Math.PI * 2); ctx.arc(6, -8, 6.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#26303f';
    ctx.beginPath(); ctx.arc(-6, -8, 3, 0, Math.PI * 2); ctx.arc(6, -8, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2a541';
    ctx.beginPath(); ctx.moveTo(-3.4, -2); ctx.lineTo(3.4, -2); ctx.lineTo(0, 3.4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c0392b'; ctx.fillRect(-11, 9, 22, 5);
    ctx.restore();
    if (o.ping && !o.fetch) {
      const c = o.ping, pulse = 26 + Math.sin(w.time * 5) * 7;
      ctx.strokeStyle = 'rgba(255,215,106,0.95)'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.arc(c.x, c.y - 12, pulse, 0, Math.PI * 2); ctx.stroke();
      text('🎁 cache ping', c.x, c.y - 58, 14, '#ffd76a', 'center', 800);
    }
  }
  function drawWolf(w, wolf) {
    if (wolf.respawn > 0) return;
    ctx.save(); ctx.translate(wolf.x, wolf.y);
    if (wolf.kind === 'wisp') {
      const bob = Math.sin(w.time * 3.4 + wolf.phase) * 9;
      ctx.translate(0, -34 + bob);
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 40);
      g.addColorStop(0, 'rgba(190,240,255,0.98)'); g.addColorStop(1, 'rgba(90,170,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 40, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#dff6ff'; ctx.beginPath(); ctx.ellipse(0, 0, 17, 22, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1d4e68';
      ctx.beginPath(); ctx.arc(-6, -4, 3, 0, Math.PI * 2); ctx.arc(6, -4, 3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 6, 4.6, 6.4, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      shadow(0, 8, 40);
      const run = Math.sin(w.time * 10 + wolf.phase) * 5;
      ctx.fillStyle = '#5d6b80';
      ctx.beginPath(); ctx.ellipse(0, -20, 38, 19, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#48566b';
      ctx.beginPath(); ctx.ellipse(-4, -30, 30, 13, -0.12, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(38, -32, 15, 11, 0.35, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(28, -40); ctx.lineTo(32, -56); ctx.lineTo(39, -41); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(40, -42); ctx.lineTo(47, -56); ctx.lineTo(51, -40); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#48566b'; ctx.lineWidth = 9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-36, -24); ctx.quadraticCurveTo(-58, -36, -62, -14); ctx.stroke();
      ctx.lineWidth = 7;
      [[-24, run], [-10, -run], [16, -run], [28, run]].forEach(([lx, sw]) => {
        ctx.beginPath(); ctx.moveTo(lx, -8); ctx.lineTo(lx + sw, 12); ctx.stroke();
      });
      ctx.fillStyle = '#9be7ff'; ctx.beginPath(); ctx.arc(43, -34, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(50, -26); ctx.lineTo(54, -18); ctx.lineTo(57, -27); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    if (wolf.hp < wolf.maxHp) {
      ctx.fillStyle = 'rgba(10,18,34,0.75)'; rr(wolf.x - 30, wolf.y - 78, 60, 9, 4); ctx.fill();
      ctx.fillStyle = '#ff7a6a'; rr(wolf.x - 28, wolf.y - 76, 56 * (wolf.hp / wolf.maxHp), 5, 3); ctx.fill();
    }
  }
  function drawBoss(w) {
    const b = w.boss;
    if (b.dead) return;
    ctx.save(); ctx.translate(b.x, b.y); ctx.scale(0.88, 0.88);
    shadow(0, 10, 62);
    const sway = Math.sin(w.time * 1.6) * 5;
    const grad = ctx.createLinearGradient(0, -190, 0, 10);
    grad.addColorStop(0, b.flash > 0 ? '#ffffff' : '#173a75');
    grad.addColorStop(0.55, '#1f5f8e'); grad.addColorStop(1, '#2fae8f');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-52, 8); ctx.quadraticCurveTo(-58 + sway, -110, -26, -158);
    ctx.lineTo(26, -158); ctx.quadraticCurveTo(58 + sway, -110, 52, 8);
    ctx.quadraticCurveTo(26, -12, 0, 8); ctx.quadraticCurveTo(-26, -12, -52, 8);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(125,249,212,0.8)'; ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.moveTo(-38 + i * 34, -60);
      ctx.quadraticCurveTo(-20 + i * 34 + sway, -96, -34 + i * 34, -138); ctx.stroke();
    }
    ctx.fillStyle = '#eaf6ff'; ctx.beginPath(); ctx.arc(0, -172, 25, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d9c7a3'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    [-1, 1].forEach((side) => {
      ctx.beginPath(); ctx.moveTo(side * 16, -190);
      ctx.quadraticCurveTo(side * 52, -226, side * 66, -262);
      ctx.moveTo(side * 40, -214); ctx.lineTo(side * 72, -222);
      ctx.moveTo(side * 54, -236); ctx.lineTo(side * 84, -240); ctx.stroke();
    });
    ctx.fillStyle = '#123a5e';
    ctx.beginPath(); ctx.arc(-9, -174, 4, 0, Math.PI * 2); ctx.arc(9, -174, 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#123a5e'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, -158, 8, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(0, -128, 9, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    text(`★ AURORA WARDEN · Phase ${b.phase}`, b.x, b.y - 258, 17, '#ffffff', 'center', 900);
    ctx.fillStyle = 'rgba(10,18,34,0.8)'; rr(b.x - 95, b.y - 244, 190, 15, 7); ctx.fill();
    ctx.fillStyle = '#7df9d4'; rr(b.x - 92, b.y - 241, 184 * Math.max(0, b.hp / b.maxHp), 9, 5); ctx.fill();
  }
  function drawLandmark(w, l) {
    const known = w.discovered.has(l.id);
    ctx.save(); ctx.translate(l.x, l.y);
    shadow(0, 8, 40);
    if (['post', 'hut', 'bakery', 'market', 'dome'].includes(l.kind)) {
      ctx.fillStyle = l.kind === 'post' ? '#fff3d9' : '#f3e2c7';
      ctx.fillRect(-52, -52, 104, 78);
      ctx.fillStyle = l.kind === 'post' ? '#c0392b' : '#7d4a2d';
      ctx.beginPath(); ctx.moveTo(-64, -50); ctx.lineTo(0, -102); ctx.lineTo(64, -50); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath(); ctx.moveTo(-64, -50); ctx.lineTo(0, -102); ctx.lineTo(64, -50); ctx.lineTo(46, -50); ctx.lineTo(0, -86); ctx.lineTo(-46, -50); ctx.closePath(); ctx.fill();
      if (l.kind === 'dome') { ctx.fillStyle = '#8d99ad'; ctx.beginPath(); ctx.arc(0, -66, 38, Math.PI, 0); ctx.fill(); ctx.fillStyle = '#33404f'; ctx.fillRect(-5, -112, 10, 30); }
      ctx.fillStyle = '#5d3a22'; ctx.fillRect(-13, -18, 26, 44);
      ctx.fillStyle = '#ffd76a'; ctx.fillRect(-40, -34, 20, 20); ctx.fillRect(21, -34, 20, 20);
      if (l.kind === 'post') { text('✉ STAR POST', 0, -122, 19, '#ffffff', 'center', 900); }
    } else if (['tower', 'clock', 'lighthouse'].includes(l.kind)) {
      ctx.fillStyle = l.kind === 'lighthouse' ? '#f7f3ea' : '#a97c50';
      ctx.beginPath(); ctx.moveTo(-26, 20); ctx.lineTo(-17, -118); ctx.lineTo(17, -118); ctx.lineTo(26, 20); ctx.closePath(); ctx.fill();
      if (l.kind === 'lighthouse') { ctx.fillStyle = '#c0392b'; ctx.fillRect(-21, -84, 42, 24); ctx.fillRect(-24, -34, 48, 24); }
      ctx.fillStyle = '#33404f'; ctx.fillRect(-20, -138, 40, 22);
      ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(0, -127, 10, 0, Math.PI * 2); ctx.fill();
      if (l.kind === 'clock') { ctx.fillStyle = '#fff7e0'; ctx.beginPath(); ctx.arc(0, -92, 17, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#33404f'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, -92); ctx.lineTo(0, -104); ctx.moveTo(0, -92); ctx.lineTo(9, -88); ctx.stroke(); }
    } else if (l.kind === 'arch' || l.kind === 'gate') {
      ctx.strokeStyle = l.kind === 'arch' ? '#bfe2f2' : '#7d5a36'; ctx.lineWidth = 17; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-58, 16); ctx.quadraticCurveTo(0, -128, 58, 16); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(-58, 8); ctx.quadraticCurveTo(0, -136, 58, 8); ctx.stroke();
      ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(0, -104, 8, 0, Math.PI * 2); ctx.fill();
    } else if (l.kind === 'ship') {
      ctx.fillStyle = '#6e4a2f';
      ctx.beginPath(); ctx.moveTo(-86, 0); ctx.lineTo(86, 0); ctx.lineTo(58, 34); ctx.lineTo(-58, 34); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#5d3a22'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(-30, 0); ctx.lineTo(-30, -118); ctx.moveTo(34, 0); ctx.lineTo(34, -98); ctx.stroke();
      ctx.fillStyle = '#fff7e0';
      ctx.beginPath(); ctx.moveTo(-26, -114); ctx.lineTo(22, -70); ctx.lineTo(-26, -26); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(38, -94); ctx.lineTo(76, -58); ctx.lineTo(38, -22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c0392b'; ctx.fillRect(-30, -126, 34, 12);
    } else if (l.kind === 'falls') {
      ctx.fillStyle = '#8d99ad'; ctx.fillRect(-70, -130, 140, 150);
      const g = ctx.createLinearGradient(0, -130, 0, 20);
      g.addColorStop(0, '#e8f6fc'); g.addColorStop(1, '#93c6e2');
      ctx.fillStyle = g; ctx.fillRect(-26, -130, 52, 150);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 4;
      [-14, 0, 14].forEach((ox) => { ctx.beginPath(); ctx.moveTo(ox, -128); ctx.lineTo(ox, 16); ctx.stroke(); });
    } else if (l.kind === 'cave') {
      ctx.fillStyle = '#6b5a8e';
      ctx.beginPath(); ctx.moveTo(-84, 22); ctx.quadraticCurveTo(0, -150, 84, 22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#241a3d';
      ctx.beginPath(); ctx.moveTo(-38, 22); ctx.quadraticCurveTo(0, -86, 38, 22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#d9b3ff';
      [[-52, -30], [52, -44], [0, -104]].forEach(([ox, oy]) => { ctx.beginPath(); ctx.moveTo(ox - 9, oy + 16); ctx.lineTo(ox, oy - 22); ctx.lineTo(ox + 9, oy + 16); ctx.closePath(); ctx.fill(); });
    } else if (l.kind === 'circle') {
      ctx.strokeStyle = 'rgba(255,215,106,0.95)'; ctx.lineWidth = 5; ctx.setLineDash([14, 10]);
      ctx.beginPath(); ctx.ellipse(0, 0, 104, 62, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        drawProp(w, { kind: 'cairn', x: Math.cos(a) * 104, y: Math.sin(a) * 62, s: 0.8, seed: i, taken: 0 });
      }
    } else if (l.kind === 'spring' || l.kind === 'pool' || l.kind === 'geyser') {
      drawProp(w, { kind: 'spring', x: 0, y: 0, s: 1.9, seed: l.id * 3, taken: 0 });
      if (l.kind === 'geyser') {
        ctx.strokeStyle = 'rgba(200,245,255,0.9)'; ctx.lineWidth = 9; ctx.lineCap = 'round';
        const h = 78 + Math.sin(w.time * 2.6) * 26;
        ctx.beginPath(); ctx.moveTo(0, -10); ctx.quadraticCurveTo(14, -h * 0.6, 4, -h); ctx.stroke();
      }
    } else {
      drawProp(w, { kind: l.kind === 'pine' ? 'pine' : l.kind === 'crystal' ? 'crystal' : 'cairn', x: 0, y: 0, s: 1.7, seed: 90, taken: 0 });
    }
    ctx.restore();
    if (known || dist(w.player.x, w.player.y, l.x, l.y) < 520) {
      ctx.font = `800 15px ${FONT}`;
      const tw = ctx.measureText(`📍 ${l.name}`).width;
      ctx.fillStyle = 'rgba(14,24,42,0.74)'; rr(l.x - tw / 2 - 9, l.y - 168, tw + 18, 25, 12); ctx.fill();
      text(`📍 ${l.name}`, l.x, l.y - 155, 15, '#ffffff', 'center', 800);
    }
  }

  function drawWorld(w, W, H) {
    const p = w.player;
    const targetScale = Math.min(W / 1180, H / 660) * (p.vehicle === 'balloon' ? 0.74 : 1);
    scale += (targetScale - scale) * 0.06;
    camX += (clamp(p.x, W / scale / 2 - 120, WORLD_W - W / scale / 2 + 120) - camX) * 0.09;
    camY += (clamp(p.y, H / scale / 2 - 120, WORLD_H - H / scale / 2 + 120) - camY) * 0.09;
    const vw = W / scale, vh = H / scale;
    ctx.save();
    ctx.translate(W / 2, H / 2); ctx.scale(scale, scale); ctx.translate(-camX, -camY);
    drawTerrain(w, vw, vh);
    // Route line to quest target
    const target = questTarget(w);
    if (target && w.screen === 'play') {
      ctx.strokeStyle = 'rgba(255,183,3,0.92)'; ctx.lineWidth = 5; ctx.setLineDash([18, 14]);
      ctx.lineDashOffset = -w.time * 46;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(target.x, target.y); ctx.stroke();
      ctx.setLineDash([]);
      const bounce = Math.sin(w.time * 4) * 9;
      ctx.fillStyle = 'rgba(255,183,3,0.35)';
      ctx.beginPath(); ctx.ellipse(target.x, target.y, 46, 20, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffb703';
      ctx.beginPath();
      ctx.moveTo(target.x, target.y - 96 + bounce); ctx.lineTo(target.x + 19, target.y - 66 + bounce);
      ctx.lineTo(target.x, target.y - 38 + bounce); ctx.lineTo(target.x - 19, target.y - 66 + bounce);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#7a4d00'; ctx.lineWidth = 2.6; ctx.stroke();
      text('!', target.x, target.y - 67 + bounce, 22, '#5d3a00', 'center', 900);
    }
    if (p.waypoint) {
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.waypoint.x, p.waypoint.y, 17 + Math.sin(w.time * 6) * 4, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ffb703'; ctx.beginPath(); ctx.arc(p.waypoint.x, p.waypoint.y, 5, 0, Math.PI * 2); ctx.fill();
    }
    // Beacons + stations + caches
    w.beacons.forEach((b) => {
      ctx.save(); ctx.translate(b.x, b.y); shadow(0, 6, 34);
      ctx.fillStyle = '#5d6b80'; ctx.beginPath(); ctx.moveTo(-24, 8); ctx.lineTo(-12, -78); ctx.lineTo(12, -78); ctx.lineTo(24, 8); ctx.closePath(); ctx.fill();
      if (b.lit) {
        const g = ctx.createRadialGradient(0, -96, 2, 0, -96, 86);
        g.addColorStop(0, 'rgba(255,220,130,0.95)'); g.addColorStop(1, 'rgba(255,170,60,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -96, 86, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffd76a';
        ctx.beginPath(); ctx.ellipse(0, -96 + Math.sin(w.time * 7 + b.x) * 3, 13, 23, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ff8a3d';
        ctx.beginPath(); ctx.ellipse(0, -88, 7, 13, 0, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = '#33404f'; ctx.beginPath(); ctx.arc(0, -90, 13, 0, Math.PI * 2); ctx.fill();
        text('E', 0, -90, 15, '#ffffff', 'center', 900);
      }
      ctx.restore();
      text(b.lit ? `🔥 ${b.name}` : b.name, b.x, b.y - 138, 14, '#ffffff', 'center', 800);
    });
    STATIONS.forEach((s, i) => {
      if (!w.stationsFound.has(i) && dist(p.x, p.y, s.x, s.y) > 700) return;
      ctx.fillStyle = '#274b8f'; rr(s.x - 34, s.y - 18, 68, 38, 8); ctx.fill();
      ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 2.4; ctx.stroke();
      text('✉ POST', s.x, s.y + 1, 14, '#ffffff', 'center', 900);
    });
    w.caches.forEach((c) => {
      if (c.opened || dist(p.x, p.y, c.x, c.y) > 520) return;
      ctx.save(); ctx.translate(c.x, c.y); shadow(0, 4, 26);
      ctx.fillStyle = '#7d4a2d'; ctx.beginPath(); ctx.roundRect(-24, -22, 48, 30, 6); ctx.fill();
      ctx.fillStyle = '#a0522d'; ctx.beginPath(); ctx.roundRect(-24, -32, 48, 16, 7); ctx.fill();
      ctx.fillStyle = '#ffd76a'; ctx.fillRect(-5, -26, 10, 18);
      ctx.restore();
    });
    // Depth-sorted entities
    const drawables = [];
    const inView = (x, y, m = 220) => x > camX - vw / 2 - m && x < camX + vw / 2 + m && y > camY - vh / 2 - m && y < camY + vh / 2 + m;
    w.props.forEach((pr) => { if (inView(pr.x, pr.y)) drawables.push({ y: pr.y, fn: () => drawProp(w, pr) }); });
    LANDMARKS.forEach((l) => { if (inView(l.x, l.y, 340)) drawables.push({ y: l.y + 24, fn: () => drawLandmark(w, l) }); });
    w.vehicles.forEach((v) => { if (inView(v.x, v.y, 380)) drawables.push({ y: v.y + 18, fn: () => drawVehicle(w, v) }); });
    w.folk.forEach((f) => {
      if (!inView(f.x, f.y)) return;
      const near = dist(p.x, p.y, f.x, f.y) < 620;
      drawables.push({ y: f.y, fn: () => person(f.x, f.y, f.color, f.x < p.x ? 1 : -1, w.time * 2 + f.phase, near ? f.name : null) });
    });
    w.wolves.forEach((wolf) => { if (inView(wolf.x, wolf.y)) drawables.push({ y: wolf.y, fn: () => drawWolf(w, wolf) }); });
    drawables.push({ y: w.boss.y, fn: () => drawBoss(w) });
    if (p.vehicle !== 'balloon') {
      drawables.push({ y: p.y + 4, fn: () => person(p.x, p.y, '#c0392b', p.face, p.walk, 'You · Star Courier', true) });
    } else {
      drawables.push({ y: p.y + 30, fn: () => person(p.x, p.y - 6, '#c0392b', p.face, 0, 'You · Star Courier', true) });
    }
    drawables.sort((a, b) => a.y - b.y).forEach((d) => d.fn());
    drawOwl(w);
    // Bolts + particles + floaters
    w.bolts.forEach((b) => {
      const g = ctx.createRadialGradient(b.x, b.y, 1, b.x, b.y, 26);
      g.addColorStop(0, '#ffffff'); g.addColorStop(1, 'rgba(125,249,212,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, 26, 0, Math.PI * 2); ctx.fill();
    });
    w.particles.forEach((pt) => {
      ctx.globalAlpha = clamp(pt.t, 0, 1); ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
    w.floaters.forEach((f) => text(f.text, f.x, f.y, 18, f.color, 'center', 900));
    ctx.restore();

    // Night, aurora, weather (screen space)
    const night = nightAmount(w);
    if (night > 0.02) {
      ctx.fillStyle = `rgba(10,16,48,${0.46 * night})`; ctx.fillRect(0, 0, W, H);
      // Stars
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      for (let i = 0; i < 90; i++) {
        const sx = (i * 173.3) % W, sy = (i * 97.7) % (H * 0.55);
        ctx.globalAlpha = night * (0.35 + 0.65 * Math.abs(Math.sin(w.time * 1.7 + i)));
        ctx.fillRect(sx, sy, 2.2, 2.2);
      }
      ctx.globalAlpha = 1;
      // Aurora ribbons
      const ribbons = [['rgba(80,255,190,', 0], ['rgba(120,200,255,', 46], ['rgba(200,140,255,', 92]];
      ribbons.forEach(([col, off], ri) => {
        ctx.beginPath();
        for (let x = -40; x <= W + 40; x += 26) {
          const y = 86 + off + Math.sin(x * 0.006 + w.time * 0.55 + ri * 1.7) * 34 + Math.sin(x * 0.017 - w.time * 0.8) * 12;
          if (x === -40) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        for (let x = W + 40; x >= -40; x -= 26) {
          const y = 216 + off + Math.sin(x * 0.006 + w.time * 0.55 + ri * 1.7) * 34;
          ctx.lineTo(x, y);
        }
        ctx.closePath();
        const g = ctx.createLinearGradient(0, 50 + off, 0, 260 + off);
        g.addColorStop(0, `${col}${0.55 * night})`); g.addColorStop(1, `${col}0)`);
        ctx.fillStyle = g; ctx.fill();
      });
      // Lamp / lantern glows
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const glow = (x, y, r, col) => {
        const g = ctx.createRadialGradient(x, y, 2, x, y, r);
        g.addColorStop(0, col); g.addColorStop(1, 'rgba(255,190,80,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      };
      const toScreen = (x, y) => [W / 2 + (x - camX) * scale, H / 2 + (y - camY) * scale];
      const [px, py] = toScreen(p.x, p.y);
      glow(px, py - 24, 150, `rgba(255,205,110,${0.34 * night})`);
      w.props.forEach((pr) => {
        if (pr.kind !== 'lamp' && pr.kind !== 'house') return;
        const [sx, sy] = toScreen(pr.x, pr.y - 40);
        if (sx > -90 && sx < W + 90 && sy > -90 && sy < H + 90) glow(sx, sy, 74, `rgba(255,190,90,${0.26 * night})`);
      });
      ctx.restore();
    }
    if (w.weather === 'snow' || w.weather === 'wind') {
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      const drift = w.weather === 'wind' ? 190 : 34;
      for (let i = 0; i < 150; i++) {
        const sx = ((i * 211.7 + w.time * drift * (0.5 + (i % 5) * 0.22)) % (W + 40)) - 20;
        const sy = ((i * 137.3 + w.time * (66 + (i % 7) * 17)) % (H + 30)) - 15;
        ctx.globalAlpha = 0.35 + (i % 4) * 0.16;
        ctx.beginPath(); ctx.arc(sx, sy, 1.4 + (i % 3), 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(8,14,32,0.34)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }

  // ---------- HUD & panels ----------
  function minimap(w, x, y, mw, mh, big = false) {
    panel(x - 8, y - 8, mw + 16, mh + (big ? 16 : 44));
    const sx = (wx) => x + (wx / WORLD_W) * mw, sy = (wy) => y + (wy / WORLD_H) * mh;
    DISTRICTS.forEach((d, i) => {
      ctx.fillStyle = d.deep;
      ctx.fillRect(x + (i % 3) * mw / 3, y + Math.floor(i / 3) * mh / 3, mw / 3, mh / 3);
      if (big) text(d.name, x + (i % 3) * mw / 3 + mw / 6, y + Math.floor(i / 3) * mh / 3 + 22, 17, '#21304a', 'center', 800);
    });
    ctx.fillStyle = '#7fb8d9';
    ctx.beginPath(); ctx.ellipse(sx(2400), sy(600), mw * 720 / WORLD_W, mh * 440 / WORLD_H, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,248,225,0.95)'; ctx.lineWidth = big ? 4 : 2.4;
    PATHS.forEach(([ax, ay, bx, by]) => { ctx.beginPath(); ctx.moveTo(sx(ax), sy(ay)); ctx.lineTo(sx(bx), sy(by)); ctx.stroke(); });
    const target = questTarget(w);
    if (target) {
      ctx.strokeStyle = '#ffb703'; ctx.lineWidth = big ? 4.4 : 3; ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo(sx(w.player.x), sy(w.player.y)); ctx.lineTo(sx(target.x), sy(target.y)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffb703';
      ctx.beginPath(); ctx.arc(sx(target.x), sy(target.y), big ? 9 : 6.4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a4d00'; ctx.lineWidth = 2; ctx.stroke();
    }
    LANDMARKS.forEach((l) => {
      if (!w.discovered.has(l.id)) return;
      ctx.fillStyle = '#274b8f'; ctx.beginPath(); ctx.arc(sx(l.x), sy(l.y), big ? 5 : 3.4, 0, Math.PI * 2); ctx.fill();
      if (big) text(l.name, sx(l.x) + 9, sy(l.y), 12.5, '#21304a', 'left', 700);
    });
    STATIONS.forEach((s, i) => {
      const found = w.stationsFound.has(i);
      ctx.fillStyle = found ? '#c0392b' : 'rgba(90,100,120,0.7)';
      rr(sx(s.x) - (big ? 13 : 8), sy(s.y) - (big ? 10 : 6), big ? 26 : 16, big ? 20 : 12, 4); ctx.fill();
      text('✉', sx(s.x), sy(s.y) + 1, big ? 15 : 10, '#ffffff', 'center', 900);
      if (big) w.buttons.push({ x: sx(s.x) - 26, y: sy(s.y) - 20, w: 52, h: 40, action: `station:${i}` });
    });
    w.vehicles.forEach((v) => text(v.id === 'sled' ? '🛷' : v.id === 'iceboat' ? '⛵' : '🎈', sx(v.x), sy(v.y), big ? 21 : 15, '#ffffff', 'center'));
    w.beacons.forEach((b) => text(b.lit ? '🔥' : '🗼', sx(b.x), sy(b.y), big ? 18 : 13, '#ffffff', 'center'));
    if (!w.boss.dead) text('★', sx(w.boss.x), sy(w.boss.y), big ? 22 : 15, '#ffffff', 'center');
    // Player arrow
    ctx.save(); ctx.translate(sx(w.player.x), sy(w.player.y));
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0, big ? 10 : 7.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(0, 0, big ? 6.4 : 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    if (!big) text(`🗺️ ${districtAt(w.player.x, w.player.y).name} · M map`, x + mw / 2, y + mh + 19, 14.5, '#ffffff', 'center', 800);
  }
  function hud(w, W, H) {
    const p = w.player, s = w.stats;
    panel(14, 14, 376, 118);
    text(`✉ ${TITLE}`, 30, 38, 23, '#ffd76a', 'left', 900);
    text(TAGLINE, 30, 62, 13.5, '#cfe0ff', 'left', 700);
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; rr(30, 76, 190, 15, 7); ctx.fill();
    ctx.fillStyle = p.hp > 32 ? '#5ad08a' : '#ff7a6a';
    rr(30, 76, 190 * clamp(p.hp / p.maxHp, 0, 1), 15, 7); ctx.fill();
    text(`HP ${Math.ceil(p.hp)}`, 230, 84, 14.5, '#ffffff', 'left', 800);
    text(`🪙 ${s.coins}   🎟️ ${s.stamps} stamps   ✉ ${s.letters} letters   🐟 ${s.fish}  💎 ${s.crystals}  ☕ ${s.cocoa}`, 30, 112, 14.5, '#ffffff', 'left', 700);
    // Clock / weather / district
    const hh = Math.floor(w.clock / 60), mm = Math.floor(w.clock % 60);
    const clockStr = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    panel(W / 2 - 196, 14, 392, 56);
    text(`${nightAmount(w) > 0.5 ? '★' : '☀️'} ${clockStr} · ${w.weather === 'snow' ? '🌨️ Snowfall' : w.weather === 'wind' ? '≈ Wind gusts' : '✨ Clear sky'} · ${districtAt(p.x, p.y).name}`,
      W / 2, 42, 16.5, '#ffffff', 'center', 800);
    minimap(w, W - 252, 22, 228, 171);
    // Quest tracker
    const q = activeQuest(w), target = questTarget(w, q);
    panel(14, 144, 376, 132);
    text('📜 QUEST TRACKER', 30, 166, 15, '#ffd76a', 'left', 900);
    if (q) {
      wrap(q.title, 30, 190, 344, 16.5, '#ffffff', 21);
      const d = target ? Math.round(dist(p.x, p.y, target.x, target.y)) : 0;
      text(`➜ Follow the gold route · ${d}m`, 30, 224, 14.5, '#ffb703', 'left', 800);
    } else text('All quests complete — legend!', 30, 192, 16, '#ffffff');
    text(`✉ Letters ${s.delivered}/7 · 🔥 Beacons ${w.beacons.filter((b) => b.lit).length}/5 · ★ Warden ${w.boss.dead ? 'befriended' : 'waiting'}`, 30, 248, 13, '#cfe0ff', 'left', 700);
    text(`📍 Landmarks ${w.discovered.size}/28 · Quests ${questsDone(w)}/36 · 🏅 Badges ${w.badges.size}/18 · 🎁 ${s.caches}/24`, 30, 267, 13, '#cfe0ff', 'left', 700);
    // Vehicle + owl status
    const veh = w.vehicles.find((v) => v.id === p.vehicle);
    panel(14, H - 104, 430, 44);
    text(veh ? `${veh.id === 'sled' ? '🛷' : veh.id === 'iceboat' ? '⛵' : '🎈'} Riding ${veh.name} — ${veh.desc} [${veh.key} step off]`
      : '🚶 On foot · 🛷 sled [1] · ⛵ iceboat [2] · 🎈 balloon [3] · 🦉 owl fetch [G]', 28, H - 82, 14.5, '#ffffff', 'left', 700);
    panel(14, H - 52, Math.min(860, W - 28), 40);
    text('WASD move · Shift sprint · E interact · F flare · M map · Q quests · H help · Click = route waypoint', 28, H - 32, 14.5, '#dbe7ff', 'left', 700);
    // Interact prompt
    const prompt = interactPrompt(w);
    if (prompt && !w.panel) {
      ctx.font = `800 16px ${FONT}`;
      const tw = ctx.measureText(prompt).width;
      panel(W / 2 - tw / 2 - 18, H - 118, tw + 36, 42, 'rgba(90,55,10,0.92)');
      text(prompt, W / 2, H - 97, 16, '#ffe9b0', 'center', 800);
    }
    if (w.bannerT > 0 && w.banner) {
      ctx.globalAlpha = clamp(w.bannerT, 0, 1);
      text(w.banner, W / 2, 104, 21, '#ffffff', 'center', 900);
      ctx.globalAlpha = 1;
    }
    if (w.toastT > 0 && w.toast) {
      ctx.font = `700 16px ${FONT}`;
      const tw = Math.min(W - 80, ctx.measureText(w.toast).width);
      panel(W / 2 - tw / 2 - 20, H - 172, tw + 40, 44, 'rgba(16,42,36,0.92)');
      text(w.toast, W / 2, H - 150, 16, '#d8ffe9', 'center', 700);
    }
    if (w.fishing) {
      panel(W / 2 - 230, H - 262, 460, 72, 'rgba(10,40,64,0.94)');
      text('🎣 ICE-FISHING — press E in the green zone!', W / 2, H - 240, 16.5, '#ffffff', 'center', 900);
      ctx.fillStyle = 'rgba(255,255,255,0.2)'; rr(W / 2 - 200, H - 222, 400, 18, 9); ctx.fill();
      ctx.fillStyle = '#5ad08a'; rr(W / 2 - 200 + 400 * 0.42, H - 222, 400 * 0.2, 18, 9); ctx.fill();
      const pos = (Math.sin(w.fishing.t * 2.6) + 1) / 2;
      ctx.fillStyle = '#ffd76a'; ctx.beginPath(); ctx.arc(W / 2 - 200 + 400 * pos, H - 213, 11, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a4d00'; ctx.lineWidth = 2.4; ctx.stroke();
    }
  }
  function interactPrompt(w) {
    const p = w.player;
    if (w.fishing) return 'E — hook the fish!';
    const beacon = w.beacons.find((b) => !b.lit && dist(p.x, p.y, b.x, b.y) < 110);
    if (beacon) return `E — Light the ${beacon.name} 🔥`;
    const folk = w.folk.map((f) => [dist(p.x, p.y, f.x, f.y), f]).sort((a, b) => a[0] - b[0])[0];
    if (folk && folk[0] < 95) return `E — Talk to ${folk[1].name} (${folk[1].role})`;
    if (w.caches.some((c) => !c.opened && dist(p.x, p.y, c.x, c.y) < 80)) return 'E — Open hidden cache 🎁';
    if (w.holes.some((h) => dist(p.x, p.y, h.x, h.y) < 95)) return 'E — Ice-fish here 🎣';
    if (w.props.some((pr) => pr.kind === 'crystal' && w.time - pr.taken > 25 && dist(p.x, p.y, pr.x, pr.y) < 85)) return 'E — Gather crystal 💎';
    const veh = w.vehicles.find((v) => v.id !== p.vehicle && dist(p.x, p.y, v.x, v.y) < 120);
    if (veh) return `${veh.key} / E — Ride the ${veh.name}`;
    return null;
  }
  function titleScreen(w, W, H) {
    ctx.fillStyle = 'rgba(8,14,36,0.42)'; ctx.fillRect(0, 0, W, H);
    panel(W / 2 - 430, 66, 860, 470, 'rgba(12,22,44,0.9)');
    text('✉  A U R O R A   P O S T  ✉', W / 2, 132, 56, '#ffd76a', 'center', 900);
    text('Deliver star-mail across a frozen open world', W / 2, 176, 23, '#ffffff', 'center', 800);
    text(TAGLINE, W / 2, 208, 18, '#9be7ff', 'center', 800);
    text('🛷 Dog sled · ⛵ Iceboat · 🎈 Balloon · 🦉 Companion owl · 🎣 Ice-fishing · 🎁 24 caches · ★ Aurora Warden boss', W / 2, 240, 16.5, '#dbe7ff', 'center', 700);
    wrap('You are the Star Courier of Posthaven. Carry 7 sealed star-letters to folk across 9 districts, light 5 aurora beacons, help 30 named folk with 23 errands, discover 28 landmarks — then face the Aurora Warden under the ribbons of the night sky.',
      W / 2 - 380, 282, 760, 17, '#eef3ff', 24);
    text('WASD / arrows move · Shift sprint · E interact · F lantern flare · G owl fetch', W / 2, 386, 16, '#cfe0ff', 'center', 700);
    text('M map + fast-travel · Q quest log & badges · 1/2/3 vehicles · Click ground to set a route', W / 2, 412, 16, '#cfe0ff', 'center', 700);
    button(w, W / 2 - 250, 448, 230, 56, '▶  START DELIVERY', 'start', '#c0392b');
    button(w, W / 2 + 20, 448, 230, 56, '↻  NEW GAME', 'new', '#274b8f');
    text('Progress auto-saves in your browser · seeded world (?seed=N) + daily seed', W / 2, 528, 14, '#93a9cc', 'center', 600);
  }
  function mapPanel(w, W, H) {
    ctx.fillStyle = 'rgba(8,14,36,0.55)'; ctx.fillRect(0, 0, W, H);
    const mw = Math.min(W - 150, 1020), mh = Math.min(H - 168, mw * 0.66);
    const x = W / 2 - mw / 2, y = 84;
    text('🗺️ AURORA POST — 9 districts · 28 landmarks · gold route to your quest', W / 2, y - 26, 22, '#ffffff', 'center', 900);
    minimap(w, x, y, mw, mh, true);
    text('✉ Click a discovered red post station while standing at one = fast-travel · M / Esc close', W / 2, y + mh + 34, 16, '#dbe7ff', 'center', 700);
  }
  function logPanel(w, W, H) {
    ctx.fillStyle = 'rgba(8,14,36,0.6)'; ctx.fillRect(0, 0, W, H);
    const pw = Math.min(W - 90, 1120), ph = Math.min(H - 80, 640);
    const x = W / 2 - pw / 2, y = H / 2 - ph / 2;
    panel(x, y, pw, ph, 'rgba(12,22,44,0.96)');
    text(`📜 QUEST LOG — ${questsDone(w)}/36 quests · 🏅 ${w.badges.size}/18 badges · 📍 ${w.discovered.size}/28 landmarks`, W / 2, y + 34, 21, '#ffd76a', 'center', 900);
    const colW = (pw - 70) / 3;
    QUESTS.forEach((qDef, i) => {
      const q = w.quests[i];
      const col = Math.floor(i / 12), row = i % 12;
      const qx = x + 28 + col * colW, qy = y + 76 + row * 30;
      const icon = q.status === 'done' ? '✅' : q.status === 'active' ? (q.main ? '⭐' : '📜') : '»';
      const colr = q.status === 'done' ? '#8fe3ae' : q.status === 'active' ? '#ffffff' : '#93a9cc';
      text(`${icon} ${q.title}`, qx, qy, 13.8, colr, 'left', q.status === 'active' ? 800 : 600);
    });
    text('🏅 BADGES', x + 28, y + ph - 118, 16, '#ffd76a', 'left', 900);
    BADGES.forEach((b, i) => {
      const bx = x + 28 + (i % 6) * ((pw - 56) / 6), by = y + ph - 88 + Math.floor(i / 6) * 28;
      text(`${w.badges.has(i) ? '🏅' : '○'} ${b.name}`, bx, by, 13, w.badges.has(i) ? '#ffe9b0' : '#7d90b3', 'left', 700);
    });
    text('⭐ main · 📜 active errand · » talk to folk to accept · Q / Esc close', W / 2, y + ph - 18, 14, '#93a9cc', 'center', 600);
  }
  function helpPanel(w, W, H) {
    ctx.fillStyle = 'rgba(8,14,36,0.6)'; ctx.fillRect(0, 0, W, H);
    panel(W / 2 - 400, H / 2 - 290, 800, 580, 'rgba(12,22,44,0.96)');
    text('❄️ HOW TO BE THE STAR COURIER', W / 2, H / 2 - 244, 25, '#ffd76a', 'center', 900);
    const lines = [
      '✉  MAIN: deliver 7 star-letters (E at folk) · light 5 beacons (E) · defeat the Aurora Warden (F flare).',
      '📜  ERRANDS: talk to 30 folk — parcels, crystals, fish, photos, wolves, escorts. 36 quests total.',
      '🛷  SLED [1] fast on snow · ⛵ ICEBOAT [2] fast on Glassmere ice · 🎈 BALLOON [3] crosses all + reveals map.',
      '🦉  OWL pings hidden caches (24) — press G and it fetches one. 🎣 Fish at ice holes with E timing.',
      '🔥  FLARE [F] drives off 12 frost wolves/wisps. HP refills with cocoa (C, or Mabel’s bakery).',
      '🗺️  MAP [M]: gold route line, landmarks, stations. Fast-travel between 5 discovered post stations.',
      '🛍️  SHOPS: Ines (satchel), Koda (runners), Yuki (boots), Bram (lantern), Mabel (cocoa).',
      '★  Day/night + aurora, snowfall & wind. 🏅 18 badges. Progress auto-saves; ?seed=N fixes the world.',
      '⌨️  WASD/arrows · Shift sprint · E interact · Q quest log · P pause · Click ground = waypoint.',
    ];
    lines.forEach((line, i) => wrap(line, W / 2 - 356, H / 2 - 196 + i * 52, 712, 16.5, '#eef3ff', 23));
    button(w, W / 2 - 110, H / 2 + 216, 220, 50, '▶  BACK TO THE SNOW', 'close', '#1f7a6d');
  }
  function dialoguePanel(w, W, H) {
    const d = w.dialogue;
    if (!d) return;
    panel(W / 2 - 420, H - 286, 840, 168, 'rgba(12,22,44,0.96)');
    text(`» ${d.folk} — ${d.role}`, W / 2 - 388, H - 248, 19, '#ffd76a', 'left', 900);
    wrap(`“${d.text}”`, W / 2 - 388, H - 212, 560, 17, '#ffffff', 24);
    if (d.shop === 'cocoa') button(w, W / 2 + 196, H - 238, 196, 48, '☕ Cocoa · 10 coins', 'buy:cocoa', '#a0522d');
    else if (d.shop) {
      const up = UPGRADES.find((u) => u.id === d.shop);
      const owned = w.upgrades.has(d.shop);
      button(w, W / 2 + 168, H - 238, 224, 48, owned ? `✓ ${up.name} owned` : `🛍️ ${up.name} · ${up.cost}c`, `buy:${d.shop}`, owned ? '#4a5a72' : '#1f7a6d');
      text(up.desc, W / 2 + 280, H - 176, 13.5, '#cfe0ff', 'center', 700);
    }
    button(w, W / 2 + 196, H - 172, 196, 44, 'Close [E]', 'close', '#274b8f');
  }
  function winScreen(w, W, H) {
    ctx.fillStyle = 'rgba(8,14,48,0.55)'; ctx.fillRect(0, 0, W, H);
    panel(W / 2 - 420, H / 2 - 270, 840, 540, 'rgba(12,22,52,0.96)');
    text('★  THE SKY IS DELIVERED  ★', W / 2, H / 2 - 204, 40, '#ffd76a', 'center', 900);
    text('All 7 star-letters delivered · 5 beacons lit · Aurora Warden befriended', W / 2, H / 2 - 156, 18, '#ffffff', 'center', 800);
    const mins = Math.floor(w.stats.played / 60), secs = Math.floor(w.stats.played % 60);
    const rows = [
      `📜 Quests ${questsDone(w)}/36`, `🏅 Badges ${w.badges.size}/18`, `📍 Landmarks ${w.discovered.size}/28`,
      `🎁 Caches ${w.stats.caches}/24`, `🐟 Fish ${w.stats.fish}`, `🪙 Coins ${w.stats.coins} · 🎟️ Stamps ${w.stats.stamps}`,
      `⏱️ Time ${mins}:${String(secs).padStart(2, '0')}`, `◆ Wolves driven off ${w.stats.wolvesDown}`, `☕ Deaths ${w.stats.deaths}`,
    ];
    rows.forEach((row, i) => {
      text(row, W / 2 - 330 + (i % 3) * 270, H / 2 - 92 + Math.floor(i / 3) * 52, 18, '#dbe7ff', 'left', 800);
    });
    text(`RANK: ${rankTitle(w)}`, W / 2, H / 2 + 96, 30, '#7df9d4', 'center', 900);
    button(w, W / 2 - 260, H / 2 + 140, 240, 54, '▶  KEEP EXPLORING', 'continue', '#1f7a6d');
    button(w, W / 2 + 20, H / 2 + 140, 240, 54, '↻  NEW GAME', 'new', '#274b8f');
  }

  return {
    draw(w) {
      const W = window.innerWidth, H = window.innerHeight;
      w.buttons = [];
      ctx.fillStyle = '#dfe9f5'; ctx.fillRect(0, 0, W, H);
      drawWorld(w, W, H);
      if (w.screen === 'title') { hud(w, W, H); titleScreen(w, W, H); return; }
      hud(w, W, H);
      if (w.panel === 'map') mapPanel(w, W, H);
      else if (w.panel === 'log') logPanel(w, W, H);
      else if (w.panel === 'help') helpPanel(w, W, H);
      else if (w.panel === 'dialogue') dialoguePanel(w, W, H);
      else if (w.panel === 'pause') {
        ctx.fillStyle = 'rgba(8,14,36,0.55)'; ctx.fillRect(0, 0, W, H);
        panel(W / 2 - 240, H / 2 - 150, 480, 300, 'rgba(12,22,44,0.96)');
        text('❚❚ PAUSED', W / 2, H / 2 - 92, 34, '#ffd76a', 'center', 900);
        text('The snow waits. The mail waits less.', W / 2, H / 2 - 48, 16, '#dbe7ff', 'center', 700);
        button(w, W / 2 - 130, H / 2 - 8, 260, 52, '▶  RESUME', 'close', '#1f7a6d');
        button(w, W / 2 - 130, H / 2 + 60, 260, 52, '↻  NEW GAME', 'new', '#274b8f');
      }
      if (w.screen === 'win') winScreen(w, W, H);
    },
    screenToWorld(w, sx, sy) {
      const W = window.innerWidth, H = window.innerHeight;
      return { x: camX + (sx - W / 2) / scale, y: camY + (sy - H / 2) / scale };
    },
    snapCamera(w) { camX = w.player.x; camY = w.player.y; scale = Math.min(window.innerWidth / 1180, window.innerHeight / 660); },
  };
}
export { isIce };
