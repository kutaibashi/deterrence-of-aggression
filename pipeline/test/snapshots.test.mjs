// buildSnapshots on a small made-up map: a 2°×2° country, regime in the east, liberated in the west.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import polygonClipping from 'polygon-clipping';
import { buildSnapshots } from '../lib/snapshots.mjs';
import { inGeometry } from '../lib/control.mjs';

const country = { type: 'Polygon', coordinates: [[[36, 35], [38, 35], [38, 37], [36, 37], [36, 35]]] };
const ctx = () => ({
    baseline: [
        { lat: 35.5, lon: 36.3, actor: 'liberated' },
        { lat: 36.5, lon: 36.3, actor: 'liberated' },
        { lat: 35.5, lon: 37.7, actor: 'regime' },
        { lat: 36.5, lon: 37.7, actor: 'regime' },
        { lat: 36.0, lon: 37.0, actor: 'regime' },
    ],
    country,
    adm1: { features: [] },
    subdistricts: [],
});
const box = (w, s, e, n) => [[[[w, s], [e, s], [e, n], [w, n], [w, s]]]];
const place = (over = {}) => ({ nameAr: 'بلدة', lat: 36.0, lon: 37.0, actor: 'liberated', kind: 'town', radiusKm: 3, ...over });
const step = (id, over = {}) => ({ id, time: null, labelAr: 'خطوة', places: [], arrows: [], sources: ['s'], ...over });
const days = (steps) => [{ day: 1, steps }];
const holds = (areas, lon, lat) => {
    const g = areas.liberated;
    return g ? inGeometry(lon, lat, { type: 'MultiPolygon', coordinates: g }) : false;
};
const area = (mp) => (mp ? polygonClipping.union(mp).reduce((n, poly) => n + Math.abs(ring(poly[0])) - poly.slice(1).reduce((h, r) => h + Math.abs(ring(r)), 0), 0) : 0);
const ring = (r) => r.slice(0, -1).reduce((s, [x, y], i) => s + x * r[i + 1][1] - r[i + 1][0] * y, 0) / 2;

test('a hold keeps the ground it covers out of liberated hands until its until step', () => {
    const snaps = buildSnapshots(
        days([
            step('d1s1', { places: [place()], holds: [{ area: box(36.9, 35.9, 37.1, 36.1), until: 'd1s3' }] }),
            step('d1s2', { places: [place({ nameAr: 'أخرى', lat: 35.5, lon: 37.7 })] }),
            step('d1s3', { places: [place({ nameAr: 'ثالثة', lat: 36.5, lon: 37.7 })] }),
        ]),
        ctx(),
    );
    // The town's own cell is liberated, but the held box inside it stays regime for d1s1 and d1s2.
    assert.equal(holds(snaps[0].areas, 37.0, 36.0), false);
    assert.equal(holds(snaps[0].areas, 37.2, 36.0), true);
    assert.equal(holds(snaps[1].areas, 37.0, 36.0), false);
    assert.equal(holds(snaps[2].areas, 37.0, 36.0), true);
});

test('held ground goes to the hold\'s actor and leaves no gap', () => {
    const [s] = buildSnapshots(days([step('d1s1', { places: [place()], holds: [{ area: box(36.9, 35.9, 37.1, 36.1), until: 'd1s2' }] }), step('d1s2', { places: [place({ nameAr: 'أخرى', lat: 35.5, lon: 37.7 })] })]), ctx());
    assert.ok(inGeometry(37.0, 36.0, { type: 'MultiPolygon', coordinates: s.areas.regime }));
    const total = area(s.areas.liberated) + area(s.areas.regime);
    assert.ok(Math.abs(total - 4) < 1e-3, `areas cover the country (${total})`);
});

test('the gain of a step counts the held ground only once it is released', () => {
    const snaps = buildSnapshots(
        days([
            step('d1s1', { places: [] }),
            step('d1s2', { places: [place()], holds: [{ area: box(36.9, 35.9, 37.1, 36.1), until: 'd1s3' }] }),
            step('d1s3', { places: [], holds: [] }),
        ]),
        ctx(),
    );
    const held = 0.2 * 0.2;
    assert.ok(snaps[2].gain, 'releasing the hold makes a gain');
    assert.ok(Math.abs(area(snaps[2].gain) - held) < 1e-3, `gain ${area(snaps[2].gain)}`);
});

test('a step that only ends a hold still makes a fresh snapshot', () => {
    const snaps = buildSnapshots(
        days([step('d1s1', { places: [place()], holds: [{ area: box(36.9, 35.9, 37.1, 36.1), until: 'd1s2' }] }), step('d1s2', { places: [] })]),
        ctx(),
    );
    assert.equal(snaps[1].fresh, true);
    assert.equal(snaps[1].control, 'd1s2');
});

test('a hold never paints another non-liberated actor\'s ground', () => {
    const c = ctx();
    c.baseline.push({ lat: 36.0, lon: 37.5, actor: 'sdf' });
    const [s] = buildSnapshots(days([step('d1s1', { places: [], holds: [{ area: box(37.4, 35.9, 37.6, 36.1), until: 'd1s2' }] }), step('d1s2', { places: [place()] })]), c);
    assert.ok(inGeometry(37.5, 36.0, { type: 'MultiPolygon', coordinates: s.areas.sdf }));
});
