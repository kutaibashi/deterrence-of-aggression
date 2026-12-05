import { describe, expect, it } from 'vitest';
import type { GeoDay, GeoPlace, LonLat, TerrainMeta } from '../data/types';
import controlJson from '../../public/data/control.json';
import daysJson from '../../public/data/days.json';
import { choreograph, type Action } from './choreograph';
import { abandonedAt, leftEquipment, RETREAT_SHOW_KM, retreatTarget, townPiecesAt, townsLeft } from './collapse';
import { positionTimeline } from './positions';
import { groundOf, km, startGround } from './routes';
import { unpackControl, type PackedControl } from '../data/controlPack';

const meta: TerrainMeta = { bbox: [34, 31, 43, 38], minM: -2190, maxM: 3573 };
const days = daysJson as unknown as GeoDay[];
const control = unpackControl(controlJson as unknown as PackedControl);
const steps = days.flatMap((d) => d.steps);
type Column = Extract<Action, { type: 'column' }>;

const play = (d: GeoDay[], i: number) => {
    const all = d.flatMap((x) => x.steps);
    const step = all[i];
    return choreograph(step, i > 0 ? all[i - 1] : null, { reduced: false, meta, snapshot: control[step.control], ground: startGround(all, i, control) });
};
const retreats = (a: Action[]) => a.filter((x): x is Column => x.type === 'column' && !!x.retreat);

/** Ground the regime gave up when the step began: by withdrawal, or with a sourced point it pulled back to. */
const regimeWithdrawals = (i: number) => {
    const ground = startGround(steps, i, control);
    return steps[i].places.filter(
        (p) => (p.how === 'withdrawal' || retreatTarget(p) !== null) && p.capture !== false && p.actor !== 'regime' && p.actor !== 'idf' && ground(p.lon, p.lat) === 'regime',
    );
};
const [W, S, E, N] = meta.bbox;
const onBoard = ([lon, lat]: LonLat): LonLat => [Math.min(E, Math.max(W, lon)), Math.min(N, Math.max(S, lat))];
const pathKm = (path: LonLat[]) => path.reduce((n, p, k) => (k ? n + km(path[k - 1], p) : 0), 0);
/** The sourced retreat point of the place a retreat leaves from, if it has one. */
const sourcedFor = (i: number, r: Column) => {
    const p = regimeWithdrawals(i).find((x) => km([x.lon, x.lat], r.path[0]) < 3);
    return p ? retreatTarget(p) : null;
};

