import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../lib/validate.mjs';

const sources = [{ id: 'series-d1', title: 't', publisher: 'p', url: 'https://t.me/SyrArArmy/695', date: '2026-11-27' }];
const step = (over = {}) => ({
    id: 'd1s1',
    time: '06:35',
    labelAr: 'بدء التحرك',
    places: [{ nameAr: 'قبتان الجبل', lat: 36.2, lon: 36.9, actor: 'liberated', kind: 'town' }],
    arrows: [],
    sources: ['series-d1'],
    ...over,
});
const days = () =>
    Array.from({ length: 12 }, (_, i) => {
        const d = new Date(Date.UTC(2024, 10, 27 + i)).toISOString().slice(0, 10);
        return { day: i + 1, date: d, weekdayAr: 'الأربعاء', headlineAr: 'عنوان', narrativeAr: 'نص', steps: [step({ id: `d${i + 1}s1` })] };
    });

test('valid content has no errors', () => {
    assert.deepEqual(validate(days(), sources), []);
});

test('every step source id must exist', () => {
    const d = days();
    d[0].steps[0].sources = ['nope'];
    assert.match(validate(d, sources).join('\n'), /unknown source "nope"/);
});

test('step ids are unique and carry their day number', () => {
    const d = days();
    d[1].steps[0].id = 'd1s1';
    const errs = validate(d, sources).join('\n');
    assert.match(errs, /d1s1.*day 2/);
    assert.match(errs, /duplicate step id "d1s1"/);
});

test('times ascend within a day; null time allowed', () => {
    const d = days();
    d[0].steps = [step({ id: 'd1s1', time: '10:00' }), step({ id: 'd1s2', time: '09:00' }), step({ id: 'd1s3', time: null })];
    assert.match(validate(d, sources).join('\n'), /d1s2.*before/);
});

test('exactly 12 days dated 2024-11-27..2024-12-08', () => {
    const d = days().slice(0, 11);
    assert.match(validate(d, sources).join('\n'), /12 days/);
    const e = days();
    e[3].date = '2024-12-25';
    assert.match(validate(e, sources).join('\n'), /day 4 date/);
});

test('every place lies inside the Syria bounding box', () => {
    const d = days();
    d[0].steps[0].places[0].lat = 40;
    assert.match(validate(d, sources).join('\n'), /outside Syria/);
});

test('Arabic fields contain no Latin letters except M4/M5', () => {
    const d = days();
    d[0].headlineAr = 'Aleppo تحرير';
    assert.match(validate(d, sources).join('\n'), /Latin/);
    const ok = days();
    ok[0].narrativeAr = 'قطع الطريق M5';
    assert.deepEqual(validate(ok, sources), []);
});

test('actors and kinds come from the fixed lists', () => {
    const d = days();
    d[0].steps[0].places[0].actor = 'rebels';
    d[0].steps[0].places[0].kind = 'village';
    const errs = validate(d, sources).join('\n');
    assert.match(errs, /actor "rebels"/);
    assert.match(errs, /kind "village"/);
});

test('an arrow needs from and to as [lon, lat] inside Syria, and a known kind', () => {
    const d = days();
    d[0].steps[0].arrows = [{ from: [36.9, 36.2], to: [37.2, 36.2] }, { from: [36.9, 36.2], to: [37.2, 36.2], kind: 'strike' }];
    d[0].steps[0].events = [{ kind: 'drone', by: 'liberated', lat: 36.2, lon: 37.2, nameAr: 'قبتان الجبل', sources: ['series-d1'] }];
    assert.deepEqual(validate(d, sources), []);
    d[0].steps[0].arrows = [{ from: [30.5, 36.2], to: [37.2, 36.2], kind: 'missile' }, { to: [37.2, 36.2] }];
    const errs = validate(d, sources).join('\n');
    assert.match(errs, /arrow 1: kind "missile"/);
    assert.match(errs, /arrow 1: from outside Syria/);
    assert.match(errs, /arrow 2: from missing/);
});

