import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toGrey, toMetreGrey } from '../lib/terrain.mjs';

test('toMetreGrey stores one grey step per whole metre and decodes to that metre + 0.5', () => {
    const heights = Float64Array.from([-2190.2, -1, -0.4, 0.3, 1, 3572.6]);
    const { grey, minM, maxM } = toMetreGrey(heights, -2190.2, 3572.6);
    assert.deepEqual([...grey], [1, 2190, 2191, 2191, 2192, 5764]);
    assert.equal(maxM - minM, 65535);
    // Decoded the page's way (diorama src/geo/world.ts decodeHeight): the sign of every height kept, 0 m above 0.
    const metres = [...grey].map((g) => minM + (g / 65535) * (maxM - minM));
    assert.deepEqual(metres, [-2189.5, -0.5, 0.5, 0.5, 1.5, 3573.5]);
});

test('toMetreGrey refuses a span wider than 16 bits', () => {
    assert.throws(() => toMetreGrey(Float64Array.from([0, 70000]), 0, 70000), /16 bits/);
});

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
