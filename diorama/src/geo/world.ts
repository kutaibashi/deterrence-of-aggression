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

/** The inverse of toWorld: world (x, z) back to [lon, lat]. */
export function fromWorld(x: number, z: number, meta: TerrainMeta): [number, number] {
    const g = geometry(meta);
    return [g.cx + x / (COS_REF * g.unitsPerDegree), g.cy - z / g.unitsPerDegree];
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

/** World depth (north-south) of the bbox. */
export function boardDepthOf(meta: TerrainMeta): number {
    const g = geometry(meta);
    return (g.north - g.south) * g.unitsPerDegree;
}

/**
 * Height of the drawn terrain mesh at world (x, z): the PlaneGeometry of `segments` x `segments` quads whose vertices
 * sit on heightAt, interpolated linearly inside its triangles (each quad split along the diagonal from (ix, iz+1) to
 * (ix+1, iz)). Things standing on the terrain use this, so they neither float nor sink between vertices.
 */
export function surfaceAt(x: number, z: number, field: HeightField, meta: TerrainMeta, segments: number): number {
    const depth = boardDepthOf(meta);
    const cw = WORLD_WIDTH / segments;
    const cd = depth / segments;
    const gx = Math.min(Math.max((x + WORLD_WIDTH / 2) / cw, 0), segments);
    const gz = Math.min(Math.max((z + depth / 2) / cd, 0), segments);
    const ix = Math.min(Math.floor(gx), segments - 1);
    const iz = Math.min(Math.floor(gz), segments - 1);
    const u = gx - ix;
    const v = gz - iz;
    const vx = (i: number) => -WORLD_WIDTH / 2 + i * cw;
    const vz = (i: number) => -depth / 2 + i * cd;
    const hb = heightAt(vx(ix), vz(iz + 1), field, meta);
    const hd = heightAt(vx(ix + 1), vz(iz), field, meta);
    if (u + v <= 1) {
        const ha = heightAt(vx(ix), vz(iz), field, meta);
        return ha + u * (hd - ha) + v * (hb - ha);
    }
    const hc = heightAt(vx(ix + 1), vz(iz + 1), field, meta);
    return hc + (1 - u) * (hb - hc) + (1 - v) * (hd - hc);
}
