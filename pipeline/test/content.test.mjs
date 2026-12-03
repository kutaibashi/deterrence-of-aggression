// The real content, validated the way the diorama uses it: step sources from sources.json,
// event and place sources from sources.json ∪ sources-diorama.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validate } from '../lib/validate.mjs';

const read = async (f) => JSON.parse(await readFile(new URL(`../content/${f}`, import.meta.url), 'utf8'));

test('real days.json is valid against sources.json ∪ sources-diorama.json', async () => {
    const [days, sources, diorama] = await Promise.all([read('days.json'), read('sources.json'), read('sources-diorama.json')]);
    assert.deepEqual(validate(days, sources, diorama), []);
});

test('sources-diorama.json entries have the sources.json shape', async () => {
    for (const s of await read('sources-diorama.json')) {
        for (const k of ['id', 'title', 'publisher', 'url', 'date']) assert.equal(typeof s[k], 'string', `${s.id}: ${k}`);
        assert.match(s.url, /^https:\/\//);
    }
});
