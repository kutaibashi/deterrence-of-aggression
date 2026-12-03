import { describe, expect, it } from 'vitest';
import type { TerrainMeta } from '../data/types';
import { decodeHeight, heightAt, toWorld, VERTICAL_EXAGGERATION, WORLD_WIDTH } from './world';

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
