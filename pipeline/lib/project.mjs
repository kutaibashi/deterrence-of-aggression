// Board projection and SVG path output. The board's viewBox is "0 0 1000 860".
import { geoMercator } from 'd3-geo';

export const VIEWBOX = '0 0 1000 860';

/** All coordinates of a GeoJSON object, flattened to [lon, lat] pairs. */
function allCoords(g) {
    if (g.type === 'FeatureCollection') return g.features.flatMap(allCoords);
    if (g.type === 'Feature') return allCoords(g.geometry);
    return g.coordinates.flat(g.type === 'MultiPolygon' ? 2 : g.type === 'Polygon' ? 1 : 0);
}

// Fits to a MultiPoint of the outline's vertices: d3 reads polygon winding spherically,
// and a counter-clockwise ring would mean "the whole globe minus the country".
export function makeProjection(adm0) {
    return geoMercator().fitExtent([[20, 20], [980, 840]], { type: 'MultiPoint', coordinates: allCoords(adm0) });
}

const r1 = (n) => Math.round(n * 10) / 10;

/** Projects a lon/lat pair to board [x, y], rounded to 0.1. */
export function projectPoint(projection, lon, lat) {
    const [x, y] = projection([lon, lat]);
    return [r1(x), r1(y)];
}

/** MultiPolygon (polygon-clipping format, lon/lat) → SVG path d. Empty string for null/empty. */
export function toPath(multi, projection) {
    if (!multi || multi.length === 0) return '';
    let d = '';
    for (const poly of multi) {
        for (const ring of poly) {
            ring.forEach(([lon, lat], i) => {
                const [x, y] = projectPoint(projection, lon, lat);
                d += `${i === 0 ? 'M' : 'L'}${x} ${y}`;
            });
            d += 'Z';
        }
    }
    return d;
}

/** LineString / MultiLineString coordinates (lon/lat) → open SVG path d. */
export function lineToPath(lines, projection) {
    let d = '';
    for (const line of lines) {
        line.forEach(([lon, lat], i) => {
            const [x, y] = projectPoint(projection, lon, lat);
            d += `${i === 0 ? 'M' : 'L'}${x} ${y}`;
        });
    }
    return d;
}
