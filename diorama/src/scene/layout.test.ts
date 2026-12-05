// The fixed positions' layout at every step, from the real data: guards stand on their own ground facing the front,
// and no two positions' footprints (pad and guard) overlap.

import { describe, expect, it } from 'vitest';
import type { GeoDay, LonLat, Snapshot, TerrainMeta } from '../data/types';
import daysJson from '../../public/data/days.json';
import controlJson from '../../public/data/control.json';
import terrainJson from '../../public/terrain/terrain.json';
import { HILLS, hillAt, hillLift, summitLift } from '../geo/hills';
import { fromWorld, toWorld } from '../geo/world';
import { snapshotHolder } from '../story/positions';
import basemapJson from '../../public/data/basemap.json';
import type { Basemap } from '../data/types';
import { fitPad, footprint, GUARD_GAP, guarded, PAD_SCALES, padInside, padRect, penetration, placeGuard, separate, UNIT, type Rect, type Stand } from './layout';
import { landmarkPlaced, landmarkSites } from './landmarks';
import { positionSlots } from './plans';
import type { PositionSlot } from './Positions';
import { unpackControl, type PackedControl } from '../data/controlPack';

const meta = terrainJson as TerrainMeta;
const days = daysJson as unknown as GeoDay[];
const control = unpackControl(controlJson as unknown as PackedControl);
const steps = days.flatMap((d) => d.steps);
/** Every step, then the memorial (nothing changes hands; everything in its final state). */
const INDICES = [...steps.keys(), steps.length];
// The drawn pads: a captured position that is only its flag (retire 'gone', design 6.1 item 10) has no pad to lay out.
const slotsAt = (index: number) => positionSlots({ days, index, actions: [], meta, control, reduced: false, live: index < steps.length }).filter((s) => s.retire !== 'gone');

/** The barrel (and the tank) may be off the direction to the nearest hostile front by at most this. */
const MAX_AIM_DEG = 30;
/** No pad is drawn farther than this from its true place (scene units; 1 unit is about 8 km). */
const MAX_SHIFT = 1.8;

/** The guard stands for the state it is drawn in: the one before this step's capture, until the switch. */
function guardContext(index: number, slot: PositionSlot): { actor: string; snapshot: Snapshot } {
    const before = slot.before !== slot.after && guarded(slot.before);
    const state = before ? slot.before! : slot.after!;
    const step = before ? (steps[index - 1] ?? steps[index]) : (steps[index] ?? steps[steps.length - 1]);
    return { actor: state.actor, snapshot: control[step.control] };
}

function nearestFront(snapshot: Snapshot, x: number, z: number): [number, number] | null {
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (const line of snapshot.front ?? []) {
        const w = line.map(([lon, lat]: LonLat) => toWorld(lon, lat, meta));
        for (let k = 1; k < w.length; k++) {
            const [ax, az] = w[k - 1];
            const [bx, bz] = w[k];
            const len2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1e-12;
            const t = Math.min(Math.max(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / len2, 0), 1);
            const px = ax + t * (bx - ax);
            const pz = az + t * (bz - az);
            const d = Math.hypot(px - x, pz - z);
            if (d < bestD) [bestD, best] = [d, [px, pz]];
        }
    }
    return best;
}

const angleDeg = (ax: number, az: number, bx: number, bz: number) => (Math.acos(Math.min(Math.max((ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz)), -1), 1)) * 180) / Math.PI;

