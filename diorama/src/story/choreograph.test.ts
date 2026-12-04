import { describe, expect, it } from 'vitest';
import type { GeoDay, GeoPlace, GeoStep, Snapshot, TerrainMeta } from '../data/types';
import controlJson from '../../public/data/control.json';
import daysJson from '../../public/data/days.json';
import { choreograph } from './choreograph';

const meta: TerrainMeta = { bbox: [34, 31, 43, 38], minM: -2190, maxM: 3573 };
const days = daysJson as unknown as GeoDay[];
const control = controlJson as unknown as Record<string, Snapshot>;
const steps = days.flatMap((d) => d.steps);
const real = (id: string): GeoStep => {
    const s = steps.find((x) => x.id === id);
    if (!s) throw new Error(`no step ${id}`);
    return s;
};
const place = (over: Partial<GeoPlace>): GeoPlace => ({ nameAr: 'x', lon: 37, lat: 35.5, actor: 'liberated', kind: 'town', ...over });
const mk = (over: Partial<GeoStep>): GeoStep => ({
    id: 't', time: null, labelAr: 'x', places: [], arrows: [], control: 'd1s1', share: 0, sources: [], ...over,
});
const run = (s: GeoStep, prev: GeoStep | null = null, reduced = false, snapshot?: Snapshot) =>
    choreograph(s, prev, { reduced, meta, snapshot });
const types = (a: { type: string }[]) => a.map((x) => x.type);

