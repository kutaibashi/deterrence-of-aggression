// The front line of a control snapshot: where the liberated area's border runs against regime ground.
import { inGeometry } from './control.mjs';

const KM_PER_DEG_LAT = 110.57;
const kmPerDegLon = (lat) => 111.32 * Math.cos((lat * Math.PI) / 180);

/** Twice the signed area of a closed ring (positive when counter-clockwise). */
function signedArea2(ring) {
    let s = 0;
    for (let k = 0; k < ring.length - 1; k++) s += ring[k][0] * ring[k + 1][1] - ring[k + 1][0] * ring[k][1];
    return s;
}

/**
 * Segments of the liberated area's border that face regime ground, joined into polylines.
 * A segment is front when its midpoint, pushed `toleranceKm` outward (away from the liberated side) along the
 * segment's normal, falls inside the regime area. Where every segment of a ring is front, the polyline is the closed ring.
 * @param liberated MultiPolygon (polygon-clipping format, lon/lat) or null
 * @param regime MultiPolygon or null
 * @returns {number[][][]} polylines of [lon, lat]
 */
export function frontLine(liberated, regime, toleranceKm = 1.5) {
    if (!liberated?.length || !regime?.length) return [];
    const regimeGeom = { type: 'MultiPolygon', coordinates: regime };
    const lines = [];
    for (const poly of liberated) {
        poly.forEach((ring, ringIndex) => {
            const n = ring.length - 1; // segments; the ring repeats its first point last
            if (n < 2) return;
            // The ring's own inside is on the left of travel for a counter-clockwise ring. Outside the liberated area is
            // the ring's outside for the outer ring and the ring's inside for a hole.
            const insideLeft = signedArea2(ring) > 0;
            const outwardLeft = ringIndex === 0 ? !insideLeft : insideLeft;
            const front = [];
            for (let k = 0; k < n; k++) {
                const [x1, y1] = ring[k];
                const [x2, y2] = ring[k + 1];
                const midLat = (y1 + y2) / 2;
                const kx = kmPerDegLon(midLat);
                const dx = (x2 - x1) * kx;
                const dy = (y2 - y1) * KM_PER_DEG_LAT;
                const len = Math.hypot(dx, dy);
                if (!len) {
                    front.push(false);
                    continue;
                }
                // Left normal of the direction of travel, in km; flipped when outward is on the right.
                const s = outwardLeft ? 1 : -1;
                const nx = (-dy / len) * s;
                const ny = (dx / len) * s;
                const px = (x1 + x2) / 2 + (nx * toleranceKm) / kx;
                const py = midLat + (ny * toleranceKm) / KM_PER_DEG_LAT;
                front.push(inGeometry(px, py, regimeGeom));
            }
            if (front.every(Boolean)) {
                lines.push(ring.map((p) => [...p]));
                return;
            }
            if (!front.some(Boolean)) return;
            // Start just after a non-front segment, so a run that wraps past the ring's start stays in one piece.
            const start = front.indexOf(false) + 1;
            let run = null;
            for (let i = 0; i < n; i++) {
                const k = (start + i) % n;
                if (front[k]) {
                    if (!run) run = [[...ring[k]]];
                    run.push([...ring[k + 1]]);
                } else if (run) {
                    lines.push(run);
                    run = null;
                }
            }
            if (run) lines.push(run);
        });
    }
    return lines;
}
