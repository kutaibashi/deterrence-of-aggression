import { describe, expect, it } from 'vitest';
import { footprintCorners, placeLabels, screenBox, type Box } from './labels';

const box = (left: number, top: number, w: number, h: number): Box => ({ left, top, right: left + w, bottom: top + h });
const overlaps = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const moved = (b: Box, dx: number, dy: number): Box => ({ left: b.left + dx, right: b.right + dx, top: b.top + dy, bottom: b.bottom + dy });

describe('placeLabels', () => {
    it('leaves a label that touches nothing where it is', () => {
        const [p] = placeLabels([{ box: box(0, 0, 60, 20), rank: 1, push: 1 }], [{ box: box(200, 200, 30, 30) }]);
        expect(p).toEqual({ visible: true, dx: 0, dy: 0 });
    });

    it('pushes a label off a model in its own direction (a base tab down, a city tab up), never onto it', () => {
        const model = box(0, 15, 60, 20);
        const down = box(10, 10, 40, 16);
        const [p] = placeLabels([{ box: down, rank: 10, push: 1 }], [{ box: model }]);
        expect(p.visible).toBe(true);
        expect(p.dy).toBeGreaterThan(0);
        expect(overlaps(moved(down, p.dx, p.dy), model)).toBe(false);
        const up = box(10, 30, 40, 16);
        const [q] = placeLabels([{ box: up, rank: 1, push: -1 }], [{ box: model }]);
        expect(q.visible).toBe(true);
        expect(q.dy).toBeLessThan(0);
        expect(overlaps(moved(up, q.dx, q.dy), model)).toBe(false);
    });

    it('places by rank: the city tab keeps its place, the base tab under it moves or hides', () => {
        const city = box(0, 0, 60, 20);
        const base = box(10, 5, 60, 20);
        const out = placeLabels(
            [
                { box: base, rank: 10, push: 1 },
                { box: city, rank: 1, push: -1 },
            ],
            [],
        );
        expect(out[1]).toEqual({ visible: true, dx: 0, dy: 0 });
        if (out[0].visible) expect(overlaps(moved(base, out[0].dx, out[0].dy), city)).toBe(false);
    });

    it('hides a label with nowhere clear to go within reach', () => {
        const wall = box(-500, -500, 1000, 1000);
        const [p] = placeLabels([{ box: box(0, 0, 40, 16), rank: 1, push: 1 }], [{ box: wall }]);
        expect(p.visible).toBe(false);
    });

    it('a base tab ignores its own pad (it hangs from it) but not its own guard', () => {
        const tab = box(0, 20, 60, 16);
        const pad = box(-10, 0, 80, 24);
        const free = placeLabels([{ box: tab, rank: 10, push: 1, owner: 'a' }], [{ box: pad, owner: 'a', host: true }]);
        expect(free[0]).toEqual({ visible: true, dx: 0, dy: 0 });
        const guard = box(20, 28, 14, 14);
        const [p] = placeLabels([{ box: tab, rank: 10, push: 1, owner: 'a' }], [{ box: pad, owner: 'a', host: true }, { box: guard, owner: 'a' }]);
        expect(p.visible).toBe(true);
        expect(overlaps(moved(tab, p.dx, p.dy), guard)).toBe(false);
    });

    it('never pushes far: each move stays within the reach', () => {
        const model = box(0, 0, 60, 60);
        const [p] = placeLabels([{ box: box(10, 10, 40, 16), rank: 1, push: 1 }], [{ box: model }], { reach: 30 });
        expect(p.visible).toBe(false);
        const [q] = placeLabels([{ box: box(10, 10, 40, 16), rank: 1, push: 1 }], [{ box: model }], { reach: 80 });
        expect(q.visible).toBe(true);
        expect(Math.hypot(q.dx, q.dy)).toBeLessThanOrEqual(80);
    });
});

