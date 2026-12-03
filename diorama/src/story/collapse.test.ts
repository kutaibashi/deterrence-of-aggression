import { describe, expect, it } from 'vitest';
import type { GeoDay, GeoPlace, LonLat, Snapshot, TerrainMeta } from '../data/types';
import controlJson from '../../public/data/control.json';
import daysJson from '../../public/data/days.json';
import { choreograph, type Action } from './choreograph';
import { abandonedAt, leftEquipment, retreatTarget } from './collapse';
import { positionTimeline } from './positions';
import { groundOf, km, startGround } from './routes';

const meta: TerrainMeta = { bbox: [34, 31, 43, 38], minM: -2190, maxM: 3573 };
const days = daysJson as unknown as GeoDay[];
const control = controlJson as unknown as Record<string, Snapshot>;
const steps = days.flatMap((d) => d.steps);
type Column = Extract<Action, { type: 'column' }>;

const play = (d: GeoDay[], i: number) => {
    const all = d.flatMap((x) => x.steps);
    const step = all[i];
    return choreograph(step, i > 0 ? all[i - 1] : null, { reduced: false, meta, snapshot: control[step.control], ground: startGround(all, i, control) });
};
const retreats = (a: Action[]) => a.filter((x): x is Column => x.type === 'column' && !!x.retreat);

/** A withdrawal from ground the regime held when the step began. */
const regimeWithdrawals = (i: number) => {
    const ground = startGround(steps, i, control);
    return steps[i].places.filter((p) => p.how === 'withdrawal' && p.capture !== false && p.actor !== 'regime' && ground(p.lon, p.lat) === 'regime');
};

describe("the regime's collapse: columns pulling back (spec 6.1 item 2)", { timeout: 60000 }, () => {
    const plays = steps.map((_, i) => play(days, i));

    it('only steps with a withdrawal from regime ground get retreat columns, and most such steps do', () => {
        const withRetreat = steps.filter((_, i) => retreats(plays[i]).length > 0).map((s) => s.id);
        const withWithdrawal = steps.filter((_, i) => regimeWithdrawals(i).length > 0).map((s) => s.id);
        for (const id of withRetreat) expect(withWithdrawal).toContain(id);
        expect(withRetreat.length).toBeGreaterThanOrEqual(Math.ceil(withWithdrawal.length / 2));
    });

    it('a retreat sets off from the place given up, in regime paint, a few vehicles', () => {
        steps.forEach((_, i) => {
            for (const r of retreats(plays[i])) {
                expect(r.actor).toBe('regime');
                expect(r.units).toBeGreaterThanOrEqual(2);
                expect(r.units).toBeLessThanOrEqual(4);
                expect(regimeWithdrawals(i).some((p) => km([p.lon, p.lat], r.path[0]) < 3)).toBe(true);
            }
        });
    });

    it("every retreat ends inside the ground the regime still holds when the step ends", () => {
        steps.forEach((s, i) => {
            const end = groundOf(control[s.control]);
            for (const r of retreats(plays[i])) {
                const last = r.path[r.path.length - 1];
                expect(end(...last), s.id).toBe('regime');
            }
        });
    });

    it('it pulls out before the attackers arrive: gone before any attacking column gets there and before the lights go out', () => {
        steps.forEach((s, i) => {
            const rs = retreats(plays[i]);
            if (!rs.length) return;
            const attack = plays[i].filter((x): x is Column => x.type === 'column' && !x.retreat && !x.local);
            const lights = plays[i].filter((x) => x.type === 'lightsOut');
            for (const r of rs) {
                for (const a of attack) expect(r.at + r.dur, s.id).toBeLessThanOrEqual(a.at + a.dur);
                for (const l of lights) expect(r.at + r.dur, s.id).toBeLessThanOrEqual(l.at);
            }
        });
    });

    it('with a sourced retreat point (retreatTo), it heads there', () => {
        const i = steps.findIndex((_, k) => regimeWithdrawals(k).length > 0);
        const target = regimeWithdrawals(i)[0];
        const to: LonLat = [36.72, 34.73]; // Homs, regime-held through day 10
        const fixture = structuredClone(days);
        const place = fixture.flatMap((d) => d.steps)[i].places.find((p) => p.nameAr === target.nameAr)!;
        (place as GeoPlace & { retreatTo: LonLat }).retreatTo = to;
        const r = retreats(play(fixture, i)).find((x) => km(x.path[0], [target.lon, target.lat]) < 3)!;
        expect(r).toBeDefined();
        expect(km(r.path[r.path.length - 1], to)).toBeLessThan(0.5);
    });
});