describe('guards', () => {
    it('every drawn gun and tank stands inside its holder’s area, at every step', () => {
        const bad: string[] = [];
        for (const i of INDICES)
            for (const s of slotsAt(i)) {
                if (!s.guard) continue;
                const { actor, snapshot } = guardContext(i, s);
                const holder = snapshotHolder(snapshot);
                for (const [what, u] of Object.entries(s.guard) as [string, Stand][]) {
                    const at = holder(...fromWorld(u.x, u.z, meta));
                    if (at !== actor) bad.push(`step ${i} ${s.id} ${what} on ${at} ground, held by ${actor}`);
                }
            }
        expect(bad).toEqual([]);
    }, 20_000);

    it(`every gun's barrel (and every tank) points within ±${MAX_AIM_DEG}° of the nearest hostile front`, () => {
        const bad: string[] = [];
        for (const i of INDICES)
            for (const s of slotsAt(i)) {
                if (!s.guard) continue;
                const { snapshot } = guardContext(i, s);
                for (const [what, u] of Object.entries(s.guard) as [string, Stand][]) {
                    const f = nearestFront(snapshot, u.x, u.z);
                    if (!f) continue;
                    const off = angleDeg(u.dx, u.dz, f[0] - u.x, f[1] - u.z);
                    if (off > MAX_AIM_DEG) bad.push(`step ${i} ${s.id} ${what} ${off.toFixed(0)}° off`);
                }
            }
        expect(bad).toEqual([]);
    }, 20_000);

    it('the gun stands behind its base, farther from the front than the base, wherever its own ground allows', () => {
        let behind = 0;
        let all = 0;
        for (const i of INDICES)
            for (const s of slotsAt(i)) {
                if (!s.guard) continue;
                const f = nearestFront(guardContext(i, s).snapshot, s.x, s.z);
                if (!f) continue;
                all++;
                if (Math.hypot(s.guard.gun.x - f[0], s.guard.gun.z - f[1]) > Math.hypot(s.x - f[0], s.z - f[1])) behind++;
            }
        expect(all).toBeGreaterThan(0);
        expect(behind / all).toBeGreaterThan(0.9);
    }, 20_000);
});

// ---------- footprints ----------

type Pt = [number, number];

/** The corners of a rectangle given in a frame centred on (x, z) whose local +Z points along (sin yaw, cos yaw). */
function corners(r: Rect, x: number, z: number, yaw: number): Pt[] {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return [
        [r.minX, r.minZ],
        [r.maxX, r.minZ],
        [r.maxX, r.maxZ],
        [r.minX, r.maxZ],
    ].map(([lx, lz]) => [x + lx * c + lz * s, z - lx * s + lz * c]);
}

/** Separating-axis test for two convex quads: true when their interiors overlap by more than `eps`. */
function overlaps(a: Pt[], b: Pt[], eps = 1e-6): boolean {
    for (const poly of [a, b])
        for (let i = 0; i < poly.length; i++) {
            const [x1, z1] = poly[i];
            const [x2, z2] = poly[(i + 1) % poly.length];
            const nx = z1 - z2;
            const nz = x2 - x1;
            const proj = (p: Pt[]) => p.map(([x, z]) => x * nx + z * nz);
            const pa = proj(a);
            const pb = proj(b);
            const len = Math.hypot(nx, nz);
            if (Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb)) <= eps * len) return false;
        }
    return true;
}

/** Everything a position puts on the ground: its pad, and its tank and gun when guarded. */
function shapes(s: PositionSlot): { what: string; quad: Pt[] }[] {
    const out = [{ what: 'pad', quad: corners(padRect(s.kind, s.scale), s.x, s.z, s.yaw) }];
    if (s.guard)
        for (const [what, u] of Object.entries(s.guard) as ['tank' | 'gun', Stand][]) out.push({ what, quad: corners(UNIT[what], u.x, u.z, Math.atan2(u.dx, u.dz)) });
    return out;
}

describe('footprints', () => {
    it('the separating-axis test sees overlap and clearance', () => {
        const sq = corners({ minX: -1, maxX: 1, minZ: -1, maxZ: 1 }, 0, 0, 0);
        expect(overlaps(sq, corners({ minX: -1, maxX: 1, minZ: -1, maxZ: 1 }, 1.9, 0, 0))).toBe(true);
        expect(overlaps(sq, corners({ minX: -1, maxX: 1, minZ: -1, maxZ: 1 }, 2.1, 0, 0))).toBe(false);
        // A diamond off the square's corner: their bounding boxes overlap, only the diagonal axis separates them.
        expect(overlaps(sq, corners({ minX: -1, maxX: 1, minZ: -1, maxZ: 1 }, 1.9, 1.9, Math.PI / 4))).toBe(false);
        expect(overlaps(sq, corners({ minX: -1, maxX: 1, minZ: -1, maxZ: 1 }, 1.6, 1.6, Math.PI / 4))).toBe(true);
    });

    it('no two positions’ pads or guards overlap, at any step', () => {
        const bad: string[] = [];
        for (const i of INDICES) {
            const all = slotsAt(i).map((s) => ({ s, parts: shapes(s) }));
            for (let a = 0; a < all.length; a++)
                for (let b = a + 1; b < all.length; b++)
                    for (const pa of all[a].parts)
                        for (const pb of all[b].parts) if (overlaps(pa.quad, pb.quad)) bad.push(`step ${i}: ${all[a].s.id} ${pa.what} × ${all[b].s.id} ${pb.what}`);
        }
        expect(bad).toEqual([]);
    }, 20_000);

    it(`no pad is moved more than ${MAX_SHIFT} units from its true place`, () => {
        let worst = 0;
        for (const i of INDICES)
            for (const s of slotsAt(i)) {
                const [x, z] = toWorld(s.lon, s.lat, meta);
                worst = Math.max(worst, Math.hypot(s.x - x, s.z - z));
            }
        expect(worst).toBeLessThanOrEqual(MAX_SHIFT);
    }, 20_000);
});

