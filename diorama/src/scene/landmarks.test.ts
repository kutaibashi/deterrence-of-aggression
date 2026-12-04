import { describe, expect, it } from 'vitest';
import basemapJson from '../../public/data/basemap.json';
import controlJson from '../../public/data/control.json';
import daysJson from '../../public/data/days.json';
import { unpackControl, type PackedControl } from '../data/controlPack';
import type { Basemap, GeoDay, TerrainMeta } from '../data/types';
import { hillLift } from '../geo/hills';
import { toWorld } from '../geo/world';
import { snapshotHolder } from '../story/positions';
import { penetration } from './layout';
import {
    clearOfLandmarks,
    COLUMN_REACH,
    gateOpen,
    HELD_BEFORE,
    isLandmarkPlace,
    landmarkBaseY,
    landmarkFor,
    landmarkLight,
    landmarkPlaced,
    landmarkSites,
    LANDMARKS,
    LIGHT_MS,
    litIndex,
    routeAroundLandmarks,
    tracerClear,
} from './landmarks';
import { positionSlots, switchAt } from './plans';
import { choreograph } from '../story/choreograph';
import { startGround } from '../story/routes';

const meta: TerrainMeta = { bbox: [34, 31, 43, 38], minM: -2190, maxM: 3573 };
const days = daysJson as unknown as GeoDay[];
const basemap = basemapJson as unknown as Basemap;
const control = unpackControl(controlJson as unknown as PackedControl);
const FLAT = days.flatMap((d) => d.steps);
const TOTAL = FLAT.length;

describe('LANDMARKS: which place gets which model', () => {
    it('the five cities, Saydnaya prison and Idlib, by place name', () => {
        expect(LANDMARKS.map((l) => [l.place, l.model])).toEqual([
            ['حلب', 'citadel'],
            ['حماة', 'norias'],
            ['حمص', 'clock'],
            ['دمشق', 'umayyad'],
            ['درعا', 'omari'],
            ['سجن صيدنايا', 'saydnaya'],
            ['إدلب', 'idlib'],
        ]);
        expect(landmarkFor(' دمشق ')?.model).toBe('umayyad');
        expect(isLandmarkPlace('سجن صيدنايا')).toBe(true);
        expect(isLandmarkPlace('حماة')).toBe(true);
        expect(isLandmarkPlace('إدلب')).toBe(true);
        expect(isLandmarkPlace('سراقب')).toBe(false);
    });
    it('no footprint is more than about twice a base pad (1.49 x 1.29)', () => {
        for (const l of LANDMARKS) {
            const area = (l.rect.maxX - l.rect.minX) * (l.rect.maxZ - l.rect.minZ);
            expect(area).toBeLessThanOrEqual(2 * 1.49 * 1.29);
            expect(l.height).toBeGreaterThan(0.2);
        }
    });
});

describe('litIndex: the step each place is liberated, found in the data', () => {
    it('the first step with the place captured by the liberating forces', () => {
        const ids = Object.fromEntries(LANDMARKS.map((l) => [l.model, FLAT[litIndex(days, l.place)!]?.id]));
        expect(ids).toEqual({ citadel: 'd3s7', norias: 'd9s2', omari: 'd10s2', clock: 'd12s1', umayyad: 'd12s2', saydnaya: 'd12s2' });
    });
    it('not a step where the place is only named again (Aleppo, 30 November), and null for an unknown place', () => {
        expect(FLAT[litIndex(days, 'حلب')!].id).not.toBe('d6s2');
        // The citadel lights with the announcement (d3s7 celebrates Aleppo), not with the ground at d4s1.
        expect(FLAT[litIndex(days, 'حلب')!].id).toBe('d3s7');
        expect(litIndex(days, 'لا مكان')).toBeNull();
    });
});

