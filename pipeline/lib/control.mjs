// Control areas from control points: apply authored flips, then Voronoi cells clipped to the country and dissolved per actor.
import { Delaunay } from 'd3-delaunay';
import polygonClipping from 'polygon-clipping';

export const ACTORS = ['liberated', 'regime', 'sdf', 'isis', 'sfa', 'idf'];

/** Approximate ground distance in km (equirectangular; fine at Syria's scale). */
export function distanceKm(a, b) {
    const dx = (a.lon - b.lon) * 111.32 * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
    const dy = (a.lat - b.lat) * 110.57;
    return Math.hypot(dx, dy);
}

function inRing(lon, lat, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
}

/** Planar point-in-polygon for a GeoJSON Polygon or MultiPolygon geometry (holes respected). */
export function inGeometry(lon, lat, geometry) {
    const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    return polys.some((rings) => inRing(lon, lat, rings[0]) && !rings.slice(1).some((h) => inRing(lon, lat, h)));
}

/**
 * Applies flips in order and returns new points (input untouched).
 * Flip kinds:
 *  - { lat, lon, actor, radiusKm?, from? }  points within radiusKm (default 3), optionally only those of actor `from`, take the actor;
 *    if no point lies within 3 km, the point is added
 *  - { region: GeoJSON geometry, actor, from? }  points inside the region (optionally only those of actor `from`) take the actor
 *  - { all: fromActor, actor }  every point of fromActor takes the actor
 *  - { enclave: fromActor, of: aroundActor, actor, min?, k?, region? }  every point of fromActor (inside region, if given)
 *    with at least `min` (default 4) points of aroundActor among its k (default 8) nearest neighbours takes the actor;
 *    decided on the state before this flip, in one pass, so pockets do not spread
 *  - { stamp: GeoJSON geometry, lat, lon, actor, from? }  a place's whole subdistrict changes hands: points inside it held by
 *    `from` (default: the holder of the point nearest the place) take the actor, and an anchor point carrying the stamp is
 *    added. controlAreas paints the stamp exactly, in the anchor's actor, so later flips that move the anchor move the stamp.
 *    With `quorum` (0–1), the stamp applies only if that share of the towns inside the subdistrict already hold the actor
 *    (a subdistrict falls when most of its towns have, not when one village on its edge does).
 *    With `paint: true` (ground traced off a map) no point changes hands and the anchor claims no Voronoi cell: the stamp
 *    paints its own area and nothing else.
 */
export function applyFlips(points, flips = []) {
    const out = points.map((p) => ({ ...p }));
    for (const f of flips) {
        if (f.all) {
            for (const p of out) if (p.actor === f.all) p.actor = f.actor;
        } else if (f.enclave) {
            const k = f.k ?? 8;
            const min = f.min ?? 4;
            const pocket = out.filter((p) => p.actor === f.enclave && (!f.region || inGeometry(p.lon, p.lat, f.region)))
                .filter((p) => {
                    const near = out.filter((q) => q !== p).sort((a, b) => distanceKm(p, a) - distanceKm(p, b)).slice(0, k);
                    return near.filter((q) => q.actor === f.of).length >= min;
                });
            for (const p of pocket) p.actor = f.actor;
        } else if (f.stamp) {
            if (f.quorum) {
                const towns = out.filter((p) => !p.stamp && inGeometry(p.lon, p.lat, f.stamp));
                if (!towns.length || towns.filter((p) => p.actor === f.actor).length / towns.length < f.quorum) continue;
            }
            if (!f.paint) {
                const holder = f.from ?? out.reduce((best, p) => (distanceKm(p, f) < distanceKm(best, f) ? p : best), out[0])?.actor;
                for (const p of out) if (p.actor === holder && inGeometry(p.lon, p.lat, f.stamp)) p.actor = f.actor;
            }
            out.push({ lat: f.lat, lon: f.lon, actor: f.actor, name: f.name ?? '', stamp: f.stamp, ...(f.paint ? { paint: true } : {}) });
        } else if (f.region) {
            for (const p of out) {
                if ((!f.from || p.actor === f.from) && inGeometry(p.lon, p.lat, f.region)) p.actor = f.actor;
            }
        } else {
            const r = f.radiusKm ?? 3;
            let hit = false;
            for (const p of out) {
                const d = distanceKm(p, f);
                if (d <= r && (!f.from || p.actor === f.from)) p.actor = f.actor;
                if (d <= 3) hit = true;
            }
            if (!hit) out.push({ lat: f.lat, lon: f.lon, actor: f.actor, name: f.name ?? '' });
        }
    }
    return out;
}

/** Rounds a MultiPolygon to a 1e-5° grid (about 1 m) and drops repeated points and collapsed rings: polygon-clipping
 *  fails on edges that nearly coincide (a simplified subdistrict against the simplified outline), not on shared ones. */
