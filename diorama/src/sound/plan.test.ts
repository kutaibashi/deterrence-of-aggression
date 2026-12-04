import { describe, expect, it } from 'vitest';
import type { Action } from '../story/choreograph';
import { cueSounds, GAIN, stepCues } from './cues';
import {
    airborne,
    BURST_CAP_PER_S,
    burstsBetween,
    celebrationPlan,
    divesBetween,
    droneEar,
    droneGain,
    finalePlan,
    tollTimes,
    idlibBellAt,
    firingLanes,
    limiter,
    MIN_BURST_GAP_S,
    seeded,
    type PlanItem,
} from './plan';

const ev = (kind: 'drone' | 'airstrike' | 'shelling', at: number, sources = ['s']): Action =>
    ({ type: 'event', at, dur: 1200, event: { kind, by: 'russia', lat: 36.2, lon: 37.1, nameAr: 'x', sources } }) as Action;

describe('strikes heard by their kind', () => {
    it('each impact carries its strike kind, so an air strike, a drone and shelling sound different', () => {
        const cues = stepCues({ actions: [ev('airstrike', 2400), ev('drone', 3000), ev('shelling', 3500)], step: null });
        const fired = new Set<number>();
        const all = [];
        for (let t = 0; t < 6000; t += 16) all.push(...cueSounds(cues, t, t + 16, fired));
        const kinds = all.filter((e) => e.type === 'impact');
        expect(kinds.map((e) => (e.type === 'impact' ? e.kind : ''))).toEqual(['airstrike', 'airstrike', 'drone', 'shelling', 'shelling', 'shelling']);
    });
    it('shelling is launched far off before it lands; an air strike brings its jet in first', () => {
        const cues = stepCues({ actions: [ev('shelling', 3500), ev('airstrike', 2400)], step: null });
        const launch = cues.find((c) => c.kind === 'launch');
        const jet = cues.find((c) => c.kind === 'jet');
        expect(launch && launch.at).toBeLessThan(3500);
        expect(launch && launch.at).toBeGreaterThanOrEqual(0);
        // The jet is over the target at the strike: it is heard from its approach on.
        expect(jet && jet.at).toBe(2400 - 1800);
    });
    it('a launch that would fall before the step began is not played', () => {
        const cues = stepCues({ actions: [ev('shelling', 300)], step: null });
        expect(cues.some((c) => c.kind === 'launch')).toBe(false);
    });
    it('a drone strike has no launch and no jet of its own (its drone is heard flying)', () => {
        const cues = stepCues({ actions: [ev('drone', 3000)], step: null });
        expect(cues.map((c) => c.kind)).toEqual(['thud']);
    });
});

describe('drones in the air', () => {
    const d = (at: number, dur: number) => ({ at, dur });
    it('counts drones between take-off and impact', () => {
        const ds = [d(1200, 3000), d(1200, 3000), d(2000, 1000)];
        expect(airborne(ds, 1000)).toBe(0);
        expect(airborne(ds, 1500)).toBe(2);
        expect(airborne(ds, 2500)).toBe(3);
        expect(airborne(ds, 4200)).toBe(0);
    });
    it('a dive is heard once, as each drone tips over into its last stretch', () => {
        const ds = [d(1200, 3000)];
        // Dive starts at 85 % of the flight: 1200 + 2550 = 3750.
        expect(divesBetween(ds, 0, 3700)).toBe(0);
        expect(divesBetween(ds, 3700, 3760)).toBe(1);
        expect(divesBetween(ds, 3760, 4000)).toBe(0);
        // A jump far past it (paused stepping) plays nothing.
        expect(divesBetween(ds, 0, 6000)).toBe(0);
    });
    it('the buzz is silent with none, grows with more, and never passes its ceiling', () => {
        expect(droneGain(0)).toBe(0);
        expect(droneGain(2)).toBeGreaterThan(droneGain(1));
        expect(droneGain(50)).toBeCloseTo(GAIN.drone, 9);
    });
    it('a drone near the camera is louder than one far off, and one on the right pans right', () => {
        const cam: [number, number, number] = [0, 40, 60];
        const right: [number, number, number] = [1, 0, 0];
        const near = droneEar([[0, 2, 35]], cam, right);
        const far = droneEar([[0, 2, -40]], cam, right);
        expect(near.near).toBeGreaterThan(far.near);
        expect(droneEar([[30, 2, 30]], cam, right).pan).toBeGreaterThan(0.3);
        expect(droneEar([[-30, 2, 30]], cam, right).pan).toBeLessThan(-0.3);
        for (const e of [near, far]) {
            expect(e.near).toBeGreaterThanOrEqual(0);
            expect(e.near).toBeLessThanOrEqual(1);
        }
        expect(droneEar([], cam, right)).toEqual({ near: 0, pan: 0 });
    });
});

