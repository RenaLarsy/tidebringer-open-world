// TIDEBRINGER hand-in: stage the static game, its screenshots, and the
// dossier the judge reads. Runs on Node 22 with the standard library only;
// the one import beyond node: is the kit's dossier builder, vendored as-is.
//
// Local run:  MAKEFUN_OUTPUT_DIR=out node main.ts
// In the grader the output directory is /output.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The caps this bounty grades under, so a local run refuses exactly what
// the grader would: 160 KiB of dossier text, at most four screenshots of
// 256 KiB each, and the game tree inside its file/byte/path limits.
const caps: DossierCaps = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1_000,
};

function stageTree(name: string): void {
  const from = join(repoRoot, name);
  if (existsSync(from)) {
    cpSync(from, join(outputDir, name), { recursive: true });
  }
}

mkdirSync(outputDir, { recursive: true });
stageTree('game');
stageTree('screenshots');

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`dossier.json written: ${dossier.byteLength} bytes`);
} catch (error) {
  if (error instanceof DossierError) {
    console.error(`dossier refused (${error.limit ?? 'input'}): ${error.message}`);
    process.exit(1);
  }
  throw error;
}