export function snap(mp) {
    const out = [];
    for (const poly of mp ?? []) {
        const rings = [];
        for (const ring of poly) {
            const r = [];
            for (const [x, y] of ring) {
                const q = [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5];
                const prev = r[r.length - 1];
                if (!prev || prev[0] !== q[0] || prev[1] !== q[1]) r.push(q);
            }
            if (r.length >= 4) rings.push(r);
            else if (rings.length === 0) break;
        }
        if (rings.length) out.push(rings);
    }
    return out;
}

const adm0Coords = (adm0) => {
    const g = adm0.type === 'Feature' ? adm0.geometry : adm0.type === 'FeatureCollection' ? adm0.features[0].geometry : adm0;
    return g.coordinates;
};

/**
 * @returns {Record<string, import('polygon-clipping').MultiPolygon|null>} one MultiPolygon (lon/lat) per actor, null when absent
 */
export function controlAreas(points, adm0, flips) {
    const all = applyFlips(points, flips).filter((p) => ACTORS.includes(p.actor));
    const pts = all.filter((p) => !p.paint);
    const country = adm0Coords(adm0);
    const lons = pts.map((p) => p.lon);
    const lats = pts.map((p) => p.lat);
    const bounds = [Math.min(...lons) - 3, Math.min(...lats) - 3, Math.max(...lons) + 3, Math.max(...lats) + 3];
    const voronoi = Delaunay.from(pts, (p) => p.lon, (p) => p.lat).voronoi(bounds);

    const cells = Object.fromEntries(ACTORS.map((a) => [a, []]));
    pts.forEach((p, i) => {
        const cell = voronoi.cellPolygon(i);
        if (cell) cells[p.actor].push([cell]);
    });

    const result = {};
    for (const actor of ACTORS) {
        if (cells[actor].length === 0) {
            result[actor] = null;
            continue;
        }
        const merged = polygonClipping.union(...cells[actor]);
        const clipped = snap(polygonClipping.intersection(merged, country));
        result[actor] = clipped.length ? clipped : null;
    }
    // Stamps, oldest first: each paints its subdistrict in its anchor's current actor, over the Voronoi cells.
    for (const p of all) {
        if (!p.stamp) continue;
        const shape = snap(polygonClipping.intersection(snap(p.stamp.type === 'Polygon' ? [p.stamp.coordinates] : p.stamp.coordinates), country));
        if (!shape.length) continue;
        for (const actor of ACTORS) {
            if (!result[actor]) continue;
            const rest = snap(polygonClipping.difference(result[actor], shape));
            result[actor] = rest.length ? rest : null;
        }
        const own = result[p.actor] ? snap(polygonClipping.union(result[p.actor], shape)) : shape;
        result[p.actor] = own.length ? own : null;
    }
    return result;
}

const ringArea = (ring) => {
    let s = 0;
    for (let k = 0; k < ring.length - 1; k++) s += ring[k][0] * ring[k + 1][1] - ring[k + 1][0] * ring[k][1];
    return Math.abs(s / 2);
};

/** Polygons under this size (deg², about 0.25 km²) are slivers left by two snapshots' rounding, not ground. */
const SLIVER = 2e-5;

/**
 * The ground `actor` holds in `cur` and did not hold in `prev` (MultiPolygon, slivers dropped), or null.
 * `prev` null (the first snapshot) has no gain: the opening map is the baseline, not a capture.
 */
export function gainedArea(prev, cur, actor) {
    if (!prev || !cur?.[actor]) return null;
    const diff = snap(prev[actor] ? polygonClipping.difference(cur[actor], prev[actor]) : cur[actor]).filter((poly) => ringArea(poly[0]) >= SLIVER);
    return diff.length ? diff : null;
}

/** Ground area of a polygon-clipping MultiPolygon in square degrees of latitude, each longitude scaled by cos(lat). */
function groundArea(multi) {
    let total = 0;
    for (const poly of multi ?? []) {
        poly.forEach((ring, i) => {
            let a = 0;
            for (let k = 0; k + 1 < ring.length; k++) {
                const [x1, y1] = ring[k];
                const [x2, y2] = ring[k + 1];
                a += x1 * Math.cos((y1 * Math.PI) / 180) * y2 - x2 * Math.cos((y2 * Math.PI) / 180) * y1;
            }
            total += (i === 0 ? 1 : -1) * Math.abs(a / 2);
        });
    }
    return total;
}

/** Percentage (one decimal) of all the ground in `areas` that `actor` holds. */
export function shareOf(areas, actor) {
    const all = Object.values(areas).reduce((n, m) => n + groundArea(m), 0);
    if (!all) return 0;
    return Math.round((groundArea(areas[actor]) / all) * 1000) / 10;
}