describe("the regime's collapse: columns pulling back (spec 6.1 item 2)", { timeout: 60000 }, () => {
    const plays = steps.map((_, i) => play(days, i));

    it('only steps where the regime gave up ground (by withdrawal or with a sourced retreat point) get retreat columns, and most such steps do', () => {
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

    it('a sourced retreat ends at its retreatTo (clamped to the board), or heads there and leaves the view when the way is very long; an unsourced one ends in ground the regime still holds', () => {
        let sourced = 0;
        steps.forEach((s, i) => {
            const end = groundOf(control[s.control]);
            for (const r of retreats(plays[i])) {
                const last = r.path[r.path.length - 1];
                const to = sourcedFor(i, r);
                if (!to) {
                    expect(end(...last), s.id).toBe('regime');
                    continue;
                }
                sourced++;
                const goal = onBoard(to);
                const len = pathKm(r.path);
                expect(len, s.id).toBeLessThanOrEqual(RETREAT_SHOW_KM + 0.5);
                if (km(last, goal) < 0.5) continue;
                // cut short: the whole length shown, and much nearer the point than where it set off
                expect(len, s.id).toBeGreaterThan(RETREAT_SHOW_KM - 2);
                expect(km(last, goal), s.id).toBeLessThan(km(r.path[0], goal) - RETREAT_SHOW_KM * 0.8);
            }
        });
        expect(sourced).toBeGreaterThanOrEqual(8);
    });

    it('every place with a real retreatTo given up from regime ground gets its retreat (Hama to Homs, Homs to Tartus, Qusayr to Lebanon …)', () => {
        steps.forEach((s, i) => {
            for (const p of regimeWithdrawals(i)) {
                if (!retreatTarget(p)) continue;
                expect(retreats(plays[i]).some((r) => km(r.path[0], [p.lon, p.lat]) < 15), `${s.id} ${p.nameAr}`).toBe(true);
            }
        });
        // Episode 9: the city centre is green from 15:00, the airport (and the ground south of it) red until 19:00: the
        // pull-back towards Homs leaves from the airport, d9s5.
        const hama = steps.findIndex((s) => s.id === 'd9s5');
        const homs: LonLat = [36.7135, 34.7308];
        expect(retreats(plays[hama]).some((r) => km(r.path[r.path.length - 1], homs) < 0.5)).toBe(true);
    });

    it('no retreat drives through the attackers: off its own ground only abroad (no holder), never across ground another side holds', () => {
        steps.forEach((s, i) => {
            const start = startGround(steps, i, control);
            for (const r of retreats(plays[i])) {
                let through = 0;
                for (let k = 1; k < r.path.length; k++) {
                    const [a, b] = [r.path[k - 1], r.path[k]];
                    const n = Math.max(1, Math.ceil(km(a, b) / 0.25));
                    for (let q = 0; q < n; q++) {
                        const f = (q + 0.5) / n;
                        const h = start(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f);
                        if (h !== 'regime' && h !== null) through += km(a, b) / n;
                    }
                }
                expect(through, s.id).toBeLessThan(1);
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
        // d4s5: a withdrawal near Hama with no sourced point in the data, about 80 km from Homs
        const i = steps.findIndex((s) => s.id === 'd4s5');
        const target = regimeWithdrawals(i).find((p) => !retreatTarget(p))!;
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

describe('equipment left behind where the data says it was abandoned', () => {
    // The real data: Nayrab airbase (d4s1, taken after the regime withdrew) and Aleppo (d4s1, on the episode's day-4 map) are marked abandoned.
    const flat = days.flatMap((d) => d.steps);
    const at = flat.findIndex((s) => s.id === 'd4s1');
    const nayrab = flat[at].places.find((p) => p.kind === 'airport')!;
    const entries = positionTimeline(days, { control });
    const entry = entries.find((e) => km([e.lon, e.lat], [nayrab.lon, nayrab.lat]) < 3)!;

    it('on the real data, Aleppo and Nayrab get pieces from their capture on, and nowhere else does', () => {
        const marked = flat.flatMap((s) => s.places.filter((p) => leftEquipment(p)));
        expect(marked.map((p) => p.nameAr).sort()).toEqual(['حلب', 'مطار النيرب'].sort());
        // positions (bases, airports): only Nayrab
        const withPieces = entries.filter((e) => abandonedAt(e, flat.length - 1).length > 0).map((e) => e.id);
        expect(withPieces).toEqual([entry.id]);
        for (let i = 0; i < entry.taken!.index; i++) expect(abandonedAt(entry, i)).toEqual([]);
        // towns and cities: only Aleppo, left beside the city from the step it fell (d4s1)
        const towns = townsLeft(days);
        expect(towns.map((t) => t.nameAr)).toEqual(['حلب']);
        const aleppo = towns[0];
        expect(aleppo.index).toBe(flat.findIndex((s) => s.id === 'd4s1'));
        expect(townPiecesAt(aleppo, aleppo.index - 1)).toEqual([]);
        const pieces = townPiecesAt(aleppo, aleppo.index);
        expect(pieces.length).toBeGreaterThanOrEqual(1);
        expect(pieces.length).toBeLessThanOrEqual(3);
        for (const piece of pieces) expect(piece.fromSwitch).toBe(true);
        for (const piece of townPiecesAt(aleppo, flat.length - 1)) expect(piece.fromSwitch).toBe(false);
        expect(townPiecesAt(aleppo, flat.length - 1)).toHaveLength(pieces.length);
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