describe('landmarkSites: where each stands', () => {
    const sites = landmarkSites(days, basemap.cities, meta);
    it('the cities where their pins stood, Saydnaya where the data puts it', () => {
        expect(sites).toHaveLength(7);
        const aleppo = sites.find((s) => s.def.model === 'citadel')!;
        const pin = basemap.cities.find((c) => c.nameAr === 'حلب')!;
        expect([aleppo.x, aleppo.z]).toEqual(toWorld(pin.lon, pin.lat, meta));
        const prison = sites.find((s) => s.def.model === 'saydnaya')!;
        expect([prison.x, prison.z]).toEqual(toWorld(36.33, 33.666, meta));
        expect(prison.litAt).toBe(litIndex(days, 'سجن صيدنايا'));
    });
    it('Idlib, held before the battle, is lit from the first step: never captured in the data, its ground liberated in the first snapshot', () => {
        expect(litIndex(days, 'إدلب')).toBeNull();
        expect(sites.find((s) => s.def.model === 'idlib')!.litAt).toBeNull();
        const first = snapshotHolder(control[FLAT[0].control]);
        const held = landmarkSites(days, basemap.cities, meta, (lon, lat) => first(lon, lat) === 'liberated');
        const idlib = held.find((s) => s.def.model === 'idlib')!;
        expect(idlib.litAt).toBe(HELD_BEFORE);
        expect(landmarkLight(idlib.litAt, 0, 0, 3600, false)).toBe(1);
        expect(gateOpen(idlib.litAt, 0, 0, 3600, false)).toBe(1);
        // A place liberated during the battle keeps its step.
        expect(held.find((s) => s.def.model === 'citadel')!.litAt).toBe(litIndex(days, 'حلب'));
    });
    it('the norias stand on the plain, clear of Jabal Zayn al-Abidin’s foot, near Hama’s pin', () => {
        const hama = sites.find((s) => s.def.model === 'norias')!;
        const pin = basemap.cities.find((c) => c.nameAr === 'حماة')!;
        const [px, pz] = toWorld(pin.lon, pin.lat, meta);
        expect(Math.hypot(hama.x - px, hama.z - pz)).toBeLessThan(0.35);
        const r = hama.def.rect;
        const m = 0.1;
        for (let u = 0; u <= 1; u += 0.05)
            for (let v = 0; v <= 1; v += 0.05) {
                const x = hama.x + r.minX - m + (r.maxX - r.minX + 2 * m) * u;
                const z = hama.z + r.minZ - m + (r.maxZ - r.minZ + 2 * m) * v;
                expect(hillLift(x, z, meta)).toBe(0);
            }
    });
    it('no two landmarks overlap', () => {
        for (let i = 0; i < sites.length; i++)
            for (let j = i + 1; j < sites.length; j++) expect(penetration(landmarkPlaced(sites[i]), landmarkPlaced(sites[j]))).toBeNull();
    });
});

describe('landmarkLight: dim before, warming over a second at the step, lit after', () => {
    const at = 5;
    it('dark on every step before, and lit on every step after and on the memorial', () => {
        expect(landmarkLight(at, 4, 99999, 3600, false)).toBe(0);
        expect(landmarkLight(at, 6, 0, 3600, false)).toBe(1);
        expect(landmarkLight(at, TOTAL, 0, 3600, false)).toBe(1);
        expect(landmarkLight(null, TOTAL, 0, 3600, false)).toBe(0);
    });
    it('on its step: dark until the switch, then up over LIGHT_MS, eased', () => {
        expect(landmarkLight(at, at, 3000, 3600, false)).toBe(0);
        const mid = landmarkLight(at, at, 3600 + LIGHT_MS / 2, 3600, false);
        expect(mid).toBeGreaterThan(0.3);
        expect(mid).toBeLessThan(0.7);
        expect(landmarkLight(at, at, 3600 + LIGHT_MS, 3600, false)).toBe(1);
    });
    it('with reduced motion it comes on at once', () => {
        expect(landmarkLight(at, at, 3599, 3600, true)).toBe(0);
        expect(landmarkLight(at, at, 3600, 3600, true)).toBe(1);
    });
    it('the gate opens on the same cue, more slowly, and stays open', () => {
        expect(gateOpen(at, 4, 99999, 3600, false)).toBe(0);
        expect(gateOpen(at, at, 3600 + LIGHT_MS, 3600, false)).toBeLessThan(1);
        expect(gateOpen(at, at, 3600 + 10 * LIGHT_MS, 3600, false)).toBe(1);
        expect(gateOpen(at, at, 3600, 3600, true)).toBe(1);
        expect(gateOpen(at, TOTAL, 0, 3600, false)).toBe(1);
    });
});

