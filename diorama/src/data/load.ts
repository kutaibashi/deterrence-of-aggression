import { decode } from 'fast-png';
import { decodeHeight } from '../geo/world';
import type { Basemap, ControlFile, GeoDay, HeightField, Source, TerrainMeta } from './types';

export interface Loaded {
    days: GeoDay[];
    control: ControlFile;
    basemap: Basemap;
    terrain: { meta: TerrainMeta; field: HeightField };
}

async function json<T>(url: string): Promise<T> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return (await res.json()) as T;
}

/**
 * Canvas getImageData is 8-bit, so the 16-bit greyscale PNG is decoded with fast-png,
 * which keeps the full 0..65535 range in a Uint16Array.
 */
async function loadField(url: string, meta: TerrainMeta): Promise<HeightField> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    const png = decode(new Uint8Array(await res.arrayBuffer()));
    if (png.depth !== 16 || png.channels !== 1) throw new Error(`${url}: expected 16-bit greyscale, got ${png.depth}-bit x${png.channels}`);
    return decodeHeight({ data: png.data as Uint16Array, width: png.width, height: png.height }, meta);
}

export async function loadAll(heightFile = 'height-2k.png'): Promise<Loaded> {
    const meta = await json<TerrainMeta>('./terrain/terrain.json');
    const [days, control, basemap, field] = await Promise.all([
        json<GeoDay[]>('./data/days.json'),
        json<ControlFile>('./data/control.json'),
        json<Basemap>('./data/basemap.json'),
        loadField(`./terrain/${heightFile}`, meta),
    ]);
    return { days, control, basemap, terrain: { meta, field } };
}

/** The text layer: days and sources, small and loaded first, so the card and the text record show before the table. */
export async function loadText(): Promise<{ days: GeoDay[]; sources: Source[] }> {
    const [days, sources] = await Promise.all([json<GeoDay[]>('./data/days.json'), json<Source[]>('./data/sources.json')]);
    return { days, sources };
}