describe('the data fields, read defensively', () => {
    const p = (over: object) => ({ nameAr: 'x', lon: 36, lat: 35, actor: 'liberated', kind: 'base', ...over }) as GeoPlace;
    it('retreatTo is a [lon, lat] pair or nothing', () => {
        expect(retreatTarget(p({}))).toBeNull();
        expect(retreatTarget(p({ retreatTo: [36.7, 34.7] }))).toEqual([36.7, 34.7]);
        expect(retreatTarget(p({ retreatTo: 'Homs' }))).toBeNull();
        expect(retreatTarget(p({ retreatTo: [36.7] }))).toBeNull();
        expect(retreatTarget(p({ retreatTo: [Number.NaN, 34] }))).toBeNull();
    });
    it('abandoned is on only when the data says true', () => {
        expect(leftEquipment(p({}))).toBe(false);
        expect(leftEquipment(p({ abandoned: true }))).toBe(true);
        expect(leftEquipment(p({ abandoned: 'yes' }))).toBe(false);
    });
});

describe('equipment left behind at bases that fell without a fight', () => {
    // Fixture: Nayrab airbase (d4s1, taken after the regime withdrew) marked as abandoned.
    const fixture = structuredClone(days);
    const flat = fixture.flatMap((d) => d.steps);
    const at = flat.findIndex((s) => s.id === 'd4s1');
    const nayrab = flat[at].places.find((p) => p.kind === 'airport')!;
    (nayrab as GeoPlace & { abandoned: true }).abandoned = true;
    const entries = positionTimeline(fixture, { control });
    const entry = entries.find((e) => km([e.lon, e.lat], [nayrab.lon, nayrab.lat]) < 3)!;

    it('the real data has none today (the field is absent: the feature is off)', () => {
        const real = positionTimeline(days, { control });
        for (let i = 0; i <= steps.length; i++) for (const e of real) expect(abandonedAt(e, i)).toEqual([]);
    });
    it('none before the capture; one to three from the capture step on', () => {
        expect(entry.taken?.index).toBe(at);
        for (let i = 0; i < at; i++) expect(abandonedAt(entry, i)).toEqual([]);
        for (const i of [at, at + 1, flat.length - 1]) {
            const pieces = abandonedAt(entry, i);
            expect(pieces.length).toBeGreaterThanOrEqual(1);
            expect(pieces.length).toBeLessThanOrEqual(3);
        }
    });
    it('on the capture step they are left when the place changes hands, not before', () => {
        for (const piece of abandonedAt(entry, at)) expect(piece.fromSwitch).toBe(true);
        for (const piece of abandonedAt(entry, at + 1)) expect(piece.fromSwitch).toBe(false);
    });
    it('they are tanks or guns, slightly askew, and the same every time', () => {
        const a = abandonedAt(entry, at + 2);
        expect(a).toEqual(abandonedAt(entry, at + 2));
        for (const piece of a) {
            expect(['tank', 'gun']).toContain(piece.kind);
            const skew = Math.abs(((piece.skew + Math.PI) % (2 * Math.PI)) - Math.PI);
            expect(skew).toBeGreaterThan((5 * Math.PI) / 180);
            expect(skew).toBeLessThan((40 * Math.PI) / 180);
        }
    });
});
