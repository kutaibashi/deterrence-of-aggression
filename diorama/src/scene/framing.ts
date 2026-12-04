// Camera framing: the nearest distance along a view direction at which every given point is inside the frame.

export type Vec3 = [number, number, number];

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => {
    const l = Math.hypot(...a);
    return [a[0] / l, a[1] / l, a[2] / l];
};

/** Largest |NDC| over the points for a camera at target + dir * distance looking at target (y up). */
export function maxNdc(points: Vec3[], target: Vec3, dir: Vec3, distance: number, fovDeg: number, aspect: number): number {
    const back = norm(dir); // camera +z
    const eye: Vec3 = [target[0] + back[0] * distance, target[1] + back[1] * distance, target[2] + back[2] * distance];
    const right = norm(cross([0, 1, 0], back));
    const up = cross(back, right);
    const t = Math.tan((fovDeg * Math.PI) / 360);
    let worst = 0;
    for (const p of points) {
        const v = sub(p, eye);
        const depth = -dot(v, back);
        if (depth <= 0) return Infinity;
        worst = Math.max(worst, Math.abs(dot(v, right) / (depth * t * aspect)), Math.abs(dot(v, up) / (depth * t)));
    }
    return worst;
}

/** Smallest distance at which every point sits within `margin` of the frame (NDC units, 1 = edge). */
export function fitDistance(points: Vec3[], target: Vec3, dir: Vec3, fovDeg: number, aspect: number, margin = 0.94): number {
    let lo = 1;
    let hi = 5000;
    for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2;
        if (maxNdc(points, target, dir, mid, fovDeg, aspect) <= margin) hi = mid;
        else lo = mid;
    }
    return hi;
}

/** Each point's NDC (x right, y up) for a camera at target + dir * distance looking at target; [Infinity, Infinity] behind it. */
export function projectNdc(points: Vec3[], target: Vec3, dir: Vec3, distance: number, fovDeg: number, aspect: number): [number, number][] {
    const back = norm(dir);
    const eye: Vec3 = [target[0] + back[0] * distance, target[1] + back[1] * distance, target[2] + back[2] * distance];
    const right = norm(cross([0, 1, 0], back));
    const up = cross(back, right);
    const t = Math.tan((fovDeg * Math.PI) / 360);
    return points.map((p) => {
        const v = sub(p, eye);
        const depth = -dot(v, back);
        if (depth <= 0) return [Infinity, Infinity];
        return [dot(v, right) / (depth * t * aspect), dot(v, up) / (depth * t)];
    });
}

/** A rectangle of the screen in NDC (x right, y up; -1..1). */
export interface ScreenBox {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
}

/** Where the HUD leaves the table visible on a wide screen (ui.css: 20 x 24 px page padding, the right-hand column). */
const HUD = { padX: 24, padY: 20, column: 380, columnShare: 0.3, gap: 16, cardHeight: 430, bar: 92 };

/**
 * The part of a wide screen the whole-table view may fill, in NDC: inside the page padding and above the bottom bar
 * (legend, timeline), less the paper card at the top of the right-hand column (ui.css .hud__story: min(380px, 30vw)).
 */
export function hudBoxes(width: number, height: number): { frame: ScreenBox; avoid: ScreenBox[] } {
    const nx = (px: number) => (2 * px) / width - 1;
    const ny = (px: number) => 1 - (2 * px) / height;
    const column = Math.min(HUD.column, HUD.columnShare * width);
    return {
        frame: { minX: nx(HUD.padX), maxX: nx(width - HUD.padX), minY: ny(height - HUD.padY - HUD.bar - HUD.gap), maxY: ny(HUD.padY / 2) },
        avoid: [{ minX: nx(width - HUD.padX - column - HUD.gap), maxX: 1, minY: ny(HUD.padY + HUD.cardHeight + HUD.gap), maxY: 1 }],
    };
}

const clearOf = (ndc: [number, number][], frame: ScreenBox, avoid: ScreenBox[]) =>
    ndc.every(([x, y]) => x >= frame.minX && x <= frame.maxX && y >= frame.minY && y <= frame.maxY && !avoid.some((b) => x > b.minX && x < b.maxX && y > b.minY && y < b.maxY));

/**
 * Like fitView, but the points must land inside `frame` and off every `avoid` box (the HUD's panels), not inside a
 * symmetric margin: the camera comes as close as that allows (times `room`, >= 1, for breathing space), sliding its
 * look-at point on the ground (+-range).
 */
export function fitViewClear(points: Vec3[], centre: Vec3, dir: Vec3, fovDeg: number, aspect: number, frame: ScreenBox, avoid: ScreenBox[], room = 1, range = 30) {
    const fit = (target: Vec3) => {
        let lo = 1;
        let hi = 5000;
        if (!clearOf(projectNdc(points, target, dir, hi, fovDeg, aspect), frame, avoid)) return Infinity;
        for (let i = 0; i < 50; i++) {
            const mid = (lo + hi) / 2;
            if (clearOf(projectNdc(points, target, dir, mid, fovDeg, aspect), frame, avoid)) hi = mid;
            else lo = mid;
        }
        return hi;
    };
    const tried: { target: Vec3; distance: number }[] = [{ target: centre, distance: fit(centre) }];
    for (let dx = -range; dx <= range; dx += 2)
        for (let dz = -range; dz <= range; dz += 2) {
            const target: Vec3 = [centre[0] + dx, centre[1], centre[2] + dz];
            tried.push({ target, distance: fit(target) });
        }
    // Stand `room` times as far as the nearest view allows, and there pick the look-at point that leaves the points
    // most evenly placed in the frame (the spare room half to each side, not all to one).
    const distance = Math.min(...tried.map((t) => t.distance)) * room;
    let best = { target: centre, distance };
    let bestSlack = Infinity;
    for (const t of tried) {
        if (t.distance > distance) continue;
        const ndc = projectNdc(points, t.target, dir, distance, fovDeg, aspect);
        const xs = ndc.map((p) => p[0]);
        const ys = ndc.map((p) => p[1]);
        const slack = Math.abs(Math.min(...xs) - frame.minX - (frame.maxX - Math.max(...xs))) + Math.abs(Math.min(...ys) - frame.minY - (frame.maxY - Math.max(...ys)));
        if (slack < bestSlack) [best, bestSlack] = [{ target: t.target, distance }, slack];
    }
    return best;
}

/**
 * Like fitDistance, but also slides the look-at point on the ground plane (within +-range) to the place that lets the
 * camera come closest: perspective makes the far edge small, so the centre of the points' box is not the best aim.
 */
export function fitView(points: Vec3[], centre: Vec3, dir: Vec3, fovDeg: number, aspect: number, margin = 0.94, range = 30) {
    let best = { target: centre, distance: fitDistance(points, centre, dir, fovDeg, aspect, margin) };
    for (let dx = -range; dx <= range; dx += 2)
        for (let dz = -range; dz <= range; dz += 2) {
            const target: Vec3 = [centre[0] + dx, centre[1], centre[2] + dz];
            const distance = fitDistance(points, target, dir, fovDeg, aspect, margin);
            if (distance < best.distance) best = { target, distance };
        }
    return best;
}
