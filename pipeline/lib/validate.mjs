// Validates resolved day content (places already carry lat/lon). Returns a list of error strings; empty means valid.
import { ACTORS, inGeometry } from './control.mjs';

export const KINDS = ['city', 'town', 'base', 'airport', 'crossing', 'road', 'area'];
/** Arrow kinds: none is an advance; `strike` is a drone strike's flight path (from the front, not a known launch site). */
export const ARROW_KINDS = ['strike'];
const BBOX = { minLat: 32.3, maxLat: 37.4, minLon: 35.6, maxLon: 42.4 };
const LATIN = /[A-Za-z]/;
export const HOW = ['fought', 'withdrawal', 'entered'];
export const EVENT_KINDS = ['airstrike', 'shelling', 'drone', 'raid'];
export const EVENT_BY = ['regime', 'russia', 'liberated'];
const EVENT_BOX = { minLat: 32, maxLat: 37.5, minLon: 35.5, maxLon: 42.5 };
/** A retreat shorter than this would not read as a column pulling back. */
export const RETREAT_MIN_KM = 5;

function arabicOnly(text, where, errs) {
    if (typeof text !== 'string') return;
    if (LATIN.test(text.replace(/\bM[45]\b/g, ''))) errs.push(`${where}: Latin letters in an Arabic field`);
}

/** Checks a lon/lat MultiPolygon (closed rings of at least 4 points, inside the map box); true when it is sound. */
function checkArea(polys, where, errs) {
    const before = errs.length;
    if (!Array.isArray(polys) || !polys.length) return void errs.push(`${where}: area missing`), false;
    for (const poly of polys) {
        for (const ring of Array.isArray(poly) ? poly : [null]) {
            if (!Array.isArray(ring) || ring.length < 4) {
                errs.push(`${where}: a ring needs at least 4 points`);
                continue;
            }
            const [a, b] = [ring[0], ring[ring.length - 1]];
            if (a[0] !== b[0] || a[1] !== b[1]) errs.push(`${where}: ring not closed`);
            if (ring.some(([lon, lat]) => !(lat >= BBOX.minLat && lat <= BBOX.maxLat && lon >= BBOX.minLon && lon <= BBOX.maxLon))) errs.push(`${where}: point outside Syria`);
        }
    }
    return errs.length === before;
}

/**
 * @param dioramaSources optional list from content/sources-diorama.json (diorama-only sources; assemble.mjs never
 *   reads it). When given, event and place source ids must exist in sources ∪ dioramaSources. When omitted (the
 *   assemble path), event and place ids are not resolved; step sources always come from sources.json alone.
 */
