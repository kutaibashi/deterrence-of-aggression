// Writes scripts/turn-shots.json: the real interface for the trailer's turn (phone timeline scrub, a tap that flies
// to Aleppo, the laptop view of Hama). Run: node scripts/make-turn-shots.mjs
import { writeFileSync } from 'node:fs';

const phone = { w: 390, h: 844, scale: 3, mobile: true, hud: true, keepTabs: true };
const shots = [];
for (let d = 12; d >= 1; d--) shots.push({ name: `t1-scrub-d${String(d).padStart(2, '0')}`, query: `day=${d}&step=1`, t0: 2600, t1: 2600, frames: 1, ...phone });
shots.push({ name: 't2-phone-aleppo', query: 'day=3&step=7', t0: 0, t1: 2600, frames: 40, ...phone });
shots.push({ name: 't3-laptop-hama', query: 'day=9&step=3', t0: 0, t1: 2600, frames: 40, w: 1920, h: 1080, scale: 1, hud: true, keepTabs: true });
writeFileSync('scripts/turn-shots.json', JSON.stringify(shots, null, 1));
console.log(`${shots.length} shots`);
