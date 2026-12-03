import { describe, expect, it } from 'vitest';
import { fitDistance, fitView, fitViewClear, hudBoxes, maxNdc, projectNdc, type Vec3 } from './framing';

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

describe('hudBoxes', () => {
    it('frames above the bottom bar and keeps the right-hand paper card out of the picture, in NDC', () => {
        const { frame, avoid } = hudBoxes(1920, 1080);
        expect(frame.minY).toBeGreaterThan(-0.85);
        expect(frame.minY).toBeLessThan(-0.7);
        expect(frame.maxY).toBeLessThanOrEqual(1);
        expect(avoid).toHaveLength(1);
        const [card] = avoid;
        // The card is min(380px, 30vw) wide plus the page padding, on the right, from the top down about 450 px.
        expect(card.minX).toBeGreaterThan(0.5);
        expect(card.minX).toBeLessThan(0.62);
        expect(card.maxX).toBeGreaterThanOrEqual(1);
        expect(card.minY).toBeGreaterThan(0.05);
        expect(card.minY).toBeLessThan(0.25);
        expect(card.maxY).toBeGreaterThanOrEqual(1);
    });
});

describe('fitViewClear', () => {
    const pts: Vec3[] = [];
    for (let x = -40; x <= 40; x += 10) for (let z = -30; z <= 30; z += 10) pts.push([x, 0, z]);
    const dir: Vec3 = [0.1, 0.72, 0.69];
    const frame = { minX: -0.96, maxX: 0.96, minY: -0.8, maxY: 0.96 };
    const card = { minX: 0.55, maxX: 1, minY: 0.2, maxY: 1 };
    const off = ([x, y]: [number, number]) => x < frame.minX || x > frame.maxX || y < frame.minY || y > frame.maxY || (x > card.minX && y > card.minY);
    it('keeps every point inside the frame and off the card', () => {
        const v = fitViewClear(pts, [0, 0, 0], dir, 30, 16 / 9, frame, [card]);
        expect(projectNdc(pts, v.target, dir, v.distance, 30, 16 / 9).filter(off)).toEqual([]);
    });
    it('comes as close as it may: a little nearer and some point leaves the frame or goes under the card', () => {
        const v = fitViewClear(pts, [0, 0, 0], dir, 30, 16 / 9, frame, [card]);
        expect(projectNdc(pts, v.target, dir, v.distance * 0.97, 30, 16 / 9).some(off)).toBe(true);
    });
    it('with breathing room, stands that much farther and centres the points in the frame', () => {
        const tight = fitViewClear(pts, [0, 0, 0], dir, 30, 16 / 9, frame, []);
        const roomy = fitViewClear(pts, [0, 0, 0], dir, 30, 16 / 9, frame, [], 1.2);
        expect(roomy.distance).toBeCloseTo(tight.distance * 1.2, 6);
        const ndc = projectNdc(pts, roomy.target, dir, roomy.distance, 30, 16 / 9);
        expect(ndc.filter(([x, y]) => x < frame.minX || x > frame.maxX || y < frame.minY || y > frame.maxY)).toEqual([]);
        const ys = ndc.map((p) => p[1]);
        const xs = ndc.map((p) => p[0]);
        // Spare room within one grid step of even, both ways.
        expect(Math.abs(Math.min(...ys) - frame.minY - (frame.maxY - Math.max(...ys)))).toBeLessThan(0.12);
        expect(Math.abs(Math.min(...xs) - frame.minX - (frame.maxX - Math.max(...xs)))).toBeLessThan(0.12);
    });
});