describe('keeping the fighting off the landmarks', () => {
    const sites = landmarkSites(days, basemap.cities, meta);
    const aleppo = sites.find((s) => s.def.model === 'citadel')!;
    it('a point on a landmark is moved just clear of its footprint; one already clear is left alone', () => {
        const [x, z] = clearOfLandmarks(aleppo.x + 0.1, aleppo.z, sites);
        expect(penetration(landmarkPlaced(aleppo), { x, z, yaw: 0, rect: { minX: -0.01, maxX: 0.01, minZ: -0.01, maxZ: 0.01 } })).toBeNull();
        expect(Math.hypot(x - aleppo.x, z - aleppo.z)).toBeLessThan(1.6);
        expect(clearOfLandmarks(aleppo.x + 5, aleppo.z, sites)).toEqual([aleppo.x + 5, aleppo.z]);
    });
    // Owner, 2026-12-05: the raid on the security committee (west of Aleppo's centre) came out north of the citadel.
    it('facing: a hit on a landmark leaves it on the side its target lies from the landmark, not by the shortest way', () => {
        const r = aleppo.def.rect;
        // The committee building as placed (37.12 E, 36.205 N): a little west and a hair north of the citadel's spot,
        // where the shortest way out is north.
        const px = aleppo.x - 0.156;
        const pz = aleppo.z - 0.04;
        expect(clearOfLandmarks(px, pz, sites, 0.35)[1]).toBeLessThan(aleppo.z + r.minZ);
        const [x, z] = clearOfLandmarks(px, pz, sites, 0.35, 0, true);
        expect(x).toBeLessThan(aleppo.x + r.minX - 0.35);
        expect(z).toBeCloseTo(pz, 9);
        expect(clearOfLandmarks(aleppo.x + 5, aleppo.z, sites, 0.35, 0, true)).toEqual([aleppo.x + 5, aleppo.z]);
    });
    it('a group of pieces `reach` wide is moved so all of it is clear', () => {
        const [x, z] = clearOfLandmarks(aleppo.x, aleppo.z, sites, 0.85);
        expect(penetration(landmarkPlaced(aleppo), { x, z, yaw: 0, rect: { minX: -0.85, maxX: 0.85, minZ: -0.85, maxZ: 0.85 } })).toBeNull();
    });
    it('a tracer lane ending on a landmark is dropped', () => {
        expect(tracerClear({ from: [aleppo.x + 3, aleppo.z], to: [aleppo.x, aleppo.z] }, sites)).toBe(false);
        expect(tracerClear({ from: [aleppo.x + 3, aleppo.z], to: [aleppo.x + 2.5, aleppo.z] }, sites)).toBe(true);
    });
});

