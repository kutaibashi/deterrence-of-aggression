// Pure choice for the camera rig: what a change of step or framing (a resize) does to the camera.

/**
 * - A new step always flies to the step's framing (the next step brings the camera back after the visitor orbited).
 * - A resize (e.g. a phone's address bar showing or hiding) on a step with its own camera action does nothing: the
 *   step's target and distance do not depend on the screen size, and the visitor's orbit is kept.
 * - A resize on the whole-table view (no action: the memorial) re-frames it, only while the visitor has not moved the
 *   camera.
 */
export function rigFlight({ stepChanged, hasAction, visitorMoved }: { stepChanged: boolean; hasAction: boolean; visitorMoved: boolean }): 'fly' | 'reframe' | 'none' {
    if (stepChanged) return 'fly';
    if (hasAction || visitorMoved) return 'none';
    return 'reframe';
}

/**
 * The operations room as the opening shot must respect it (blender/build_room.py at 80 units a metre, floor at
 * y -76.7): the walls' half width and half depth, the table top, the walls' top, and the three pendant lamps' shades.
 * The ceiling and the pendants are baked into the atlases' light only, not modelled: the camera must never see them.
 */
export const ROOM = {
    halfX: 300,
    halfZ: 270,
    tableTop: -1.7,
    wallTop: -76.7 + 376,
    pendantY: 163,
    pendants: [
        [-54, 163, -5.4],
        [1.1, 163, -5.4],
        [56, 163, -5.4],
    ] as [number, number, number][],
};

/** How long the loading picture takes to fade into the live table, ms (the page's CSS uses the same). */
export const STILL_FADE_MS = 700;
/** Longest the opening waits on its pose, after the first frame, for the operations room to arrive, ms. */
export const ROOM_WAIT_MS = 5000;

/** How long the opening glide takes, ms. */
export const OPENING_MS = 3600;

/**
 * The opening shot plays on the page's first load only, and not when motion is reduced (the camera cuts) or a test
 * freezes the step clock (?t=).
 */
export function openingPlays({ reduced, freezeAt }: { reduced: boolean; freezeAt: number | null }): boolean {
    return !reduced && freezeAt == null;
}

/**
 * Where the opening shot starts: standing in the room at eye height, wide, looking down a little at the table so the
 * far walls, their boards and the clock are in the frame (never the ceiling). Desktop from the south, the step views'
 * side; phone (portrait) from the south-west, along the country's long axis as the phone's views are.
 */
export function openingPose(wide: boolean): { position: [number, number, number]; target: [number, number, number]; fov: number } {
    return wide ? { position: [36, 62, 232], target: [0, -4, -20], fov: 44 } : { position: [-120, 80, 150], target: [10, -4, -25], fov: 52 };
}