// ---------- pads on their own ground ----------

/** Points around a quad's edges (corners included), `n` per side. */
function rim(q: Pt[], n = 6): Pt[] {
    const out: Pt[] = [];
    for (let i = 0; i < q.length; i++) {
        const [x1, z1] = q[i];
        const [x2, z2] = q[(i + 1) % q.length];
        for (let k = 0; k < n; k++) out.push([x1 + ((x2 - x1) * k) / n, z1 + ((z2 - z1) * k) / n]);
    }
    return out;
}

describe('fitting a pad on its own ground', () => {
    const west = (x: number) => x < 0;
    it('padInside sees a pad astride a line and one clear of it', () => {
        expect(padInside('base', -0.3, 0, 0, (x) => west(x))).toBe(false);
        expect(padInside('base', -0.9, 0, 0, (x) => west(x))).toBe(true);
        // Turned a quarter, the base is 1.29 wide across x.
        expect(padInside('base', -0.7, 0, Math.PI / 2, (x) => west(x))).toBe(true);
        expect(padInside('airport', -0.7, 0, Math.PI / 2, (x) => west(x))).toBe(false);
    });

    it('fitPad leaves a pad that already fits where it is', () => {
        expect(fitPad({ kind: 'base', x: -2, z: 1, yaw: 0.3, inside: west, maxShift: 1.8 })).toEqual({ x: -2, z: 1, yaw: 0.3, scale: 1 });
    });

    it('fitPad draws a pad smaller only when its ground has no room for it at full size', () => {
        // A pocket 1 across: the base (1.49 x 1.29) fits only at 0.6 of its size.
        const pocket = (x: number, z: number) => Math.hypot(x - 0.5, z) < 0.5;
        expect(fitPad({ kind: 'base', x: 0, z: 0, yaw: 0, inside: pocket, maxShift: 1.8 })).toBeNull();
        const f = fitPad({ kind: 'base', x: 0, z: 0, yaw: 0, inside: pocket, maxShift: 1.8, scales: PAD_SCALES })!;
        expect(f.scale).toBeLessThan(1);
        expect(padInside('base', f.x, f.z, f.yaw, pocket, f.scale)).toBe(true);
        expect(padInside('base', f.x, f.z, f.yaw, pocket, PAD_SCALES[PAD_SCALES.indexOf(f.scale) - 1])).toBe(false);
        // Room enough: full size, even though smaller sizes are allowed.
        expect(fitPad({ kind: 'base', x: -0.3, z: 0, yaw: 0, inside: west, maxShift: 1.8, scales: PAD_SCALES })!.scale).toBe(1);
    });

    it('fitPad moves a pad astride the line the least distance onto its side, keeping its turn when it can', () => {
        const f = fitPad({ kind: 'base', x: -0.3, z: 0, yaw: 0, inside: west, maxShift: 1.8 })!;
        expect(f).not.toBeNull();
        expect(padInside('base', f.x, f.z, f.yaw, west)).toBe(true);
        expect(f.yaw).toBe(0);
        expect(Math.hypot(f.x + 0.3, f.z)).toBeLessThan(0.6);
    });

    it('fitPad turns a pad when no spot within reach fits at its own turn', () => {
        // A corridor 1.5 wide along z: the airbase fits only with its long side along z.
        const corridor = (x: number) => Math.abs(x) < 0.75;
        const f = fitPad({ kind: 'airport', x: 0, z: 0, yaw: Math.PI / 2, inside: corridor, maxShift: 1 })!;
        expect(f).not.toBeNull();
        expect(padInside('airport', f.x, f.z, f.yaw, corridor)).toBe(true);
        expect(Math.abs(Math.sin(f.yaw))).toBeLessThan(0.3);
    });

    it('fitPad keeps clear of what `clear` refuses, and gives up when nothing within reach fits', () => {
        const f = fitPad({ kind: 'base', x: -0.3, z: 0, yaw: 0, inside: west, maxShift: 3, clear: (p) => p.z > 1 })!;
        expect(f.z).toBeGreaterThan(1);
        expect(fitPad({ kind: 'base', x: 0, z: 0, yaw: 0, inside: (x) => Math.abs(x) < 0.3, maxShift: 2 })).toBeNull();
    });
});

