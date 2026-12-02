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
 *  - { lat, lon, actor, radiusKm? }  points within radiusKm (default 3) take the actor; if none within 3 km, the point is added
 *  - { region: GeoJSON geometry, actor, from? }  points inside the region (optionally only those of actor `from`) take the actor
 *  - { all: fromActor, actor }  every point of fromActor takes the actor
 */
export function applyFlips(points, flips = []) {
    const out = points.map((p) => ({ ...p }));
    for (const f of flips) {
        if (f.all) {
            for (const p of out) if (p.actor === f.all) p.actor = f.actor;
        } else if (f.region) {
            for (const p of out) {
                if ((!f.from || p.actor === f.from) && inGeometry(p.lon, p.lat, f.region)) p.actor = f.actor;
            }
        } else {
            const r = f.radiusKm ?? 3;
            let hit = false;
            for (const p of out) {
                const d = distanceKm(p, f);
                if (d <= r) p.actor = f.actor;
                if (d <= 3) hit = true;
            }
            if (!hit) out.push({ lat: f.lat, lon: f.lon, actor: f.actor, name: f.name ?? '' });
        }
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
    const pts = applyFlips(points, flips).filter((p) => ACTORS.includes(p.actor));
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
        const clipped = polygonClipping.intersection(merged, country);
        result[actor] = clipped.length ? clipped : null;
    }
    return result;
}
