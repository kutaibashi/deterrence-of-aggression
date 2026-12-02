/** Shortest arrow on the board, in viewBox units: below this the head hides the shaft. */
export const MIN_ARROW = 44;

const r1 = (v) => Math.round(v * 10) / 10;

/**
 * A gentle curve from `a` to `b` (projected board points), bowed to one side by 12% of its length.
 * An arrow shorter than MIN_ARROW is lengthened backwards: the head stays on its target, the tail moves
 * further along the line it came from (the start of an advance is approximate anyway).
 */
export function arrowD([x1, y1], [x2, y2]) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len > 0 && len < MIN_ARROW) {
        x1 = r1(x2 - ((x2 - x1) / len) * MIN_ARROW);
        y1 = r1(y2 - ((y2 - y1) / len) * MIN_ARROW);
    }
    const cx = r1((x1 + x2) / 2 - (y2 - y1) * 0.12);
    const cy = r1((y1 + y2) / 2 + (x2 - x1) * 0.12);
    return `M${x1} ${y1}Q${cx} ${cy} ${x2} ${y2}`;
}
