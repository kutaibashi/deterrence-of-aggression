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
    assert.deepEqual(validate(d, sources), []);
    d[0].steps[0].arrows = [{ from: [30.5, 36.2], to: [37.2, 36.2], kind: 'missile' }, { to: [37.2, 36.2] }];
    const errs = validate(d, sources).join('\n');
    assert.match(errs, /arrow 1: kind "missile"/);
    assert.match(errs, /arrow 1: from outside Syria/);
    assert.match(errs, /arrow 2: from missing/);
});
