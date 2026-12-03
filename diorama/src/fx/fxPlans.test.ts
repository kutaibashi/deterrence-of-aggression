import { describe, expect, it } from 'vitest';
import type { GeoDay, TerrainMeta } from '../data/types';
import daysJson from '../../public/data/days.json';
import controlJson from '../../public/data/control.json';
import { toWorld } from '../geo/world';
import { choreograph } from '../story/choreograph';
import { impactCues } from '../scene/plans';
import { aimAt, smokeColumns, smokeWeight, tracerLanes } from './fxPlans';
import { unpackControl, type PackedControl } from '../data/controlPack';

const meta: TerrainMeta = { bbox: [34, 31, 43, 38], minM: -2190, maxM: 3573 };
const days = daysJson as unknown as GeoDay[];
const control = unpackControl(controlJson as unknown as PackedControl);
const flat = days.flatMap((d) => d.steps);
const indexOf = (id: string) => flat.findIndex((s) => s.id === id);
const actionsAt = (i: number, reduced = false) => choreograph(flat[i], i > 0 ? flat[i - 1] : null, { reduced, meta, snapshot: control[flat[i].control] });

/** Signed side of p relative to the line through a and b. */
const side = (a: number[], b: number[], p: number[]) => Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));

describe('tracerLanes', () => {
    const line: [number, number][] = [
        [0, 0],
        [4, 0],
        [6, 2],
    ];
    const lanes = tracerLanes(line, 60, 7);

    it('gives the asked number of lanes', () => {
        expect(lanes).toHaveLength(60);
    });
    it('every streak crosses the front line', () => {
        for (const l of lanes) {
            const [a, b] = l.seg;
            expect(side(line[a], line[b], l.from)).toBe(-side(line[a], line[b], l.to));
        }
    });
    it('fire goes both ways across the line', () => {
        const ways = new Set(lanes.map((l) => side(line[l.seg[0]], line[l.seg[1]], l.from)));
        expect(ways.size).toBe(2);
    });
    it('is the same for the same seed (a frozen frame draws the same tracers)', () => {
        expect(tracerLanes(line, 60, 7)).toEqual(lanes);
    });
});

describe('aimAt', () => {
    it('aims at the moved slot when the point is a position, else at the point itself', () => {
        const slots = [{ lon: 36.711, lat: 35.119, x: 99, z: -99 }];
        expect(aimAt([36.712, 35.12], slots, meta)).toEqual([99, -99]);
        expect(aimAt([36.0, 35.12], slots, meta)).toEqual(toWorld(36.0, 35.12, meta));
    });
});

describe('smokeColumns', () => {
    const i = indexOf('d1s3');
    it('a fought capture raises a column in its step that thins over the next 3 steps, then is gone', () => {
        expect(actionsAt(i).some((a) => a.type === 'smoke')).toBe(true);
        expect(smokeColumns(days, i, { meta, control, reduced: false }).map((c) => c.age)).toContain(0);
        expect(smokeColumns(days, i + 3, { meta, control, reduced: false }).some((c) => c.age === 3)).toBe(true);
        expect(smokeColumns(days, i + 4, { meta, control, reduced: false }).some((c) => c.age > 3)).toBe(false);
    });
    it('weights: full in its own step, thinning to nothing by the end of the third step after', () => {
        expect(smokeWeight(0, 5000)).toBe(1);
        expect(smokeWeight(1, 0)).toBeCloseTo(1);
        expect(smokeWeight(2, 3000)).toBeCloseTo(0.5);
        expect(smokeWeight(3, 6000)).toBe(0);
        expect(smokeWeight(1, 3000)).toBeGreaterThan(smokeWeight(2, 3000));
    });
    it('reduced motion draws no smoke', () => {
        for (let k = 0; k <= flat.length; k++) expect(smokeColumns(days, k, { meta, control, reduced: true })).toEqual([]);
    });
});

describe('fighting only between liberated and regime (spec 5.3.1)', () => {
    it('SDF, SNA, SFA and Israel steps get no tracers, burn-out or smoke', () => {
        for (const id of ['d4s8', 'd5s5', 'd10s4', 'd11s4', 'd12s4']) {
            const k = indexOf(id);
            expect(k, id).toBeGreaterThanOrEqual(0);
            const fx = actionsAt(k).filter((a) => a.type === 'tracers' || a.type === 'burnout' || a.type === 'smoke');
            expect(fx, id).toEqual([]);
        }
    });
    it('tracers only ever come from a liberated fought capture', () => {
        for (let k = 0; k < flat.length; k++) {
            const n = actionsAt(k).filter((a) => a.type === 'tracers').length;
            const fought = flat[k].places.some((p) => p.actor === 'liberated' && p.how === 'fought' && !p.quiet && p.capture !== false);
            if (n) expect(fought, flat[k].id).toBe(true);
        }
    });
});

describe('impacts', () => {
    it('day-6 drones: one hit per strike arrow, plus the sourced drone strike no arrow reaches', () => {
        const cues = impactCues(actionsAt(indexOf('d6s1')));
        expect(cues.filter((c) => c.kind === 'drone')).toHaveLength(3);
        // The Hama airbase strike lands at the end of its drone's flight.
        const hama = cues.find((c) => Math.abs(c.lon - 36.711) < 0.01 && Math.abs(c.lat - 35.119) < 0.01);
        expect(hama?.at).toBeGreaterThan(2000);
    });
    it('reduced motion: no impacts', () => {
        expect(impactCues(actionsAt(indexOf('d6s1'), true))).toEqual([]);
    });
});