describe('pads off the front', () => {
    it('every pad lies entirely inside its holder’s area at the end of every step (none straddles the front)', () => {
        const bad: string[] = [];
        for (const i of INDICES) {
            const holder = snapshotHolder(control[(steps[i] ?? steps[steps.length - 1]).control]);
            for (const s of slotsAt(i)) {
                const actor = s.after!.actor;
                const off = rim(corners(padRect(s.kind, s.scale), s.x, s.z, s.yaw)).filter(([x, z]) => holder(...fromWorld(x, z, meta)) !== actor);
                if (off.length) bad.push(`step ${i} ${s.id} (${actor}): ${off.length} rim points off`);
            }
        }
        expect(bad).toEqual([]);
    }, 20_000);
});

describe('camps on named hills', () => {
    it('separate leaves a pinned footprint where it is and pushes its neighbour the whole way', () => {
        const box = (x: number) => ({ x, z: 0, yaw: 0, rect: { minX: -0.5, maxX: 0.5, minZ: -0.5, maxZ: 0.5 } });
        const anywhere = () => true;
        const [a, b] = separate([box(0), box(0.6)], [anywhere, anywhere], [], [true, false]);
        expect(a).toEqual([0, 0]);
        expect(b[0]).toBeGreaterThanOrEqual(1);
        // Without it, the push is shared.
        const [c] = separate([box(0), box(0.6)], [anywhere, anywhere]);
        expect(c[0]).toBeLessThan(0);
    });

    it('a position on a named hill stands on its summit at the hill’s camp size, at every step its holder’s ground takes it there', () => {
        const bad: string[] = [];
        let seen = 0;
        for (const i of INDICES)
            for (const s of slotsAt(i)) {
                const hill = hillAt(s.lon, s.lat);
                if (!hill) continue;
                const [hx, hz] = toWorld(hill.lon, hill.lat, meta);
                // Where the front cuts across the summit itself (d7s1, the step it falls), the camp may not stand astride
                // it, so it steps off: only then.
                const holder = snapshotHolder(control[(steps[i] ?? steps[steps.length - 1]).control]);
                const own = (x: number, z: number) => holder(...fromWorld(x, z, meta)) === s.after!.actor;
                const fits = Array.from({ length: 24 }, (_, k) => (k * Math.PI) / 12).some((yaw) => padInside(s.kind, hx, hz, yaw, own, PAD_SCALES[PAD_SCALES.length - 1]));
                if (!fits) continue;
                seen++;
                const top = summitLift(hill, meta);
                const off = Math.hypot(s.x - hx, s.z - hz);
                if (off > 0.05) bad.push(`step ${i} ${s.id}: ${off.toFixed(2)} off the summit`);
                if (s.scale > hill.padScale) bad.push(`step ${i} ${s.id}: drawn at ${s.scale}`);
                // The pad's corners stay high on the summit (its drape barely tilts).
                for (const [x, z] of corners(padRect(s.kind, s.scale), s.x, s.z, s.yaw))
                    if (hillLift(x, z, meta) < top * 0.9) bad.push(`step ${i} ${s.id}: a corner down the slope`);
            }
        expect(seen).toBeGreaterThan(0);
        expect(bad).toEqual([]);
    });
});