describe('the pads keep off the landmarks', () => {
    const sites = landmarkSites(days, basemap.cities, meta);
    const keepOff = sites.map(landmarkPlaced);
    it('Saydnaya prison is never a base pad', () => {
        const freed = litIndex(days, 'سجن صيدنايا')!;
        for (const i of [0, freed - 1, freed, TOTAL]) {
            const slots = positionSlots({ days, index: i, actions: [], meta, control, reduced: false, live: i < TOTAL, keepOff });
            expect(slots.some((s) => s.id.includes('صيدنايا'))).toBe(false);
        }
    });
    it('at the fall of each city no standing pad overlaps its landmark', () => {
        for (const s of sites) {
            if (s.litAt === null || s.litAt < 0) continue;
            const slots = positionSlots({ days, index: s.litAt, actions: [], meta, control, reduced: false, live: true, keepOff });
            for (const slot of slots.filter((p) => p.retire !== 'gone')) {
                const pad = { x: slot.x, z: slot.z, yaw: slot.yaw, rect: slot.kind === 'base' ? { minX: -0.747, maxX: 0.747, minZ: -0.647, maxZ: 0.647 } : { minX: -0.668, maxX: 0.628, minZ: -1.648, maxZ: 1.648 } };
                const scaled = { ...pad, rect: { minX: pad.rect.minX * slot.scale, maxX: pad.rect.maxX * slot.scale, minZ: pad.rect.minZ * slot.scale, maxZ: pad.rect.maxZ * slot.scale } };
                for (const k of keepOff) expect(penetration(k, scaled)).toBeNull();
            }
        }
    });
});

describe('switchAt: when a place changes hands in its step', () => {
    it('its lights-out or burn-out cue near the place, else the default switch', () => {
        expect(switchAt([{ type: 'lightsOut', at_: [37.13, 36.2], at: 4200, dur: 1200 }], [37.134, 36.202])).toBe(4200);
        expect(switchAt([{ type: 'lightsOut', at_: [36.0, 33.0], at: 4200, dur: 1200 }], [37.134, 36.202])).toBe(3600);
        expect(switchAt([], [37.134, 36.202])).toBe(3600);
    });
});

describe('landmarkBaseY: standing on the relief', () => {
    const site = landmarkSites(days, basemap.cities, meta)[0];
    it('the mean ground under the footprint, at most a little under its highest', () => {
        expect(landmarkBaseY(site, () => 2)).toBe(2);
        expect(landmarkBaseY(site, (x) => (x > site.x ? 3 : 1))).toBeCloseTo(2.94, 6);
        expect(landmarkBaseY(site, (x) => (x > site.x ? 1.03 : 1))).toBeCloseTo(1.01, 6);
    });
});

describe('clearOfLandmarks with a front: a smoke column never stands before a landmark', () => {
    const sites = landmarkSites(days, basemap.cities, meta);
    const homs = sites.find((s) => s.def.model === 'clock')!;
    it('a column just south of it (toward the viewer) goes round to a side or behind, never stays in front', () => {
        const [x, z] = clearOfLandmarks(homs.x, homs.z + 1.0, sites, 0.7, 1.8);
        const r = homs.def.rect;
        const beside = x <= homs.x + r.minX - 0.7 || x >= homs.x + r.maxX + 0.7;
        const behind = z <= homs.z + r.minZ - 0.7;
        expect(beside || behind).toBe(true);
    });
    it('one far enough in front is left alone', () => {
        expect(clearOfLandmarks(homs.x, homs.z + 4, sites, 0.7, 1.8)).toEqual([homs.x, homs.z + 4]);
    });
});

