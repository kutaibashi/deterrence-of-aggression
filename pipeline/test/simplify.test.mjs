import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simplifyRing, simplifyGeometry } from '../lib/simplify.mjs';

test('simplifyRing drops points closer than the tolerance to the line and keeps the ring closed', () => {
    const ring = [[0, 0], [1, 0.001], [2, 0], [2, 2], [1, 2.001], [0, 2], [0, 0]];
    const out = simplifyRing(ring, 0.01);
    assert.deepEqual(out, [[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]);
});

test('simplifyRing keeps points farther than the tolerance', () => {
    const ring = [[0, 0], [1, 0.5], [2, 0], [2, 2], [0, 2], [0, 0]];
    assert.equal(simplifyRing(ring, 0.01).length, 6);
});

test('simplifyGeometry never collapses a ring below 4 positions', () => {
    const tiny = { type: 'Polygon', coordinates: [[[0, 0], [0.001, 0], [0.001, 0.001], [0, 0]]] };
    const out = simplifyGeometry(tiny, 1);
    assert.equal(out.coordinates[0].length, 4);
});
