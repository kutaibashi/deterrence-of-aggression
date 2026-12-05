import { describe, expect, it } from 'vitest';
import type { GeoDay, GeoEvent, TerrainMeta } from '../data/types';
import daysJson from '../../public/data/days.json';
import controlJson from '../../public/data/control.json';
import type { Action } from '../story/choreograph';
import { defended, displayedKey, impactCues, jetPlans, paintKey, positionSlots, retirement, fadeLeft, FADE_AT, FADE_DUR, STEP_END_MS, stepStartClock, townLeftovers } from './plans';
import { gateStands } from './layout';
import { toWorld } from '../geo/world';
import basemapJson from '../../public/data/basemap.json';
import type { Basemap } from '../data/types';
import { landmarkPlaced, landmarkSites } from './landmarks';
import { unpackControl, type PackedControl } from '../data/controlPack';

const meta: TerrainMeta = { bbox: [34, 31, 43, 38], minM: -2190, maxM: 3573 };
const days = daysJson as unknown as GeoDay[];
const control = unpackControl(controlJson as unknown as PackedControl);

const ev = (over: Partial<GeoEvent>): GeoEvent => ({ kind: 'airstrike', by: 'russia', lat: 35.9, lon: 36.6, nameAr: 'x', sources: ['s1'], ...over });
const event = (e: GeoEvent, at = 2400): Action => ({ type: 'event', event: e, at, dur: 1200 });

describe('stepStartClock', () => {
    it('a new step plays from 0, or shows its end state when paused; a test freeze wins', () => {
        expect(stepStartClock({ paused: false, freezeAt: null })).toBe(0);
        expect(stepStartClock({ paused: true, freezeAt: null })).toBe(STEP_END_MS);
        expect(STEP_END_MS).toBeGreaterThanOrEqual(6000);
        expect(stepStartClock({ paused: true, freezeAt: 1500 })).toBe(1500);
    });
    it('at mount the clock is seeded as not paused: a page that loads in a background tab still plays step 1 from 0', () => {
        expect(stepStartClock({ paused: true, freezeAt: null, mount: true })).toBe(0);
        expect(stepStartClock({ paused: false, freezeAt: null, mount: true })).toBe(0);
        expect(stepStartClock({ paused: true, freezeAt: 1500, mount: true })).toBe(1500);
        // Only a step change made while paused starts at the end.
        expect(stepStartClock({ paused: true, freezeAt: null, mount: false })).toBe(STEP_END_MS);
    });
});

describe('displayedKey', () => {
    it('is the wash on show: the target once the fade is past half, else where it came from', () => {
        expect(displayedKey({ from: 'a', to: 'b', progress: 0.2 })).toBe('a');
        expect(displayedKey({ from: 'a', to: 'b', progress: 0.7 })).toBe('b');
        expect(displayedKey({ from: null, to: 'b', progress: 0 })).toBe('b');
    });
});

describe('jets and impacts', () => {
    it('only sourced air strikes bring a jet; unsourced events draw nothing', () => {
        const actions = [event(ev({})), event(ev({ sources: [] })), event(ev({ sources: undefined as unknown as string[] })), event(ev({ kind: 'shelling' }))];
        expect(jetPlans(actions, meta)).toHaveLength(1);
        expect(impactCues(actions).map((c) => c.kind)).toEqual(['airstrike', 'shelling']);
    });
    it('a jet is over its target no earlier than its approach allows', () => {
        const [j] = jetPlans([event(ev({}), 300)], meta);
        expect(j.at).toBeGreaterThanOrEqual(1800);
    });
});

