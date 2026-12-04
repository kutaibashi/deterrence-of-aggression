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
    /** Where the fighters of its 'walker' slot walk around it (fleet.footFormation): [along, aside]. */
    foot?: [number, number][];
    /**
     * Each model's place in the queue (0 the leader), when some places are left empty: a unit that would wait or park
     * deep in the other side's ground is not drawn (plans.columnPlan). Default: the model's index.
     */
    order?: number[];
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
/** Half length and width of one fighter on foot (walker.glb at the bikes' 1.5x scale). */
const FIGURE_SIZE: [number, number] = [0.06, 0.04];
const FOOT_CAPACITY = 64;

const tintFor = (actor: Actor) => factionTint((actor === 'isis' ? 'regime' : actor) as Faction);

/** Where unit `i` of a column is at clock `t` (path distance and direction), written into `out` when given. */
export function unitPose(c: ColumnPlan, i: number, t: number, out: Pose2 = { x: 0, z: 0, dx: 0, dz: 0 }): Pose2 {
    return alongInto(c.path, unitDistance(c.path, c.order?.[i] ?? i, leaderProgress(t, c.at, c.dur), c.start, c.spacing), out);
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
    const walkers = useFleet('walker', lod, FOOT_CAPACITY);
    const blobs = useBlobs(CAPACITY * 2 + FOOT_CAPACITY);
    // Scratch reused every frame (no per-frame garbage): matrices, the pose, the copies per model and stand options.
    const m = useMemo(
        () => ({
            unit: new Matrix4(),
            blob: new Matrix4(),
            pose: { x: 0, z: 0, dx: 0, dz: 0 },
            fig: { x: 0, z: 0, dx: 0, dz: 0 },
            counts: Object.fromEntries(VEHICLES.map((v) => [v, 0])) as Record<string, number>,
            unitOpts: { reach: 0, scale: 1 },
            blobOpts: { reach: 0, lift: 0.012, scaleXZ: [0, 0] as [number, number] },
        }),
        [],
    );

    useFrame(() => {
        const t = clock.current;
        const { counts, pose: p, fig, unitOpts, blobOpts } = m;
        for (const name of VEHICLES) counts[name] = 0;
        let nBlob = 0;
        let nFoot = 0;
        for (const c of columns) {
            if (c.appearAt != null && t < c.appearAt) continue;
            // A local rising grows in over APPEAR_MS where it stands.
            const k = c.appearAt != null ? Math.min((t - c.appearAt) / APPEAR_MS, 1) : 1;
            unitOpts.scale = Math.max(k * k * (3 - 2 * k), 0.001);
            const tint = tintFor(c.actor);
            for (let i = 0; i < c.models.length; i++) {
                const model = c.models[i];
                if (model === 'walker') {
                    // The group on foot: each fighter at its place in the block, along the path and to its side.
                    const progress = leaderProgress(t, c.at, c.dur);
                    const d = unitDistance(c.path, c.order?.[i] ?? i, progress, c.start, c.spacing);
                    for (const [a, side] of c.foot ?? []) {
                        alongInto(c.path, d + a, fig);
                        const x = fig.x - fig.dz * side;
                        const z = fig.z + fig.dx * side;
                        unitOpts.reach = FIGURE_SIZE[0];
                        standMatrix(ground, x, z, fig.dx, fig.dz, m.unit, unitOpts);
                        walkers.fleet.set(nFoot++, m.unit, tint);
                        blobOpts.reach = FIGURE_SIZE[0];
                        blobOpts.scaleXZ[0] = FIGURE_SIZE[1] * 3;
                        blobOpts.scaleXZ[1] = FIGURE_SIZE[0] * 2.4;
                        standMatrix(ground, x, z, fig.dx, fig.dz, m.blob, blobOpts);
                        blobs.fleet.set(nBlob++, m.blob);
                    }
                    continue;
                }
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
        walkers.fleet.commit(nFoot);
        blobs.fleet.commit(nBlob);
    });

    return (
        <group name="columns">
            {VEHICLES.map((n) => (
                <group key={n}>{fleets[n].element}</group>
            ))}
            {walkers.element}
            {blobs.element}
        </group>
    );
}
