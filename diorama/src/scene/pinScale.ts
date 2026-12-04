// Size of the city pins (and of the base flags, flags.ts) by camera distance. Pure, so it is tested in node.

/** Camera distance at and beyond which pins are drawn full size, the smallest scale, and the scale's step. */
export const PIN_FULL_AT = 150;
const PIN_MIN_SCALE = 0.3;
const PIN_SCALE_STEP = 0.05;
/**
 * Pin size by camera distance: full size at the whole-table view, down to a third at the closest step views, so a
 * pin never towers over the miniatures. Pins do not cast into the baked shadow map (scaling them would re-bake it on
 * every flight and zoom); a pin stands in the relief, which grounds it. Quantised so the scale only changes in steps.
 */
export function pinScale(distance: number): number {
    const s = Math.min(Math.max(distance / PIN_FULL_AT, PIN_MIN_SCALE), 1);
    return Math.round(s / PIN_SCALE_STEP) * PIN_SCALE_STEP;
}

