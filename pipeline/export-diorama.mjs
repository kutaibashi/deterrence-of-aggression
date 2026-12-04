// Exports the diorama's data in lon/lat into diorama/public/data/: days (places, arrows and events in lon/lat),
// one control snapshot per changing step (areas, the ground gained, the front line), the basemap, and the sources
// (sources.json, then the diorama-only sources-diorama.json). Snapshots come from lib/snapshots.mjs, as on the first board;
// the diorama-only control overlays (content/control-diorama.json, lib/overlay.mjs) are applied on top of them here.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ACTORS } from './lib/control.mjs';
import { validate } from './lib/validate.mjs';
import { applyOverlays, validateOverlays } from './lib/overlay.mjs';
import { buildSnapshots, loadContext } from './lib/snapshots.mjs';
import { frontLine } from './lib/front.mjs';
import { packControl } from './lib/packControl.mjs';
import { DIORAMA_BBOX, HIGHWAYS, NEIGHBOUR_LABELS, SEA_LABEL, euphratesOf, governoratesOf, neighboursOf, outlineOf } from './lib/basemap.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(here, '../diorama/public/data');
// The 3D page downloads control.json whole before its first frame, packed (lib/packControl.mjs); gzip is what goes
// over the wire.
const MAX_CONTROL_GZIP = 400 * 1024;
const POINTS_FILE = process.argv.includes('--overview') ? 'raw/module-baseline.lua' : 'raw/gazetteer-detailed.lua';

const readJson = async (p) => JSON.parse(await readFile(join(here, p), 'utf8'));
const days = await readJson('content/days.json');
const sources = await readJson('content/sources.json');
const dioramaSources = await readJson('content/sources-diorama.json');
const overlays = await readJson('content/control-diorama.json');

const errors = [
    ...validate(days, sources, dioramaSources),
    ...validateOverlays(overlays, days, new Set([...sources, ...dioramaSources].map((s) => s.id))),
];
if (errors.length) {
    console.error(`content invalid, nothing written:\n  ${errors.join('\n  ')}`);
    process.exit(1);
}

/** Degrees rounded to 4 decimals (about 10 m). */
const r4 = (n) => Math.round(n * 1e4) / 1e4;
const pt = ([lon, lat]) => [r4(lon), r4(lat)];

/** A line rounded to 4 decimals, repeated points dropped; null when fewer than `min` points are left. */
function roundLine(line, min = 2) {
    const out = [];
    for (const p of line) {
        const q = pt(p);
        const prev = out[out.length - 1];
        if (!prev || prev[0] !== q[0] || prev[1] !== q[1]) out.push(q);
    }
    return out.length >= min ? out : null;
}

/** A MultiPolygon rounded to 4 decimals; rings that collapse are dropped (a polygon whose outer ring collapses goes whole). */
function roundMulti(mp) {
    const out = [];
    for (const poly of mp ?? []) {
        const outer = roundLine(poly[0], 4);
        if (!outer) continue;
        out.push([outer, ...poly.slice(1).map((h) => roundLine(h, 4)).filter(Boolean)]);
    }
    return out;
}

const roundLines = (lines) => lines.map((l) => roundLine(l)).filter(Boolean);

// --- control snapshots -------------------------------------------------------------------------------------------
const snapshots = buildSnapshots(days, await loadContext(POINTS_FILE));
const stepIndex = new Map(snapshots.map((s, i) => [s.stepId, i]));
const control = {};
for (const [i, snap] of snapshots.entries()) {
    if (!snap.fresh) continue;
    // Overlays never touch liberated ground, so the gain and the share below stay the first board's.
    const areas = applyOverlays(snap.areas, i, overlays, stepIndex);
    const entry = {};
    for (const a of ACTORS) {
        const m = roundMulti(areas[a]);
        if (m.length) entry[a] = m;
    }
    const gain = roundMulti(snap.gain);
    if (gain.length) entry.gain = gain;
    const front = roundLines(frontLine(areas.liberated, areas.regime));
    if (front.length) entry.front = front;
    control[snap.stepId] = entry;
}

