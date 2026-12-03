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
