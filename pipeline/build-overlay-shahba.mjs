// Builds the outline of the SDF pocket at Tal Rifaat and Menagh ("Shahba") for content/control-diorama.json, from the
// Wikipedia detailed map (Module:Syrian Civil War detailed map, rev 1177925227 of 30 Sep 2023: the module's last
// revision before the offensive, so the map in force on 26 Nov 2024), with the overview module it includes (rev 1177924901). Every village the module marks SDF inside the
// pocket's box takes its Voronoi cell among all the module's villages (the way lib/control.mjs paints control); the
// cells are merged, simplified and rounded. Run once (needs raw/gazetteer-detailed.lua): node build-overlay-shahba.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Delaunay } from 'd3-delaunay';
import polygonClipping from 'polygon-clipping';
import { parseModule } from './lib/parseModule.mjs';
import { simplifyRing } from './lib/simplify.mjs';

const here = dirname(fileURLToPath(import.meta.url));
/** The pocket's box: Afrin's Sherawa villages in the west to Herbel and Umm Hawsh in the east, Menagh to Tell Qarah. */
export const POCKET_BOX = { west: 36.88, south: 36.33, east: 37.27, north: 36.6 };
const TOLERANCE = 0.002;

// The detailed module draws the overview module's towns too (its secondaryModules): Tal Rifaat, Deir Jamal, Shaykh Issa,
// and the regime-held Ahras and Kafr Naya are only there. One overview point is left out: it marks Menagh Airbase
// regime, while the detailed module marks Menagh and every village around the base SDF, and the SNA took the base from
// the SDF (aa-minnigh, shafaq-tellrifaat).
const read = async (f) => parseModule(await readFile(join(here, f), 'utf8')).filter((p) => p.actor);
const points = [...(await read('raw/gazetteer-detailed.lua')), ...(await read('raw/module-baseline.lua')).filter((p) => !/Menagh Airbase/.test(p.name))];
const inBox = (p) => p.lon >= POCKET_BOX.west && p.lon <= POCKET_BOX.east && p.lat >= POCKET_BOX.south && p.lat <= POCKET_BOX.north;
const near = points.filter((p) => p.lon > 36.5 && p.lon < 37.7 && p.lat > 36.0 && p.lat < 37.0);
const voronoi = Delaunay.from(near, (p) => p.lon, (p) => p.lat).voronoi([36.5, 36.0, 37.7, 37.0]);
const cells = [];
const names = [];
near.forEach((p, i) => {
    if (p.actor !== 'sdf' || !inBox(p)) return;
    cells.push([voronoi.cellPolygon(i)]);
    names.push(p.name.replace(/&nbsp;/g, ' ').trim());
});
const merged = polygonClipping.union(...cells);
const r4 = (n) => Math.round(n * 1e4) / 1e4;
const area = merged.map((poly) => poly.map((ring) => {
    const s = simplifyRing(ring, TOLERANCE).map(([x, y]) => [r4(x), r4(y)]);
    if (s[0][0] !== s[s.length - 1][0] || s[0][1] !== s[s.length - 1][1]) s.push([...s[0]]);
    return s;
})).filter((poly) => poly[0].length >= 4);

const file = join(here, 'content/control-diorama.json');
const overlays = JSON.parse(await readFile(file, 'utf8').catch(() => '[]'));
const entry = overlays.find((o) => o.id === 'shahba-pocket');
if (!entry) throw new Error('content/control-diorama.json has no "shahba-pocket" entry to fill');
entry.area = area;
await writeFile(file, `${JSON.stringify(overlays, null, 1).replace(/\[\n\s+(-?[\d.]+),\n\s+(-?[\d.]+)\n\s+\]/g, '[$1, $2]')}\n`);
console.log(`${names.length} SDF villages, ${area.length} polygon(s), ${area.reduce((n, p) => n + p[0].length, 0)} outer points`);
console.log(names.join(', '));
