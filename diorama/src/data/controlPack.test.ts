import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { unpackControl, type PackedControl } from './controlPack';

describe('unpackControl', () => {
    it('rebuilds polygons and front lines from shared points and runs of point indices', () => {
        const packed: PackedControl = {
            format: 'control-pack-1',
            points: [36, 35, 36.1, 35, 36.1, 35.1, 36, 35.1],
            // 0→3 then back to 0 closes the square; 1→2 is the front.
            rings: [[0, 3, 0, 0], [1, 2]],
            steps: { d1s1: { liberated: [[0]], front: [1] }, d1s2: { gain: [[0]] } },
        };
        const sq = [[36, 35], [36.1, 35], [36.1, 35.1], [36, 35.1], [36, 35]];
        expect(unpackControl(packed)).toEqual({
            d1s1: { liberated: [[sq]], front: [[[36.1, 35], [36.1, 35.1]]] },
            d1s2: { gain: [[sq]] },
        });
    });
    it('runs step downwards too', () => {
        const packed: PackedControl = { format: 'control-pack-1', points: [0, 0, 1, 1, 2, 2], rings: [[2, 0]], steps: { a: { front: [0] } } };
        expect(unpackControl(packed).a.front).toEqual([[[2, 2], [1, 1], [0, 0]]]);
    });
    it('refuses another format', () => {
        expect(() => unpackControl({ d1s1: {} } as unknown as PackedControl)).toThrow(/control-pack-1/);
    });
    it('decodes the shipped file: 59 snapshots, closed rings, the liberated ground in each', () => {
        const control = unpackControl(JSON.parse(readFileSync('public/data/control.json', 'utf8')));
        const keys = Object.keys(control);
        expect(keys.length).toBe(59);
        for (const k of keys) {
            expect(control[k].liberated?.length).toBeGreaterThan(0);
            for (const poly of control[k].liberated!)
                for (const ring of poly) {
                    expect(ring.length).toBeGreaterThanOrEqual(4);
                    expect(ring[0]).toEqual(ring[ring.length - 1]);
                }
        }
    });
});
