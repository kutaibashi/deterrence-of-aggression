import { test } from 'node:test';
import assert from 'node:assert/strict';
import polygonClipping from 'polygon-clipping';
import { controlAreas, applyFlips, gainedArea, shareOf } from '../lib/control.mjs';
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

test('a point flip with from only takes points of that actor', () => {
    const pts = [
        { lat: 36.2, lon: 37.13, actor: 'regime' },
        { lat: 36.21, lon: 37.15, actor: 'sdf' },
    ];
    const out = applyFlips(pts, [{ lat: 36.2, lon: 37.14, actor: 'liberated', radiusKm: 10, from: 'regime' }]);
    assert.deepEqual(out.map((p) => p.actor), ['liberated', 'sdf']);
});

test('toPath writes relative moves from rounded positions, so error does not accumulate', () => {
    const identity = (pt) => pt;
    const d = toPath([[[[10, 10], [20.04, 10], [20.04, 20.06], [10, 10]]]], identity);
    assert.equal(d, 'M10 10l10 0l0 10.1l-10-10.1Z');
});

test('an enclave flip turns points of one actor surrounded by another, in one pass', () => {
    const ring = (lat, lon, actor) => [0, 1, 2, 3, 4, 5].map((i) => ({ lat: lat + 0.05 * Math.cos(i), lon: lon + 0.05 * Math.sin(i), actor }));
    const pts = [
        { lat: 36.5, lon: 40.7, actor: 'regime', name: 'pocket' },
        ...ring(36.5, 40.7, 'sdf'),
        { lat: 33.5, lon: 36.3, actor: 'regime', name: 'far' },
        ...ring(33.5, 36.3, 'regime'),
    ];
    const out = applyFlips(pts, [{ enclave: 'regime', of: 'sdf', actor: 'sdf', min: 3 }]);
    assert.equal(out.find((p) => p.name === 'pocket').actor, 'sdf');
    assert.equal(out.find((p) => p.name === 'far').actor, 'regime');
});

test('an enclave flip can be limited to a region', () => {
    const pts = [{ lat: 0.5, lon: 0.5, actor: 'regime', name: 'in' }, { lat: 0.51, lon: 0.51, actor: 'sdf' }, { lat: 0.49, lon: 0.49, actor: 'sdf' }, { lat: 0.5, lon: 0.52, actor: 'sdf' }];
    const region = { type: 'Polygon', coordinates: [[[1, 1], [2, 1], [2, 2], [1, 2], [1, 1]]] };
    const out = applyFlips(pts, [{ enclave: 'regime', of: 'sdf', actor: 'sdf', min: 3, region }]);
    assert.equal(out[0].actor, 'regime');
});

// A subdistrict-sized square inside the regime half: 37.2–37.6 lon, 33.6–34.0 lat.
const sub = { type: 'Polygon', coordinates: [[[37.2, 33.6], [37.6, 33.6], [37.6, 34.0], [37.2, 34.0], [37.2, 33.6]]] };
const subMp = [sub.coordinates];
const inside = (mp, lon, lat) => (mp ?? []).some((poly) => {
    const ring = poly[0];
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
});

test('a stamp flip turns the holder\'s points in the subdistrict and adds an anchor carrying the stamp', () => {
    const out = applyFlips(points, [{ stamp: sub, lat: 33.8, lon: 37.4, actor: 'liberated' }]);
    const within = out.filter((p) => p.lon > 37.2 && p.lon < 37.6 && p.lat > 33.6 && p.lat < 34.0 && !p.stamp);
    assert.ok(within.length > 0);
    assert.ok(within.every((p) => p.actor === 'liberated'));
    const anchors = out.filter((p) => p.stamp);
    assert.equal(anchors.length, 1);
    assert.equal(anchors[0].actor, 'liberated');
});

test('a stamp gives its actor the whole subdistrict, exactly, and takes it from every other actor', () => {
    const areas = controlAreas(applyFlips(points, [{ stamp: sub, lat: 33.8, lon: 37.4, actor: 'liberated' }]), adm0);
    const lib = area(polygonClipping.intersection(areas.liberated, subMp));
    assert.ok(Math.abs(lib - area(subMp)) < 1e-9, `liberated covers ${lib} of ${area(subMp)}`);
    assert.equal(area(polygonClipping.intersection(areas.regime ?? [], subMp)), 0);
});

test('a stamp outside its subdistrict leaves Voronoi areas alone (no spill past the boundary)', () => {
    const areas = controlAreas(applyFlips(points, [{ stamp: sub, lat: 33.8, lon: 37.4, actor: 'liberated' }]), adm0);
    // 0.15° east of the subdistrict's edge is still regime.
    assert.ok(inside(areas.regime, 37.75, 33.8));
});

test('a stamp follows its anchor through later flips', () => {
    const flips = [{ stamp: sub, lat: 33.8, lon: 37.4, actor: 'sdf' }, { all: 'sdf', actor: 'liberated' }];
    const areas = controlAreas(applyFlips(points, flips), adm0);
    assert.ok(inside(areas.liberated, 37.4, 33.8));
    assert.equal(areas.sdf, null);
});

