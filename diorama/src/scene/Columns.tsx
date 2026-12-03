// Columns of miniatures driving along the step's advance arrows (spec 5.3 step 2): each waits at the start of its
// arrow, drives it 0.8 apart on the drawn terrain, tilted to the ground under it, and parks at the end. Moving units
// do not cast into the baked shadow map; each gets a soft contact blob instead.

import { useFrame } from '@react-three/fiber';
import { useMemo, type RefObject } from 'react';
import { Matrix4 } from 'three';
import type { Actor } from '../data/types';
import { along, leaderProgress, type ModelName, type Path2, unitDistance } from './fleet';
import { factionTint, standMatrix, useBlobs, useFleet, type FleetWriter, type Ground } from './models';
import type { Faction } from './palette';

export interface ColumnPlan {
    actor: Actor;
    path: Path2;
    models: ModelName[];
    at: number;
    dur: number;
}

const CAPACITY = 40;
/** Half length and half width of each vehicle (blender/README.md), for the ground tilt and the blob. */
export const VEHICLE_SIZE: Partial<Record<ModelName, [number, number]>> = {
    technical: [0.205, 0.075],
    'rocket-pickup': [0.205, 0.075],
    'armoured-car': [0.235, 0.09],
    bmp1: [0.255, 0.12],
    t55: [0.365, 0.135],
    t72: [0.39, 0.14],
};
const VEHICLES = Object.keys(VEHICLE_SIZE) as ModelName[];

const tintFor = (actor: Actor) => factionTint((actor === 'isis' ? 'regime' : actor) as Faction);

/** Where unit `i` of a column is at clock `t` (path distance and direction). */
export function unitPose(c: ColumnPlan, i: number, t: number) {
    return along(c.path, unitDistance(c.path, i, leaderProgress(t, c.at, c.dur)));
}

export function Columns({ columns, ground, lod, clock }: { columns: ColumnPlan[]; ground: Ground; lod: 0 | 1; clock: RefObject<number> }) {
    const fleets: Record<string, { fleet: FleetWriter; element: React.ReactElement }> = {
        technical: useFleet('technical', lod, CAPACITY),
        'rocket-pickup': useFleet('rocket-pickup', lod, CAPACITY),
        'armoured-car': useFleet('armoured-car', lod, CAPACITY),
        bmp1: useFleet('bmp1', lod, CAPACITY),
        t55: useFleet('t55', lod, CAPACITY),
        t72: useFleet('t72', lod, CAPACITY),
    };
    const blobs = useBlobs(CAPACITY * 2);
    const m = useMemo(() => ({ unit: new Matrix4(), blob: new Matrix4() }), []);

    useFrame(() => {
        const t = clock.current;
        const counts: Record<string, number> = {};
        let nBlob = 0;
        for (const c of columns) {
            const tint = tintFor(c.actor);
            c.models.forEach((model, i) => {
                const size = VEHICLE_SIZE[model];
                const f = fleets[model];
                if (!size || !f) return;
                const p = unitPose(c, i, t);
                standMatrix(ground, p.x, p.z, p.dx, p.dz, m.unit, { reach: size[0] });
                const n = counts[model] ?? 0;
                f.fleet.set(n, m.unit, tint);
                counts[model] = n + 1;
                standMatrix(ground, p.x, p.z, p.dx, p.dz, m.blob, { reach: size[0], lift: 0.012, scaleXZ: [size[1] * 3.4, size[0] * 2.7] });
                blobs.fleet.set(nBlob++, m.blob);
            });
        }
        for (const name of VEHICLES) fleets[name].fleet.commit(counts[name] ?? 0);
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