// --- days --------------------------------------------------------------------------------------------------------
const outDays = [];
let k = 0;
for (const day of days) {
    const shareStart = snapshots[k].shareBefore;
    const steps = day.steps.map((step) => {
        const snap = snapshots[k++];
        return {
            id: step.id,
            time: step.time,
            labelAr: step.labelAr,
            places: step.places.map((p) => ({
                nameAr: p.nameAr,
                lon: p.lon,
                lat: p.lat,
                actor: p.actor,
                kind: p.kind,
                ...(p.capture === false ? { capture: false } : {}),
                ...(p.approx ? { approx: true } : {}),
                ...(p.how ? { how: p.how } : {}),
                ...(p.quiet ? { quiet: true } : {}),
                ...(p.retreatTo ? { retreatTo: p.retreatTo } : {}),
                ...(p.abandoned ? { abandoned: true } : {}),
                ...(p.sources ? { sources: p.sources } : {}),
            })),
            arrows: step.arrows.map(({ from, to, kind }) => ({ from, to, ...(kind ? { kind } : {}) })),
            ...(step.events?.length ? { events: step.events.map(({ kind, by, lat, lon, nameAr, sources: s }) => ({ kind, by, lat, lon, nameAr, sources: s })) } : {}),
            control: snap.control,
            // Percentage of Syria's ground held by the liberating forces after this step.
            share: snap.share,
            sources: step.sources,
            ...(step.disputed ? { disputed: step.disputed } : {}),
            ...(step.celebrate ? { celebrate: step.celebrate } : {}),
        };
    });
    const { steps: _authored, ...meta } = day;
    outDays.push({ ...meta, shareStart, steps });
}

// --- basemap -----------------------------------------------------------------------------------------------------
const [adm0, adm1, rivers, countries, cities] = await Promise.all(
    ['raw/syria-adm0.geojson', 'raw/syria-adm1.geojson', 'raw/ne_rivers.geojson', 'raw/ne_countries.geojson', 'content/cities.json'].map(readJson),
);
const { west, south, east, north } = DIORAMA_BBOX;
const basemap = {
    outline: roundMulti(outlineOf(adm0)),
    governorates: governoratesOf(adm1).map(roundMulti),
    euphrates: roundLines(euphratesOf(rivers, adm0)),
    highways: HIGHWAYS.map(({ id, line }) => ({ id, line: roundLine(line) })),
    // Neighbours cover the whole terrain box, so the plaster around Syria has its borders.
    neighbours: neighboursOf(countries, [west, south, east, north]).map(roundMulti),
    sea: SEA_LABEL,
    cities: cities.map(({ nameAr, lat, lon, rank }) => ({ nameAr, lon, lat, rank })),
    neighbourLabels: NEIGHBOUR_LABELS,
};

// --- write -------------------------------------------------------------------------------------------------------
const controlJson = JSON.stringify(packControl(control));
const controlGzip = gzipSync(controlJson).length;
if (controlGzip > MAX_CONTROL_GZIP) {
    console.error(`control.json is ${(controlGzip / 1024).toFixed(0)} KB gzip (limit ${MAX_CONTROL_GZIP / 1024} KB), nothing written`);
    process.exit(1);
}
const files = {
    'days.json': JSON.stringify(outDays),
    'control.json': controlJson,
    'basemap.json': JSON.stringify(basemap),
    'sources.json': JSON.stringify([...sources, ...dioramaSources]),
};
await mkdir(OUT_DIR, { recursive: true });
for (const [name, body] of Object.entries(files)) await writeFile(join(OUT_DIR, name), body);

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
const fronts = Object.values(control).filter((c) => c.front).length;
console.log(`steps ${snapshots.length}, snapshots ${Object.keys(control).length} (${fronts} with a front)`);
for (const [name, body] of Object.entries(files)) console.log(`  ${name} ${kb(body.length)} (${kb(gzipSync(body).length)} gzip)`);
