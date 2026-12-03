// Diorama-only control overlays (lib/overlay.mjs, content/control-diorama.json): the SDF pocket at Tal Rifaat and Menagh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { applyOverlays, validateOverlays } from '../lib/overlay.mjs';
import { buildSnapshots, loadContext } from '../lib/snapshots.mjs';
import { inGeometry, shareOf } from '../lib/control.mjs';

const read = async (p) => JSON.parse(await readFile(new URL(`../${p}`, import.meta.url), 'utf8'));
const sq = (w, s, e, n) => [[[w, s], [e, s], [e, n], [w, n], [w, s]]];
const at = (mp, lon, lat) => !!mp && inGeometry(lon, lat, { type: 'MultiPolygon', coordinates: mp });

const DAYS = [{ steps: [
    { id: 'd1s1', places: [{ nameAr: 'أ', capture: true }] },
    { id: 'd1s2', places: [{ nameAr: 'ب', capture: false }] },
    { id: 'd1s3', places: [{ nameAr: 'ج' }] },
] }];
const OK = { id: 'p', actor: 'sdf', until: 'd1s3', sources: ['s1'], area: [sq(37, 36, 37.2, 36.2)] };
const ids = new Set(['s1']);

test('a well-formed overlay is valid', () => {
    assert.deepEqual(validateOverlays([OK], DAYS, ids), []);
});

test('validation rejects liberated, unknown or snapshot-less until steps, unknown sources and bad rings', () => {
    const errs = (o) => validateOverlays([{ ...OK, ...o }], DAYS, ids).join('\n');
    assert.match(errs({ actor: 'liberated' }), /may not paint liberated/);
    assert.match(errs({ actor: 'kurds' }), /actor "kurds"/);
    assert.match(errs({ until: 'd9s9' }), /unknown until step/);
    assert.match(errs({ until: 'd1s2' }), /makes no new snapshot/);
    assert.match(errs({ sources: ['nope'] }), /unknown source "nope"/);
    assert.match(errs({ sources: [] }), /no sources/);
    assert.match(errs({ area: [[[[37, 36], [37.2, 36], [37.2, 36.2], [37, 36.2]]]] }), /not closed/);
    assert.match(errs({ area: [sq(30, 36, 31, 37)] }), /outside Syria/);
    assert.match(validateOverlays([OK, OK], DAYS, ids).join('\n'), /duplicate id/);
});

test('before its until step the overlay takes non-liberated ground inside its area; from it on, nothing changes', () => {
    const areas = { liberated: [sq(36.9, 36, 37.1, 36.4)], regime: [sq(37.1, 36, 37.5, 36.4)], sdf: null, isis: null, sfa: null, idf: null };
    const stepIndex = new Map([['d1s1', 0], ['d1s2', 1], ['d1s3', 2]]);
    const o = { ...OK, area: [sq(37, 36.1, 37.3, 36.3)] };
    const before = applyOverlays(areas, 1, [o], stepIndex);
    assert.ok(at(before.sdf, 37.2, 36.2), 'regime ground in the area goes to the SDF');
    assert.ok(!at(before.regime, 37.2, 36.2));
    assert.ok(at(before.regime, 37.4, 36.2), 'regime ground outside the area stays');
    assert.ok(at(before.liberated, 37.05, 36.2), 'liberated ground in the area is never touched');
    assert.ok(!at(before.sdf, 37.05, 36.2));
    assert.equal(shareOf(before, 'liberated'), shareOf(areas, 'liberated'));
    assert.equal(applyOverlays(areas, 2, [o], stepIndex), areas);
});

test('the Shahba pocket: Menagh and Tal Rifaat are SDF-held until d5s5, liberated from it; shares unchanged', async () => {
    const days = await read('content/days.json');
    const sources = [...(await read('content/sources.json')), ...(await read('content/sources-diorama.json'))];
    const overlays = await read('content/control-diorama.json');
    assert.deepEqual(validateOverlays(overlays, days, new Set(sources.map((s) => s.id))), []);
    const snaps = buildSnapshots(days, await loadContext('raw/module-baseline.lua'));
    const stepIndex = new Map(snaps.map((s, i) => [s.stepId, i]));
    const d5s5 = stepIndex.get('d5s5');
    const MENAGH = [37.04, 36.52];
    const TAL_RIFAAT = [37.097, 36.473];
    for (const [i, s] of snaps.entries()) {
        const areas = applyOverlays(s.areas, i, overlays, stepIndex);
        const holder = i < d5s5 ? 'sdf' : 'liberated';
        assert.ok(at(areas[holder], ...MENAGH), `${s.stepId}: Menagh held by ${holder}`);
        assert.ok(at(areas[holder], ...TAL_RIFAAT), `${s.stepId}: Tal Rifaat held by ${holder}`);
        assert.equal(shareOf(areas, 'liberated'), s.share, `${s.stepId}: share unchanged`);
    }
});
