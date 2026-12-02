import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrowD, MIN_ARROW } from '../lib/arrow.mjs';

const ends = (d) => {
    const n = d.match(/-?\d+(\.\d+)?/g).map(Number);
    return { x1: n[0], y1: n[1], x2: n[4], y2: n[5] };
};

test('a long arrow keeps both ends', () => {
    assert.equal(arrowD([100, 100], [200, 100]), 'M100 100Q150 112 200 100');
});

test('a short arrow is lengthened backwards to MIN_ARROW, keeping its head on the target', () => {
    const { x1, y1, x2, y2 } = ends(arrowD([100, 100], [107, 100]));
    assert.deepEqual([x2, y2], [107, 100]);
    assert.ok(Math.abs(Math.hypot(x2 - x1, y2 - y1) - MIN_ARROW) < 0.2, `length ${Math.hypot(x2 - x1, y2 - y1)}`);
    assert.equal(y1, 100);
    assert.ok(x1 < 100);
});

test('MIN_ARROW is long enough to show a shaft behind a 14-unit head', () => {
    assert.ok(MIN_ARROW >= 40);
});
