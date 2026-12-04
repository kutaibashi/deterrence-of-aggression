import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import daysJson from '../../public/data/days.json';
import { unpackControl } from '../data/controlPack';
import type { GeoDay } from '../data/types';
import { indexOf, totalSteps } from '../playback/playback';
import { FRONT_OPACITY, keptFronts, labelPoint, resample } from './fronts';

const DAYS = daysJson as unknown as GeoDay[];
const CONTROL = unpackControl(JSON.parse(readFileSync('public/data/control.json', 'utf8')));

describe('keptFronts: which past days keep their front line on the plate', () => {
    it('none on day 1', () => {
        expect(keptFronts(DAYS, indexOf(1, 1, DAYS))).toEqual([]);
        expect(keptFronts(DAYS, indexOf(1, 4, DAYS))).toEqual([]);
    });
    it('yesterday on day 2', () => {
        const k = keptFronts(DAYS, indexOf(2, 3, DAYS));
        expect(k.map((f) => f.day)).toEqual([1]);
        expect(k[0].age).toBe(1);
        expect(k[0].key).toBe(DAYS[0].steps[DAYS[0].steps.length - 1].control);
        expect(k[0].date).toBe(DAYS[0].date);
    });
    it('only the last three days, newest strongest', () => {
        const k = keptFronts(DAYS, indexOf(7, 1, DAYS));
        expect(k.map((f) => f.day)).toEqual([6, 5, 4]);
        expect(k.map((f) => f.age)).toEqual([1, 2, 3]);
        expect(k.map((f) => f.opacity)).toEqual(FRONT_OPACITY);
        expect(FRONT_OPACITY[0]).toBeGreaterThan(FRONT_OPACITY[1]);
        expect(FRONT_OPACITY[1]).toBeGreaterThan(FRONT_OPACITY[2]);
    });
    it('none on the memorial', () => {
        expect(keptFronts(DAYS, totalSteps(DAYS))).toEqual([]);
    });
    it('every day that can be kept ends on a snapshot with a front line', () => {
        for (const d of DAYS.slice(0, -1)) {
            const key = d.steps[d.steps.length - 1].control;
            expect(CONTROL[key]?.front?.length, `day ${d.day}`).toBeGreaterThan(0);
        }
    });
});

describe('resample: a front line as points no farther apart than a step (to follow the relief)', () => {
    it('keeps the ends and fills long segments', () => {
        const pts = resample(
            [
                [0, 0],
                [10, 0],
            ],
            2,
        );
        expect(pts[0]).toEqual([0, 0]);
        expect(pts[pts.length - 1]).toEqual([10, 0]);
        expect(pts.length).toBe(6);
    });
    it('leaves short segments alone', () => {
        expect(
            resample(
                [
                    [0, 0],
                    [1, 0],
                    [1, 1],
                ],
                2,
            ),
        ).toEqual([
            [0, 0],
            [1, 0],
            [1, 1],
        ]);
    });
});

describe('labelPoint: where a kept line carries its date', () => {
    it('is on the longest line, at the share of its length asked for', () => {
        const lines = [
            [
                [0, 0],
                [1, 0],
            ],
            [
                [0, 5],
                [10, 5],
            ],
        ] as [number, number][][];
        expect(labelPoint(lines, 0.5)).toEqual([5, 5]);
        expect(labelPoint(lines, 0.2)).toEqual([2, 5]);
    });
    it('is null with no line', () => {
        expect(labelPoint([], 0.5)).toBeNull();
    });
});
