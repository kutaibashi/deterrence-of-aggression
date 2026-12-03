// Pure parts of the name tabs' overlay (TabLayer.tsx): where a tab's world anchor lands on screen this frame, and the
// tab's screen box from its anchor. No DOM, no React.

import type { Box } from './labels';

/** Where an anchor landed: CSS px from the view's top-left, y down, and whether it is on screen (else hidden). */
export interface ScreenPoint {
    x: number;
    y: number;
    on: boolean;
}

/**
 * Projects the world point (x, y, z) with `m`, the camera's projection times its inverse world matrix (column major,
 * as three.js Matrix4.elements), into a `width` x `height` view. It is off (`on` false) behind the camera or past
 * the far plane, and when it lands more than `margin` px outside the view. Written into `out` (no allocation).
 */
export function projectAnchor(m: ArrayLike<number>, x: number, y: number, z: number, width: number, height: number, margin: number, out: ScreenPoint): ScreenPoint {
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cz = m[2] * x + m[6] * y + m[10] * z + m[14];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    // Clip w is the depth in front of the camera: zero or less is level with or behind it.
    if (cw <= 1e-6) {
        out.on = false;
        return out;
    }
    out.x = ((cx / cw + 1) / 2) * width;
    out.y = ((1 - cy / cw) / 2) * height;
    out.on = cz / cw <= 1 && out.x >= -margin && out.x <= width + margin && out.y >= -margin && out.y <= height + margin;
    return out;
}

/** How fast a drawn push closes on the declutter's new one: the gap shrinks by this factor per second. */
const SLIDE_RATE = 1e-10;

/**
 * One frame (`dt` seconds) of a tab's drawn push sliding to the declutter's latest (`target`, px): the declutter moves
 * pushes on a 4 px grid as the camera moves, and a slide of about a tenth of a second turns those steps into motion.
 * Lands exactly within half a pixel; jumps at once with reduced motion.
 */
export function slideOffset(current: number, target: number, dt: number, reduced = false): number {
    if (reduced) return target;
    const next = target + (current - target) * Math.pow(SLIDE_RATE, dt);
    return Math.abs(next - target) < 0.5 ? target : next;
}

/** The tab's box on screen: `rel` (its box measured against its anchor, unpushed) carried to the anchor at (x, y). */
export function tabBox(x: number, y: number, rel: Box): Box {
    return { left: x + rel.left, top: y + rel.top, right: x + rel.right, bottom: y + rel.bottom };
}