describe('small-arms fire', () => {
    it('counts the lanes firing at clock t', () => {
        const w = [
            { at: 2600, dur: 2000, lanes: 20 },
            { at: 3000, dur: 2000, lanes: 10 },
        ];
        expect(firingLanes(w, 2000)).toBe(0);
        expect(firingLanes(w, 2700)).toBe(20);
        expect(firingLanes(w, 3500)).toBe(30);
        expect(firingLanes(w, 5000)).toBe(0);
    });
    const count = (lanes: number, seconds = 60, seed = 7) => {
        const st = { next: 0 };
        return burstsBetween(lanes, 0, seconds, seeded(seed), st);
    };
    it('no lanes, no fire', () => {
        expect(count(0)).toEqual([]);
    });
    it('more lanes fire more bursts, layered further off and wider', () => {
        const few = count(4);
        const many = count(40);
        expect(many.length).toBeGreaterThan(few.length);
        const spread = (b: { pan: number }[]) => Math.max(...b.map((x) => x.pan)) - Math.min(...b.map((x) => x.pan));
        expect(spread(many)).toBeGreaterThanOrEqual(spread(few));
    });
    it('however many tracers fly, bursts never stack into noise: a ceiling per second and a gap between starts', () => {
        const flood = count(5000);
        expect(flood.length / 60).toBeLessThanOrEqual(BURST_CAP_PER_S + 1e-9);
        for (let i = 1; i < flood.length; i++) expect(flood[i].at - flood[i - 1].at).toBeGreaterThanOrEqual(MIN_BURST_GAP_S - 1e-9);
        for (const b of flood) {
            expect(b.rounds).toBeGreaterThanOrEqual(1);
            expect(b.rounds).toBeLessThanOrEqual(9);
            expect(b.far).toBeGreaterThanOrEqual(0);
            expect(b.far).toBeLessThanOrEqual(1);
        }
    });
    it('is scheduled in windows that join seamlessly (no burst twice, none lost at a seam)', () => {
        const st = { next: 0 };
        const r = seeded(3);
        const parts = [...burstsBetween(20, 0, 1.3, r, st), ...burstsBetween(20, 1.3, 2.9, r, st), ...burstsBetween(20, 2.9, 10, r, st)];
        for (let i = 1; i < parts.length; i++) expect(parts[i].at).toBeGreaterThan(parts[i - 1].at);
        for (const b of parts) expect(b.at).toBeLessThan(10);
    });
});

describe('the limiter', () => {
    it('lets at most n through in any window', () => {
        const ok = limiter(2, 150);
        expect([ok(0), ok(10), ok(20), ok(149), ok(160), ok(170), ok(400)]).toEqual([true, true, false, false, true, true, true]);
    });
});

const span = (p: PlanItem[]) => Math.max(...p.map((i) => i.at + (i.dur ?? 0)));
const n = (p: PlanItem[], v: PlanItem['voice']) => p.filter((i) => i.voice === v).length;

