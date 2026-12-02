import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseModule, markToActor } from '../lib/parseModule.mjs';

const fixture = readFileSync(new URL('./fixtures/module-snippet.lua', import.meta.url), 'utf8');

test('parses lat/lon/name from a marker block', () => {
    const pts = parseModule(fixture);
    const balyun = pts.find((p) => p.name === 'Balyun');
    assert.deepEqual({ lat: balyun.lat, lon: balyun.lon, mark: balyun.mark }, { lat: 35.7, lon: 36.5, mark: 'JaN' });
    const malikiyah = pts.find((p) => p.lat === 37.167);
    assert.equal(malikiyah.name, 'al-Malikiyah');
});

test('maps marks to actors', () => {
    assert.equal(markToActor('gov_base'), 'regime');
    assert.equal(markToActor('gov'), 'regime');
    assert.equal(markToActor('truce_gov_opp'), 'regime');
    assert.equal(markToActor('JaN'), 'liberated');
    assert.equal(markToActor('opp_hill'), 'liberated');
    assert.equal(markToActor('SDF_oil'), 'sdf');
    assert.equal(markToActor('stable_gov_SDF'), 'sdf');
    assert.equal(markToActor('RCA_base'), 'sfa');
    assert.equal(markToActor('lcl'), 'sdf'); // only lcl point is Diban, inside the SDF zone
    assert.equal(markToActor('lcl', { lcl: 'liberated' }), 'liberated');
});

test('decorative and unknown marks map to null', () => {
    assert.equal(markToActor('pass_NE'), null);
    assert.equal(markToActor('BSiconSTRlfred.svg'), null);
    assert.equal(markToActor('somethingNew'), null);
});

test('quoted "m.SDF" is read as SDF', () => {
    const pts = parseModule(fixture);
    assert.equal(pts.find((p) => p.lat === 34.398).actor, 'sdf');
});

test('count of parsed points equals count of mark= lines', () => {
    const lines = fixture.split('\n').filter((l) => /mark\s*=/.test(l)).length;
    assert.equal(parseModule(fixture).length, lines);
});

test('unknownMarks lists marks that are neither actors nor known decorations', () => {
    const pts = parseModule('{lat= 35, long= 37, mark= m.alien, marksize=4, label= "[[X]]"},');
    assert.equal(pts[0].actor, null);
    assert.equal(pts[0].unknown, true);
});