test('a stamp only takes the holder\'s points: another actor inside the subdistrict keeps its points', () => {
    const mixed = points.map((p) => (Math.abs(p.lon - 37.3) < 0.01 && Math.abs(p.lat - 33.7) < 0.01 ? { ...p, actor: 'sdf' } : p));
    const out = applyFlips(mixed, [{ stamp: sub, lat: 33.8, lon: 37.4, actor: 'liberated' }]);
    assert.ok(out.some((p) => p.actor === 'sdf'));
});

test('stamps survive nearly coincident edges (snapped to a 1e-5 grid before clipping)', () => {
    // A stamp whose edge runs a hair (1e-9°) inside the country edge: the shape that broke polygon-clipping in the first board's build.
    const edge = { type: 'Polygon', coordinates: [[[36.0 + 1e-9, 33.0 + 1e-9], [36.3, 33.0 + 1e-9], [36.3, 33.3], [36.0 + 1e-9, 33.3], [36.0 + 1e-9, 33.0 + 1e-9]]] };
    const flips = [{ stamp: edge, lat: 33.15, lon: 36.15, actor: 'sdf' }, { stamp: sub, lat: 33.8, lon: 37.4, actor: 'liberated' }];
    const areas = controlAreas(applyFlips(points, flips), adm0);
    const total = Object.values(areas).reduce((s, mp) => s + area(mp), 0);
    assert.ok(Math.abs(total - 4) / 4 < 0.005, `total ${total}`);
    for (const mp of Object.values(areas)) for (const poly of mp ?? []) for (const ring of poly) for (const [x, y] of ring) {
        assert.equal(Math.round(x * 1e5) / 1e5, x);
        assert.equal(Math.round(y * 1e5) / 1e5, y);
    }
});

test('a stamp with a quorum is skipped while most towns in its subdistrict are still held by the other side', () => {
    // The regime half's grid points inside `sub`: one flipped by a 3 km circle is far below 60%.
    const one = applyFlips(points, [{ lat: 33.7, lon: 37.3, actor: 'liberated', radiusKm: 3 }, { stamp: sub, lat: 33.7, lon: 37.3, actor: 'liberated', quorum: 0.6 }]);
    assert.equal(one.filter((p) => p.stamp).length, 0);
    assert.ok(one.some((p) => p.actor === 'regime' && p.lon > 37.2 && p.lon < 37.6 && p.lat > 33.6 && p.lat < 34.0));
});

test('a stamp with a quorum applies once most towns in its subdistrict are held', () => {
    const most = applyFlips(points, [
        { lat: 33.8, lon: 37.4, actor: 'liberated', radiusKm: 25 },
        { stamp: sub, lat: 33.8, lon: 37.4, actor: 'liberated', quorum: 0.6 },
    ]);
    assert.equal(most.filter((p) => p.stamp).length, 1);
});

test('gainedArea is the ground an actor holds now and did not hold before', () => {
    const before = controlAreas(points, adm0);
    const after = controlAreas(applyFlips(points, [{ stamp: sub, lat: 33.8, lon: 37.4, actor: 'liberated' }]), adm0);
    const gain = gainedArea(before, after, 'liberated');
    assert.ok(Math.abs(area(gain) - area(subMp)) < 1e-6, `gain ${area(gain)}`);
    assert.equal(gainedArea(after, after, 'liberated'), null);
    assert.equal(gainedArea(null, after, 'liberated'), null);
});

test('shareOf is the percentage of the country an actor holds, by ground area', () => {
    const areas = controlAreas(points, adm0);
    const lib = shareOf(areas, 'liberated');
    const reg = shareOf(areas, 'regime');
    assert.ok(lib > 0 && lib < 100, `liberated ${lib}`);
    assert.ok(Math.abs(lib + reg - 100) < 0.2, `liberated ${lib} + regime ${reg}`);
    assert.equal(shareOf(areas, 'idf'), 0);
    // A degree of longitude is shorter further north: the same 1°×1° square counts for less at 60°N than at 30°N.
    const sq = (lat) => ({ x: [[[[36, lat], [37, lat], [37, lat + 1], [36, lat + 1], [36, lat]]]], y: [[[[37, lat], [38, lat], [38, lat + 1], [37, lat + 1], [37, lat]]]] });
    assert.equal(shareOf(sq(30), 'x'), 50);
});

// A traced stamp (paint: true) carries ground read off a map: it paints its area exactly and nothing else.
const patch = { type: 'Polygon', coordinates: [[[37.5, 34.0], [37.55, 34.0], [37.55, 34.05], [37.5, 34.05], [37.5, 34.0]]] };
test('a paint-only stamp turns no points and its anchor claims no Voronoi cell', () => {
    const out = applyFlips(points, [{ stamp: patch, lat: 34.025, lon: 37.525, actor: 'liberated', from: 'regime', paint: true }]);
    assert.equal(out.filter((p) => !p.stamp && p.actor === 'liberated').length, points.filter((p) => p.actor === 'liberated').length);
    const areas = controlAreas(out, adm0);
    assert.ok(Math.abs(area(polygonClipping.intersection(areas.liberated, [patch.coordinates])) - area([patch.coordinates])) < 1e-9);
    // Without paint the anchor's own Voronoi cell would reach past 37.58.
    assert.ok(!inside(areas.liberated, 37.58, 34.025));
    assert.ok(!inside(areas.liberated, 37.525, 34.07));
});
