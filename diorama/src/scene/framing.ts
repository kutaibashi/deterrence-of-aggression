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
