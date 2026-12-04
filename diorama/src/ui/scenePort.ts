// The page's handle on the table for the place slip, without importing the scene (or three): the scene fills the
// functions once it is up, the page sets what it wants anchored. One board per page, so one port.

export interface ScenePort {
    /** Set by the scene: the place under a point of the window (CSS px), nearest within `radius`, or null. */
    pickAt: ((x: number, y: number, radius: number) => string | null) | null;
    /** Set by the scene: the place of this name (a name tab's text), or null. */
    keyOf: ((name: string) => string | null) | null;
    /** Set by the page: a place was picked on the table (a tap near it, or its name tab). */
    onPick: ((key: string) => void) | null;
    /**
     * The open slip: the page sets the place (lon, lat) and the slip's element; the scene writes where the place is on
     * screen into the element every frame (--slip-x / --slip-y, data-below, data-off when it is out of view).
     */
    slip: { lonlat: [number, number] | null; el: HTMLElement | null };
    /** Set by the scene: the finale's tour of the lit landmarks (scene/celebrate.ts finaleTour), for its captions. */
    tour: { stops: TourStop[]; capital: TourStop | null } | null;
}

export interface TourStop {
    place: string;
    lon: number;
    lat: number;
    date: string | null;
}

export const scenePort: ScenePort = { pickAt: null, keyOf: null, onPick: null, slip: { lonlat: null, el: null }, tour: null };

/** A name tab was tapped: the place of that name, or else the place nearest the tab's anchor. */
export function pickTab(name: string, x: number, y: number) {
    const k = scenePort.keyOf?.(name) ?? scenePort.pickAt?.(x, y, 40) ?? null;
    if (k) scenePort.onPick?.(k);
}
