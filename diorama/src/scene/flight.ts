// A Shaheen's flight profile along its strike arrow: it lifts off the ground at the arrow's start, climbs, cruises,
// then dives into the target on the ground (owner, 2026-12-03: "the drones must start from the ground then hit the
// target on the ground").

/** Cruise height above the terrain, in world units. */
export const DRONE_ALT = 1.5;
/** Share of the flight spent climbing, and spent diving. */
const CLIMB = 0.15;
export const DIVE = 0.15;

/** Height above the ground at flight progress k (0 = take-off, 1 = impact). */
export function droneLift(k: number): number {
    if (k <= 0 || k >= 1) return 0;
    if (k < CLIMB) {
        const u = k / CLIMB;
        return DRONE_ALT * u * u * (3 - 2 * u); // smooth take-off and level-off
    }
    if (k > 1 - DIVE) {
        const u = (k - (1 - DIVE)) / DIVE;
        return DRONE_ALT * (1 - u * u); // tips over, then steepens into the target
    }
    return DRONE_ALT;
}
