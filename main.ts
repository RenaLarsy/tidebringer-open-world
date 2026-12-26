// AURORA POST — deliver star-mail across a frozen open world:
// 9 districts, 28 landmarks, 36 quests, 30 folk, 18 badges, sled/iceboat/balloon.
// Hand-in program (Node 22+, standard library only).
// Copies game/ and screenshots/ beside this file to /output (MAKEFUN_OUTPUT_DIR
// outside the grader) and writes dossier.json with the vendored make.fun library.
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
const shots = existsSync(join(here, 'screenshots'))
  ? readdirSync(join(here, 'screenshots')).filter((n) => /\.(png|jpe?g)$/i.test(n)).sort()
  : [];
if (shots.length < 3 || shots.length > 4) {
  console.error(`AURORA POST: expected 3-4 screenshots, found ${shots.length}: ${shots.join(', ')}`);
  process.exit(1);
}
writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
console.log(`AURORA POST dossier written to ${join(out, 'dossier.json')} (cover: ${shots[0]}, ${shots.length} screenshots)`);
