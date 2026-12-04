import { describe, expect, it } from 'vitest';
import type { GeoDay, TerrainMeta } from '../data/types';
import daysJson from '../../public/data/days.json';
import controlJson from '../../public/data/control.json';
import { toWorld } from '../geo/world';
import { choreograph } from '../story/choreograph';
import { impactCues } from '../scene/plans';
import { aimAt, burnFlicker, glowLevel, glowSites, smokeColumns, smokeWeight, tracerLanes } from './fxPlans';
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

describe('the night glow of burning places', () => {
    const fire = { x: 1, z: 2, at: 1000, end: 6000, age: 0 };
    const embers = { x: 5, z: 6, at: 0, end: 6000, age: 1 };

    it('sites: this step\'s fires, and the earlier steps\' burnt places still smoking (not this step\'s smoke twice)', () => {
        const sites = glowSites(
            [{ x: 1, z: 2, at: 1000, end: 6000 }],
            [
                { x: 1, z: 2, age: 0 },
                { x: 5, z: 6, age: 2 },
            ],
        );
        expect(sites).toEqual([
            { x: 1, z: 2, at: 1000, end: 6000, age: 0 },
            { x: 5, z: 6, at: 0, end: 6000, age: 2 },
        ]);
    });

    it('nothing by day', () => {
        expect(glowLevel(fire, 3000, 0, 1.3, false)).toBe(0);
        expect(glowLevel(embers, 3000, 0, 1.3, false)).toBe(0);
    });

    it('after dark a fire glows from its cue, rising, and keeps an ember glow to the end of the step', () => {
        expect(glowLevel(fire, 500, 1, 0, true)).toBe(0);
        const rising = glowLevel(fire, 1200, 1, 0, true);
        const full = glowLevel(fire, 3000, 1, 0, true);
        const end = glowLevel(fire, 6000, 1, 0, true);
        expect(rising).toBeGreaterThan(0);
        expect(full).toBeGreaterThan(rising);
        expect(full).toBeCloseTo(1, 6);
        expect(end).toBeGreaterThan(0.3);
        expect(end).toBeLessThan(full);
        // Half dark, half the glow.
        expect(glowLevel(fire, 3000, 0.5, 0, true)).toBeCloseTo(0.5, 6);
    });

    it('a burnt place glows on as embers in the next steps, dying with its smoke', () => {
        const first = glowLevel({ ...embers, age: 1 }, 0, 1, 0, true);
        // It takes over where the fire's own step left it.
        expect(first).toBeCloseTo(glowLevel(fire, 6000, 1, 0, true), 6);
        expect(glowLevel({ ...embers, age: 3 }, 6000, 1, 0, true)).toBe(0);
        expect(glowLevel({ ...embers, age: 2 }, 0, 1, 0, true)).toBeLessThan(first);
    });

    it('flickers, warm and never out, but holds still with reduced motion', () => {
        const values = Array.from({ length: 200 }, (_, i) => burnFlicker(i * 0.037, 3, false));
        expect(Math.min(...values)).toBeGreaterThan(0.5);
        expect(Math.max(...values)).toBeLessThanOrEqual(1);
        expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.15);
        for (let i = 0; i < 20; i++) expect(burnFlicker(i * 0.37, 3, true)).toBe(1);
        // Two places do not flicker in step.
        expect(burnFlicker(1.1, 0, false)).not.toBeCloseTo(burnFlicker(1.1, 1, false), 3);
        expect(glowLevel(fire, 3000, 1, 0.9, false, 4)).toBeCloseTo(burnFlicker(0.9, 4, false), 6);
    });
});

// Owner, 2026-12-05: the 06:00 operation on day 2 was fighters storming the security committee's meeting deep behind
// the regime's line in western Aleppo (episode label «اللجنة الأمنية والعسكرية», location box «حي الفرقان»), not a strike
// from the air: no arrow, no drone, no column; one raid at the building, inside ground the regime still holds.
describe('the Aleppo raid, d2s8', () => {
    const inRing = (r: number[][], x: number, y: number) => {
        let inside = false;
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
            if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
        }
        return inside;
    };
    const held = (mp: number[][][][] | undefined, x: number, y: number) => (mp ?? []).some((poly) => inRing(poly[0], x, y) && !poly.slice(1).some((h) => inRing(h, x, y)));
    it('is a raid at the committee building in regime-held western Aleppo, with no arrow, drone or column', () => {
        const i = indexOf('d2s8');
        const step = flat[i];
        expect(step.arrows).toEqual([]);
        const actions = actionsAt(i);
        expect(actions.some((a) => a.type === 'drone' || a.type === 'column')).toBe(false);
        const cues = impactCues(actions);
        expect(cues).toHaveLength(1);
        expect(cues[0].kind).toBe('raid');
        expect(Math.abs(cues[0].lon - 37.12)).toBeLessThan(0.01);
        expect(Math.abs(cues[0].lat - 36.205)).toBeLessThan(0.01);
        const snap = control[step.control];
        expect(held(snap.liberated as unknown as number[][][][], cues[0].lon, cues[0].lat)).toBe(false);
        expect(held(snap.regime as unknown as number[][][][], cues[0].lon, cues[0].lat)).toBe(true);
    });
});
