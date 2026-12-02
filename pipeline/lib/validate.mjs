// Validates resolved day content (places already carry lat/lon). Returns a list of error strings; empty means valid.
import { ACTORS } from './control.mjs';

export const KINDS = ['city', 'town', 'base', 'airport', 'crossing', 'road', 'area'];
/** Arrow kinds: none is an advance; `strike` is a drone strike's flight path (from the front, not a known launch site). */
export const ARROW_KINDS = ['strike'];
const BBOX = { minLat: 32.3, maxLat: 37.4, minLon: 35.6, maxLon: 42.4 };
const LATIN = /[A-Za-z]/;

function arabicOnly(text, where, errs) {
    if (typeof text !== 'string') return;
    if (LATIN.test(text.replace(/\bM[45]\b/g, ''))) errs.push(`${where}: Latin letters in an Arabic field`);
}

export function validate(days, sources) {
    const errs = [];
    const sourceIds = new Set(sources.map((s) => s.id));
    const seen = new Set();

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
            if (step.disputed) arabicOnly(step.disputed, `step ${step.id} disputed`, errs);
            if (!step.sources?.length) errs.push(`step ${step.id}: no sources`);
            for (const s of step.sources ?? []) if (!sourceIds.has(s)) errs.push(`step ${step.id}: unknown source "${s}"`);
            (step.arrows ?? []).forEach((a, i) => {
                const where = `step ${step.id} arrow ${i + 1}`;
                if (a.kind !== undefined && !ARROW_KINDS.includes(a.kind)) errs.push(`${where}: kind "${a.kind}"`);
                for (const end of ['from', 'to']) {
                    const v = a[end];
                    if (!Array.isArray(v) || v.length !== 2) errs.push(`${where}: ${end} missing`);
                    else if (!(v[1] >= BBOX.minLat && v[1] <= BBOX.maxLat && v[0] >= BBOX.minLon && v[0] <= BBOX.maxLon)) errs.push(`${where}: ${end} outside Syria [${v}]`);
                }
            });
            for (const p of step.places ?? []) {
                arabicOnly(p.nameAr, `step ${step.id} place`, errs);
                if (!ACTORS.includes(p.actor)) errs.push(`step ${step.id} ${p.nameAr}: actor "${p.actor}"`);
                if (!KINDS.includes(p.kind)) errs.push(`step ${step.id} ${p.nameAr}: kind "${p.kind}"`);
                if (!(p.lat >= BBOX.minLat && p.lat <= BBOX.maxLat && p.lon >= BBOX.minLon && p.lon <= BBOX.maxLon)) {
                    errs.push(`step ${step.id} ${p.nameAr}: outside Syria (${p.lat}, ${p.lon})`);
                }
            }
        }
    });
    return errs;
}
