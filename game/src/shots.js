// AURORA POST — deterministic screenshot staging (?shot=1..4&seed=N).
// Each shot mutates real game state (position, vehicle, clock, panels, quest
// progress) and lets the normal renderer paint it — no composited images.
import { burst, toast } from './world.js';

export function stageShot(w, name) {
  w.screen = 'play';
  w.panel = null;
  // Shared believable progress so HUD counts tell the story in every shot.
  w.stats.coins = 186; w.stats.stamps = 14; w.stats.delivered = 3; w.stats.letters = 4;
  w.stats.fish = 4; w.stats.crystals = 5; w.stats.caches = 7; w.stats.wolvesDown = 4;
  w.quests.forEach((q, i) => { if (i < 3) q.status = 'done'; });
  w.beacons[0].lit = true; w.beacons[1].lit = true;
  [12, 13, 15, 3, 4, 0, 1, 2, 6, 10, 11].forEach((i) => w.discovered.add(i));
  [0, 2, 5, 10].forEach((i) => w.badges.add(i));
  w.stationsFound.add(1); w.stationsFound.add(2);
  const errand = w.quests.find((q) => !q.main);
  if (errand) errand.status = 'active';

  if (name === '1') {
    // Cover: aurora night over Posthaven, sled ready, route + tracker visible.
    w.clock = 22 * 60 + 20; w.weather = 'clear';
    w.player.x = 2330; w.player.y = 1985; w.player.face = 1;
    const sled = w.vehicles.find((v) => v.id === 'sled');
    sled.x = 2445; sled.y = 2045;
    w.owl.x = 2264; w.owl.y = 1906;
    toast(w, '★ Aurora over Posthaven — 4 star-letters still sealed. Follow the gold route!');
    burst(w, 2400, 1860, '#7df9d4', 18, 130);
  } else if (name === '2') {
    // Iceboat sailing Glassmere Lake by day toward the next letter.
    w.clock = 10 * 60 + 30; w.weather = 'snow';
    w.player.x = 2430; w.player.y = 790; w.player.face = 1; w.player.vehicle = 'iceboat';
    const boat = w.vehicles.find((v) => v.id === 'iceboat');
    boat.x = w.player.x; boat.y = w.player.y;
    w.player.waypoint = { x: 2620, y: 880 };
    w.owl.x = 2348; w.owl.y = 694;
    toast(w, '⛵ Iceboat at full sail — Sella Fisher waits at the fishing huts.');
  } else if (name === '3') {
    // Full map: 9 districts, route line, landmarks, stations, vehicles.
    w.clock = 15 * 60 + 10; w.weather = 'clear';
    w.player.x = 2400; w.player.y = 1960;
    [5, 7, 8, 9, 14, 16, 19, 22].forEach((i) => w.discovered.add(i));
    w.panel = 'map';
    toast(w, '🗺️ Every district, landmark and post station — click a station to fast-travel.');
  } else if (name === '4') {
    // Aurora Warden boss at the shrine, balloon overhead, flare bursting.
    w.clock = 23 * 60 + 5; w.weather = 'clear';
    w.stats.delivered = 7; w.stats.letters = 0;
    w.quests.forEach((q) => { if (q.kind === 'letter' || q.kind === 'beacon') q.status = 'done'; if (!q.main) q.status = 'offered'; });
    w.beacons.forEach((b) => { b.lit = true; });
    w.player.x = 4060; w.player.y = 3330; w.player.face = 1; w.player.hp = 78;
    const balloon = w.vehicles.find((v) => v.id === 'balloon');
    balloon.x = 3885; balloon.y = 3395;
    w.boss.active = true; w.boss.hp = 132; w.boss.phase = 2;
    w.boss.x = 4260; w.boss.y = 3310;
    w.bolts.push({ x: 4175, y: 3290, vx: -160, vy: 40, t: 2 }, { x: 4195, y: 3225, vx: -190, vy: 70, t: 2 });
    w.owl.x = 3992; w.owl.y = 3246;
    burst(w, 4165, 3300, '#ffd76a', 30, 240);
    toast(w, '★ THE AURORA WARDEN, Phase 2 — flare it with F, courier!');
  }
  return w;
}
