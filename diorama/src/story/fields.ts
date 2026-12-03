// Optional, sourced fields on a captured place that the pipeline adds (spec 6.1 item 2: the regime's collapse).
// They are read only through these helpers, so a rename in the data is a one-line change here; a missing or
// malformed field means the feature is off for that place.

import type { GeoPlace, LonLat } from '../data/types';

/** Where the regime pulled back to from this place (`retreatTo: [lon, lat]` in the data), or null. */
export function retreatTarget(p: GeoPlace): LonLat | null {
    const v = (p as { retreatTo?: unknown }).retreatTo;
    if (!Array.isArray(v) || v.length !== 2 || !v.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
    return [v[0], v[1]];
}

/** Whether the data says the regime left equipment behind at this place (`abandoned: true`). */
export function leftEquipment(p: GeoPlace): boolean {
    return (p as { abandoned?: unknown }).abandoned === true;
}
