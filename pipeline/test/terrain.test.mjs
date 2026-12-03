import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toGrey } from '../lib/terrain.mjs';

test('toGrey maps metres to 16-bit grey, minM -> 0 and maxM -> 65535', () => {
    const g = toGrey(Float64Array.from([-100, 0, 100]), -100, 100);
    assert.ok(g instanceof Uint16Array);
    assert.deepEqual([...g], [0, 32768, 65535]);
});

test('toGrey rounds heights to whole metres first (the PNG compresses far better; the relief cannot show less)', () => {
    const g = toGrey(Float64Array.from([10.2, 9.8, 10.49, 10.51]), 0, 2000);
    assert.equal(g[0], g[1]);
    assert.equal(g[0], g[2]);
    assert.notEqual(g[2], g[3]);
    // Decoding gives back the whole metre to within one grey step.
    const step = 2000 / 65535;
    assert.ok(Math.abs((g[0] / 65535) * 2000 - 10) <= step);
});
