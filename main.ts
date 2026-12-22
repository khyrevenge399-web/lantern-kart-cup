// Lantern Kart Cup — hand-in program (Node 22, standard library only).
// Copies this repo's game/ and screenshots/ into /output (MAKEFUN_OUTPUT_DIR
// stands in for it outside the grader) and writes dossier.json there using the
// kit's vendored buildDossier, unchanged.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const repo = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(repo, 'game'), join(out, 'game'), { recursive: true });
if (existsSync(join(repo, 'screenshots'))) {
  cpSync(join(repo, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('Lantern Kart Cup: dossier.json written to', out);
} catch (err) {
  console.error('main.ts: dossier failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
}
