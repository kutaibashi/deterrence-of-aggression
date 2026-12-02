// Douglas–Peucker simplification of closed rings (planar, in the ring's own units).

/** Country and governorate outlines are simplified to this many degrees (about half a board pixel). */
export const OUTLINE_TOLERANCE = 0.004;

function segDist([px, py], [ax, ay], [bx, by]) {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function dp(pts, tol, first, last, keep) {
    let max = 0;
    let idx = -1;
    for (let i = first + 1; i < last; i++) {
        const d = segDist(pts[i], pts[first], pts[last]);
        if (d > max) {
            max = d;
            idx = i;
        }
    }
    if (max > tol) {
        keep[idx] = true;
        dp(pts, tol, first, idx, keep);
        dp(pts, tol, idx, last, keep);
    }
}

/** Simplifies a closed ring (first position repeated last). Keeps the ring closed. */
export function simplifyRing(ring, tol) {
    const n = ring.length;
    if (n <= 4) return ring.map((p) => [...p]);
    // Split at the point farthest from the start so the closed ring has two anchors.
    let far = 1;
    for (let i = 1; i < n - 1; i++) if (Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]) > Math.hypot(ring[far][0] - ring[0][0], ring[far][1] - ring[0][1])) far = i;
    const keep = new Array(n).fill(false);
    keep[0] = keep[far] = keep[n - 1] = true;
    dp(ring, tol, 0, far, keep);
    dp(ring, tol, far, n - 1, keep);
    const out = ring.filter((_, i) => keep[i]).map((p) => [...p]);
    return out.length >= 4 ? out : ring.map((p) => [...p]);
}

/** Simplifies every ring of a GeoJSON Polygon or MultiPolygon geometry. */
export function simplifyGeometry(geometry, tol) {
    const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    const out = polys.map((rings) => rings.map((r) => simplifyRing(r, tol)));
    return geometry.type === 'Polygon' ? { type: 'Polygon', coordinates: out[0] } : { type: 'MultiPolygon', coordinates: out };
}
