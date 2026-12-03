import { decode } from 'fast-png';
import { decodeHeight } from '../geo/world';
import { unpackControl, type PackedControl } from './controlPack';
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
async function decodeField(url: string, metaP: Promise<TerrainMeta>): Promise<HeightField> {
    // The PNG and terrain.json download side by side; only the decode waits for both.
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const meta = await metaP;
    const png = decode(bytes);
    if (png.depth !== 16 || png.channels !== 1) throw new Error(`${url}: expected 16-bit greyscale, got ${png.depth}-bit x${png.channels}`);
    return decodeHeight({ data: png.data as Uint16Array, width: png.width, height: png.height }, meta);
}

let metaOnce: Promise<TerrainMeta> | null = null;
/** terrain.json, fetched once (the first field and a later sharper one share it). */
function terrainMeta(): Promise<TerrainMeta> {
    metaOnce ??= json<TerrainMeta>('./terrain/terrain.json').catch((e) => {
        metaOnce = null;
        throw e;
    });
    return metaOnce;
}

/** One heightmap of terrain/ (e.g. the 2k one swapped in after the first frame), decoded against terrain.json. */
export async function loadField(heightFile: string): Promise<HeightField> {
    return decodeField(`./terrain/${heightFile}`, terrainMeta());
}

/** The scene's data. `days`, when the text layer has them already, saves fetching days.json a second time. */
export async function loadAll(heightFile = 'height-512.png', days?: GeoDay[]): Promise<Loaded> {
    const metaP = terrainMeta();
    const [daysIn, control, basemap, field, meta] = await Promise.all([
        days ?? json<GeoDay[]>('./data/days.json'),
        json<PackedControl>('./data/control.json').then(unpackControl),
        json<Basemap>('./data/basemap.json'),
        decodeField(`./terrain/${heightFile}`, metaP),
        metaP,
    ]);
    return { days: daysIn, control, basemap, terrain: { meta, field } };
}

/** The text layer: days and sources, small and loaded first, so the card and the text record show before the table. */
export async function loadText(): Promise<{ days: GeoDay[]; sources: Source[] }> {
    const [days, sources] = await Promise.all([json<GeoDay[]>('./data/days.json'), json<Source[]>('./data/sources.json')]);
    return { days, sources };
}
