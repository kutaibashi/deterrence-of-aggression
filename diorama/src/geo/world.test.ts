import { describe, expect, it } from 'vitest';
import type { TerrainMeta } from '../data/types';
import { decodeHeight, fromWorld, heightAt, toWorld, VERTICAL_EXAGGERATION, WORLD_WIDTH } from './world';

const meta: TerrainMeta = { bbox: [34, 31, 43, 38], minM: -2190, maxM: 3573 };

describe('toWorld', () => {
    it('puts the bbox centre at the origin', () => {
        const [x, z] = toWorld(38.5, 34.5, meta);
        expect(x).toBeCloseTo(0, 6);
        expect(z).toBeCloseTo(0, 6);
    });
    it('spans WORLD_WIDTH across the bbox', () => {
        expect(WORLD_WIDTH).toBe(100);
        expect(toWorld(43, 34.5, meta)[0]).toBeCloseTo(50, 6);
        expect(toWorld(34, 34.5, meta)[0]).toBeCloseTo(-50, 6);
    });
    it('fromWorld undoes it', () => {
        const [lon, lat] = fromWorld(...toWorld(37.13, 36.2, meta), meta);
        expect(lon).toBeCloseTo(37.13, 9);
        expect(lat).toBeCloseTo(36.2, 9);
    });
    it('x is east, z is south', () => {
        const [x, z] = toWorld(36.29, 33.51, meta); // Damascus
        expect(x).toBeLessThan(0);
        expect(z).toBeGreaterThan(0);
        expect(toWorld(37.13, 36.2, meta)[1]).toBeLessThan(0); // Aleppo, north
    });
    it('scales longitude by cos 34.5 degrees so a degree of each is the same length', () => {
        const [, z1] = toWorld(38.5, 35.5, meta);
        const [x1] = toWorld(39.5, 34.5, meta);
        expect(Math.abs(z1)).toBeCloseTo(x1 / Math.cos((34.5 * Math.PI) / 180), 6);
    });
});

describe('heightAt', () => {
    const field = { data: new Float32Array([0, 1, 2, 3]), width: 2, height: 2 };
    it('is the bilinear mean at the centre, times the exaggeration', () => {
        expect(VERTICAL_EXAGGERATION).toBe(7);
        expect(heightAt(0, 0, field, meta)).toBeCloseTo(1.5 * 7, 6);
    });
    it('returns the corner values at the corners (row 0 is north)', () => {
        const [xw, zn] = toWorld(34, 38, meta);
        const [xe, zs] = toWorld(43, 31, meta);
        expect(heightAt(xw, zn, field, meta)).toBeCloseTo(0, 6);
        expect(heightAt(xe, zn, field, meta)).toBeCloseTo(1 * 7, 6);
        expect(heightAt(xw, zs, field, meta)).toBeCloseTo(2 * 7, 6);
        expect(heightAt(xe, zs, field, meta)).toBeCloseTo(3 * 7, 6);
    });
    it('clamps outside the box', () => {
        expect(heightAt(-999, -999, field, meta)).toBeCloseTo(0, 6);
        expect(heightAt(999, 999, field, meta)).toBeCloseTo(3 * 7, 6);
    });
});

describe('decodeHeight', () => {
    it('maps 0 and 65535 to minM and maxM, converted to scene units', () => {
        const f = decodeHeight({ data: new Uint16Array([0, 65535]), width: 2, height: 1 }, meta);
        expect(f.width).toBe(2);
        expect(f.height).toBe(1);
        const metresPerUnit = 111_320 / (WORLD_WIDTH / (9 * Math.cos((34.5 * Math.PI) / 180)));
        expect(f.data[0] * metresPerUnit).toBeCloseTo(-2190, 0);
        expect(f.data[1] * metresPerUnit).toBeCloseTo(3573, 0);
    });
    it('accepts a plain number array', () => {
        const f = decodeHeight({ data: [32767.5, 0, 0, 0], width: 2, height: 2 }, meta);
        expect(f.data).toHaveLength(4);
    });
    it('rejects a size mismatch', () => {
        expect(() => decodeHeight({ data: [1, 2, 3], width: 2, height: 2 }, meta)).toThrow();
    });
});

describe('surfaceAt', () => {
    // A 5x4 field with a ramp and a bump, so the mesh's triangles differ from the bilinear field between vertices.
    const field = { width: 5, height: 4, data: Float32Array.from([0, 1, 2, 3, 4, 0, 5, 2, 3, 4, 1, 1, 9, 3, 4, 0, 2, 2, 3, 4]) };
    const depth = 50;
    const m: TerrainMeta = meta;
    it('matches heightAt on the mesh vertices', async () => {
        const { surfaceAt, boardDepthOf } = await import('./world');
        const d = boardDepthOf(m);
        expect(d).toBeGreaterThan(depth * 0.5);
        const seg = 4;
        for (let ix = 0; ix <= seg; ix++)
            for (let iz = 0; iz <= seg; iz++) {
                const x = -WORLD_WIDTH / 2 + (ix / seg) * WORLD_WIDTH;
                const z = -d / 2 + (iz / seg) * d;
                expect(surfaceAt(x, z, field, m, seg)).toBeCloseTo(heightAt(x, z, field, m), 5);
            }
    });
    it('is linear inside each triangle (diagonal from (ix, iz+1) to (ix+1, iz), as PlaneGeometry builds it)', async () => {
        const { surfaceAt, boardDepthOf } = await import('./world');
        const d = boardDepthOf(m);
        const seg = 4;
        const cw = WORLD_WIDTH / seg;
        const cd = d / seg;
        const x0 = -WORLD_WIDTH / 2 + cw;
        const z0 = -d / 2 + cd;
        const h = (u: number, v: number) => heightAt(x0 + u * cw, z0 + v * cd, field, m);
        // lower-left triangle: a(0,0) b(0,1) d(1,0)
        expect(surfaceAt(x0 + 0.25 * cw, z0 + 0.25 * cd, field, m, seg)).toBeCloseTo(h(0, 0) + 0.25 * (h(1, 0) - h(0, 0)) + 0.25 * (h(0, 1) - h(0, 0)), 5);
        // upper-right triangle: b(0,1) c(1,1) d(1,0)
        const u = 0.8;
        const v = 0.7;
        expect(surfaceAt(x0 + u * cw, z0 + v * cd, field, m, seg)).toBeCloseTo(h(1, 1) + (1 - u) * (h(0, 1) - h(1, 1)) + (1 - v) * (h(1, 0) - h(1, 1)), 5);
    });
});
