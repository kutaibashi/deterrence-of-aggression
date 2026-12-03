// Things that fly (spec 5.3): Shaheen drones along the strike arrows, 1.5 above the terrain, with a faint shadow
// under them; and for each air-strike event a jet pass on a straight line that dives to end over the target at the
// event's time, coming from Hmeimim's side, then pulls up and away. Impacts are Task 10's effects (see impactCues in
// Director.tsx). Not drawn with reduced motion (the choreographer drops strikes and events then).

import { useFrame } from '@react-three/fiber';
import { useMemo, type RefObject } from 'react';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { along, type Path2 } from './fleet';
import { APPROACH_MS } from './plans';
import { factionTint, groundHeight, standMatrix, useBlobs, useFleet, type Ground } from './models';

export interface DronePlan {
    path: Path2;
    at: number;
    dur: number;
}
export interface JetPlan {
    /** World x, z of the target. */
    x: number;
    z: number;
    /** Unit vector (x, z) from the target towards where the jet comes from. */
    ux: number;
    uz: number;
    /** Clock time the jet is over the target. */
    at: number;
}

const DRONE_ALT = 1.5;
/** The Shaheen is 0.25 long at its own scale, a speck from the table's edge; it flies a little larger. */
const DRONE_SCALE = 1.8;
/** Jet pass: approach length and time, then the exit. */
const APPROACH = 18;
const EXIT = 11;
export const EXIT_MS = 1100;
const OVER_TARGET = 3.5;
const CAPACITY = 8;

const _f = new Vector3();
const _r = new Vector3();
const _u = new Vector3();
const _q = new Quaternion();
const _m = new Matrix4();
const _bank = new Quaternion();
const _scale = new Vector3();
const UP = new Vector3(0, 1, 0);

/** A flying model at p, nose along f (not normalised), rolled by `bank` radians about its nose. */
function flyMatrix(p: Vector3, f: Vector3, bank: number, out: Matrix4, scale = 1): Matrix4 {
    _f.copy(f).normalize();
    _r.crossVectors(UP, _f).normalize();
    _u.crossVectors(_f, _r);
    _m.makeBasis(_r, _u, _f);
    _q.setFromRotationMatrix(_m);
    _bank.setFromAxisAngle(_f, bank);
    _q.premultiply(_bank);
    return out.compose(p, _q, _scale.setScalar(scale));
}

/** Jet position and nose direction at clock t, or null outside its pass. */
export function jetPose(j: JetPlan, ground: Ground, t: number, p: Vector3, f: Vector3): boolean {
    const tau = t - j.at;
    if (tau < -APPROACH_MS || tau > EXIT_MS) return false;
    const hT = groundHeight(ground, j.x, j.z);
    if (tau <= 0) {
        const k = -tau / APPROACH_MS; // 1 at the start, 0 over the target
        p.set(j.x + j.ux * APPROACH * k, hT + OVER_TARGET + 3 * k, j.z + j.uz * APPROACH * k);
        f.set(-j.ux * APPROACH, -3, -j.uz * APPROACH);
    } else {
        const k = tau / EXIT_MS;
        p.set(j.x - j.ux * EXIT * k, hT + OVER_TARGET + 6 * k * k, j.z - j.uz * EXIT * k);
        f.set(-j.ux * EXIT, 12 * k, -j.uz * EXIT);
    }
    return true;
}

export function Aircraft({ drones, jets, ground, lod, clock }: { drones: DronePlan[]; jets: JetPlan[]; ground: Ground; lod: 0 | 1; clock: RefObject<number> }) {
    const shaheen = useFleet('shaheen', lod, CAPACITY);
    const jet = useFleet('jet', lod, CAPACITY);
    const blobs = useBlobs(CAPACITY);
    const v = useMemo(() => ({ p: new Vector3(), f: new Vector3(), m: new Matrix4() }), []);

    useFrame(() => {
        const t = clock.current;
        let nd = 0;
        let nj = 0;
        let nb = 0;
        for (const d of drones) {
            const k = (t - d.at) / Math.max(d.dur, 1);
            if (k < 0 || k > 1) continue;
            const s = k * d.path.length;
            const a = along(d.path, s);
            // Hold altitude over the highest ground just around it, so a ridge never clips it.
            let h = groundHeight(ground, a.x, a.z);
            for (const o of [-0.8, 0.8]) h = Math.max(h, groundHeight(ground, a.x + a.dx * o, a.z + a.dz * o));
            v.p.set(a.x, h + DRONE_ALT, a.z);
            v.f.set(a.dx, 0, a.dz);
            shaheen.fleet.set(nd++, flyMatrix(v.p, v.f, Math.sin(t * 0.004) * 0.12, v.m, DRONE_SCALE), factionTint('liberated'), 1);
            standMatrix(ground, a.x, a.z, a.dx, a.dz, v.m, { lift: 0.012, scaleXZ: [0.32 * DRONE_SCALE, 0.22 * DRONE_SCALE], reach: 0.3 });
            blobs.fleet.set(nb++, v.m);
        }
        for (const j of jets) {
            if (!jetPose(j, ground, t, v.p, v.f)) continue;
            const tau = t - j.at;
            const bank = tau > 0 ? (tau / EXIT_MS) * 0.5 : 0;
            jet.fleet.set(nj++, flyMatrix(v.p, v.f, bank, v.m), factionTint('regime'), 1);
        }
        shaheen.fleet.commit(nd);
        jet.fleet.commit(nj);
        blobs.fleet.commit(nb);
    });

    return (
        <group name="aircraft">
            {shaheen.element}
            {jet.element}
            {blobs.element}
        </group>
    );
}
