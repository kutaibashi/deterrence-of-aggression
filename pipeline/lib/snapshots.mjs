// One control snapshot per step: baseline control points plus the cumulative authored flips, as lon/lat areas.
// Shared by assemble.mjs (the first board, projected to SVG paths) and export-diorama.mjs (lon/lat for the 3D page).
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseModule } from './parseModule.mjs';
import polygonClipping from 'polygon-clipping';
import { applyFlips, controlAreas, gainedArea, shareOf, snap } from './control.mjs';
import { simplifyGeometry, OUTLINE_TOLERANCE } from './simplify.mjs';
import { planStamps } from './stamps.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Share of a subdistrict's towns that must be held before the whole subdistrict is painted. */
export const STAMP_QUORUM = 0.6;

/**
 * Reads the raw inputs a snapshot run needs (paths relative to pipeline/).
 * @param pointsFile the baseline control points: raw/module-baseline.lua (--overview) or raw/gazetteer-detailed.lua
 */
export async function loadContext(pointsFile) {
    const readJson = async (p) => JSON.parse(await readFile(join(root, p), 'utf8'));
    const [adm0, adm1, adm3, module] = await Promise.all([
        readJson('raw/syria-adm0.geojson'),
        readJson('raw/syria-adm1.geojson'),
        readJson('raw/syria-adm3.geojson'),
        readFile(join(root, pointsFile), 'utf8'),
    ]);
    return {
        baseline: parseModule(module).filter((p) => p.actor),
        // Control areas are clipped to the simplified outline that the basemaps draw.
        country: simplifyGeometry(adm0.features[0].geometry, OUTLINE_TOLERANCE),
        adm1,
        // Subdistricts (ADM3), simplified like the outline: a capture that closes a subdistrict paints it whole (lib/stamps.mjs).
        subdistricts: adm3.features.map((f) => ({ name: f.properties.shapeName, geometry: simplifyGeometry(f.geometry, OUTLINE_TOLERANCE) })),
    };
}

/**
 * Holds (step.holds: [{ area, actor?, until }]): from the step that declares a hold up to (not including) step `until`,
 * the liberated ground inside `area` (a lon/lat MultiPolygon) goes to `actor` (default regime). A hold keeps ground the
 * episode maps still show in the regime's hands off the liberated side while the control points around it have already
 * flipped; it never touches another actor's ground, and it moves no control point.
 * @returns the areas with the holds applied (input untouched)
 */
export function applyHolds(areas, holds) {
    let out = areas;
    for (const h of holds) {
        if (!out.liberated?.length) break;
        const taken = snap(polygonClipping.intersection(out.liberated, h.area));
        if (!taken.length) continue;
        const actor = h.actor ?? 'regime';
        const rest = snap(polygonClipping.difference(out.liberated, h.area));
        out = { ...out, liberated: rest.length ? rest : null, [actor]: snap(polygonClipping.union(...(out[actor]?.length ? [out[actor]] : []), taken)) };
    }
    return out;
}

/**
 * @param days authored days (content/days.json, places with lat/lon)
 * @param ctx from loadContext: { baseline, country, adm1, subdistricts }
 * @returns one entry per step, in order: { stepId, control, fresh, areas, gain, share, shareBefore, points }
 *   control: id of the step whose snapshot holds after this step (fresh: this step made a new one);
 *   areas: lon/lat MultiPolygon per actor; gain: ground the liberating forces took in this step (null on the first
 *   snapshot and when nothing changed); share / shareBefore: % of the ground held by the liberating forces after / before
 *   the step; points: control points after the step.
 */
export function buildSnapshots(days, { baseline, country, adm1, subdistricts }) {
    const governorate = (name) => {
        const f = adm1.features.find((x) => x.properties.shapeName === name);
        if (!f) throw new Error(`unknown governorate "${name}"`);
        return f.geometry;
    };
    const stamps = planStamps(days, subdistricts);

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
            const { adm1: region, ...rest } = f;
            flips.push(region ? { ...rest, region: governorate(region) } : rest);
        }
        return [...flips, ...stampFlips];
    }

    let points = baseline;
    let pointAreas = null;
    let active = [];
    let lastControlKey = null;
    // The ground held before the first step, so day 1 knows its starting share.
    let lastAreas = controlAreas(baseline, country);
    let lastShare = shareOf(lastAreas, 'liberated');
    const out = [];
    for (const day of days) {
        for (const step of day.steps) {
            const shareBefore = lastShare;
            const flips = stepFlips(step);
            const ending = active.filter((h) => h.until === step.id);
            const starting = step.holds ?? [];
            active = [...active.filter((h) => h.until !== step.id), ...starting];
            let gain = null;
            const fresh = Boolean(flips.length || ending.length || starting.length || lastControlKey === null);
            if (fresh) {
                if (flips.length || !pointAreas) {
                    points = applyFlips(points, flips);
                    pointAreas = controlAreas(points, country);
                }
                const areas = applyHolds(pointAreas, active);
                // The opening map is the baseline, not a capture: no gain on the first snapshot.
                gain = lastControlKey === null ? null : gainedArea(lastAreas, areas, 'liberated');
                lastControlKey = step.id;
                lastAreas = areas;
                lastShare = shareOf(areas, 'liberated');
            }
            out.push({ stepId: step.id, control: lastControlKey, fresh, areas: lastAreas, gain, share: lastShare, shareBefore, points });
        }
    }
    return out;
}