describe('the camp on the hill beside the norias of Hama', () => {
    const sites = landmarkSites(days, (basemapJson as unknown as Basemap).cities, meta);
    const keepOff = sites.map(landmarkPlaced);
    it('with the landmarks kept off, the camp still stands on its summit, and no footprint (pad and guard) is on a landmark', () => {
        const bad: string[] = [];
        let seen = 0;
        for (const i of INDICES) {
            const slots = positionSlots({ days, index: i, actions: [], meta, control, reduced: false, live: i < steps.length, keepOff }).filter((s) => s.retire !== 'gone');
            for (const s of slots) {
                const box = footprint(s.kind, s.x, s.z, s.yaw, s.guard, s.scale);
                for (const k of keepOff) if (penetration(k, box)) bad.push(`step ${i} ${s.id}: on a landmark`);
                const hill = hillAt(s.lon, s.lat);
                if (!hill) continue;
                const [hx, hz] = toWorld(hill.lon, hill.lat, meta);
                const holder = snapshotHolder(control[(steps[i] ?? steps[steps.length - 1]).control]);
                const own = (x: number, z: number) => holder(...fromWorld(x, z, meta)) === s.after!.actor;
                const fits = Array.from({ length: 24 }, (_, k) => (k * Math.PI) / 12).some((yaw) => padInside(s.kind, hx, hz, yaw, own, PAD_SCALES[PAD_SCALES.length - 1]));
                if (!fits) continue;
                seen++;
                const off = Math.hypot(s.x - hx, s.z - hz);
                if (off > 0.05) bad.push(`step ${i} ${s.id}: ${off.toFixed(2)} off the summit`);
            }
        }
        expect(seen).toBeGreaterThan(0);
        expect(bad).toEqual([]);
        // Every step is laid out afresh: 56 steps over the traced ground of days 1-7 take near 5 s on their own.
    }, 20_000);
});

describe('the hill keeps to its own camp', () => {
    const sites = landmarkSites(days, (basemapJson as unknown as Basemap).cities, meta);
    const keepOff = sites.map(landmarkPlaced);
    it('no other pad is pushed up onto a named hill (its centre and corners stay on the plain)', () => {
        const bad: string[] = [];
        for (const i of INDICES) {
            for (const s of positionSlots({ days, index: i, actions: [], meta, control, reduced: false, live: i < steps.length, keepOff })) {
                if (s.retire === 'gone' || hillAt(s.lon, s.lat)) continue;
                const r = padRect(s.kind, s.scale);
                const c = Math.cos(s.yaw);
                const n = Math.sin(s.yaw);
                const pts = [[0, 0], [r.minX, r.minZ], [r.maxX, r.minZ], [r.maxX, r.maxZ], [r.minX, r.maxZ]].map(([u, v]) => [s.x + u * c + v * n, s.z - u * n + v * c]);
                // A pad already on the hill at its true place (none today) would be the data's, not the layout's.
                const [tx, tz] = toWorld(s.lon, s.lat, meta);
                if (hillLift(tx, tz, meta) > 0) continue;
                const top = Math.max(...pts.map(([x, z]) => hillLift(x, z, meta)));
                if (top > 0.1 * summitLift(HILLS[0], meta)) bad.push(`step ${i} ${s.id}: ${(top / summitLift(HILLS[0], meta)).toFixed(2)} up the hill`);
            }
        }
        expect(bad).toEqual([]);
    }, 20_000);
});

describe('placeGuard: kept off the landmarks', () => {
    it('a unit whose spot falls on a landmark is turned round the pad to a clear one', () => {
        const pad = { kind: 'base' as const, x: 0, z: 0, yaw: 0, front: [[[-5, 3], [5, 3]]] as [number, number][][], inside: () => true, scale: 0.55 };
        const free = placeGuard(pad)!;
        // The gun stands behind (south of the front line, so at -Z); put a landmark there.
        expect(free.gun.z).toBeLessThan(0);
        const block = { x: 0, z: -1.2, yaw: 0, rect: { minX: -0.6, maxX: 0.6, minZ: -0.6, maxZ: 0.6 } };
        const g = placeGuard({ ...pad, keepOff: [block] })!;
        expect(g).not.toBeNull();
        for (const [unit, st] of [
            ['gun', g.gun],
            ['tank', g.tank],
        ] as const)
            expect(penetration(block, { x: st.x, z: st.z, yaw: Math.atan2(st.dx, st.dz), rect: UNIT[unit] }, GUARD_GAP)).toBeNull();
    });
});

describe('separate: fixed footprints (the landmarks)', () => {
    const sq = (x: number, z: number, h = 0.5) => ({ x, z, yaw: 0, rect: { minX: -h, maxX: h, minZ: -h, maxZ: h } });
    it('a pad on a fixed footprint is pushed wholly off it, and the fixed one does not move', () => {
        const fixed = sq(0, 0);
        const [[x, z]] = separate([sq(0.3, 0.1)], [() => true], [fixed]);
        expect(penetration(fixed, sq(x, z))).toBeNull();
        expect(Math.hypot(x - 0.3, z - 0.1)).toBeLessThan(1);
    });
});
