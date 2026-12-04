// The camera's stops on the big moments (owner, 4 Dec): during playback, at the steps where Aleppo, Hama, Daraa, Homs
// and Damascus fall, the camera eases to a close framing of the city, holds while the city's name stands in a calm
// caption and its people celebrate, then returns and playback goes on. Pure: which steps, whether a stop plays, and its timing and pose.
import type { GeoDay } from '../data/types';

/** The cities whose fall stops the camera (each a place of kind "city" in its step). */
export const STOP_CITIES = ['حلب', 'حماة', 'درعا', 'حمص', 'دمشق'];

/**
 * Fly in, hold, fly back (ms); the close framing's distance from the city (world units). The hold lasts through the
 * city's celebration (scene/celebrate.ts: from its switch cue at 3600 ms the flag goes up and the people come out).
 */
export const STOP = { flyMs: 1800, holdMs: 6000, backMs: 1600, distance: 17 };

export interface CameraStop {
    stepId: string;
    nameAr: string;
    lon: number;
    lat: number;
    /** The caption under the city's name: the step's label. */
    label: string;
}

/** The stops by flat step index: the step that celebrates each city, else its first step with it as a captured city. */
export function cameraStops(days: GeoDay[]): Map<number, CameraStop> {
    const out = new Map<number, CameraStop>();
    const seen = new Set<string>();
    // A step's `celebrate` (the announcement) is where its city's stop plays, wherever the city's ground flips.
    const announced = new Set(days.flatMap((d) => d.steps.flatMap((s) => (s.celebrate ? [s.celebrate.trim()] : []))));
    let index = 0;
    for (const d of days)
        for (const step of d.steps) {
            const named = step.celebrate?.trim();
            const city =
                (named && STOP_CITIES.includes(named) && !seen.has(named) ? step.places.find((p) => p.nameAr.trim() === named) : undefined) ??
                step.places.find((p) => p.kind === 'city' && p.capture !== false && STOP_CITIES.includes(p.nameAr.trim()) && !seen.has(p.nameAr.trim()) && !announced.has(p.nameAr.trim()));
            if (city) {
                seen.add(city.nameAr.trim());
                out.set(index, { stepId: step.id, nameAr: city.nameAr.trim(), lon: city.lon, lat: city.lat, label: step.labelAr });
            }
            index++;
        }
    return out;
}

/**
 * A stop plays only when playback itself moved onto the step (not a visitor's step, jump or search), with motion
 * allowed, on a live table, and never on a frozen test clock (?t=).
 */
export function stopPlays({ advancedByPlayback, reduced, frozen, table }: { advancedByPlayback: boolean; reduced: boolean; frozen: boolean; table: boolean }): boolean {
    return advancedByPlayback && !reduced && !frozen && table;
}

/** The close framing leans this much lower than the step views, and never past this polar angle (degrees). */
const LEAN_DEG = 10;
const CLOSE_MAX_DEG = 60;

/** Polar angle (from straight down) of the close framing: lower than the view's, inside the orbit's limit. */
export function closePolarDeg(viewPolarDeg: number, maxPolarDeg: number): number {
    return Math.max(viewPolarDeg, Math.min(viewPolarDeg + LEAN_DEG, CLOSE_MAX_DEG, maxPolarDeg));
}