const withPlace = (over) => {
    const d = days();
    Object.assign(d[0].steps[0].places[0], over);
    return d;
};
const withEvents = (events) => {
    const d = days();
    d[0].steps[0].events = events;
    return d;
};
const event = (over = {}) => ({ kind: 'airstrike', by: 'regime', lat: 36.2, lon: 36.9, nameAr: 'قبتان الجبل', sources: ['series-d1'], ...over });

test('rejects unknown how', () => {
    const errs = validate(withPlace({ how: 'stormed' }), sources).join('\n');
    assert.match(errs, /d1s1.*how/);
});

test('accepts how on a captured place', () => {
    for (const how of ['fought', 'withdrawal', 'entered']) assert.deepEqual(validate(withPlace({ how }), sources), []);
});

test('rejects how on a capture:false place', () => {
    const errs = validate(withPlace({ how: 'fought', capture: false }), sources).join('\n');
    assert.match(errs, /d1s1.*how.*capture/);
});

test('rejects quiet other than true', () => {
    assert.deepEqual(validate(withPlace({ quiet: true }), sources), []);
    for (const quiet of [false, 'true', 1]) assert.match(validate(withPlace({ quiet }), sources).join('\n'), /d1s1.*quiet/);
});

test('accepts a step that celebrates a city by its Arabic name, rejects one that is not', () => {
    const d = days();
    d[0].steps[0].celebrate = 'حلب';
    assert.deepEqual(validate(d, sources), []);
    d[0].steps[0].celebrate = 'Aleppo';
    assert.match(validate(d, sources).join('\n'), /step d1s1 celebrate/);
});

test('accepts a raid, an operation behind the lines', () => {
    assert.deepEqual(validate(withEvents([event({ kind: 'raid', by: 'liberated' })]), sources), []);
});

test('accepts a well-formed event', () => {
    assert.deepEqual(validate(withEvents([event(), event({ kind: 'drone', by: 'liberated' })]), sources), []);
});

test('rejects an event without sources', () => {
    assert.match(validate(withEvents([event({ sources: [] })]), sources).join('\n'), /d1s1 event 1.*no sources/);
    assert.match(validate(withEvents([event({ sources: undefined })]), sources).join('\n'), /event 1.*no sources/);
});

test('rejects an event citing an unknown source id', () => {
    assert.match(validate(withEvents([event({ sources: ['nope'] })]), sources, []).join('\n'), /event 1: unknown source "nope"/);
});

test('rejects an event outside lat 32-37.5 / lon 35.5-42.5', () => {
    assert.match(validate(withEvents([event({ lat: 31.9 })]), sources).join('\n'), /event 1.*outside/);
    assert.match(validate(withEvents([event({ lon: 42.6 })]), sources).join('\n'), /event 1.*outside/);
    assert.deepEqual(validate(withEvents([event({ lat: 37.5, lon: 35.5 })]), sources), []);
});

test('rejects an event with unknown kind, by or Latin nameAr', () => {
    const errs = validate(withEvents([event({ kind: 'missile', by: 'sdf', nameAr: 'Aleppo' })]), sources).join('\n');
    assert.match(errs, /event 1: kind "missile"/);
    assert.match(errs, /event 1: by "sdf"/);
    assert.match(errs, /Latin/);
});

test('rejects an event without a string nameAr', () => {
    assert.match(validate(withEvents([event({ nameAr: undefined })]), sources).join('\n'), /d1s1 event 1: nameAr missing/);
    assert.match(validate(withEvents([event({ nameAr: 42 })]), sources).join('\n'), /event 1: nameAr missing/);
});

// Diorama-only sources (content/sources-diorama.json) are passed as a third argument; assemble.mjs never reads them.
const dioramaSources = [{ id: 'aa-minnigh', title: 't', publisher: 'Anadolu', url: 'https://aa.com.tr/x', date: '2024-12-01' }];