describe('positionSlots', () => {
    const slotsAt = (index: number) => positionSlots({ days, index, actions: [], meta, control, reduced: false, live: true });
    it('never draws Saydnaya prison or idf, and only positions standing at that step', () => {
        for (let i = 0; i <= 53; i++) {
            const s = slotsAt(i);
            expect(s.every((x) => x.after !== null && x.after.actor !== 'idf')).toBe(true);
            expect(s.some((x) => x.id.includes('صيدنايا'))).toBe(false);
        }
    }, 20_000);
    // Owner, 2026-12-05: on its capture step (d4s1) Nayrab airbase jumped from east of Aleppo to south-west of it: its
    // own green near its true place has no room for the pad, and the nearest that does lies across the city.
    it('Nayrab airbase is never carried across Aleppo: east of the city before, on and after its capture step, and near its true place and readable on it', () => {
        const flat = days.flatMap((d) => d.steps);
        const at = flat.findIndex((st) => st.id === 'd4s1');
        const keepOff = landmarkSites(days, (basemapJson as unknown as Basemap).cities, meta).map(landmarkPlaced);
        const [ax] = toWorld(37.134, 36.202, meta);
        for (const i of [at - 1, at, at + 1]) {
            const s = positionSlots({ days, index: i, actions: [], meta, control, reduced: false, live: true, keepOff }).find((x) => Math.abs(x.lon - 37.235) < 0.01 && Math.abs(x.lat - 36.185) < 0.01)!;
            expect(s.x, flat[i].id).toBeGreaterThan(ax);
            const [ox, oz] = toWorld(s.lon, s.lat, meta);
            if (i !== at) continue;
            // Owner, 2026-12-05: the step that frees it (its whole card) shows it: near its true place, never west of
            // it (towards the city), and large enough to read.
            expect(Math.hypot(s.x - ox, s.z - oz)).toBeLessThanOrEqual(1);
            expect(s.x).toBeGreaterThanOrEqual(ox - 0.05);
            expect(s.scale).toBeGreaterThanOrEqual(0.7);
        }
    });
    // Overlap and how far pads move: layout.test.ts (real footprints, every step).
    it('carries the equipment the real data says was left at Nayrab airbase on its capture step (d4s1), fading with the base after, and at no other position', () => {
        const flat = days.flatMap((d) => d.steps);
        const at = flat.findIndex((st) => st.id === 'd4s1');
        const nayrab = flat[at].places.find((p) => p.kind === 'airport')!;
        const near = (x: { lon: number; lat: number }) => Math.hypot(x.lon - nayrab.lon, x.lat - nayrab.lat) < 0.03;
        expect(slotsAt(at - 1).find(near)!.abandoned).toEqual([]);
        expect(slotsAt(at).find(near)!.abandoned.length).toBeGreaterThan(0);
        expect(slotsAt(at + 1).find(near)!.abandoned.length).toBe(slotsAt(at).find(near)!.abandoned.length);
        expect(slotsAt(at + 3).find(near)!.abandoned).toEqual([]);
        for (let i = 0; i <= 53; i++) expect(slotsAt(i).every((x) => near(x) || x.abandoned.length === 0)).toBe(true);
    }, 20_000);
    it('leaves the equipment abandoned in Aleppo beside the city on the step it fell, fading on the next and gone after', () => {
        const flat = days.flatMap((d) => d.steps);
        const at = flat.findIndex((st) => st.id === 'd4s1');
        const left = (i: number, live = true) => townLeftovers({ days, index: i, actions: [], meta, reduced: false, live });
        expect(left(at - 1)).toEqual([]);
        const now = left(at);
        expect(now).toHaveLength(1);
        expect(now[0].pieces.length).toBeGreaterThan(0);
        expect(now[0].pieces.every((p) => p.fromSwitch)).toBe(true);
        expect(now[0].switchAt).toBeGreaterThan(0);
        expect(now[0].retire).toBe('standing');
        expect(left(at + 1)[0].retire).toBe('fading');
        expect(left(at + 1)[0].pieces.every((p) => !p.fromSwitch)).toBe(true);
        expect(left(at + 2)).toEqual([]);
        expect(left(at, false)).toEqual([]);
    });
    // Owner, 2026-12-03 (design 6.1 item 10): a captured base plays its fall in full, then makes way for its flag.
    it('a captured base stands in full on the step it falls, fades on the next, and is only its flag after', () => {
        const total = days.flatMap((d) => d.steps).length;
        for (let i = 1; i <= total; i++) {
            const prev = new Map(slotsAt(i - 1).map((s) => [s.id, s]));
            for (const s of slotsAt(i)) {
                const p = prev.get(s.id);
                if (s.retire === 'gone') {
                    expect(s.guard).toBeNull();
                    expect(s.abandoned).toEqual([]);
                    expect(s.before).toBe(s.after);
                } else if (s.retire === 'fading') {
                    expect(p?.retire).toBe('standing');
                    expect(s.guard).toBeNull();
                    expect(s.before).toBe(s.after);
                } else if (p && s.before !== s.after) {
                    expect(p.retire).toBe('standing');
                }
            }
        }
        // By the last step every captured base is gone or fading; on the memorial each captured one is its flag only.
        const memorial = positionSlots({ days, index: total, actions: [], meta, control, reduced: false, live: false });
        expect(memorial.length).toBeGreaterThan(5);
        expect(memorial.filter((s) => s.after?.lit === false).every((s) => s.retire === 'gone')).toBe(true);
    }, 20_000);
});