describe('choreograph', () => {
    it('camera comes first, at 0 for 2000 ms, aimed at the centre of places and arrow ends', () => {
        const s = mk({
            places: [place({ lon: 36, lat: 35 })],
            arrows: [{ from: [36, 35], to: [38, 36] }],
        });
        const [cam] = run(s);
        expect(cam).toMatchObject({ type: 'camera', at: 0, dur: 2000, target: [37, 35.5] });
    });
    it('camera distance is clamped to 25..120', () => {
        const tiny = run(mk({ places: [place({})] }))[0];
        expect(tiny).toMatchObject({ distance: 25 });
        const wide = run(mk({ places: [place({ lon: 35, lat: 32 }), place({ lon: 42, lat: 37 })] }))[0];
        expect(wide).toMatchObject({ distance: 120 });
        const mid = run(mk({ places: [place({ lon: 36.5, lat: 35 }), place({ lon: 38, lat: 35 })] }))[0] as { distance: number };
        expect(mid.distance).toBeGreaterThan(25);
        expect(mid.distance).toBeLessThan(120);
    });
    it('each arrow gives one column with 3 units, 5 when the step names a city; strike gives a drone only', () => {
        const a = run(mk({ places: [place({})], arrows: [{ from: [36, 35], to: [37, 35.5] }, { from: [36, 36], to: [37, 36] }] }));
        const cols = a.filter((x) => x.type === 'column');
        expect(cols).toHaveLength(2);
        expect(cols.every((c) => c.type === 'column' && c.units === 3)).toBe(true);
        const city = run(mk({ places: [place({ kind: 'city' })], arrows: [{ from: [36, 35], to: [37, 35.5] }] }));
        expect(city.find((x) => x.type === 'column')).toMatchObject({ units: 5, path: [[36, 35], [37, 35.5]] });
        const strike = run(mk({ arrows: [{ from: [36, 35], to: [37, 35.5], kind: 'strike' }] }));
        expect(types(strike)).toContain('drone');
        expect(types(strike)).not.toContain('column');
    });
    it('a fought liberated capture gives tracers, burnout and smoke', () => {
        const a = run(mk({ places: [place({ how: 'fought' })] }));
        expect(types(a)).toEqual(expect.arrayContaining(['tracers', 'burnout', 'smoke']));
        expect(types(a)).not.toContain('lightsOut');
        expect(a.find((x) => x.type === 'tracers')).toMatchObject({ actor: 'liberated' });
        expect(a.find((x) => x.type === 'smoke')).toMatchObject({ fadeSteps: 3 });
    });
    it('withdrawal, entered and unset give lightsOut only', () => {
        for (const how of ['withdrawal', 'entered', undefined] as const) {
            const a = run(mk({ places: [place({ how })] }));
            expect(types(a)).toContain('lightsOut');
            for (const t of ['tracers', 'burnout', 'smoke']) expect(types(a)).not.toContain(t);
        }
    });
    it('sdf and sfa places never fight (real d4s8, d10s4, d11s4)', () => {
        for (const id of ['d4s8', 'd10s4', 'd11s4']) {
            const a = run(real(id));
            for (const t of ['tracers', 'burnout', 'smoke']) expect(types(a)).not.toContain(t);
        }
        const a = run(mk({ places: [place({ actor: 'sdf', how: 'fought' }), place({ actor: 'sfa', how: 'fought' })] }));
        for (const t of ['tracers', 'burnout', 'smoke']) expect(types(a)).not.toContain(t);
    });
    it('d5s5 is quiet: no tracers, lightsOut instead', () => {
        const a = run(real('d5s5'));
        for (const t of ['tracers', 'burnout', 'smoke']) expect(types(a)).not.toContain(t);
        expect(types(a)).toContain('lightsOut');
    });
    it('an idf place gives hatch and nothing else for it', () => {
        const a = run(real('d12s4'));
        expect(a.filter((x) => x.type === 'hatch')).toHaveLength(1);
        expect(a.find((x) => x.type === 'hatch')).toMatchObject({ actor: 'idf' });
        for (const t of ['tracers', 'burnout', 'smoke', 'lightsOut', 'column']) expect(types(a)).not.toContain(t);
    });
    it('each event gives one event action', () => {
        const ev = { kind: 'airstrike' as const, by: 'x', lat: 35, lon: 36, nameAr: 'x', sources: [] };
        const a = run(mk({ events: [ev, { ...ev, kind: 'drone' as const }] }));
        expect(a.filter((x) => x.type === 'event')).toHaveLength(2);
        expect(types(run(mk({})))).not.toContain('event');
    });
    it('no arrows and only capture:false places give camera and wash only; same control as prev gives no wash', () => {
        const s = mk({ places: [place({ capture: false, how: 'fought' })], control: 'd1s2' });
        expect(types(run(s))).toEqual(['camera', 'wash']);
        expect(run(s)[1]).toMatchObject({ type: 'wash', control: 'd1s2', at: 3800 });
        expect(types(run(s, mk({ control: 'd1s2' })))).toEqual(['camera']);
    });
    it('tracers use front parts within 15 km, else a 6 km lead-in from the nearest arrow start or due north', () => {
        const p = place({ how: 'fought', lon: 37, lat: 35.5 });
        const near = run(mk({ places: [p] }), null, false, { front: [[[36.95, 35.5], [37.05, 35.5], [39, 36]]] });
        const t = near.find((x) => x.type === 'tracers');
        expect(t && t.type === 'tracers' && t.along).toEqual([[36.95, 35.5], [37.05, 35.5]]);
        const north = run(mk({ places: [p] })).find((x) => x.type === 'tracers');
        if (!north || north.type !== 'tracers') throw new Error('no tracers');
        expect(north.along[1]).toEqual([37, 35.5]);
        expect(north.along[0][0]).toBeCloseTo(37, 6);
        expect(north.along[0][1]).toBeCloseTo(35.5 + 6 / 111.32, 4);
        const arr = run(mk({ places: [p], arrows: [{ from: [36, 35.5], to: [37, 35.5] }] })).find((x) => x.type === 'tracers');
        if (!arr || arr.type !== 'tracers') throw new Error('no tracers');
        expect(arr.along[0][1]).toBeCloseTo(35.5, 4);
        expect(arr.along[0][0]).toBeLessThan(37);
        expect(arr.along[0][0]).toBeGreaterThan(36.9);
    });
    it('reduced mode: camera dur 0, no tracers, smoke, burnout, drone, event; columns dur 0; fought place gets lightsOut', () => {
        const ev = { kind: 'airstrike' as const, by: 'x', lat: 35, lon: 36, nameAr: 'x', sources: [] };
        const s = mk({
            places: [place({ how: 'fought' })],
            arrows: [{ from: [36, 35], to: [37, 35.5] }, { from: [36, 36], to: [37, 36], kind: 'strike' }],
            events: [ev],
        });
        const a = run(s, null, true);
        expect(a[0]).toMatchObject({ type: 'camera', dur: 0 });
        for (const t of ['tracers', 'smoke', 'burnout', 'drone', 'event']) expect(types(a)).not.toContain(t);
        expect(a.filter((x) => x.type === 'column').every((x) => x.dur === 0)).toBe(true);
        expect(a.filter((x) => x.type === 'lightsOut')).toHaveLength(1);
    });
    it('d4s8 and d10s4: one sdf column and one lightsOut per place, none fight', () => {
        for (const id of ['d4s8', 'd10s4']) {
            const a = run(real(id));
            const n = real(id).places.length;
            const cols = a.filter((x) => x.type === 'column');
            expect(cols, id).toHaveLength(n);
            expect(cols.every((c) => c.type === 'column' && c.actor === 'sdf' && c.units === 3)).toBe(true);
            expect(a.filter((x) => x.type === 'lightsOut'), id).toHaveLength(n);
        }
    });
    it('d1s1: an arrow towards a marked regime town (capture false) is a liberated column, never a regime one', () => {
        const cols = run(real('d1s1')).filter((x) => x.type === 'column');
        expect(cols).toHaveLength(1);
        expect(cols[0]).toMatchObject({ actor: 'liberated' });
    });
    it('d11s4: sfa columns and lightsOut per place', () => {
        const a = run(real('d11s4'));
        const cols = a.filter((x) => x.type === 'column');
        expect(cols).toHaveLength(3);
        expect(cols.every((c) => c.type === 'column' && c.actor === 'sfa')).toBe(true);
        expect(a.filter((x) => x.type === 'lightsOut')).toHaveLength(3);
    });
    it('d5s5: liberated columns and lightsOut, no tracers', () => {
        const a = run(real('d5s5'));
        const cols = a.filter((x) => x.type === 'column');
        expect(cols).toHaveLength(2);
        expect(cols.every((c) => c.type === 'column' && c.actor === 'liberated')).toBe(true);
        expect(a.filter((x) => x.type === 'lightsOut')).toHaveLength(2);
        expect(types(a)).not.toContain('tracers');
    });
    it('synthesised columns: lead-in ends at the place, at most 4 per step, reduced dur 0', () => {
        const many = mk({ places: [0, 1, 2, 3, 4, 5].map((i) => place({ lon: 36 + i * 0.5, how: 'entered' })) });
        const cols = run(many).filter((x) => x.type === 'column');
        expect(cols).toHaveLength(4);
        const c = cols[0];
        expect(c.type === 'column' && c.path[1]).toEqual([36, 35.5]);
        expect(run(many, null, true).filter((x) => x.type === 'column').every((x) => x.dur === 0)).toBe(true);
        const near = mk({ places: [place({})], arrows: [{ from: [36, 35.5], to: [37.02, 35.5] }] });
        expect(run(near).filter((x) => x.type === 'column')).toHaveLength(1);
    });
    it('every action of every real step ends before 5500 ms', () => {
        for (const s of steps) {
            for (const reduced of [false, true]) {
                for (const a of choreograph(s, null, { reduced, meta, snapshot: control[s.control] })) {
                    expect(a.at + a.dur, s.id).toBeLessThan(5500);
                }
            }
        }
    });
});
