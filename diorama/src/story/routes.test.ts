import { describe, expect, it } from 'vitest';
import type { Actor, GeoDay, LonLat, TerrainMeta } from '../data/types';
import controlJson from '../../public/data/control.json';
import daysJson from '../../public/data/days.json';
import { choreograph, type Action } from './choreograph';
import { ATTACK_SLACK, ATTACK_SLACK_KM, km, LOCAL_KM, routeColumn, startGround, type GroundAt } from './routes';
import { unpackControl, type PackedControl } from '../data/controlPack';

const meta: TerrainMeta = { bbox: [34, 31, 43, 38], minM: -2190, maxM: 3573 };
const days = daysJson as unknown as GeoDay[];
const control = unpackControl(controlJson as unknown as PackedControl);
const steps = days.flatMap((d) => d.steps);
type Column = Extract<Action, { type: 'column' }>;

/** Points along a polyline every `every` km (both ends included). */
function samples(path: LonLat[], every = 0.4): LonLat[] {
    const out: LonLat[] = [path[0]];
    for (let s = 1; s < path.length; s++) {
        const [a, b] = [path[s - 1], path[s]];
        const n = Math.max(1, Math.ceil(km(a, b) / every));
        for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    return out;
}

/** Distance from the target to the side's nearest ground, searched outward in rings (independent of routes.ts). */
function nearestOwnKm(t: LonLat, actor: Actor, ground: GroundAt, maxKm = 400): number {
    const cos = Math.cos((t[1] * Math.PI) / 180);
    for (let r = 0; r <= maxKm; r += r < 50 ? 0.5 : 2) {
        const n = Math.max(1, Math.ceil((2 * Math.PI * r) / 0.5));
        for (let k = 0; k < n; k++) {
            const a = (2 * Math.PI * k) / n;
            if (ground(t[0] + (r * Math.cos(a)) / (111.32 * cos), t[1] + (r * Math.sin(a)) / 111.32) === actor) return r;
        }
    }
    return Infinity;
}

/** Every column of the story, with the ground at its step's start. */
const all = steps.flatMap((step, i) => {
    const ground = startGround(steps, i, control);
    const actions = choreograph(step, i > 0 ? steps[i - 1] : null, { reduced: false, meta, snapshot: control[step.control], ground });
    return actions.filter((a): a is Column => a.type === 'column').map((c) => ({ step: step.id, c, ground, actions }));
});

describe('columns set off from their own ground (spec 6.1 item 9)', { timeout: 60000 }, () => {
    it('the story has columns to check', () => {
        expect(all.length).toBeGreaterThan(40);
    });

    it("every driving column's first point is inside its own side's ground at the step's start", () => {
        const bad = all.filter(({ c, ground }) => !c.local && ground(...c.path[0]) !== c.actor).map(({ step, c }) => `${step} ${c.actor}`);
        expect(bad).toEqual([]);
    });

    it('the units waiting behind the leader wait on their own ground too', () => {
        const bad = all.filter(({ c, ground }) => (c.tail ?? []).length > 0 && samples(c.tail!).some((p) => ground(...p) !== c.actor)).map(({ step }) => step);
        expect(bad).toEqual([]);
    });

    it('enemy ground is only the final attack leg: once off its own ground the column never comes back onto it, and the leg ends at the target', () => {
        const bad = all
            .filter(({ c }) => !c.local)
            .filter(({ c, ground }) => {
                const pts = samples(c.path);
                const firstOff = pts.findIndex((p) => ground(...p) !== c.actor);
                return firstOff >= 0 && pts.slice(firstOff).some((p) => ground(...p) === c.actor);
            })
            .map(({ step, c }) => `${step} ${c.actor}`);
        expect(bad).toEqual([]);
    });

    it('the attack leg is no longer than the way from the front to the target, plus a small leeway', () => {
        const bad = all
            .filter(({ c }) => !c.local)
            .flatMap(({ step, c, ground }) => {
                const pts = samples(c.path, 0.25);
                let enemy = 0;
                for (let k = 1; k < pts.length; k++) {
                    const h = ground(...pts[k]);
                    if (h !== null && h !== c.actor) enemy += km(pts[k - 1], pts[k]);
                }
                const front = nearestOwnKm(c.path[c.path.length - 1], c.actor, ground);
                const limit = front * (1 + ATTACK_SLACK) + ATTACK_SLACK_KM + 1;
                return enemy > limit ? [`${step} ${c.actor}: ${enemy.toFixed(1)} km on enemy ground, front ${front.toFixed(1)} km`] : [];
            });
        expect(bad).toEqual([]);
    });

    it('a side with no ground near its target does not drive there: its column appears at the place when it changes hands', () => {
        const local = all.filter(({ c }) => c.local);
        expect(local.length).toBeGreaterThan(0);
        for (const { c, ground, actions } of local) {
            expect(c.dur).toBe(0);
            const cue = actions.find((a) => (a.type === 'lightsOut' || a.type === 'burnout' || a.type === 'wash') && a.at > 0);
            expect(c.appearAt).toBeGreaterThanOrEqual(cue ? Math.min(cue.at, 3600) : 3600);
            expect(nearestOwnKm(c.path[c.path.length - 1], c.actor, ground, LOCAL_KM)).toBeGreaterThan(LOCAL_KM - 2);
        }
    });
});

describe('routeColumn', () => {
    // Own ground: a square west of 36.5; regime east of it.
    const ground: GroundAt = (lon, lat) => (lat < 34 || lat > 36 ? null : lon < 36.5 ? 'liberated' : 'regime');

    it('keeps a path that already sets off from its own ground and goes straight in', () => {
        const path: LonLat[] = [[36.3, 35], [36.6, 35]];
        const r = routeColumn(path, 'liberated', ground);
        expect(r.path).toEqual(path);
        expect(r.local).toBe(false);
    });

    it('moves a start inside enemy ground back to its own side, and goes in from the front facing the target', () => {
        const r = routeColumn([[36.9, 35.2], [36.7, 35]], 'liberated', ground, { tailKm: 20 });
        expect(ground(...r.path[0])).toBe('liberated');
        expect(r.path[r.path.length - 1]).toEqual([36.7, 35]);
        // Leaves its own ground at the front (lon 36.5), level with the target.
        const leg = r.path[r.path.length - 2];
        expect(leg[0]).toBeGreaterThan(36.47);
        expect(leg[0]).toBeLessThan(36.5);
        expect(Math.abs(leg[1] - 35)).toBeLessThan(0.03);
        expect(r.tail.length).toBeGreaterThan(1);
        expect(r.tail.every((p) => ground(...p) === 'liberated')).toBe(true);
    });

    it('a target far from any own ground makes a local rising', () => {
        const r = routeColumn([[38.5, 35.2], [38.4, 35]], 'liberated', ground);
        expect(r.local).toBe(true);
        expect(r.path[r.path.length - 1]).toEqual([38.4, 35]);
    });
});
