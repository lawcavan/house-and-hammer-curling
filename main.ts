import { buildDossier } from './vendor/makefun-game.ts';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outputDir, { recursive: true });
const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max_count: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outputDir, 'dossier.json'), JSON.stringify(dossier, null, 2));
