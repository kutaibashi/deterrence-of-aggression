import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { CONTROL_PACK_FORMAT, fromRuns, packControl, toRuns, unpackControl } from '../lib/packControl.mjs';

test('toRuns folds index steps of +1 and -1 into runs, and fromRuns unfolds them', () => {
    const idx = [3, 4, 5, 9, 8, 7, 7, 20, 2];
    const runs = toRuns(idx);
    assert.deepEqual(runs, [3, 5, 9, 7, 7, 7, 20, 20, 2, 2]);
    assert.deepEqual(fromRuns(runs), idx);
    assert.deepEqual(toRuns([]), []);
});

test('a packed control file unpacks to the same snapshots, sharing points and rings', () => {
    const sq = [[36, 35], [36.1, 35], [36.1, 35.1], [36, 35.1], [36, 35]];
    const control = {
        d1s1: { liberated: [[sq]], regime: [[[[37, 34], [37.5, 34], [37.5, 34.5], [37, 34]]]], front: [[[36.1, 35], [36.1, 35.1]]] },
        d1s2: { liberated: [[sq], [[[38, 33], [38.2, 33], [38, 33.2], [38, 33]]]], gain: [[sq]] },
    };
    const packed = packControl(control);
    assert.equal(packed.format, CONTROL_PACK_FORMAT);
    assert.equal(packed.points.length / 2, 4 + 3 + 3);
    assert.deepEqual(packed.steps.d1s1.liberated, packed.steps.d1s2.gain);
    assert.deepEqual(unpackControl(JSON.parse(JSON.stringify(packed))), control);
});

test('unpack refuses a file in another format', () => {
    assert.throws(() => unpackControl({ d1s1: {} }), /control-pack-1/);
});

test('the shipped control.json is packed and small', () => {
    const body = readFileSync(fileURLToPath(new URL('../../diorama/public/data/control.json', import.meta.url)), 'utf8');
    const packed = JSON.parse(body);
    const control = unpackControl(packed);
    // Counted from the data, not hard-coded: every snapshot belongs to a step, and every step that changes
    // ground (a captured place or a flip) has one. A strike-only step (capture: false) has none.
    const days = JSON.parse(readFileSync(fileURLToPath(new URL('../content/days.json', import.meta.url)), 'utf8'));
    const steps = days.flatMap((d) => d.steps);
    const ids = new Set(steps.map((s) => s.id));
    for (const k of Object.keys(control)) assert.ok(ids.has(k), `snapshot ${k} has no step`);
    for (const s of steps) {
        const changes = (s.flips?.length ?? 0) > 0 || (s.places ?? []).some((p) => p.capture !== false);
        if (changes) assert.ok(s.id in control, `step ${s.id} changes ground but has no snapshot`);
    }
    assert.deepEqual(packControl(control), packed);
    // The ground traced off the episode maps (holds and paint stamps) adds outline detail: 150 KB raw, still under 40 KB sent.
    assert.ok(body.length < 150 * 1024, `control.json ${body.length} bytes`);
    assert.ok(gzipSync(body).length < 40 * 1024);
});
