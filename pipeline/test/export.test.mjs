// buildSnapshots (lib/snapshots.mjs) builds every step's control snapshot. Its shares must match what the first board
// shipped, step for step (test/fixtures/days-first-board-shipped.json, a copy of that board's days.json): the guard
// that the snapshot code has not drifted since.
// It reads the content as it stood when the first board shipped (test/fixtures/days-first-board.json): the diorama's
// content has since been corrected against the army's episode maps, and this test guards the code, not the content.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildSnapshots, loadContext } from '../lib/snapshots.mjs';

const read = async (p) => JSON.parse(await readFile(new URL(`../${p}`, import.meta.url), 'utf8'));

test('buildSnapshots gives the shipped share for every step', async () => {
    const days = await read('test/fixtures/days-first-board.json');
    const shipped = await read('test/fixtures/days-first-board-shipped.json');
    // Steps were later reordered within their day to follow their real local times; the first board keeps the order
    // it shipped with, so rebuild in that order (same ids, same days) before comparing.
    // Facts corrected since (d4s9 split out of d4s8 for Nubl and al-Zahraa) are not on the first board either, so each
    // step keeps the places it shipped with and steps it never had are left out: this guards the code, not the content.
    const rank = new Map(shipped.flatMap((d) => d.steps.map((s, i) => [s.id, i])));
    // The first board ships projected places (x, y); take each place's coordinates from the current content by name.
    const whereIs = new Map(days.flatMap((d) => d.steps.flatMap((s) => s.places.map(({ nameAr, lat, lon, radiusKm, approx }) => [nameAr, { lat, lon, radiusKm, approx }]))));
    const where = (s, name) => { const q = s.places.find((x) => x.nameAr === name); return q && { lat: q.lat, lon: q.lon, radiusKm: q.radiusKm, approx: q.approx }; };
    const shippedStep = new Map(shipped.flatMap((d) => d.steps.map((s) => [s.id, s])));
    // Steps taken off the board since (d8s1, sourced only to SOHR) are put back from the shipped file, without flips.
    const inShippedOrder = days.map((d, di) => ({
        ...d,
        steps: [
            ...d.steps.filter((s) => rank.has(s.id)),
            ...shipped[di].steps.filter((s) => !d.steps.some((c) => c.id === s.id)).map((s) => ({ id: s.id, arrows: [], places: [] })),
        ]
            .sort((a, b) => rank.get(a.id) - rank.get(b.id))
            .map((s) => ({ ...s, places: shippedStep.get(s.id).places.map((p) => ({ ...((s.places.length && where(s, p.nameAr)) || whereIs.get(p.nameAr)), ...p })) })),
    }));
    // The first board was built with --overview (the Wikipedia overview module as baseline points).
    const snaps = buildSnapshots(inShippedOrder, await loadContext('raw/module-baseline.lua'));
    const expected = shipped.flatMap((d) => d.steps.map((s) => [s.id, s.share, s.control]));
    assert.deepEqual(snaps.map((s) => [s.stepId, s.share, s.control]), expected);
    assert.deepEqual(shipped.map((d) => d.shareStart), inShippedOrder.map((d) => snaps.find((s) => s.stepId === d.steps[0].id).shareBefore));
});
