import { test } from 'node:test';
import assert from 'node:assert/strict';
import polygonClipping from 'polygon-clipping';
import { controlAreas, applyFlips } from '../lib/control.mjs';
import { makeProjection, toPath } from '../lib/project.mjs';

// A 2°×2° square "country" and a regime/liberated split down the middle.
const adm0 = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[36, 33], [38, 33], [38, 35], [36, 35], [36, 33]]] } };
const points = [];
for (let lon = 36.1; lon < 38; lon += 0.2) {
    for (let lat = 33.1; lat < 35; lat += 0.2) {
        points.push({ lat, lon, actor: lon < 37 ? 'liberated' : 'regime', name: '' });
    }
}

const area = (mp) => {
    let a = 0;
    for (const poly of mp ?? []) {
        poly.forEach((ring, i) => {
            let s = 0;
            for (let k = 0; k < ring.length - 1; k++) s += ring[k][0] * ring[k + 1][1] - ring[k + 1][0] * ring[k][1];
            a += (i === 0 ? 1 : -1) * Math.abs(s / 2);
        });
    }
    return a;
};

test('areas of all actors cover adm0 within 0.5%', () => {
    const areas = controlAreas(points, adm0);
    const total = Object.values(areas).reduce((s, mp) => s + area(mp), 0);
    assert.ok(Math.abs(total - 4) / 4 < 0.005, `total ${total}`);
});

test('areas of different actors do not overlap', () => {
    const areas = controlAreas(points, adm0);
    const overlap = polygonClipping.intersection(areas.liberated, areas.regime);
    assert.ok(area(overlap) / 4 < 0.001);
});

test('a point flip with radius changes the actor of nearby points only', () => {
    const flipped = applyFlips(points, [{ lat: 34, lon: 37.5, actor: 'liberated', radiusKm: 25 }]);
    const near = flipped.filter((p) => Math.hypot(p.lat - 34, p.lon - 37.5) < 0.1);
    const far = flipped.filter((p) => p.lon > 37.85);
    assert.ok(near.length > 0 && near.every((p) => p.actor === 'liberated'));
    assert.ok(far.every((p) => p.actor === 'regime'));
});

test('a flip with no point within 3 km adds a point', () => {
    const flipped = applyFlips(points, [{ lat: 34.0, lon: 36.95, actor: 'sdf' }]);
    assert.equal(flipped.length, points.length + 1);
    assert.equal(flipped.at(-1).actor, 'sdf');
});

test('an "all" flip turns every point of one actor into another', () => {
    const flipped = applyFlips(points, [{ all: 'regime', actor: 'liberated' }]);
    assert.ok(flipped.every((p) => p.actor === 'liberated'));
});

test('a region flip turns points inside a polygon', () => {
    const region = { type: 'Polygon', coordinates: [[[37, 33], [38, 33], [38, 34], [37, 34], [37, 33]]] };
    const flipped = applyFlips(points, [{ region, actor: 'sdf' }]);
    assert.ok(flipped.filter((p) => p.lon > 37 && p.lat < 34).every((p) => p.actor === 'sdf'));
    assert.ok(flipped.filter((p) => p.lat > 34.05).every((p) => p.actor !== 'sdf'));
});

test('flips do not mutate the input points', () => {
    applyFlips(points, [{ all: 'regime', actor: 'liberated' }]);
    assert.ok(points.some((p) => p.actor === 'regime'));
});

test('toPath output starts with M and contains no NaN', () => {
    const proj = makeProjection(adm0);
    const d = toPath(controlAreas(points, adm0).liberated, proj);
    assert.match(d, /^M/);
    assert.doesNotMatch(d, /NaN/);
});

test('toPath of null is the empty string', () => {
    assert.equal(toPath(null, makeProjection(adm0)), '');
});

test('projection fits a counter-clockwise country to the board regardless of winding', () => {
    const proj = makeProjection(adm0);
    const [x0, y0] = proj([36, 35]);
    const [x1, y1] = proj([38, 33]);
    assert.ok(Math.abs(Math.min(x0, x1) - 20) < 1 || Math.abs(Math.min(y0, y1) - 20) < 1, `corner ${x0},${y0}`);
    assert.ok(x1 - x0 > 500, `width ${x1 - x0}`);
});