describe('fadeLeft', () => {
    it('is whole until the fade starts, eases down, and is nothing once it ends', () => {
        expect(fadeLeft(0)).toBe(1);
        expect(fadeLeft(FADE_AT)).toBe(1);
        const mid = fadeLeft(FADE_AT + FADE_DUR / 2);
        expect(mid).toBeGreaterThan(0.3);
        expect(mid).toBeLessThan(0.7);
        expect(fadeLeft(FADE_AT + FADE_DUR)).toBe(0);
        expect(fadeLeft(99999)).toBe(0);
        for (let t = 0; t < FADE_AT + FADE_DUR; t += 50) expect(fadeLeft(t + 50)).toBeLessThanOrEqual(fadeLeft(t));
    });
});

describe('retirement', () => {
    it('standing until and on its capture step, fading on the next, gone after; never fading with reduced motion or on the memorial', () => {
        expect(retirement(null, 5, { live: true, reduced: false })).toBe('standing');
        expect(retirement(5, 4, { live: true, reduced: false })).toBe('standing');
        expect(retirement(5, 5, { live: true, reduced: false })).toBe('standing');
        expect(retirement(5, 6, { live: true, reduced: false })).toBe('fading');
        expect(retirement(5, 7, { live: true, reduced: false })).toBe('gone');
        expect(retirement(5, 6, { live: true, reduced: true })).toBe('gone');
        expect(retirement(5, 5, { live: false, reduced: false })).toBe('gone');
        expect(retirement(null, 53, { live: false, reduced: false })).toBe('standing');
    });
});

describe('paintKey', () => {
    it('is a number that changes with the 8-bit colour or the lamp light to 0.001, and only then', () => {
        expect(typeof paintKey(0xa23313, 1)).toBe('number');
        expect(paintKey(0xa23313, 0.5)).toBe(paintKey(0xa23313, 0.5004));
        expect(paintKey(0xa23313, 0.5)).not.toBe(paintKey(0xa23313, 0.501));
        expect(paintKey(0xa23313, 1)).not.toBe(paintKey(0xa23314, 1));
        expect(paintKey(0xffffff, 1)).not.toBe(paintKey(0, 1));
        // No two (colour, light) pairs share a key: light 1 of one colour is not light 0 of the next.
        expect(paintKey(0x000001, 0)).not.toBe(paintKey(0x000000, 1));
    });
});

describe('defenders at the gates', () => {
    const slot = (over: object) => ({ before: { actor: 'regime', lit: true }, after: { actor: 'liberated', lit: false }, switchAt: 3600, ...over }) as unknown as Parameters<typeof defended>[0];
    it('stand while the regime holds the position and go when it falls (no bodies left behind)', () => {
        expect(defended(slot({}), 0)).toBe(true);
        expect(defended(slot({}), 3599)).toBe(true);
        expect(defended(slot({}), 3600)).toBe(false);
        const held = { actor: 'regime', lit: true };
        expect(defended(slot({ before: held, after: held }), 5000)).toBe(true);
        const taken = { actor: 'liberated', lit: false };
        expect(defended(slot({ before: taken, after: taken }), 0)).toBe(false);
    });
    it('a few stand at a base’s gate and by an airbase’s tower, facing out', () => {
        for (const kind of ['base', 'airport'] as const) {
            const g = gateStands(kind);
            expect(g.length).toBeGreaterThanOrEqual(2);
            expect(g.length).toBeLessThanOrEqual(4);
        }
        for (const s of gateStands('base')) {
            // the gate is the middle of the pad's +Z side
            expect(Math.abs(s.x)).toBeLessThan(0.25);
            expect(s.z).toBeGreaterThan(0.55);
            expect(s.dz).toBeGreaterThan(0.9);
        }
    });
});