describe('celebrations', () => {
    it('a freed city: a crowd that swells, ululation, car horns and far-off shots in the air, in a few seconds', () => {
        const p = celebrationPlan('city', 1);
        expect(p[0].voice).toBe('crowd');
        for (const v of ['ulul', 'horn', 'shots'] as const) expect(n(p, v), v).toBeGreaterThan(0);
        expect(span(p)).toBeGreaterThan(8);
        expect(span(p)).toBeLessThan(22);
    });
    it('the capital is bigger, longer and rings its bells', () => {
        const city = celebrationPlan('city', 1);
        const cap = celebrationPlan('capital', 1);
        expect(span(cap)).toBeGreaterThan(span(city));
        expect(n(cap, 'ulul')).toBeGreaterThan(n(city, 'ulul'));
        expect(n(cap, 'toll')).toBeGreaterThan(0);
    });
    it('the finale is the longest, a bell tolling, its joy densest in the middle, then it settles and stays', () => {
        const f = finalePlan(1);
        expect(span(f)).toBeGreaterThan(span(celebrationPlan('capital', 1)));
        expect(n(f, 'toll')).toBeGreaterThan(0);
        const third = span(f) / 3;
        const density = (a: number, b: number) => f.filter((i) => i.voice !== 'crowd' && i.at >= a && i.at < b).length;
        expect(density(third, 2 * third)).toBeGreaterThan(density(0, third));
        // A crowd still murmurs when the scene has played (the bed holds until the page changes).
        expect(f.some((i) => i.voice === 'crowd' && i.hold)).toBe(true);
    });
    it('dignified, never gamey: shots in the air are sparse, every level is at most 1, and items come in time order', () => {
        for (const p of [celebrationPlan('city', 2), celebrationPlan('capital', 2), finalePlan(2)]) {
            // Never noise: at most three bursts start in any second, at least 0.25 s apart.
            const shots = p.filter((i) => i.voice === 'shots');
            for (let k = 1; k < shots.length; k++) expect(shots[k].at - shots[k - 1].at).toBeGreaterThanOrEqual(0.25 - 1e-9);
            for (const a of shots) expect(shots.filter((b) => b.at >= a.at && b.at < a.at + 1).length).toBeLessThanOrEqual(3);
            for (const i of p) {
                expect(i.level).toBeGreaterThan(0);
                expect(i.level).toBeLessThanOrEqual(1);
                expect(Math.abs(i.pan)).toBeLessThanOrEqual(1);
            }
            for (let k = 1; k < p.length; k++) expect(p[k].at).toBeGreaterThanOrEqual(p[k - 1].at);
        }
    });
    it('the same seed plays the same scene', () => {
        expect(finalePlan(5)).toEqual(finalePlan(5));
        expect(celebrationPlan('city', 5)).not.toEqual(celebrationPlan('city', 6));
    });
});

describe('celebratory gunfire in the air', () => {
    const shots = (p: PlanItem[]) => p.filter((i) => i.voice === 'shots');
    const plans = () => [celebrationPlan('city', 1), celebrationPlan('city', 9), celebrationPlan('capital', 1), finalePlan(1)];
    it('clearly present in every celebration, the capital more than a city, the finale most', () => {
        expect(shots(celebrationPlan('city', 1)).length).toBeGreaterThanOrEqual(8);
        expect(shots(celebrationPlan('capital', 1)).length).toBeGreaterThan(shots(celebrationPlan('city', 1)).length);
        expect(shots(finalePlan(1)).length).toBeGreaterThan(shots(celebrationPlan('capital', 1)).length);
    });
    it('bursts of 3 to 12 rounds and some single shots, across the stereo field, mostly far and some mid distance', () => {
        const all = plans().flatMap(shots);
        for (const b of all) {
            expect(b.rounds).toBeGreaterThanOrEqual(1);
            expect(b.rounds).toBeLessThanOrEqual(12);
            expect(b.rounds === 1 || b.rounds! >= 3).toBe(true);
            expect(b.far).toBeGreaterThanOrEqual(0.45);
            expect(b.far).toBeLessThanOrEqual(0.97);
        }
        const singles = all.filter((b) => b.rounds === 1).length / all.length;
        expect(singles).toBeGreaterThan(0.1);
        expect(singles).toBeLessThan(0.45);
        const farShare = all.filter((b) => b.far! >= 0.7).length / all.length;
        expect(farShare).toBeGreaterThan(0.55);
        expect(farShare).toBeLessThan(0.95);
        expect(Math.max(...all.map((b) => b.pan)) - Math.min(...all.map((b) => b.pan))).toBeGreaterThan(1.4);
        expect(Math.max(...all.map((b) => b.rounds!))).toBeGreaterThanOrEqual(9);
    });
    it('more of them at the swell, thinning out towards the end', () => {
        for (const p of plans()) {
            const s = shots(p);
            const a = s[0].at;
            const z = s[s.length - 1].at;
            const q = (z - a) / 4;
            const inside = (lo: number, hi: number) => s.filter((b) => b.at >= lo && b.at < hi).length;
            // Denser in the middle half (the swell) than in the last quarter (per second).
            expect(inside(a + 3 * q, z + 1) / q).toBeLessThan(inside(a + q, a + 3 * q) / (2 * q));
        }
    });
    it('under the crowd', () => {
        expect(GAIN.festive).toBeLessThan(GAIN.crowd);
    });
    it('a distant layer under it: guns far across the city, fewer than the near ones, spread over the whole celebration', () => {
        const distant = (p: PlanItem[]) => p.filter((i) => i.voice === 'distant');
        for (const p of plans()) {
            const d = distant(p);
            expect(d.length).toBeGreaterThanOrEqual(3);
            expect(d.length).toBeLessThan(shots(p).length);
            for (const i of d) {
                expect(i.far).toBeGreaterThanOrEqual(0.9);
                expect(i.far).toBeLessThanOrEqual(1);
                expect(i.level).toBeGreaterThan(0);
                expect(i.level).toBeLessThanOrEqual(1);
            }
            for (let k = 1; k < d.length; k++) expect(d[k].at - d[k - 1].at).toBeGreaterThanOrEqual(1 - 1e-9);
            const s = shots(p);
            // From near the first shot to near the last, not bunched at one end.
            expect(d[0].at).toBeLessThan(s[0].at + (s[s.length - 1].at - s[0].at) / 3);
            expect(d[d.length - 1].at).toBeGreaterThan(s[0].at + (2 * (s[s.length - 1].at - s[0].at)) / 3);
            expect(Math.max(...d.map((i) => i.pan)) - Math.min(...d.map((i) => i.pan))).toBeGreaterThan(0.8);
        }
        expect(distant(finalePlan(1)).length).toBeGreaterThan(distant(celebrationPlan('city', 1)).length);
    });
});

