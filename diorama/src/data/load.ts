// The text layer's data. The scene's (the heightmaps and their PNG decoder, the control snapshots, the basemap) is
// in loadScene.ts, fetched with the scene's code, so the page shell stays small.

import type { GeoDay, Source } from './types';

export async function json<T>(url: string): Promise<T> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return (await res.json()) as T;
}

/** The text layer: days and sources, small and loaded first, so the card and the text record show before the table. */
export async function loadText(): Promise<{ days: GeoDay[]; sources: Source[] }> {
    const [days, sources] = await Promise.all([json<GeoDay[]>('./data/days.json'), json<Source[]>('./data/sources.json')]);
    return { days, sources };
}
