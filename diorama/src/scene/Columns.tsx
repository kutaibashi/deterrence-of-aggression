// Columns of miniatures driving along the step's advance arrows (spec 5.3 step 2): each waits at the start of its
// arrow, drives it 0.8 apart on the drawn terrain, tilted to the ground under it, and parks at the end. Moving units
// do not cast into the baked shadow map; each gets a soft contact blob instead.

import { useFrame } from '@react-three/fiber';
import { useMemo, type RefObject } from 'react';
import { Matrix4 } from 'three';
import type { Actor } from '../data/types';
import { alongInto, leaderProgress, type ModelName, type Path2, type Pose2, unitDistance } from './fleet';
import { factionTint, standMatrix, useBlobs, useFleet, type FleetWriter, type Ground } from './models';
import type { Faction } from './palette';

export interface ColumnPlan {
    actor: Actor;
    path: Path2;
    models: ModelName[];
    at: number;
    dur: number;
    /** Where on the path the leader sets off (the path before it is the tail where the rest wait); default 0. */
    start?: number;
    /** A local rising: hidden until then, it does not drive. */
    appearAt?: number;
    /** Centre-to-centre distance between units; default UNIT_SPACING. */
    spacing?: number;
}

const CAPACITY = 40;
const APPEAR_MS = 500;
/** Half length and half width of each vehicle (blender/README.md), for the ground tilt and the blob. */
export const VEHICLE_SIZE: Partial<Record<ModelName, [number, number]>> = {
    motorcycle: [0.127, 0.048],
    technical: [0.205, 0.075],
    'rocket-pickup': [0.205, 0.075],
    'armoured-car': [0.235, 0.09],
    bmp1: [0.255, 0.12],
    t55: [0.365, 0.135],
    t72: [0.39, 0.14],
};
const VEHICLES = Object.keys(VEHICLE_SIZE) as ModelName[];

const tintFor = (actor: Actor) => factionTint((actor === 'isis' ? 'regime' : actor) as Faction);

/** Where unit `i` of a column is at clock `t` (path distance and direction), written into `out` when given. */
export function unitPose(c: ColumnPlan, i: number, t: number, out: Pose2 = { x: 0, z: 0, dx: 0, dz: 0 }): Pose2 {
    return alongInto(c.path, unitDistance(c.path, i, leaderProgress(t, c.at, c.dur), c.start, c.spacing), out);
}

export function Columns({ columns, ground, lod, clock }: { columns: ColumnPlan[]; ground: Ground; lod: 0 | 1; clock: RefObject<number> }) {
    const fleets: Record<string, { fleet: FleetWriter; element: React.ReactElement }> = {
        motorcycle: useFleet('motorcycle', lod, CAPACITY),
        technical: useFleet('technical', lod, CAPACITY),
        'rocket-pickup': useFleet('rocket-pickup', lod, CAPACITY),
        'armoured-car': useFleet('armoured-car', lod, CAPACITY),
        bmp1: useFleet('bmp1', lod, CAPACITY),
        t55: useFleet('t55', lod, CAPACITY),
        t72: useFleet('t72', lod, CAPACITY),
    };
    const blobs = useBlobs(CAPACITY * 2);
    // Scratch reused every frame (no per-frame garbage): matrices, the pose, the copies per model and stand options.
    const m = useMemo(
        () => ({
            unit: new Matrix4(),
            blob: new Matrix4(),
            pose: { x: 0, z: 0, dx: 0, dz: 0 },
            counts: Object.fromEntries(VEHICLES.map((v) => [v, 0])) as Record<string, number>,
            unitOpts: { reach: 0, scale: 1 },
            blobOpts: { reach: 0, lift: 0.012, scaleXZ: [0, 0] as [number, number] },
        }),
        [],
    );

    useFrame(() => {
        const t = clock.current;
        const { counts, pose: p, unitOpts, blobOpts } = m;
        for (const name of VEHICLES) counts[name] = 0;
        let nBlob = 0;
        for (const c of columns) {
            if (c.appearAt != null && t < c.appearAt) continue;
            // A local rising grows in over APPEAR_MS where it stands.
            const k = c.appearAt != null ? Math.min((t - c.appearAt) / APPEAR_MS, 1) : 1;
            unitOpts.scale = Math.max(k * k * (3 - 2 * k), 0.001);
            const tint = tintFor(c.actor);
            for (let i = 0; i < c.models.length; i++) {
                const model = c.models[i];
                const size = VEHICLE_SIZE[model];
                const f = fleets[model];
                if (!size || !f) continue;
                unitPose(c, i, t, p);
                unitOpts.reach = size[0];
                standMatrix(ground, p.x, p.z, p.dx, p.dz, m.unit, unitOpts);
                const n = counts[model];
                f.fleet.set(n, m.unit, tint);
                counts[model] = n + 1;
                blobOpts.reach = size[0];
                blobOpts.scaleXZ[0] = size[1] * 3.4;
                blobOpts.scaleXZ[1] = size[0] * 2.7;
                standMatrix(ground, p.x, p.z, p.dx, p.dz, m.blob, blobOpts);
                blobs.fleet.set(nBlob++, m.blob);
            }
        }
        for (const name of VEHICLES) fleets[name].fleet.commit(counts[name]);
        blobs.fleet.commit(nBlob);
    });

    return (
        <group name="columns">
            {VEHICLES.map((n) => (
                <group key={n}>{fleets[n].element}</group>
            ))}
            {blobs.element}
        </group>
    );
}
