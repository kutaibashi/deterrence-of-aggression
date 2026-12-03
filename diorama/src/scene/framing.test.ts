import { describe, expect, it } from 'vitest';
import { fitDistance, fitView, maxNdc, type Vec3 } from './framing';

describe('fitDistance', () => {
    const corners: Vec3[] = [
        [-60, 0, -50],
        [60, 0, -50],
        [60, 0, 50],
        [-60, 0, 50],
    ];
    it('puts every point inside the margin, and the nearest one on it', () => {
        const dir: Vec3 = [0.1, 0.8, 0.6];
        const d = fitDistance(corners, [0, 0, 0], dir, 30, 16 / 9, 0.9);
        expect(maxNdc(corners, [0, 0, 0], dir, d, 30, 16 / 9)).toBeLessThanOrEqual(0.9);
        expect(maxNdc(corners, [0, 0, 0], dir, d * 0.98, 30, 16 / 9)).toBeGreaterThan(0.9);
    });
    it('needs to stand further back on a narrow screen', () => {
        const dir: Vec3 = [0, 0.8, 0.6];
        expect(fitDistance(corners, [0, 0, 0], dir, 30, 390 / 844)).toBeGreaterThan(fitDistance(corners, [0, 0, 0], dir, 30, 16 / 9));
    });
});

describe('fitView', () => {
    it('comes at least as close as aiming at the box centre, with every point still in frame', () => {
        const pts: Vec3[] = [
            [-60, 0, -50],
            [60, 0, -50],
            [60, 0, 50],
            [-60, 0, 50],
        ];
        const dir: Vec3 = [0.1, 0.7, 0.7];
        const v = fitView(pts, [0, 0, 0], dir, 30, 16 / 9, 0.95);
        expect(v.distance).toBeLessThanOrEqual(fitDistance(pts, [0, 0, 0], dir, 30, 16 / 9, 0.95));
        expect(maxNdc(pts, v.target, dir, v.distance, 30, 16 / 9)).toBeLessThanOrEqual(0.95);
    });
});
