// Which captures paint their whole subdistrict (a "stamp" flip), decided once over all days.
import { inGeometry } from './control.mjs';

/** Subdistricts larger than this stay with radius flips: one town does not stand for a whole stretch of desert. */
export const MAX_STAMP_KM2 = 1000;

/** Approximate area of a lon/lat Polygon or MultiPolygon in km² (equirectangular per ring; fine at Syria's scale). */
export function areaKm2(geometry) {
    const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    let total = 0;
    for (const rings of polys) {
        rings.forEach((ring, i) => {
            let s = 0;
            for (let k = 0; k < ring.length - 1; k++) s += ring[k][0] * ring[k + 1][1] - ring[k + 1][0] * ring[k][1];
            const kx = 111.32 * Math.cos((ring[0][1] * Math.PI) / 180);
            total += (i === 0 ? 1 : -1) * Math.abs(s / 2) * kx * 110.57;
        });
    }
    return total;
}

/**
 * @param days authored days (steps with places: nameAr, lon, lat, actor, capture?, scope?)
 * @param subdistricts [{ name, geometry }]
 * @returns Map<"stepId|nameAr", subdistrict> for the captures that stamp: in each subdistrict, its last capture,
 *   when that capture is by the liberating forces and the subdistrict is at most MAX_STAMP_KM2. Earlier captures in it
 *   keep their radius flips, so a subdistrict still being fought over is not painted early (Jebel Saman holds Aleppo city).
 */
export function planStamps(days, subdistricts) {
    const last = new Map();
    for (const day of days) {
        for (const step of day.steps) {
            for (const p of step.places) {
                if (p.capture === false || p.scope === 'radius') continue;
                const sub = subdistricts.find((s) => inGeometry(p.lon, p.lat, s.geometry));
                if (sub) last.set(sub, { key: `${step.id}|${p.nameAr}`, actor: p.actor });
            }
        }
    }
    const plan = new Map();
    for (const [sub, { key, actor }] of last) {
        if (actor === 'liberated' && areaKm2(sub.geometry) <= MAX_STAMP_KM2) plan.set(key, sub);
    }
    return plan;
}
