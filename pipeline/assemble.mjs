// Assembles the board data: validates content, builds one control snapshot per step
// (baseline control points + cumulative authored flips), projects places and arrows,
// and writes days/control/sources/basemap JSON into the site repo.
// Also writes out/crosscheck.md comparing each day's end state with that day's Wikipedia module revision.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseModule } from './lib/parseModule.mjs';
import { ACTORS, applyFlips, controlAreas, gainedArea, inGeometry, shareOf } from './lib/control.mjs';
import { makeProjection, projectPoint, toPath } from './lib/project.mjs';
import { validate } from './lib/validate.mjs';
import { simplifyGeometry, OUTLINE_TOLERANCE } from './lib/simplify.mjs';
import { arrowD } from './lib/arrow.mjs';
import { planStamps } from './lib/stamps.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(here, '../syrianzone/resources/data/war-room');
// Snapshots repeat each other, so what visitors download (gzip) is far smaller than the raw file.
const MAX_CONTROL_GZIP = 100 * 1024;
const MAX_CONTROL_RAW = 900 * 1024;
const POINTS_FILE = process.argv.includes('--overview') ? 'raw/module-baseline.lua' : 'raw/gazetteer-detailed.lua';

const readJson = async (p) => JSON.parse(await readFile(join(here, p), 'utf8'));
const days = await readJson('content/days.json');
const sources = await readJson('content/sources.json');
const basemap = await readJson('out/basemap.json');
const adm0 = await readJson('raw/syria-adm0.geojson');
const adm1 = await readJson('raw/syria-adm1.geojson');
const adm3 = await readJson('raw/syria-adm3.geojson');

const errors = validate(days, sources);
if (errors.length) {
    console.error(`content invalid, nothing written:\n  ${errors.join('\n  ')}`);
    process.exit(1);
}

const proj = makeProjection(adm0);
// Control areas are clipped to the simplified outline that basemap.json draws.
const country = simplifyGeometry(adm0.features[0].geometry, OUTLINE_TOLERANCE);
const governorate = (name) => {
    const f = adm1.features.find((x) => x.properties.shapeName === name);
    if (!f) throw new Error(`unknown governorate "${name}"`);
    return f.geometry;
};

// Subdistricts (ADM3), simplified like the outline: a capture that closes a subdistrict paints it whole (lib/stamps.mjs).
const subdistricts = adm3.features.map((f) => ({ name: f.properties.shapeName, geometry: simplifyGeometry(f.geometry, OUTLINE_TOLERANCE) }));
const stamps = planStamps(days, subdistricts);
/** Share of a subdistrict's towns that must be held before the whole subdistrict is painted. */
const STAMP_QUORUM = 0.6;

/** Authored step → control flips, in order: places that change hands first, then step-level flips. */
function stepFlips(step) {
    const flips = [];
    // Stamps go last, so their quorum sees every change the step makes.
    const stampFlips = [];
    for (const p of step.places) {
        if (p.capture === false) continue;
        flips.push({ lat: p.lat, lon: p.lon, actor: p.actor, radiusKm: p.radiusKm ?? 3, from: p.from, name: p.nameAr });
        const sub = stamps.get(`${step.id}|${p.nameAr}`);
        if (sub) stampFlips.push({ stamp: sub.geometry, lat: p.lat, lon: p.lon, actor: p.actor, from: p.from ?? 'regime', name: p.nameAr, quorum: STAMP_QUORUM });
    }
    for (const f of step.flips ?? []) {
        const { adm1, ...rest } = f;
        flips.push(adm1 ? { ...rest, region: governorate(adm1) } : rest);
    }
    return [...flips, ...stampFlips];
}

/** The step's arrow from `from` to `to` (lon/lat); see lib/arrow.mjs for the curve and minimum length. */
function arrowPath({ from, to, kind }) {
    return { d: arrowD(projectPoint(proj, ...from), projectPoint(proj, ...to)), ...(kind ? { kind } : {}) };
}

const baseline = parseModule(await readFile(join(here, POINTS_FILE), 'utf8')).filter((p) => p.actor);
let points = baseline;
let lastControlKey = null;
// The ground held before the first step, so day 1 knows its starting share.
let lastAreas = controlAreas(baseline, country);
let lastShare = shareOf(lastAreas, 'liberated');
const control = {};
const outDays = [];
const dayEnds = [];

