// Basemap geometry in lon/lat: outline, governorate borders, Euphrates, M4/M5, neighbouring countries and the labels.
// build-basemap.mjs projects it to the first board; export-diorama.mjs writes it in lon/lat for the 3D page.
import polygonClipping from 'polygon-clipping';
import { inGeometry } from './control.mjs';
import { simplifyGeometry, OUTLINE_TOLERANCE } from './simplify.mjs';

/** The diorama's ground: the terrain heightmap and the neighbours both cover this box (degrees). */
export const DIORAMA_BBOX = { west: 34, south: 31, east: 43, north: 38 };

// Names only for the countries a visitor needs to orient by, and the sea; placed by hand inside each one on the board.
export const NEIGHBOUR_LABELS = [
    { nameAr: 'تركيا', lon: 38.9, lat: 37.2 },
    { nameAr: 'العراق', lon: 42.15, lat: 34.2 },
    { nameAr: 'الأردن', lon: 37.8, lat: 32.45 },
    { nameAr: 'لبنان', lon: 35.9, lat: 33.95 },
];
export const SEA_LABEL = { lines: ['البحر', 'المتوسط'], lon: 35.36, lat: 35.32 };

// Highways as polylines through their towns (lon, lat).
const M5 = [[37.13, 36.2], [36.98, 36.05], [36.8, 35.86], [36.68, 35.64], [36.64, 35.44], [36.69, 35.38], [36.75, 35.13], [36.72, 34.93], [36.71, 34.73], [36.73, 34.02], [36.6, 33.74], [36.29, 33.51], [36.24, 33.36], [36.18, 33.07], [36.15, 32.65], [36.21, 32.55]];
const M4 = [[35.79, 35.52], [36.32, 35.81], [36.61, 35.81], [36.8, 35.86], [37.13, 36.2], [37.52, 36.37], [37.95, 36.53], [38.86, 36.38], [40.37, 36.65], [41.22, 37.05]];
export const HIGHWAYS = [
    { id: 'M5', line: M5 },
    { id: 'M4', line: M4 },
];

export const asMulti = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

/** The simplified country outline (MultiPolygon); the same outline clips the control areas. */
export const outlineOf = (adm0) => asMulti(simplifyGeometry(adm0.features[0].geometry, OUTLINE_TOLERANCE));

/** Every governorate (ADM1) as a simplified MultiPolygon; shared edges overlap, which is fine for a hairline. */
export const governoratesOf = (adm1) => adm1.features.map((f) => asMulti(simplifyGeometry(f.geometry, OUTLINE_TOLERANCE)));

/** Euphrates: Natural Earth centreline, split where it leaves the country, inside runs kept (MultiLineString). */
export function euphratesOf(rivers, adm0) {
    return rivers.features
        .filter((f) => /Euphrates|Furat/i.test(`${f.properties.name ?? ''} ${f.properties.name_en ?? ''}`))
        .flatMap((f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates))
        .flatMap((line) => {
            const runs = [[]];
            for (const pt of line) {
                if (inGeometry(pt[0], pt[1], adm0.features[0].geometry)) runs.at(-1).push(pt);
                else if (runs.at(-1).length) runs.push([]);
            }
            return runs;
        })
        .filter((line) => line.length > 1);
}

/** Neighbouring countries (Natural Earth), each clipped to the lon/lat box `view` [west, south, east, north]; empty ones dropped. */
export function neighboursOf(countries, [west, south, east, north]) {
    const box = [[[west, south], [east, south], [east, north], [west, north], [west, south]]];
    return countries.features
        .filter((f) => f.properties.ADM0_A3 !== 'SYR')
        .map((f) => polygonClipping.intersection(asMulti(simplifyGeometry(f.geometry, OUTLINE_TOLERANCE * 2)), [box]))
        .filter((m) => m.length);
}
