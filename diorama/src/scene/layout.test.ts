// The fixed positions' layout at every step, from the real data: guards stand on their own ground facing the front.

import { describe, expect, it } from 'vitest';
import type { ControlFile, GeoDay, LonLat, Snapshot, TerrainMeta } from '../data/types';
import daysJson from '../../public/data/days.json';
import controlJson from '../../public/data/control.json';
import terrainJson from '../../public/terrain/terrain.json';
import { fromWorld, toWorld } from '../geo/world';
import { snapshotHolder } from '../story/positions';
import { guarded, type Stand } from './layout';
import { positionSlots } from './plans';
import type { PositionSlot } from './Positions';

const meta = terrainJson as TerrainMeta;
const days = daysJson as unknown as GeoDay[];
const control = controlJson as unknown as ControlFile;
const steps = days.flatMap((d) => d.steps);
/** Every step, then the memorial (nothing changes hands; everything in its final state). */
const INDICES = [...steps.keys(), steps.length];
const slotsAt = (index: number) => positionSlots({ days, index, actions: [], meta, control, reduced: false, live: index < steps.length });

/** The barrel (and the tank) may be off the direction to the nearest hostile front by at most this. */
const MAX_AIM_DEG = 30;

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
    });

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
    });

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
    });
});
