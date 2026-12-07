// Writes out/basemap.json: neighbouring countries and their names, outline, governorate borders, Euphrates, M4/M5 and
// cities, pre-projected to the board. The lon/lat geometry comes from lib/basemap.mjs.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { makeProjection, projectPoint, toPath, lineToPath, VIEWBOX } from './lib/project.mjs';
import { HIGHWAYS, NEIGHBOUR_LABELS, SEA_LABEL, euphratesOf, governoratesOf, neighboursOf, outlineOf } from './lib/basemap.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const read = async (p) => JSON.parse(await readFile(join(here, p), 'utf8'));

const adm0 = await read('raw/syria-adm0.geojson');
const adm1 = await read('raw/syria-adm1.geojson');
const rivers = await read('raw/ne_rivers.geojson');
const countries = await read('raw/ne_countries.geojson');
const cities = await read('content/cities.json');
const proj = makeProjection(adm0);

// The same simplified outline clips the control areas in export-diorama.mjs, so fills meet the border exactly.
const outline = toPath(outlineOf(adm0), proj);
const governorates = governoratesOf(adm1).map((m) => toPath(m, proj)).join('');
const euphratesLines = euphratesOf(rivers, adm0);
const euphrates = lineToPath(euphratesLines, proj);

// Neighbouring countries, clipped to what the board can show; what is left between them is the sea.
// Drawn under Syria, so a neighbour's outline that overlaps the country is hidden by it.
const [west, north] = proj.invert([0, 0]);
const [east, south] = proj.invert([1000, 860]);
const neighbours = neighboursOf(countries, [west - 0.2, south - 0.2, east + 0.2, north + 0.2]).map((m) => toPath(m, proj)).join('');
const proj2 = ({ lon, lat }) => projectPoint(proj, lon, lat);

const out = {
    viewBox: VIEWBOX,
    neighbours,
    neighbourLabels: NEIGHBOUR_LABELS.map((l) => {
        const [x, y] = proj2(l);
        return { nameAr: l.nameAr, x, y };
    }),
    sea: (() => {
        const [x, y] = proj2(SEA_LABEL);
        return { lines: SEA_LABEL.lines, x, y };
    })(),
    outline,
    governorates,
    euphrates,
    highways: HIGHWAYS.map(({ id, line }) => ({ id, d: lineToPath([line], proj) })),
    cities: cities.map(({ nameAr, lat, lon, rank }) => {
        const [x, y] = projectPoint(proj, lon, lat);
        return { nameAr, x, y, rank };
    }),
};
await mkdir(join(here, 'out'), { recursive: true });
await writeFile(join(here, 'out/basemap.json'), JSON.stringify(out));
console.log(`basemap.json: ${(JSON.stringify(out).length / 1024).toFixed(1)} KB, euphrates segments ${euphratesLines.length}`);