test('accepts an event citing an id only in the diorama list', () => {
    assert.deepEqual(validate(withEvents([event({ sources: ['aa-minnigh'] })]), sources, dioramaSources), []);
});

test('still rejects an event id found in neither list', () => {
    assert.match(validate(withEvents([event({ sources: ['nope'] })]), sources, dioramaSources).join('\n'), /event 1: unknown source "nope"/);
});

test('rejects an id that is in both source lists', () => {
    const dup = [...dioramaSources, { id: 'series-d1', title: 't', publisher: 'p', url: 'https://x', date: '2026-11-27' }];
    assert.match(validate(days(), sources, dup).join('\n'), /source id "series-d1" in both/);
});

test('step sources must still come from sources.json, not the diorama list', () => {
    const d = days();
    d[0].steps[0].sources = ['aa-minnigh'];
    assert.match(validate(d, sources, dioramaSources).join('\n'), /step d1s1: unknown source "aa-minnigh"/);
});

test('place sources: ids from either list, unknown ids rejected', () => {
    assert.deepEqual(validate(withPlace({ sources: ['aa-minnigh', 'series-d1'] }), sources, dioramaSources), []);
    assert.match(validate(withPlace({ sources: ['nope'] }), sources, dioramaSources).join('\n'), /d1s1 قبتان الجبل: unknown source "nope"/);
    assert.match(validate(withPlace({ sources: [] }), sources, dioramaSources).join('\n'), /d1s1 قبتان الجبل: sources must be a non-empty list/);
});

test('without the diorama list (assemble path) event and place ids are not resolved', () => {
    assert.deepEqual(validate(withEvents([event({ sources: ['aa-minnigh'] })]), sources), []);
    assert.deepEqual(validate(withPlace({ sources: ['aa-minnigh'] }), sources), []);
});

const strike = { from: [36.9, 36.2], to: [37.2, 36.2], kind: 'strike' };

test('a strike arrow needs a sourced drone event in its step', () => {
    const d = withEvents([event({ kind: 'drone', by: 'liberated' })]);
    d[0].steps[0].arrows = [strike];
    assert.deepEqual(validate(d, sources), []);
});

test('rejects a strike arrow in a step with no events', () => {
    const d = days();
    d[0].steps[0].arrows = [strike];
    assert.match(validate(d, sources).join('\n'), /step d1s1 arrow 1: strike arrow without a sourced drone event in its step/);
});

test('rejects a strike arrow whose step has only events of another kind', () => {
    const d = withEvents([event({ kind: 'airstrike' }), event({ kind: 'shelling' })]);
    d[0].steps[0].arrows = [strike];
    assert.match(validate(d, sources).join('\n'), /step d1s1 arrow 1: strike arrow without a sourced drone event in its step/);
});

test('rejects a strike arrow whose drone event has no source', () => {
    const d = withEvents([event({ kind: 'drone', by: 'liberated', sources: [] })]);
    d[0].steps[0].arrows = [strike];
    assert.match(validate(d, sources).join('\n'), /step d1s1 arrow 1: strike arrow without a sourced drone event in its step/);
});

// Holds (lib/snapshots.mjs): ground the episode maps still show in the regime's hands, kept off the liberated side
// from the declaring step up to step `until`.
const sq = [[[[36.9, 36.1], [37.0, 36.1], [37.0, 36.2], [36.9, 36.2], [36.9, 36.1]]]];
const withHold = (hold) => {
    const d = days();
    d[0].steps[0].holds = [hold];
    return d;
};

test('accepts a hold that ends at a later step', () => {
    assert.deepEqual(validate(withHold({ area: sq, until: 'd2s1' }), sources), []);
    assert.deepEqual(validate(withHold({ area: sq, actor: 'regime', until: 'd2s1' }), sources), []);
});

