// Standing on the terrain: the drawn mesh's height under a point. Light (no models, no loaders), so the first frame's
// code (the Director, the effects, the dated fronts) uses it without pulling in the miniatures' chunk.

import type { HeightField, TerrainMeta } from '../data/types';
import { surfaceAt } from '../geo/world';

export interface Ground {
    field: HeightField;
    meta: TerrainMeta;
    segments: number;
}

/** Height of the drawn terrain mesh at (x, z) (the named hills included: they are in the field). */
export const groundHeight = (g: Ground, x: number, z: number) => surfaceAt(x, z, g.field, g.meta, g.segments);