for (const day of days) {
    const steps = [];
    const shareStart = lastShare;
    for (const step of day.steps) {
        const flips = stepFlips(step);
        if (flips.length || lastControlKey === null) {
            points = applyFlips(points, flips);
            const areas = controlAreas(points, country);
            control[step.id] = Object.fromEntries(ACTORS.map((a) => [a, toPath(areas[a], proj)]));
            // The ground the liberating forces took in this step (the board flashes it once); lazy, with the snapshot.
            const gain = lastControlKey === null ? '' : toPath(gainedArea(lastAreas, areas, 'liberated'), proj);
            if (gain) control[step.id].gain = gain;
            lastControlKey = step.id;
            lastAreas = areas;
            lastShare = shareOf(areas, 'liberated');
        }
        steps.push({
            id: step.id,
            time: step.time,
            labelAr: step.labelAr,
            places: step.places.map((p) => {
                const [x, y] = projectPoint(proj, p.lon, p.lat);
                return {
                    nameAr: p.nameAr,
                    x,
                    y,
                    actor: p.actor,
                    kind: p.kind,
                    ...(p.capture === false ? { capture: false } : {}),
                    ...(p.approx ? { approx: true } : {}),
                };
            }),
            arrows: step.arrows.map(arrowPath),
            control: lastControlKey,
            // Percentage of Syria's ground held by the liberating forces after this step.
            share: lastShare,
            sources: step.sources,
            ...(step.disputed ? { disputed: step.disputed } : {}),
        });
    }
    dayEnds.push({ day: day.day, date: day.date, points });
    const { steps: _authored, ...meta } = day;
    outDays.push({ ...meta, shareStart, steps });
}

// Cross-check: each module point's actor in the Wikipedia revision vs. the area it falls in on our board at that day's end.
const report = ['# Cross-check against Wikipedia module revisions', '', `Points source: ${POINTS_FILE}`, '', '| Day | Revision | Agree | Wikipedia says liberated, board says regime | Board says liberated, Wikipedia says regime |', '|---|---|---|---|---|'];
for (const end of dayEnds) {
    const rev = join(here, `raw/module-${end.date}.lua`);
    if (!existsSync(rev)) continue;
    const wiki = parseModule(await readFile(rev, 'utf8')).filter((p) => p.actor);
    const areas = controlAreas(end.points, country);
    const actorAt = (p) => ACTORS.find((a) => areas[a] && inGeometry(p.lon, p.lat, { type: 'MultiPolygon', coordinates: areas[a] }));
    let agree = 0;
    const wikiAhead = [];
    const boardAhead = [];
    for (const p of wiki) {
        const ours = actorAt(p);
        if (ours === p.actor) agree++;
        else if (p.actor === 'liberated' && ours === 'regime') wikiAhead.push(p.name);
        else if (p.actor === 'regime' && ours === 'liberated') boardAhead.push(p.name);
    }
    const list = (xs) => `${xs.length}${xs.length ? `: ${xs.slice(0, 12).join(', ')}${xs.length > 12 ? ', …' : ''}` : ''}`;
    report.push(`| ${end.day} | ${end.date} | ${((agree / wiki.length) * 100).toFixed(1)}% | ${list(wikiAhead)} | ${list(boardAhead)} |`);
}

const controlJson = JSON.stringify(control);
const controlGzip = gzipSync(controlJson).length;
if (controlJson.length > MAX_CONTROL_RAW || controlGzip > MAX_CONTROL_GZIP) {
    console.error(`control.json is ${(controlJson.length / 1024).toFixed(0)} KB raw, ${(controlGzip / 1024).toFixed(0)} KB gzip (limits 900 / 100 KB), nothing written`);
    process.exit(1);
}

await mkdir(OUT_DIR, { recursive: true });
await writeFile(join(OUT_DIR, 'days.json'), JSON.stringify(outDays));
await writeFile(join(OUT_DIR, 'control.json'), controlJson);
await writeFile(join(OUT_DIR, 'sources.json'), JSON.stringify(sources));
await writeFile(join(OUT_DIR, 'basemap.json'), JSON.stringify(basemap));
await writeFile(join(here, 'out/crosscheck.md'), `${report.join('\n')}\n`);

const stepCount = outDays.reduce((n, d) => n + d.steps.length, 0);
const kb = (s) => `${(s.length / 1024).toFixed(0)} KB`;
console.log(`steps ${stepCount}, snapshots ${Object.keys(control).length}; days.json ${kb(JSON.stringify(outDays))}, control.json ${kb(controlJson)} (${(controlGzip / 1024).toFixed(0)} KB gzip)`);
