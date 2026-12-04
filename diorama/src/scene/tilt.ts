// The gentle tilt while zooming (owner, 4 Dec): as the visitor zooms in with the orbit controls, the camera's pitch
// flattens a few degrees toward the horizon, so zooming feels like leaning over the table; zooming out takes it back.
// Pure: the lean for a distance, its easing, and the clamp to the orbit's polar limits. CameraRig applies it.

/** The most the pitch leans, degrees, at the nearest the controls allow. */
export const TILT_MAX_DEG = 6;

const smooth = (k: number) => k * k * (3 - 2 * k);

/**
 * The lean (degrees) at `distance`, for a visitor who started zooming from `from` (the farthest they have been since
 * the story last framed the camera): none there, TILT_MAX_DEG at `nearest`, eased in between.
 */
export function zoomTilt(distance: number, from: number, nearest: number): number {
    if (from - nearest <= 1e-6) return 0;
    const k = Math.min(Math.max((from - distance) / (from - nearest), 0), 1);
    return TILT_MAX_DEG * smooth(k);
}

/** One frame (`dt` s) of the drawn lean closing on the wanted one: a gentle exponential follow, no overshoot. */
export function easeToward(current: number, target: number, dt: number, rate = 5): number {
    return current + (target - current) * (1 - Math.exp(-rate * dt));
}

/** The polar angle (radians from straight down) with `lean` added, kept inside [min, max]. */
export function tiltedPolar(polar: number, lean: number, min: number, max: number): number {
    return Math.min(Math.max(polar + lean, min), max);
}
