import type { HeightField, HeightImage, TerrainMeta } from '../data/types';

/** Scene units across the bbox, west to east. */
export const WORLD_WIDTH = 100;
/** Terrain relief is drawn this many times taller than true scale. */
export const VERTICAL_EXAGGERATION = 7;
/** Latitude the longitude scale is taken at (centre of Syria). */
const REF_LAT = 34.5;
const COS_REF = Math.cos((REF_LAT * Math.PI) / 180);
const METRES_PER_DEGREE = 111_320;

const geometry = (meta: TerrainMeta) => {
    const [west, south, east, north] = meta.bbox;
    const unitsPerDegree = WORLD_WIDTH / ((east - west) * COS_REF);
    return { west, south, east, north, cx: (west + east) / 2, cy: (south + north) / 2, unitsPerDegree };
};

/** Equirectangular projection: x east, z south, centred on the bbox centre, longitude scaled by cos 34.5 degrees. */
export function toWorld(lon: number, lat: number, meta: TerrainMeta): [number, number] {
    const g = geometry(meta);
    return [(lon - g.cx) * COS_REF * g.unitsPerDegree, (g.cy - lat) * g.unitsPerDegree];
}

/** Scene height at world (x, z): bilinear on the field, times VERTICAL_EXAGGERATION. Clamped at the edges. */
export function heightAt(x: number, z: number, field: HeightField, meta: TerrainMeta): number {
    const g = geometry(meta);
    const halfW = WORLD_WIDTH / 2;
    const halfD = ((g.north - g.south) * g.unitsPerDegree) / 2;
    const u = Math.min(Math.max((x + halfW) / (2 * halfW), 0), 1) * (field.width - 1);
    const v = Math.min(Math.max((z + halfD) / (2 * halfD), 0), 1) * (field.height - 1);
    const x0 = Math.floor(u);
    const y0 = Math.floor(v);
    const x1 = Math.min(x0 + 1, field.width - 1);
    const y1 = Math.min(y0 + 1, field.height - 1);
    const fx = u - x0;
    const fy = v - y0;
    const at = (col: number, row: number) => field.data[row * field.width + col];
    const top = at(x0, y0) * (1 - fx) + at(x1, y0) * fx;
    const bottom = at(x0, y1) * (1 - fx) + at(x1, y1) * fx;
    return (top * (1 - fy) + bottom * fy) * VERTICAL_EXAGGERATION;
}

/** Metres of true elevation per scene unit (before vertical exaggeration). */
export function metresPerUnit(meta: TerrainMeta): number {
    return METRES_PER_DEGREE / geometry(meta).unitsPerDegree;
}

/** Decoded 16-bit greyscale pixels (0..65535) to heights in scene units at true scale. */
export function decodeHeight(img: HeightImage, meta: TerrainMeta): HeightField {
    const { data, width, height } = img;
    if (data.length !== width * height) throw new Error(`height image size mismatch: ${data.length} != ${width}x${height}`);
    const mpu = metresPerUnit(meta);
    const out = new Float32Array(data.length);
    for (let i = 0; i < data.length; i++) {
        const metres = meta.minM + (data[i] / 65535) * (meta.maxM - meta.minM);
        out[i] = metres / mpu;
    }
    return { data: out, width, height };
}
