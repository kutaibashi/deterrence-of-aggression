// Diorama-only control overlays (content/control-diorama.json). The control data comes from the Wikipedia module and
// feeds the first board too, which must not change; an overlay corrects the diorama's snapshots only, the way
// sources-diorama.json adds sources only the diorama cites. Step sources come from sources.json alone.
//
// An overlay is { id, actor, until, area, sources, note? }: from the first snapshot up to (not including) the snapshot
// made by step `until`, the ground inside `area` (a lon/lat MultiPolygon) that another non-liberated actor holds goes to
// `actor`. The liberated ground is never touched, so the liberating forces' share and gains stay what the first board shows.
import polygonClipping from 'polygon-clipping';
import { ACTORS, snap } from './control.mjs';

const BOX = { minLat: 32.3, maxLat: 37.4, minLon: 35.6, maxLon: 42.4 };

/**
 * @param overlays content/control-diorama.json
 * @param days authored days
 * @param sourceIds ids from sources.json and sources-diorama.json
 * @returns list of error strings; empty means valid
 */
export function validateOverlays(overlays, days, sourceIds) {
    const errs = [];
    if (!Array.isArray(overlays)) return ['control-diorama.json: expected a list'];
    const steps = days.flatMap((d) => d.steps);
    const seen = new Set();
    for (const o of overlays) {
        const where = `overlay ${o?.id ?? '?'}`;
        if (typeof o?.id !== 'string' || !o.id) errs.push(`${where}: id missing`);
        else if (seen.has(o.id)) errs.push(`${where}: duplicate id`);
        seen.add(o?.id);
        if (!ACTORS.includes(o?.actor)) errs.push(`${where}: actor "${o?.actor}"`);
        else if (o.actor === 'liberated') errs.push(`${where}: an overlay may not paint liberated ground`);
        const until = steps.find((s) => s.id === o?.until);
        if (!until) errs.push(`${where}: unknown until step "${o?.until}"`);
        // The overlay ends where a new snapshot starts; a step with no captures reuses the last snapshot.
        else if (!until.places?.some((p) => p.capture !== false) && !until.flips?.length) errs.push(`${where}: until step ${o.until} makes no new snapshot`);
        if (!o?.sources?.length) errs.push(`${where}: no sources`);
        for (const s of o?.sources ?? []) if (!sourceIds.has(s)) errs.push(`${where}: unknown source "${s}"`);
        const polys = Array.isArray(o?.area) ? o.area : [];
        if (!polys.length) errs.push(`${where}: area missing`);
        for (const poly of polys) {
            for (const ring of Array.isArray(poly) ? poly : [null]) {
                if (!Array.isArray(ring) || ring.length < 4) {
                    errs.push(`${where}: a ring needs at least 4 points`);
                    continue;
                }
                const [a, b] = [ring[0], ring[ring.length - 1]];
                if (a[0] !== b[0] || a[1] !== b[1]) errs.push(`${where}: ring not closed`);
                for (const [lon, lat] of ring) {
                    if (!(lat >= BOX.minLat && lat <= BOX.maxLat && lon >= BOX.minLon && lon <= BOX.maxLon)) {
                        errs.push(`${where}: point outside Syria [${lon}, ${lat}]`);
                        break;
                    }
                }
            }
        }
    }
    return errs;
}

/**
 * The areas (actor → MultiPolygon | null) with every overlay active at flat step index `index` applied.
 * @param stepIndex Map step id → flat index
 */
export function applyOverlays(areas, index, overlays, stepIndex) {
    let out = areas;
    for (const o of overlays) {
        if (!(index < stepIndex.get(o.until))) continue;
        const next = { ...out };
        const taken = [];
        for (const a of ACTORS) {
            if (a === 'liberated' || a === o.actor || !next[a]?.length) continue;
            // Snapped to 1e-5 degrees like lib/control.mjs: polygon-clipping fails on near-coincident edges.
            const cut = snap(polygonClipping.intersection(next[a], o.area));
            if (!cut.length) continue;
            taken.push(cut);
            const rest = snap(polygonClipping.difference(next[a], o.area));
            next[a] = rest.length ? rest : null;
        }
        if (taken.length) next[o.actor] = snap(polygonClipping.union(...(next[o.actor]?.length ? [next[o.actor]] : []), ...taken));
        out = next;
    }
    return out;
}