describe('placeLabels with the last placement (stable while the camera moves)', () => {
    const model = (left: number) => box(left, 15, 60, 20);
    const tab = box(10, 10, 40, 16);

    it('gives the same answer for the same screen', () => {
        const first = placeLabels([{ box: tab, rank: 10, push: 1 }], [{ box: model(0) }]);
        const again = placeLabels([{ box: tab, rank: 10, push: 1, last: first[0] }], [{ box: model(0) }]);
        expect(again).toEqual(first);
    });

    it('keeps a push that still clears, even when a cheaper one has opened up (no hopping from frame to frame)', () => {
        // Pushed sideways off a model; the model then slides a little so a smaller push would do.
        const last = { visible: true, dx: -24, dy: 0 };
        const box0 = box(0, 0, 40, 16);
        const m = box(30, -4, 20, 24);
        const fresh = placeLabels([{ box: box0, rank: 10, push: 1 }], [{ box: m }]);
        expect(fresh[0]).not.toEqual(last);
        const [p] = placeLabels([{ box: box0, rank: 10, push: 1, last }], [{ box: m }]);
        expect(p).toEqual(last);
    });

    it('a push that no longer clears moves to the nearest clear place, not the cheapest one far away', () => {
        // Pushed well left; the model widens a little to the left, so the old push now just touches it. The cheapest
        // fresh move is down; the nearest is a little further left.
        const box0 = box(0, 0, 40, 16);
        const last = { visible: true, dx: -36, dy: 0 };
        const m = box(-1, 4, 60, 30);
        const fresh = placeLabels([{ box: box0, rank: 10, push: 1 }], [{ box: m }], { reach: 60 });
        const [p] = placeLabels([{ box: box0, rank: 10, push: 1, last }], [{ box: m }], { reach: 60 });
        expect(p.visible).toBe(true);
        expect(overlaps(moved(box0, p.dx, p.dy), m)).toBe(false);
        expect(Math.hypot(p.dx - last.dx, p.dy - last.dy)).toBeLessThan(Math.hypot(fresh[0].dx - last.dx, fresh[0].dy - last.dy));
        expect(Math.hypot(p.dx - last.dx, p.dy - last.dy)).toBeLessThanOrEqual(8);
    });

    it('drops a push once the label is clearly free where it stands', () => {
        const last = { visible: true, dx: 0, dy: 24 };
        const [p] = placeLabels([{ box: tab, rank: 10, push: 1, last }], [{ box: box(300, 300, 20, 20) }]);
        expect(p).toEqual({ visible: true, dx: 0, dy: 0 });
    });

    it('a push that no longer clears is replaced by a fresh one', () => {
        const last = { visible: true, dx: 0, dy: 8 };
        const [p] = placeLabels([{ box: tab, rank: 10, push: 1, last }], [{ box: model(0) }]);
        expect(p.visible).toBe(true);
        expect(overlaps(moved(tab, p.dx, p.dy), model(0))).toBe(false);
    });

    it('a hidden label comes back only when it clears by a margin, and a shown one stays while it just clears', () => {
        // A city tab directly above, leaving a 3 px gap: enough to stay (2 px), not enough to come back.
        const city = box(0, -10, 40, 17);
        const labels = (last: { visible: boolean; dx: number; dy: number }) => [
            { box: city, rank: 1, push: -1 as const },
            { box: tab, rank: 10, push: 1 as const, last },
        ];
        const stay = placeLabels(labels({ visible: true, dx: 0, dy: 0 }), [], { reach: 0 });
        expect(stay[1]).toEqual({ visible: true, dx: 0, dy: 0 });
        const back = placeLabels(labels({ visible: false, dx: 0, dy: 0 }), [], { reach: 0 });
        expect(back[1].visible).toBe(false);
        const clear = placeLabels([{ box: box(0, -40, 40, 17), rank: 1, push: -1 }, { box: tab, rank: 10, push: 1, last: { visible: false, dx: 0, dy: 0 } }], [], { reach: 0 });
        expect(clear[1].visible).toBe(true);
    });
});

describe('screenBox and footprintCorners', () => {
    it('screenBox is the bounds of the points', () => {
        expect(
            screenBox([
                [3, 4],
                [-1, 9],
                [5, 2],
            ]),
        ).toEqual({ left: -1, top: 2, right: 5, bottom: 9 });
    });
    it('footprintCorners are the eight corners of a turned box standing on the ground', () => {
        const c = footprintCorners(10, 20, Math.PI / 2, { minX: -1, maxX: 1, minZ: -2, maxZ: 2 }, 5, 0.5);
        expect(c).toHaveLength(8);
        const xs = c.map((p) => p[0]);
        const zs = c.map((p) => p[2]);
        const ys = c.map((p) => p[1]);
        // Turned a quarter, the box's 4-long side runs along world x.
        expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(4, 6);
        expect(Math.max(...zs) - Math.min(...zs)).toBeCloseTo(2, 6);
        expect(Math.min(...ys)).toBe(5);
        expect(Math.max(...ys)).toBe(5.5);
    });
});
