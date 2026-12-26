// AURORA POST — boot + game loop.
// Frozen open world: 9 districts · 28 landmarks · 36 quests · 30 folk · 18 badges.
// ?seed=N fixes the world (daily seed otherwise); ?shot=1..4&seed=N stages a
// deterministic screenshot scene and sets window.__shotReady when painted.
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { dailySeed } from './random.js';
import { stageShot } from './shots.js';
import {
  buyUpgrade, createWorld, fastTravel, flare, interact, loadWorld,
  mountVehicle, owlFetch, saveWorld, toast, updateWorld,
} from './world.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : dailySeed();

const canvas = document.getElementById('game');
const status = document.getElementById('status');
let world = createWorld(seed);
const renderer = createRenderer(canvas);
const hadSave = !shot && loadWorld(world);
if (hadSave) toast(world, '📬 Save loaded — welcome back, Star Courier. START to continue.');

// Tiny WebAudio chimes (no assets): quest, badge, cache, flare, hurt, win.
let audio = null;
function chime(kind) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const notes = {
      quest: [660, 880, 1100], badge: [880, 1174, 1568], cache: [784, 1046],
      flare: [440, 660], hurt: [196, 147], fish: [587, 880], win: [523, 659, 784, 1046],
      accept: [587, 784], discover: [698, 932], mount: [392, 587], buy: [988, 1318],
      boss: [110, 165, 110], bolt: [880, 622], pickup: [1046], travel: [523, 784],
    }[kind] || [660];
    notes.forEach((freq, i) => {
      const osc = audio.createOscillator(), gain = audio.createGain();
      osc.type = kind === 'hurt' || kind === 'boss' ? 'sawtooth' : 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.07, audio.currentTime + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + i * 0.11 + 0.34);
      osc.connect(gain).connect(audio.destination);
      osc.start(audio.currentTime + i * 0.11);
      osc.stop(audio.currentTime + i * 0.11 + 0.36);
    });
  } catch { /* audio is optional */ }
}
function drainEvents() {
  world.events.splice(0).forEach(chime);
  if (status && world.toastT > 3.9) status.textContent = world.toast;
}

function newGame() {
  try { localStorage.removeItem('aurora-post-save-v1'); } catch { /* ignore */ }
  world = createWorld(seed);
  world.screen = 'play';
  renderer.snapCamera(world);
  toast(world, '✉ Seven star-letters, courier. Talk to Postmaster Wren, then follow the gold route!');
}
function handleAction(action) {
  if (action === 'start') { world.screen = 'play'; renderer.snapCamera(world); }
  else if (action === 'new') newGame();
  else if (action === 'continue') { world.screen = 'play'; }
  else if (action === 'close') { world.panel = null; world.dialogue = null; }
  else if (action.startsWith('buy:')) buyUpgrade(world, action.slice(4));
  else if (action.startsWith('station:')) fastTravel(world, Number(action.slice(8)));
  drainEvents();
}

const input = createInput(canvas, {
  interact() {
    if (world.screen === 'title') { handleAction('start'); return; }
    if (world.screen === 'win') return;
    interact(world); drainEvents();
  },
  flare() { if (world.screen === 'play' && !world.panel) { flare(world); drainEvents(); } },
  owlFetch() { if (world.screen === 'play') { owlFetch(world); drainEvents(); } },
  mount(id) { if (world.screen === 'play' && !world.panel) { mountVehicle(world, id); drainEvents(); } },
  cocoa() {
    if (world.screen !== 'play') return;
    if (world.stats.cocoa > 0 && world.player.hp < world.player.maxHp) {
      world.stats.cocoa--;
      world.player.hp = Math.min(world.player.maxHp, world.player.hp + 40);
      toast(world, `☕ Cocoa break: +40 HP (${world.stats.cocoa} left).`);
    } else toast(world, '☕ No cocoa — Mabel at the Cocoa Bakery sells it for 10 coins.');
  },
  togglePanel(panel) {
    if (world.screen !== 'play') return;
    world.panel = world.panel === panel ? null : panel;
    if (world.panel !== 'dialogue') world.dialogue = null;
  },
  pause() {
    if (world.screen !== 'play') return;
    world.panel = world.panel ? null : 'pause';
    world.dialogue = null;
  },
  anyKey(k) {
    if (world.screen === 'title' && (k === 'enter' || k === ' ')) handleAction('start');
  },
  click(sx, sy) {
    const btn = [...world.buttons].reverse().find((b) => sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h);
    if (btn) { handleAction(btn.action); return; }
    if (world.screen !== 'play' || world.panel) return;
    if (world.fishing) { interact(world); drainEvents(); return; }
    const target = renderer.screenToWorld(world, sx, sy);
    world.player.waypoint = target;
    toast(world, '➜ Route waypoint set — click again to reroute, WASD to take over.');
  },
});

if (shot) {
  stageShot(world, shot);
  renderer.snapCamera(world);
  let painted = 0;
  const paint = () => {
    world.time += 1 / 30; // let particles/aurora settle into the staged frame
    renderer.draw(world);
    painted++;
    if (painted < 14) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
} else {
  let last = performance.now(), saveT = 0;
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    updateWorld(world, input, dt);
    drainEvents();
    renderer.draw(world);
    saveT += dt;
    if (saveT > 4 && world.screen === 'play') { saveT = 0; saveWorld(world); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
