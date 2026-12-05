// Everything on the table drawn from the miniature models: the positions with their flags, the columns with their dust,
// drones and jets. A chunk of its own (with the glTF loader), loaded once the table has drawn its first frame, so the
// first frame waits for none of it (the Director plans it all; this only draws it).

import type { RefObject } from 'react';
import type { Vector3 } from 'three';
import type { TerrainMeta } from '../data/types';
import { Aircraft, type DronePlan, type JetPlan } from './Aircraft';
import { Columns, type ColumnPlan } from './Columns';
import { Dust } from './Dust';
import type { Action } from '../story/choreograph';
import { Flags } from './Flags';
import type { Ground } from './ground';
import { Landmarks, type LandmarkStand } from './Landmarks';
import type { TownLeftover } from './plans';
import { Positions, type PositionSlot } from './Positions';
import type { Tier } from './tier';

export interface MiniaturesProps {
    slots: PositionSlot[];
    leftovers: TownLeftover[];
    columns: ColumnPlan[];
    drones: DronePlan[];
    jets: JetPlan[];
    ground: Ground;
    lod: 0 | 1;
    tier: Tier;
    clock: RefObject<number>;
    focus?: Vector3;
    reduced: boolean;
    landmarks: LandmarkStand[];
    cities: Set<string>;
    index: number;
    actions: Action[];
    /** For the landmarks: where the step's camera framing lands on the table (their detailed models, landmarkDetail.ts). */
    meta?: TerrainMeta;
}

export default function Miniatures({ slots, leftovers, columns, drones, jets, ground, lod, tier, clock, focus, reduced, landmarks, cities, index, actions, meta }: MiniaturesProps) {
    return (
        <>
            <Landmarks stands={landmarks} cities={cities} ground={ground} lod={lod} index={index} actions={actions} reduced={reduced} clock={clock} tier={tier} focus={focus} meta={meta} />
            <Positions slots={slots} leftovers={leftovers} ground={ground} lod={lod} clock={clock} />
            <Flags slots={slots} ground={ground} clock={clock} focus={focus} reduced={reduced} />
            <Columns columns={columns} ground={ground} lod={lod} clock={clock} />
            {!reduced && <Dust columns={columns} ground={ground} tier={tier} clock={clock} />}
            {!reduced && <Aircraft drones={drones} jets={jets} ground={ground} lod={lod} clock={clock} />}
        </>
    );
}