export function validate(days, sources, dioramaSources) {
    const errs = [];
    const sourceIds = new Set(sources.map((s) => s.id));
    const extraIds = dioramaSources ? new Set(dioramaSources.map((s) => s.id)) : null;
    for (const id of extraIds ?? []) if (sourceIds.has(id)) errs.push(`source id "${id}" in both sources.json and sources-diorama.json`);
    const knownExtra = (id) => !extraIds || sourceIds.has(id) || extraIds.has(id);
    const seen = new Set();
    const stepOrder = new Map(days.flatMap((d) => d.steps ?? []).map((s, i) => [s.id, i]));

    if (days.length !== 12) errs.push(`expected 12 days, found ${days.length}`);
    days.forEach((day, i) => {
        const expected = new Date(Date.UTC(2024, 10, 27 + i)).toISOString().slice(0, 10);
        if (day.day !== i + 1) errs.push(`day ${i + 1}: day number is ${day.day}`);
        if (day.date !== expected) errs.push(`day ${i + 1} date ${day.date}, expected ${expected}`);
        for (const f of ['weekdayAr', 'headlineAr', 'narrativeAr']) arabicOnly(day[f], `day ${day.day} ${f}`, errs);
        if (day.quote) arabicOnly(day.quote.textAr, `day ${day.day} quote`, errs);
        for (const s of day.stats ?? []) arabicOnly(s.labelAr, `day ${day.day} stat`, errs);

        let lastTime = null;
        for (const step of day.steps) {
            const m = /^d(\d+)s(\d+)$/.exec(step.id);
            if (!m || Number(m[1]) !== day.day) errs.push(`step ${step.id}: id does not match day ${day.day}`);
            if (seen.has(step.id)) errs.push(`duplicate step id "${step.id}"`);
            seen.add(step.id);
            if (step.time !== null) {
                if (!/^\d{2}:\d{2}$/.test(step.time)) errs.push(`step ${step.id}: bad time "${step.time}"`);
                else if (lastTime && step.time < lastTime) errs.push(`step ${step.id}: time ${step.time} before ${lastTime}`);
                else lastTime = step.time;
            }
            arabicOnly(step.labelAr, `step ${step.id} label`, errs);
            if (step.celebrate !== undefined) arabicOnly(step.celebrate, `step ${step.id} celebrate`, errs);
            if (step.disputed) arabicOnly(step.disputed, `step ${step.id} disputed`, errs);
            if (!step.sources?.length) errs.push(`step ${step.id}: no sources`);
            for (const s of step.sources ?? []) if (!sourceIds.has(s)) errs.push(`step ${step.id}: unknown source "${s}"`);
            // The diorama flies a drone and lands an impact for every strike arrow: only where a sourced drone strike
            // is on record in the same step (fighting only where sourced).
            const sourcedDrone = (step.events ?? []).some((e) => e?.kind === 'drone' && Array.isArray(e.sources) && e.sources.length > 0);
            (step.arrows ?? []).forEach((a, i) => {
                const where = `step ${step.id} arrow ${i + 1}`;
                if (a.kind !== undefined && !ARROW_KINDS.includes(a.kind)) errs.push(`${where}: kind "${a.kind}"`);
                if (a.kind === 'strike' && !sourcedDrone) errs.push(`${where}: strike arrow without a sourced drone event in its step`);
                for (const end of ['from', 'to']) {
                    const v = a[end];
                    if (!Array.isArray(v) || v.length !== 2) errs.push(`${where}: ${end} missing`);
                    else if (!(v[1] >= BBOX.minLat && v[1] <= BBOX.maxLat && v[0] >= BBOX.minLon && v[0] <= BBOX.maxLon)) errs.push(`${where}: ${end} outside Syria [${v}]`);
                }
            });
            (step.events ?? []).forEach((e, i) => {
                const where = `step ${step.id} event ${i + 1}`;
                if (!EVENT_KINDS.includes(e.kind)) errs.push(`${where}: kind "${e.kind}"`);
                if (!EVENT_BY.includes(e.by)) errs.push(`${where}: by "${e.by}"`);
                if (!(e.lat >= EVENT_BOX.minLat && e.lat <= EVENT_BOX.maxLat && e.lon >= EVENT_BOX.minLon && e.lon <= EVENT_BOX.maxLon)) {
                    errs.push(`${where}: outside Syria (${e.lat}, ${e.lon})`);
                }
                if (typeof e.nameAr !== 'string' || !e.nameAr.trim()) errs.push(`${where}: nameAr missing`);
                else arabicOnly(e.nameAr, `${where} name`, errs);
                if (!e.sources?.length) errs.push(`${where}: no sources`);
                for (const s of e.sources ?? []) if (!knownExtra(s)) errs.push(`${where}: unknown source "${s}"`);
            });
            (step.holds ?? []).forEach((h, i) => {
                const where = `step ${step.id} hold ${i + 1}`;
                const actor = h?.actor ?? 'regime';
                if (!ACTORS.includes(actor) || actor === 'liberated') errs.push(`${where}: actor "${actor}"`);
                const at = stepOrder.get(step.id);
                if (!(stepOrder.get(h?.until) > at)) errs.push(`${where}: until "${h?.until}" is not a later step`);
                checkArea(h?.area, where, errs);
            });
            (step.flips ?? []).forEach((f, i) => {
                if (!f?.stamp) return;
                const where = `step ${step.id} flip ${i + 1}`;
                const g = f.stamp;
                const polys = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : null;
                if (!polys) return void errs.push(`${where}: stamp must be a Polygon or MultiPolygon`);
                if (!ACTORS.includes(f.actor)) errs.push(`${where}: actor "${f.actor}"`);
                if (checkArea(polys, where, errs) && !inGeometry(f.lon, f.lat, g)) errs.push(`${where}: stamp anchor outside its area`);
            });
            for (const p of step.places ?? []) {
                arabicOnly(p.nameAr, `step ${step.id} place`, errs);
                if (!ACTORS.includes(p.actor)) errs.push(`step ${step.id} ${p.nameAr}: actor "${p.actor}"`);
                if (!KINDS.includes(p.kind)) errs.push(`step ${step.id} ${p.nameAr}: kind "${p.kind}"`);
                if (p.how !== undefined) {
                    if (!HOW.includes(p.how)) errs.push(`step ${step.id} ${p.nameAr}: how "${p.how}"`);
                    else if (p.capture === false) errs.push(`step ${step.id} ${p.nameAr}: how on a place that is not a capture`);
                }
                if (p.sources !== undefined) {
                    if (!Array.isArray(p.sources) || !p.sources.length) errs.push(`step ${step.id} ${p.nameAr}: sources must be a non-empty list`);
                    else for (const s of p.sources) if (!knownExtra(s)) errs.push(`step ${step.id} ${p.nameAr}: unknown source "${s}"`);
                }
                if (p.quiet !== undefined && p.quiet !== true) errs.push(`step ${step.id} ${p.nameAr}: quiet must be true`);
                // Regime collapse (diorama): where the regime column pulled back to, and equipment it left behind. Both
                // describe the regime leaving a capture, and both need the place's own sources.
                const leaving = p.capture !== false && p.actor !== 'regime';
                if (p.retreatTo !== undefined) {
                    const v = p.retreatTo;
                    if (!Array.isArray(v) || v.length !== 2 || !v.every(Number.isFinite)) errs.push(`step ${step.id} ${p.nameAr}: retreatTo must be [lon, lat]`);
                    else if (!(v[1] >= EVENT_BOX.minLat && v[1] <= EVENT_BOX.maxLat && v[0] >= EVENT_BOX.minLon && v[0] <= EVENT_BOX.maxLon)) errs.push(`step ${step.id} ${p.nameAr}: retreatTo outside the map [${v}]`);
                    else if (Math.hypot((v[0] - p.lon) * 111.32 * Math.cos((p.lat * Math.PI) / 180), (v[1] - p.lat) * 110.57) < RETREAT_MIN_KM) errs.push(`step ${step.id} ${p.nameAr}: retreatTo closer than ${RETREAT_MIN_KM} km`);
                    if (!leaving) errs.push(`step ${step.id} ${p.nameAr}: retreatTo only on a capture taken from the regime`);
                    if (!p.sources?.length) errs.push(`step ${step.id} ${p.nameAr}: retreatTo without the place's own sources`);
                }
                if (p.abandoned !== undefined) {
                    if (p.abandoned !== true) errs.push(`step ${step.id} ${p.nameAr}: abandoned must be true`);
                    if (!leaving) errs.push(`step ${step.id} ${p.nameAr}: abandoned only on a capture taken from the regime`);
                    if (!p.sources?.length) errs.push(`step ${step.id} ${p.nameAr}: abandoned without the place's own sources`);
                }
                if (!(p.lat >= BBOX.minLat && p.lat <= BBOX.maxLat && p.lon >= BBOX.minLon && p.lon <= BBOX.maxLon)) {
                    errs.push(`step ${step.id} ${p.nameAr}: outside Syria (${p.lat}, ${p.lon})`);
                }
            }
        }
    });
    return errs;
}
