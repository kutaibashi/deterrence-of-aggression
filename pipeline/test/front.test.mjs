import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frontLine } from '../lib/front.mjs';

/** A lon/lat square as a polygon-clipping MultiPolygon. */
const square = (lon, lat, size) => [[[[lon, lat], [lon + size, lat], [lon + size, lat + size], [lon, lat + size], [lon, lat]]]];

test('two squares sharing an edge: one polyline along the shared edge', () => {
    const liberated = square(36, 35, 0.5);
    const regime = square(36.5, 35, 0.5);
    const front = frontLine(liberated, regime);
    assert.equal(front.length, 1);
    for (const [lon] of front[0]) assert.ok(Math.abs(lon - 36.5) < 0.01, `point off the shared edge: ${lon}`);
    const lats = front[0].map(([, lat]) => lat).sort((a, b) => a - b);
    assert.ok(Math.abs(lats[0] - 35) < 0.01 && Math.abs(lats.at(-1) - 35.5) < 0.01, 'covers the whole shared edge');
});

test('disjoint squares 50 km apart: no front', () => {
    // 0.55° of longitude at 35°N is about 50 km.
    assert.deepEqual(frontLine(square(36, 35, 0.3), square(36.85, 35, 0.3)), []);
});

test('a liberated square inside a larger regime square: the whole ring', () => {
    const liberated = square(36.2, 35.2, 0.2);
    const front = frontLine(liberated, square(36, 35, 1));
    assert.equal(front.length, 1);
    const ring = liberated[0][0];
    assert.equal(front[0].length, ring.length);
    assert.deepEqual(front[0][0], front[0].at(-1), 'closed');
    for (const p of ring) assert.ok(front[0].some((q) => q[0] === p[0] && q[1] === p[1]), `corner ${p} missing`);
});

test('no regime or no liberated area: no front', () => {
    assert.deepEqual(frontLine(null, square(36, 35, 1)), []);
    assert.deepEqual(frontLine(square(36, 35, 1), null), []);
});

test('a regime pocket in a hole of the liberated area: the hole ring, whatever the winding', () => {
    const hole = [[36.4, 35.4], [36.4, 35.6], [36.6, 35.6], [36.6, 35.4], [36.4, 35.4]];
    const outer = square(36, 35, 1)[0][0];
    for (const rings of [[outer, hole], [[...outer].reverse(), [...hole].reverse()]]) {
        const front = frontLine([rings], square(36.4, 35.4, 0.2));
        assert.equal(front.length, 1);
        assert.equal(front[0].length, hole.length);
        for (const [lon, lat] of front[0]) assert.ok(lon >= 36.39 && lon <= 36.61 && lat >= 35.39 && lat <= 35.61);
    }
});
