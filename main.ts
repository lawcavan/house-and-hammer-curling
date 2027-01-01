import { buildDossier } from './vendor/makefun-game.ts';
import { writeFileSync } from 'node:fs';
writeFileSync('/output/dossier.json', buildDossier('/output',{text_max_bytes:163840,screenshots:{max:4,max_bytes:262144},game_max_files:993,game_max_bytes:50331648,game_path_max_bytes:1000}));
