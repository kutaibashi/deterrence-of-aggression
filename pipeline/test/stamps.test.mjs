import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planStamps, MAX_STAMP_KM2 } from '../lib/stamps.mjs';

// Two subdistricts side by side: A (small, ~0.1°×0.1°) and B (huge, 3°×3°).
const sq = (x, y, s) => ({ type: 'Polygon', coordinates: [[[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]]] });
const subs = [
    { name: 'A', geometry: sq(36, 35, 0.1) },
    { name: 'B', geometry: sq(37, 32, 3) },
];
const place = (nameAr, lon, lat, actor = 'liberated', extra = {}) => ({ nameAr, lon, lat, actor, ...extra });
const days = (stepsPlaces) => [{ steps: stepsPlaces.map((places, i) => ({ id: `d1s${i + 1}`, places })) }];

test('a subdistrict is stamped once, at its last capture', () => {
    const plan = planStamps(days([[place('a1', 36.02, 35.02)], [place('a2', 36.05, 35.05)]]), subs);
    assert.deepEqual([...plan.keys()], ['d1s2|a2']);
    assert.equal(plan.get('d1s2|a2').name, 'A');
});

test('a subdistrict whose last capture is not by the liberating forces is not stamped', () => {
    const plan = planStamps(days([[place('a1', 36.02, 35.02)], [place('a2', 36.05, 35.05, 'sdf')]]), subs);
    assert.equal(plan.size, 0);
});

test(`a subdistrict over ${MAX_STAMP_KM2} km² is not stamped`, () => {
    const plan = planStamps(days([[place('b1', 38, 33)]]), subs);
    assert.equal(plan.size, 0);
});

test('markers that capture nothing, and places marked scope radius, are not stamped and do not count as the last capture', () => {
    const plan = planStamps(days([[place('a1', 36.02, 35.02)], [place('strike', 36.05, 35.05, 'liberated', { capture: false })]]), subs);
    assert.deepEqual([...plan.keys()], ['d1s1|a1']);
    const opt = planStamps(days([[place('a1', 36.02, 35.02, 'liberated', { scope: 'radius' })]]), subs);
    assert.equal(opt.size, 0);
});

test('a place outside every subdistrict is ignored', () => {
    assert.equal(planStamps(days([[place('sea', 35, 35)]]), subs).size, 0);
});
