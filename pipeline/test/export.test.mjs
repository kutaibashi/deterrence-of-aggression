// buildSnapshots (lib/snapshots.mjs) is shared by assemble.mjs and export-diorama.mjs. Its shares must match what the
// first board shipped, step for step: the guard that moving the snapshot loop out of assemble.mjs changed nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildSnapshots, loadContext } from '../lib/snapshots.mjs';

const read = async (p) => JSON.parse(await readFile(new URL(`../${p}`, import.meta.url), 'utf8'));

test('buildSnapshots gives the shipped share for every step', async () => {
    const days = await read('content/days.json');
    const shipped = await read('../syrianzone/resources/data/war-room/days.json');
    // Steps were later reordered within their day to follow their real local times; the first board keeps the order
    // it shipped with, so rebuild in that order (same ids, same days) before comparing.
    const rank = new Map(shipped.flatMap((d) => d.steps.map((s, i) => [s.id, i])));
    const inShippedOrder = days.map((d) => ({ ...d, steps: [...d.steps].sort((a, b) => rank.get(a.id) - rank.get(b.id)) }));
    // npm run assemble builds the first board with --overview (the Wikipedia overview module as baseline points).
    const snaps = buildSnapshots(inShippedOrder, await loadContext('raw/module-baseline.lua'));
    const expected = shipped.flatMap((d) => d.steps.map((s) => [s.id, s.share, s.control]));
    assert.deepEqual(snaps.map((s) => [s.stepId, s.share, s.control]), expected);
    assert.deepEqual(shipped.map((d) => d.shareStart), inShippedOrder.map((d) => snaps.find((s) => s.stepId === d.steps[0].id).shareBefore));
});