describe('the bells: one recorded bell tolling slowly, never a peal', () => {
    it('no plan chimes a peal; every bell is a slow toll of one bell, one at a time', () => {
        for (const p of [celebrationPlan('city', 1), celebrationPlan('capital', 1), finalePlan(1), finalePlan(2)]) {
            expect(p.some((i) => (i.voice as string) === 'peal')).toBe(false);
            // Never two tolls or bells running at the same time.
            const bells = p.filter((i) => i.voice === 'toll' || i.voice === 'bell').sort((a, b) => a.at - b.at);
            for (let k = 1; k < bells.length; k++) expect(bells[k].at).toBeGreaterThanOrEqual(bells[k - 1].at + (bells[k - 1].dur ?? 0) + 2.5 - 1e-9);
        }
    });
    it('a toll strikes every 2.5 to 4 s, within its length, the same for a seed', () => {
        for (const v of [1, 2, 77]) {
            const t = tollTimes(30, v);
            expect(t[0]).toBe(0);
            for (let k = 1; k < t.length; k++) {
                expect(t[k] - t[k - 1]).toBeGreaterThanOrEqual(2.5);
                expect(t[k] - t[k - 1]).toBeLessThanOrEqual(4);
            }
            expect(t[t.length - 1]).toBeLessThan(30);
            expect(tollTimes(30, v)).toEqual(t);
        }
    });
});

describe('fireworks and the bell of Idlib', () => {
    it('every celebration sends up fireworks while its shells fly (within the first seconds), the capital more', () => {
        const city = celebrationPlan('city', 3);
        const cap = celebrationPlan('capital', 3);
        expect(n(city, 'fireworks')).toBeGreaterThan(0);
        expect(n(cap, 'fireworks')).toBeGreaterThan(n(city, 'fireworks'));
        for (const i of city.filter((x) => x.voice === 'fireworks')) expect(i.at).toBeLessThan(5);
        expect(n(finalePlan(1), 'fireworks')).toBeGreaterThan(0);
    });
    it('the bell rings once as the camera of the finale reaches Idlib (its first stop), and not when Idlib is not on the tour', () => {
        const stops = ['إدلب', 'حلب', 'حماة', 'درعا', 'حمص', 'سجن صيدنايا'];
        const at = idlibBellAt(stops);
        // Six stops share the 10 s window from 5.2 s: the first flight takes 1 s.
        expect(at).toBeCloseTo(6.2, 9);
        expect(idlibBellAt(['حلب', 'إدلب'])).toBeGreaterThan(at!);
        expect(idlibBellAt(['حلب'])).toBeNull();
        expect(idlibBellAt([])).toBeNull();
    });
});

describe('gain staging of the new voices', () => {
    it('the fighting is distant: small arms, the drone buzz and the jet sit under a strike', () => {
        expect(GAIN.shot).toBeLessThan(GAIN.thud);
        // The recorded far firefight is a bed under the bursts, never over them.
        expect(GAIN.gunbed).toBeLessThan(GAIN.shot / 2);
        expect(GAIN.drone).toBeLessThan(GAIN.thud);
        expect(GAIN.jet).toBeLessThan(GAIN.thud);
        expect(GAIN.room).toBeLessThan(Math.min(GAIN.shot, GAIN.drone, GAIN.crowd));
    });
});
