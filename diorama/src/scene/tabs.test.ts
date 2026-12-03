import { describe, expect, it } from 'vitest';
import { Matrix4, PerspectiveCamera } from 'three';
import { projectAnchor, slideOffset, tabBox } from './tabs';

/** A camera at (0, 0, 10) looking down -z, as the page's would be after its frame update. */
function viewProjection(aspect = 2) {
    const cam = new PerspectiveCamera(60, aspect, 0.5, 100);
    cam.position.set(0, 0, 10);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    return new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements;
}

describe('projectAnchor', () => {
    const W = 800;
    const H = 400;
    it('puts the point the camera looks at in the middle of the view, y down', () => {
        const out = { x: 0, y: 0, on: false };
        projectAnchor(viewProjection(), 0, 0, 0, W, H, 40, out);
        expect(out.on).toBe(true);
        expect(out.x).toBeCloseTo(400, 6);
        expect(out.y).toBeCloseTo(200, 6);
        projectAnchor(viewProjection(), 0, 1, 0, W, H, 40, out);
        expect(out.y).toBeLessThan(200);
        projectAnchor(viewProjection(), 1, 0, 0, W, H, 40, out);
        expect(out.x).toBeGreaterThan(400);
    });

    it('matches three.js Vector3.project for any point in front', () => {
        const cam = new PerspectiveCamera(30, 16 / 9, 0.5, 900);
        cam.position.set(12, 80, 75);
        cam.lookAt(3, 0, -4);
        cam.updateMatrixWorld();
        const m = new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements;
        const out = { x: 0, y: 0, on: false };
        for (const [x, y, z] of [
            [0, 0, 0],
            [20, 3, -15],
            [-31, 1, 22],
        ]) {
            const p = cam.position.clone().set(x, y, z).project(cam);
            projectAnchor(m, x, y, z, 1920, 1080, 40, out);
            expect(out.x).toBeCloseTo(((p.x + 1) / 2) * 1920, 4);
            expect(out.y).toBeCloseTo(((1 - p.y) / 2) * 1080, 4);
        }
    });

    it('hides a point behind the camera (which a plain divide would mirror back onto the screen)', () => {
        const out = { x: 0, y: 0, on: true };
        projectAnchor(viewProjection(), 0, 0, 20, W, H, 40, out);
        expect(out.on).toBe(false);
        projectAnchor(viewProjection(), 0.5, 0.2, 10, W, H, 40, out);
        expect(out.on).toBe(false);
    });

    it('hides a point off screen by more than the margin, keeps one just past the edge', () => {
        const out = { x: 0, y: 0, on: false };
        // At depth 10 with a 60 degree vertical field, the half height is 10 tan 30 = 5.77 world units = 200 px.
        projectAnchor(viewProjection(), 0, 5.77 * 1.05, 0, W, H, 40, out);
        expect(out.y).toBeLessThan(0);
        expect(out.on).toBe(true);
        projectAnchor(viewProjection(), 0, 5.77 * 1.5, 0, W, H, 40, out);
        expect(out.on).toBe(false);
        projectAnchor(viewProjection(), -40, 0, 0, W, H, 40, out);
        expect(out.on).toBe(false);
    });

    it('hides a point beyond the far plane', () => {
        const out = { x: 0, y: 0, on: true };
        projectAnchor(viewProjection(), 0, 0, -200, W, H, 40, out);
        expect(out.on).toBe(false);
    });
});

describe('slideOffset', () => {
    it('slides a push toward its new value quickly, frame-rate independent, and lands exactly', () => {
        const a = slideOffset(0, 40, 1 / 60);
        expect(a).toBeGreaterThan(0);
        expect(a).toBeLessThan(40);
        // Two half frames go as far as one whole one.
        expect(slideOffset(slideOffset(0, 40, 1 / 120), 40, 1 / 120)).toBeCloseTo(a, 6);
        let v = 0;
        for (let i = 0; i < 12; i++) v = slideOffset(v, 40, 1 / 60);
        expect(v).toBe(40);
        expect(slideOffset(39.8, 40, 1 / 60)).toBe(40);
    });
    it('jumps at once with reduced motion', () => {
        expect(slideOffset(0, 40, 1 / 60, true)).toBe(40);
    });
});

describe('tabBox', () => {
    it('is the tab as measured against its anchor, carried to where the anchor is now', () => {
        expect(tabBox(100, 50, { left: -20, top: -17, right: 20, bottom: -3 })).toEqual({ left: 80, top: 33, right: 120, bottom: 47 });
    });
});
