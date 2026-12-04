// The shipped heightmaps, decoded with the page's own decoder (fast-png): every height within Syria's real range, so a
// file the decoder misreads (16-bit rows under the PNG Paeth filter come out byte-swapped) fails here, not on the page.
import { readFileSync } from 'node:fs';
import { decode } from 'fast-png';
import { describe, expect, it } from 'vitest';
import type { TerrainMeta } from './types';

const meta = JSON.parse(readFileSync('public/terrain/terrain.json', 'utf8')) as TerrainMeta;

describe.each(['height-256.png', 'height-512.png', 'height-1k.png', 'height-2k.png'])('%s', (file) => {
    it('decodes to heights between the Mediterranean floor and Mount Hermon', () => {
        const png = decode(readFileSync(`public/terrain/${file}`));
        expect([png.depth, png.channels]).toEqual([16, 1]);
        let lo = Infinity;
        let hi = -Infinity;
        for (const g of png.data) {
            const m = meta.minM + (g / 65535) * (meta.maxM - meta.minM);
            if (m < lo) lo = m;
            if (m > hi) hi = m;
        }
        expect(lo).toBeGreaterThan(-2300);
        expect(hi).toBeLessThan(3700);
        expect(hi).toBeGreaterThan(2500);
    });
});
