// Writes out/basemap.json: outline, governorate borders, Euphrates, M4/M5 and cities, pre-projected to the board.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { inGeometry } from './lib/control.mjs';
import { simplifyGeometry, OUTLINE_TOLERANCE } from './lib/simplify.mjs';
import { makeProjection, projectPoint, toPath, lineToPath, VIEWBOX } from './lib/project.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const read = async (p) => JSON.parse(await readFile(join(here, p), 'utf8'));

const adm0 = await read('raw/syria-adm0.geojson');
const adm1 = await read('raw/syria-adm1.geojson');
const rivers = await read('raw/ne_rivers.geojson');
const cities = await read('content/cities.json');
const proj = makeProjection(adm0);

const asMulti = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
// The same simplified outline clips the control areas in assemble.mjs, so fills meet the border exactly.
const outline = toPath(asMulti(simplifyGeometry(adm0.features[0].geometry, OUTLINE_TOLERANCE)), proj);
// Governorate borders: every ADM1 ring as an outline (shared edges overlap, which is fine for a hairline).
const governorates = adm1.features.map((f) => toPath(asMulti(simplifyGeometry(f.geometry, OUTLINE_TOLERANCE)), proj)).join('');

// Euphrates: Natural Earth centreline, kept only inside the country.
const euphratesLines = rivers.features
    .filter((f) => /Euphrates|Furat/i.test(`${f.properties.name ?? ''} ${f.properties.name_en ?? ''}`))
    .flatMap((f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates))
    // split each line where it leaves the country, keep the inside runs
    .flatMap((line) => {
        const runs = [[]];
        for (const pt of line) {
            if (inGeometry(pt[0], pt[1], adm0.features[0].geometry)) runs.at(-1).push(pt);
            else if (runs.at(-1).length) runs.push([]);
        }
        return runs;
    })
    .filter((line) => line.length > 1);
const euphrates = lineToPath(euphratesLines, proj);

// Highways as polylines through their towns (lon, lat).
const M5 = [[37.13, 36.2], [36.98, 36.05], [36.8, 35.86], [36.68, 35.64], [36.64, 35.44], [36.69, 35.38], [36.75, 35.13], [36.72, 34.93], [36.71, 34.73], [36.73, 34.02], [36.6, 33.74], [36.29, 33.51], [36.24, 33.36], [36.18, 33.07], [36.15, 32.65], [36.21, 32.55]];
const M4 = [[35.79, 35.52], [36.32, 35.81], [36.61, 35.81], [36.8, 35.86], [37.13, 36.2], [37.52, 36.37], [37.95, 36.53], [38.86, 36.38], [40.37, 36.65], [41.22, 37.05]];
const highways = [
    { id: 'M5', d: lineToPath([M5], proj) },
    { id: 'M4', d: lineToPath([M4], proj) },
];

const out = {
    viewBox: VIEWBOX,
    outline,
    governorates,
    euphrates,
    highways,
    cities: cities.map(({ nameAr, lat, lon, rank }) => {
        const [x, y] = projectPoint(proj, lon, lat);
        return { nameAr, x, y, rank };
    }),
};
await mkdir(join(here, 'out'), { recursive: true });
await writeFile(join(here, 'out/basemap.json'), JSON.stringify(out));
console.log(`basemap.json: ${(JSON.stringify(out).length / 1024).toFixed(1)} KB, euphrates segments ${euphratesLines.length}`);
