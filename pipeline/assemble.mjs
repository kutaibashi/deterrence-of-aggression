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
import { ACTORS, controlAreas, inGeometry } from './lib/control.mjs';
import { makeProjection, projectPoint, toPath } from './lib/project.mjs';
import { validate } from './lib/validate.mjs';
import { arrowD } from './lib/arrow.mjs';
import { buildSnapshots, loadContext } from './lib/snapshots.mjs';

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

const errors = validate(days, sources);
if (errors.length) {
    console.error(`content invalid, nothing written:\n  ${errors.join('\n  ')}`);
    process.exit(1);
}

const proj = makeProjection(adm0);
const ctx = await loadContext(POINTS_FILE);
const { country } = ctx;

/** The step's arrow from `from` to `to` (lon/lat); see lib/arrow.mjs for the curve and minimum length. */
function arrowPath({ from, to, kind }) {
    return { d: arrowD(projectPoint(proj, ...from), projectPoint(proj, ...to)), ...(kind ? { kind } : {}) };
}

const snapshots = buildSnapshots(days, ctx);
const control = {};
const outDays = [];
const dayEnds = [];

let k = 0;
for (const day of days) {
    const steps = [];
    const shareStart = snapshots[k].shareBefore;
    for (const step of day.steps) {
        const snap = snapshots[k++];
        if (snap.fresh) {
            control[step.id] = Object.fromEntries(ACTORS.map((a) => [a, toPath(snap.areas[a], proj)]));
            // The ground the liberating forces took in this step (the board flashes it once); lazy, with the snapshot.
            const gain = toPath(snap.gain, proj);
            if (gain) control[step.id].gain = gain;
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
            control: snap.control,
            // Percentage of Syria's ground held by the liberating forces after this step.
            share: snap.share,
            sources: step.sources,
            ...(step.disputed ? { disputed: step.disputed } : {}),
        });
    }
    dayEnds.push({ day: day.day, date: day.date, points: snapshots[k - 1].points });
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