test('rejects a hold whose until is unknown or not later than its own step', () => {
    assert.match(validate(withHold({ area: sq, until: 'd9s9' }), sources).join('\n'), /step d1s1 hold 1: until "d9s9" is not a later step/);
    assert.match(validate(withHold({ area: sq, until: 'd1s1' }), sources).join('\n'), /step d1s1 hold 1: until "d1s1" is not a later step/);
});

test('rejects a hold that paints liberated ground or has a bad area', () => {
    assert.match(validate(withHold({ area: sq, actor: 'liberated', until: 'd2s1' }), sources).join('\n'), /hold 1: actor "liberated"/);
    assert.match(validate(withHold({ area: [[[[36.9, 36.1], [37, 36.1], [36.9, 36.1]]]], until: 'd2s1' }), sources).join('\n'), /hold 1: a ring needs at least 4 points/);
    assert.match(validate(withHold({ area: [[[[36.9, 36.1], [37, 36.1], [37, 36.2], [36.9, 36.2]]]], until: 'd2s1' }), sources).join('\n'), /hold 1: ring not closed/);
    assert.match(validate(withHold({ area: [[[[30, 36.1], [37, 36.1], [37, 36.2], [30, 36.1]]]], until: 'd2s1' }), sources).join('\n'), /hold 1: point outside Syria/);
});

// A traced capture is a stamp flip on the step: its anchor must lie inside the ground it paints.
test('accepts a stamp flip whose anchor lies inside it, rejects one whose anchor does not', () => {
    const d = days();
    d[0].steps[0].flips = [{ stamp: { type: 'MultiPolygon', coordinates: sq }, lat: 36.15, lon: 36.95, actor: 'liberated', from: 'regime' }];
    assert.deepEqual(validate(d, sources), []);
    d[0].steps[0].flips[0].lat = 36.5;
    assert.match(validate(d, sources).join('\n'), /step d1s1 flip 1: stamp anchor outside its area/);
});

// Regime collapse (spec 6.1 item 2): retreatTo [lon, lat] and abandoned: true on a capture, each with the place's sources.
test('accepts retreatTo and abandoned on a sourced capture', () => {
    assert.deepEqual(validate(withPlace({ how: 'withdrawal', retreatTo: [36.72, 34.73], abandoned: true, sources: ['series-d1'] }), sources), []);
});

test('rejects a malformed, out-of-map or too-short retreatTo', () => {
    for (const retreatTo of [[36.7], [36.7, 'x'], { lon: 36.7, lat: 34.7 }]) {
        assert.match(validate(withPlace({ retreatTo, sources: ['series-d1'] }), sources).join('\n'), /d1s1 قبتان الجبل: retreatTo must be \[lon, lat\]/);
    }
    assert.match(validate(withPlace({ retreatTo: [30, 34], sources: ['series-d1'] }), sources).join('\n'), /retreatTo outside the map/);
    // The place is at 36.9, 36.2: 0.02 degrees of longitude is about 2 km.
    assert.match(validate(withPlace({ retreatTo: [36.92, 36.2], sources: ['series-d1'] }), sources).join('\n'), /retreatTo closer than 5 km/);
});

test("retreatTo and abandoned need the place's own sources and a capture taken from the regime", () => {
    assert.match(validate(withPlace({ retreatTo: [36.72, 34.73] }), sources).join('\n'), /retreatTo without the place's own sources/);
    assert.match(validate(withPlace({ abandoned: true }), sources).join('\n'), /abandoned without the place's own sources/);
    assert.match(validate(withPlace({ abandoned: true, capture: false, sources: ['series-d1'] }), sources).join('\n'), /abandoned only on a capture/);
    assert.match(validate(withPlace({ retreatTo: [36.72, 34.73], actor: 'regime', sources: ['series-d1'] }), sources).join('\n'), /retreatTo only on a capture/);
    assert.match(validate(withPlace({ abandoned: 'yes', sources: ['series-d1'] }), sources).join('\n'), /abandoned must be true/);
});
