// Owner, 2026-12-05: green vehicles and troops stood on Kuweires airbase at d4s1, hours before it fell (d4s7). Every
// column the scene draws, at every step, waits on its own side's ground before it moves and parks on its own side's
// ground (or the ground it takes that step) when it stops: never deep in the other side's.
import { describe, expect, it } from 'vitest';
import basemapJson from '../../public/data/basemap.json';
import controlJson from '../../public/data/control.json';
import daysJson from '../../public/data/days.json';
import { unpackControl, type PackedControl } from '../data/controlPack';
import type { Basemap, GeoDay, TerrainMeta } from '../data/types';
import { fromWorld } from '../geo/world';
import { choreograph } from '../story/choreograph';
import { snapshotHolder } from '../story/positions';
import { startGround } from '../story/routes';
import { along, columnModels, SNA_STEPS, unitDistance } from './fleet';
import { landmarkPlaced, landmarkSites } from './landmarks';
import { footprint, penetration } from './layout';
import { columnPlan, columnSides, leftoverSpot, positionSlots, townLeftovers } from './plans';

const meta: TerrainMeta = { bbox: [34, 31, 43, 38], minM: -2190, maxM: 3573 };
const days = daysJson as unknown as GeoDay[];
const control = unpackControl(controlJson as unknown as PackedControl);
const steps = days.flatMap((d) => d.steps);
const sites = landmarkSites(days, (basemapJson as unknown as Basemap).cities, meta);
const keepOff = sites.map(landmarkPlaced);
/** A unit this close (scene units, about 2.4 km) to its own side's ground counts as on it: the front is drawn soft. */
const REACH = 0.3;
const ENEMY: Record<string, string[]> = { liberated: ['regime', 'isis'], regime: ['liberated'] };
/** Each step's actions and pads as the app lays them out (computed once, shared by both sweeps). */
let laid: { actions: ReturnType<typeof choreograph>; slots: ReturnType<typeof positionSlots> }[] | null = null;
function laidOut() {
    laid ??= steps.map((step, i) => {
        const actions = choreograph(step, i > 0 ? steps[i - 1] : null, { reduced: false, meta, snapshot: control[step.control], ground: startGround(steps, i, control) });
        return { actions, slots: positionSlots({ days, index: i, actions, meta, control, reduced: false, live: true, keepOff }) };
    });
    return laid;
}

describe('columns keep to their own side', () => {
    it('no column waits or parks deep in the other side’s ground, at any of the steps', () => {
        const bad: string[] = [];
        const dropped: string[] = [];
        steps.forEach((step, i) => {
            const day = days.find((d) => d.steps.includes(step))!.day;
            const { actions, slots } = laidOut()[i];
            const before = snapshotHolder(control[(steps[i - 1] ?? step).control]);
            const after = snapshotHolder(control[step.control]);
            for (const a of actions) {
                if (a.type !== 'column' || a.retreat || !ENEMY[a.actor]) continue;
                const models = columnModels(a.actor, a.units, day, { sna: SNA_STEPS.has(step.id) });
                if (!models.length) continue;
                const plan = columnPlan(a, models, meta, [...slots, ...sites], sites, columnSides(steps, i, control, a.actor, meta));
                if (plan.models.length < models.length) dropped.push(`${step.id} ${a.actor} ${models.length - plan.models.length}/${models.length} (${plan.order})`);
                const spacing = plan.spacing;
                const own = (holder: (lon: number, lat: number) => string | null, x: number, z: number) => {
                    const at = (px: number, pz: number) => holder(...fromWorld(px, pz, meta));
                    const h = at(x, z);
                    if (!h || !ENEMY[a.actor].includes(h)) return true;
                    for (let k = 0; k < 8; k++) if (at(x + REACH * Math.cos((k * Math.PI) / 4), z + REACH * Math.sin((k * Math.PI) / 4)) === a.actor) return true;
                    return false;
                };
                plan.models.forEach((_, k) => {
                    const u = plan.order?.[k] ?? k;
                    // Waiting (a local rising has none: it appears parked) and parked.
                    if (plan.appearAt === undefined) {
                        const w = along(plan.path, unitDistance(plan.path, u, 0, plan.start, spacing));
                        if (!own(before, w.x, w.z)) bad.push(`${step.id} ${a.actor} unit ${u} waits at ${fromWorld(w.x, w.z, meta).map((v) => v.toFixed(3))}`);
                    }
                    const p = along(plan.path, unitDistance(plan.path, u, 1, plan.start, spacing));
                    if (!own(after, p.x, p.z)) bad.push(`${step.id} ${a.actor} unit ${u} parks at ${fromWorld(p.x, p.z, meta).map((v) => v.toFixed(3))}`);
                });
            }
        });
        expect(bad).toEqual([]);
        // The units left out so (plans.columnPlan): the leaders of two columns on Aleppo's airport and Kuweires at
        // d4s7 (one sets off round the Aleppo landmark, one halts short of the airbase's pad) and one vehicle each of
        // two columns into the Damascus countryside at d11s2. Any other is a new column into the other side's ground.
        expect(dropped).toEqual(['d4s7 liberated 1/6 (1,2,3,4,5)', 'd4s7 liberated 1/6 (1,2,3,4,5)', 'd11s2 liberated 1/6 (0,2,3,4,5)', 'd11s2 liberated 1/6 (0,1,3,4,5)']);
    }, 60_000);
});

// Owner, 2026-12-05: d4s1's whole card is «تحرير مطار النيرب العسكري», yet the airbase stood tiny at its smallest
// size, under the equipment Aleppo's garrison left behind, and its name was lost. A base that changes hands on a step
// (the step's card names it) is drawn large enough to read, clear of the landmarks, of the other pads and of a city's
// left equipment, and its name is placed before every other base's (Flags.tsx SUBJECT_RANK).
/** Smallest a step's own base is drawn: above the layout's last resort (0.35). */
const SUBJECT_MIN = 0.4;
/** How far round its spot a city's left equipment reaches (Director.tsx LEFT_REACH). */
const LEFT_REACH = 0.85;

describe('the base a step frees', () => {
    it('is drawn readable on its step: not at the smallest size, clear of landmarks, other pads and left equipment', () => {
        const bad: string[] = [];
        let seen = 0;
        steps.forEach((step, i) => {
            const { actions, slots } = laidOut()[i];
            const left = townLeftovers({ days, index: i, actions, meta, reduced: false, live: true }).map((t) => {
                const [x, z] = leftoverSpot(t.x, t.z, sites, slots, LEFT_REACH);
                return { x, z, yaw: 0, rect: { minX: -LEFT_REACH, maxX: LEFT_REACH, minZ: -LEFT_REACH, maxZ: LEFT_REACH } };
            });
            for (const s of slots) {
                if (s.before === s.after || s.retire === 'gone') continue;
                seen++;
                const name = `${step.id} ${s.after?.nameAr ?? s.id}`;
                if (s.scale < SUBJECT_MIN) bad.push(`${name}: drawn at ${s.scale}`);
                const box = footprint(s.kind, s.x, s.z, s.yaw, null, s.scale);
                if (keepOff.some((k) => penetration(k, box))) bad.push(`${name}: on a landmark`);
                for (const o of slots) if (o !== s && o.retire !== 'gone' && penetration(footprint(o.kind, o.x, o.z, o.yaw, null, o.scale), box)) bad.push(`${name}: on ${o.id}`);
                if (left.some((l) => penetration(l, box))) bad.push(`${name}: under left equipment`);
            }
        });
        expect(seen).toBeGreaterThan(5);
        expect(bad).toEqual([]);
    }, 60_000);
});