describe('routeAroundLandmarks: columns never drive over a landmark', () => {
    const sites = landmarkSites(days, basemap.cities, meta);
    const homs = sites.find((s) => s.def.model === 'clock')!;
    const r = homs.def.rect;
    const m = COLUMN_REACH;
    const inside = ([x, z]: [number, number]) => x > homs.x + r.minX - m + 1e-3 && x < homs.x + r.maxX + m - 1e-3 && z > homs.z + r.minZ - m + 1e-3 && z < homs.z + r.maxZ + m - 1e-3;
    // Every point along the path (sampled finely), not only its corners.
    const touches = (pts: [number, number][]) => {
        for (let i = 1; i < pts.length; i++)
            for (let k = 0; k <= 40; k++) {
                const t = k / 40;
                if (inside([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t])) return true;
            }
        return false;
    };
    it('a path driving through goes round it, from the same start to the same end', () => {
        const path: [number, number][] = [
            [homs.x, homs.z - 3],
            [homs.x + 0.1, homs.z + 3],
        ];
        const out = routeAroundLandmarks(path, sites);
        expect(touches(path)).toBe(true);
        expect(touches(out)).toBe(false);
        expect(out).toContainEqual(path[0]);
        expect(out[out.length - 1]).toEqual(path[1]);
    });
    it('a path ending on it stops short; one setting off from it starts outside', () => {
        const ending = routeAroundLandmarks(
            [
                [homs.x - 3, homs.z],
                [homs.x, homs.z],
            ],
            sites,
        );
        expect(touches(ending)).toBe(false);
        expect(ending[0]).toEqual([homs.x - 3, homs.z]);
        const leaving = routeAroundLandmarks(
            [
                [homs.x, homs.z],
                [homs.x + 3, homs.z],
            ],
            sites,
        );
        expect(touches(leaving)).toBe(false);
        expect(leaving[leaving.length - 1]).toEqual([homs.x + 3, homs.z]);
        // Those waiting behind its leader stand back along the first leg, extended: that is clear too.
        const [[x0, z0], [x1, z1]] = leaving;
        const l = Math.hypot(x1 - x0, z1 - z0);
        expect(touches([[x0 - ((x1 - x0) / l) * 2, z0 - ((z1 - z0) / l) * 2], [x0, z0]])).toBe(false);
    });
    it('a short drive wholly on it parks outside, on the side it came from', () => {
        const out = routeAroundLandmarks(
            [
                [homs.x + 0.17, homs.z - 0.67],
                [homs.x + 0.17, homs.z + 0.05],
            ],
            sites,
        );
        expect(touches(out)).toBe(false);
        expect(out[out.length - 1][1]).toBeLessThan(homs.z + r.minZ - m);
    });
    it('on the real data, no column of any step drives over a landmark', () => {
        const all = days.flatMap((d) => d.steps);
        const zones = sites.map((s) => ({ s, b: { minX: s.x + s.def.rect.minX - m, maxX: s.x + s.def.rect.maxX + m, minZ: s.z + s.def.rect.minZ - m, maxZ: s.z + s.def.rect.maxZ + m } }));
        const bad: string[] = [];
        all.forEach((step, i) => {
            const acts = choreograph(step, i > 0 ? all[i - 1] : null, { reduced: false, meta, snapshot: control[step.control], ground: startGround(all, i, control) });
            for (const a of acts) {
                if (a.type !== 'column') continue;
                const routed = routeAroundLandmarks([...(a.tail ?? []), ...a.path].map(([lon, lat]) => toWorld(lon, lat, meta)), sites);
                // With the first leg extended back, where the units waiting behind the leader stand.
                const [[x0, z0], [x1, z1]] = routed;
                const l = Math.hypot(x1 - x0, z1 - z0) || 1;
                const out: [number, number][] = [[x0 - ((x1 - x0) / l) * 4, z0 - ((z1 - z0) / l) * 4], ...routed];
                for (let k = 1; k < out.length; k++)
                    for (let q = 0; q <= 40; q++) {
                        const x = out[k - 1][0] + ((out[k][0] - out[k - 1][0]) * q) / 40;
                        const z = out[k - 1][1] + ((out[k][1] - out[k - 1][1]) * q) / 40;
                        for (const { s, b } of zones) if (x > b.minX + 1e-3 && x < b.maxX - 1e-3 && z > b.minZ + 1e-3 && z < b.maxZ - 1e-3) bad.push(`${step.id} ${s.def.model}`);
                    }
            }
        });
        expect([...new Set(bad)]).toEqual([]);
    });
    it('a path clear of every landmark is returned unchanged', () => {
        const path: [number, number][] = [
            [homs.x + 3, homs.z - 3],
            [homs.x + 3, homs.z + 3],
        ];
        expect(routeAroundLandmarks(path, sites)).toBe(path);
    });
});
